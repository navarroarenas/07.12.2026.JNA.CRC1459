"""Conservative 2D Hz finite-volume transport with discrete modal transparent ports.
Time convention exp(-i omega t); grid spacing is the unit of length.
PEC walls are zero normal derivative. Port DtN includes evanescent modes.
"""
import base64, math
from functools import lru_cache
import numpy as np
from scipy import ndimage, sparse
from scipy.sparse.linalg import splu
from PIL import Image
from pathlib import Path

def pack(a, dtype='<f4'):
    return base64.b64encode(np.asarray(a,dtype=dtype).tobytes()).decode()

@lru_cache(maxsize=8)
def geometry(kind, scale):
    nx,ny=260*scale,148*scale
    Y,X=np.mgrid[:ny,:nx]; pl,pr=54*scale,206*scale; w=(6 if kind=='crc' else 16)*scale
    yl,yr=90*scale,57*scale
    left=(X<pl)&(Y>=yl-w//2)&(Y<yl+w//2)
    right=(X>=pr)&(Y>=yr-w//2)&(Y<yr+w//2)
    q=np.clip((X-pl)/(pr-pl),0,1); u=q*q*(3-2*q)
    center=yl*(1-u)+yr*u; bow=np.sin(np.pi*q)**1.2
    cav=(X>=pl)&(X<pr)&(Y>=center-w/2-39*scale*bow+2*scale*np.sin(9*np.pi*q)*bow)&(Y<center+w/2+39*scale*bow+2*scale*np.sin(13*np.pi*q)*bow)
    if kind=='air':
        yr=yl; cav=(X>=pl)&(X<pr)&(Y>=yl-w//2)&(Y<yl+w//2);right=(X>=pr)&(Y>=yl-w//2)&(Y<yl+w//2)
    if kind in ('straight','bend'):
        # Constant-width PEC guide with a tunable central section. The straight
        # case is a uniform conventional guide at eps=mu=1 (apart from loss).
        if kind=='straight':
            yr=yl=74*scale
        else:
            yl=yr=90*scale
        left=(X<pl)&(Y>=yl-w//2)&(Y<yl+w//2)
        right=(X>=pr)&(Y>=yr-w//2)&(Y<yr+w//2)
        turn=130*scale
        if kind=='straight':
            cav=(X>=pl)&(X<pr)&(Y>=yl-w//2)&(Y<yl+w//2)
        else:
            # Four abrupt 90-degree elbows, constant width throughout.
            # Offset and spacing selected for strong conventional reflection
            # at the operating wavelength; EMNZ suppresses phase accumulation.
            ym=65*scale; a=104*scale; b=156*scale
            def horizontal(x1,x2,y):
                return (X>=x1)&(X<x2)&(Y>=y-w//2)&(Y<y+w//2)
            def vertical(x):
                return (X>=x-w//2)&(X<x+w//2)&(Y>=ym-w//2)&(Y<yl+w//2)
            cav=horizontal(pl,a+w//2,yl)|vertical(a)|horizontal(a-w//2,b+w//2,ym)|vertical(b)|horizontal(b-w//2,pr,yr)
    if kind=='crc':
        from crc_geometry import make
        cav=make(scale)
    if kind=='channel':
        # Narrow ENZ channel with smoothly offset centerline and short tapers.
        neck=1.8*scale; taper=np.clip(np.minimum((X-pl)/(5*scale),(pr-X)/(5*scale)),0,1)
        cw=w*(1-taper)+neck*taper
        cav=(X>=pl)&(X<pr)&(abs(Y-center)<cw/2)
    if kind=='dicke':
        yr=yl=74*scale; w=16*scale; neck=4*scale
        left=(X<pl)&(abs(Y-yl+.5)<w/2);right=(X>=pr)&(abs(Y-yr+.5)<w/2)
        cav=(X>=pl)&(X<pr)&(abs(Y-yl+.5)<neck/2)
    mask=left|right|cav
    return mask,cav,dict(xL=pl,xR=pr,inY=yl,outY=yr,width=w)

class System:
    def __init__(self,s):
        scale=int(s.get('resolution',1));scale=int(np.clip(scale,1,5))
        self.k=k=2*np.pi/(52.6*scale);self.scale=scale
        kind=s.get('geometry','blob'); self.mask,self.cav,self.ports=geometry(kind,scale);self.mask=self.mask.copy();self.cav=self.cav.copy()
        ny,nx=self.mask.shape; self.ny,self.nx=ny,nx;Y,X=np.mgrid[:ny,:nx]
        e=complex(float(np.clip(s.get('eps',.02),-1.5,2)),float(np.clip(s.get('loss',.0015),.0001,.1)))
        eps=np.ones((ny,nx),complex);mu=eps.copy()
        if kind!='air':
            eps[self.cav]=e
            if s.get('material','emnz')=='emnz':mu[self.cav]=e
        d=s.get('defect',{});self.defect=None
        if d.get('enabled'):
            x=float(d.get('x',.5));y=float(d.get('y',.5));rad=float(np.clip(d.get('radius',.045),.012,.12))*ny
            pts=np.argwhere(self.cav);cy,cx=pts[np.argmin((pts[:,0]-y*(ny-1))**2+(pts[:,1]-x*(nx-1))**2)]
            disk=((X-cx)**2+(Y-cy)**2<=rad**2)&self.cav
            if d.get('type')=='rod':eps[disk]=float(np.clip(d.get('eps',9.82),1,30));mu[disk]=1
            else:self.mask[disk]=False
            self.defect=dict(x=cx/(nx-1),y=cy/(ny-1),r=rad/ny,type=d.get('type','pec'))
        self.active=np.flatnonzero(self.mask);n=len(self.active);ids=np.full(nx*ny,-1);ids[self.active]=np.arange(n);ids=ids.reshape(ny,nx);self.ids=ids
        # Edge incidence matrix: each internal face once, reciprocal flux coefficient.
        a=[];b=[];ac=[];axis=[];ex=[];ey=[]
        for dx,dy in [(1,0),(0,1)]:
            m=self.mask[:ny-dy,:nx-dx]&self.mask[dy:,dx:];yy,xx=np.nonzero(m)
            a.extend(ids[yy,xx]);b.extend(ids[yy+dy,xx+dx]);ac.extend(2/(eps[yy,xx]+eps[yy+dy,xx+dx]));axis.extend([dy]*len(xx));ex.extend(xx+dx*.5);ey.extend(yy+dy*.5)
        self.a=np.array(a);self.b=np.array(b);self.ac=np.array(ac);self.axis=np.array(axis);self.ex=np.array(ex);self.ey=np.array(ey)
        ne=len(a);ii=np.arange(ne);self.D=D=sparse.coo_matrix((np.r_[-np.ones(ne),np.ones(ne)],(np.r_[ii,ii],np.r_[a,b])),shape=(ne,n)).tocsr()
        self.mu=mu.ravel()[self.active];self.eps=eps
        A= -D.T@sparse.diags(self.ac)@D + sparse.diags(k*k*self.mu)
        # Exact outgoing discrete waveguide modes for Neumann walls. Fundamental has transverse eigenvalue zero.
        w=self.ports['width'];j=np.arange(w);m=np.arange(w);U=np.cos(np.pi*(j[:,None]+.5)*m[None,:]/w)*np.sqrt(2/w);U[:,0]=1/np.sqrt(w)
        z=1-(k*k-4*np.sin(np.pi*m/(2*w))**2)/2
        beta=np.arccos(z.astype(complex));beta=np.where(beta.imag<0,-beta,beta)
        self.zp=np.exp(1j*beta);self.U=U;self.flux=np.maximum(0,self.zp.imag);self.bound=[]
        rows=[];cols=[];vals=[];B=U@np.diag(self.zp-1)@U.T
        for x,y in [(0,self.ports['inY']),(nx-1,self.ports['outY'])]:
            p=ids[y-w//2:y+w//2,x];assert np.all(p>=0);self.bound.append(p)
            rows.extend(np.repeat(p,w));cols.extend(np.tile(p,w));vals.extend(B.ravel())
        A=A+sparse.coo_matrix((vals,(rows,cols)),shape=(n,n)).tocsc();self.lu=splu(A.tocsc())
    def image(self,h):
        H=np.zeros(self.nx*self.ny,complex);H[self.active]=h;return H.reshape(self.ny,self.nx)
    def modes(self,h):return [self.U.T@h[b] for b in self.bound]
    def fields(self,h,j=None):
        d=self.D@h if j is None else self.D@h-j
        ef=self.ac*d/(1j*self.k); H=self.image(h)
        # y-index increases downwards; E_y=d_x H/(i k eps), E_x=-d_y H/(i k eps).
        flow=.5*np.real(ef*np.conj((h[self.a]+h[self.b])/2))
        S=[];I=[]
        for axis in (0,1):
            a=self.axis==axis; ss=np.zeros_like(H.real);ii=ss.copy();nn=ss.copy()
            for index in (self.a,self.b):
                y,x=np.unravel_index(self.active[index[a]],H.shape)
                np.add.at(ss,(y,x),flow[a]);np.add.at(ii,(y,x),abs(ef[a])**2);np.add.at(nn,(y,x),1)
            S.append(ss/np.maximum(nn,1));I.append(ii/np.maximum(nn,1))
        return H,I[0]+I[1],S[0],S[1]
    def data(self,h,j=None):
        H,E,Sx,Sy=self.fields(h,j)
        return dict(nx=self.nx,ny=self.ny,mask=pack(self.mask,'u1'),cavity=pack(self.cav,'u1'),field=pack(np.stack([H.real,H.imag],-1)),intensity=pack(E),flow=pack(np.stack([Sx,Sy],-1)),ports=self.ports,defect=self.defect)

def solve(s):
    sys=System(s);w=sys.ports['width'];rhs=np.zeros(len(sys.active),complex)
    # Left incoming unit-H plane wave at first cell, outgoing elsewhere.
    rhs[sys.bound[0]]=2j*sys.flux[0]
    h=sys.lu.solve(rhs);l,r=sys.modes(h);l[0]-=np.sqrt(w)
    p0=w*sys.flux[0]; T=float(np.sum(sys.flux*abs(r)**2)/p0);R=float(np.sum(sys.flux*abs(l)**2)/p0)
    d=sys.D@h;A=float((np.sum(-sys.ac.imag*abs(d)**2)+sys.k**2*np.sum(sys.mu.imag*abs(h)**2))/p0)
    residual=abs(1-T-R-A);H=sys.image(h);v=H[sys.cav&sys.mask];v=v[abs(v)>max(abs(v))*0.03];spread=float(np.sqrt(np.mean(np.angle(v*np.exp(-1j*np.angle(np.mean(v/abs(v)))))**2))*180/np.pi) if len(v) else None
    result=sys.data(h);result.update(ok=True,metrics=dict(T=T,R=R,A=A,phase=spread,residual=residual),valid=residual<1e-6,model='2D Hz finite-volume / discrete modal ports')
    return result
