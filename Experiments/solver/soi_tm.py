"""Finite planar TM/H_y scattering model, nonuniform finite volumes, discrete modal ports.
All coordinates in nm. PEC transverse truncation; lateral ridge extrusion is illustrative.
Input/output: bare Si planar TM fundamental; only ITO dissipates power.
"""
import numpy as np
from scipy import sparse, linalg
from scipy.sparse.linalg import splu
from transport_v2 import pack
from functools import lru_cache

@lru_cache(maxsize=32)
def cross(t, dymax, extent):
    edges=np.unique(np.r_[np.linspace(-extent,0,int(np.ceil(extent/dymax))+1),np.linspace(0,220,int(np.ceil(220/dymax))+1),np.linspace(220,220+t,max(3,int(np.ceil(t/.5))+1)),np.linspace(220+t,220+t+extent,int(np.ceil(extent/dymax))+1)])
    y=(edges[1:]+edges[:-1])/2; dy=np.diff(edges); e=np.where(y<0,1.444**2,np.where(y<220,3.476**2,1.)); film=(y>=220)&(y<220+t); return y,dy,e,film

@lru_cache(maxsize=24)
def ports(t,dx,dymax,extent):
    y,dy,e,f=cross(t,dymax,extent); k=2*np.pi/1550; C=dy/(dx*e); g=dx/(dy[:-1]*e[:-1]/2+dy[1:]*e[1:]/2)
    Q=np.diag(k*k*dx*dy-np.r_[g,0]-np.r_[0,g])+np.diag(g,1)+np.diag(g,-1)
    q,U=linalg.eigh(Q/np.sqrt(C[:,None]*C[None,:])); beta=np.arccos((1-q/2).astype(complex)); beta=np.where(beta.imag<0,-beta,beta); z=np.exp(1j*beta); V=np.sqrt(C)[:,None]*U
    B=(V*(z-1))@V.T; j=np.argmax(q); return y,dy,e,f,C,U,z,B,j

def solve(s):
    t=float(np.clip(s.get('thickness',2),1,30)); L=float(np.clip(s.get('length',18),1,30)); er=float(np.clip(s.get('eps',.001),-.5,2)); loss=float(np.clip(s.get('loss',.005),.0001,.1)); e=complex(er,loss); fine=int(np.clip(s.get('tmMesh',1),1,2)); dx=40./fine; dymax=25./fine; extent=float(np.clip(s.get("claddingExtent",1600),1200,2400)); k=2*np.pi/1550
    y,dy,bare,f,C,U,z,B,j=ports(t,dx,dymax,extent); ny=len(y); lead=int(np.ceil(2400/dx)); nfilm=round(L*1000/dx); nx=nfilm+2*lead; xx=(np.arange(nx)-lead+.5)*dx; ep=np.broadcast_to(bare[:,None],(ny,nx)).astype(complex).copy(); ep[f,lead:lead+nfilm]=1.0 if s.get("bareReference",False) else e
    ids=np.arange(ny*nx).reshape(ny,nx); a=np.r_[ids[:,:-1].ravel(),ids[:-1,:].ravel()]; b=np.r_[ids[:,1:].ravel(),ids[1:,:].ravel()]; ax=2*dy[:,None]/(dx*(ep[:,:-1]+ep[:,1:])); ay=dx/(dy[:-1,None]*ep[:-1,:]/2+dy[1:,None]*ep[1:,:]/2); ac=np.r_[ax.ravel(),ay.ravel()]; n=nx*ny
    diag=np.broadcast_to(k*k*dx*dy[:,None],(ny,nx)).copy().ravel().astype(complex);np.add.at(diag,a,-ac);np.add.at(diag,b,-ac)
    rows=[np.arange(n),a,b];cols=[np.arange(n),b,a];vals=[diag,ac,ac];rhs=np.zeros(n,complex); bounds=[ids[:,0],ids[:,-1]]
    for p in bounds:rows.append(np.repeat(p,ny));cols.append(np.tile(p,ny));vals.append(B.ravel())
    rhs[bounds[0]]=2j*z[j].imag*np.sqrt(C)*U[:,j]; A=sparse.coo_matrix((np.concatenate(vals),(np.concatenate(rows),np.concatenate(cols))),shape=(n,n)).tocsc(); h=splu(A).solve(rhs); H=h.reshape(ny,nx)
    l=U.T@(np.sqrt(C)*H[:,0]);r=U.T@(np.sqrt(C)*H[:,-1]);l[j]-=1; flux=np.maximum(z.imag,0); pin=flux[j];R=float(np.sum(flux*abs(l)**2)/pin);T=float(np.sum(flux*abs(r)**2)/pin);tg=float(abs(r[j])**2); dissip=-ac.imag*abs(h[b]-h[a])**2; Abs=float(dissip.sum()/pin);res=abs(1-R-T-Abs)
    # Reconstruct the physical E components on the conservative FV faces.
    # Coordinates: x propagation, z vertical, H_y transverse; exp(-i omega t).
    # E_z = -d_x H_y/(i k eps), E_x = d_z H_y/(i k eps), E stored in Z0 H units.
    ezface=-ax*(H[:,1:]-H[:,:-1])/(1j*k*dy[:,None])
    exface=ay*(H[1:]-H[:-1])/(1j*k*dx)
    # Cell values are averages of adjacent face values, without extrapolating
    # across a permittivity jump at the leading/trailing edge of the film.
    ez=np.empty_like(H);ez[:,1:-1]=(ezface[:,:-1]+ezface[:,1:])/2;ez[:,0]=ezface[:,0];ez[:,-1]=ezface[:,-1]
    ez[f,lead]=ezface[f,lead];ez[f,lead+nfilm-1]=ezface[f,lead+nfilm-2]
    et=np.zeros_like(H);et[1:-1]=(exface[1:]+exface[:-1])/2;et[0]=exface[0];et[-1]=exface[-1]
    # Signed time averaged Poynting vector from the SAME face fluxes used by
    # the FV conservation law. The common Z0/2 prefactor cancels in ratios.
    sxface=-np.real(ezface*((H[:,1:]+H[:,:-1])/2).conj())
    szface=np.real(exface*((H[1:]+H[:-1])/2).conj())
    sx=np.empty_like(H.real);sx[:,1:-1]=(sxface[:,:-1]+sxface[:,1:])/2;sx[:,0]=sxface[:,0];sx[:,-1]=sxface[:,-1]
    sz=np.zeros_like(H.real);sz[1:-1]=(szface[1:]+szface[:-1])/2;sz[0]=szface[0]/2;sz[-1]=szface[-1]/2
    I=abs(ez)**2+abs(et)**2
    idx=lead+max(2,nfilm//5); fieldFrac=float(np.sum(I[f,idx]*dy[f])/np.sum(I[:,idx]*dy))
    pf=sxface[:,idx]*dy; powerFrac=float(pf[f].sum()/pf.sum()) if abs(pf.sum())>1e-30 else 0.
    # Recover incoming modal coefficients from two lead columns independently
    # of the source vector: a_m=(u_1-z_m^{-1}u_0)/(z_m-z_m^{-1}).
    prop=flux>1e-9; u0=U.T@(np.sqrt(C)*H[:,0]);u1=U.T@(np.sqrt(C)*H[:,1]);inc=np.zeros(ny,complex);inc[prop]=(u1[prop]-u0[prop]/z[prop])/(z[prop]-1/z[prop]);ip=flux*abs(inc)**2
    purity=float(ip[j]/max(ip.sum(),1e-30)); launchError=float(np.linalg.norm(inc[prop]-np.eye(1,ny,j).ravel()[prop]));
    # The incident eigenmode, not the scattered maximum, fixes every display scale.
    hm=U[:,j]/np.sqrt(C); ezm=-(z[j]-1/z[j])*hm/(2j*k*dx*bare);exm=np.zeros(ny,complex); exmf=np.diff(hm)/(1j*k*(dy[:-1]*bare[:-1]/2+dy[1:]*bare[1:]/2));exm[1:-1]=(exmf[1:]+exmf[:-1])/2;exm[0]=exmf[0];exm[-1]=exmf[-1]
    sm=flux[j]*abs(hm)**2/(k*dx*bare);pm=sm*dy
    launch=dict(neff=float(np.angle(z[j])/(k*dx)),purity=purity,amplitudeError=launchError,corePower=float(pm[(y>=0)&(y<220)].sum()/pm.sum()),oxidePower=float(pm[y<0].sum()/pm.sum()),airPower=float(pm[y>=220].sum()/pm.sum()),boundaryHy=float(max(abs(hm[0]),abs(hm[-1]))/max(abs(hm))))
    # Material absorption per longitudinal column, using the conservative face audit.
    axabs=dissip[:ax.size].reshape(ax.shape);ayabs=dissip[ax.size:].reshape(ay.shape); per=ayabs.sum(0)+.5*np.r_[axabs.sum(0),0]+.5*np.r_[0,axabs.sum(0)]; cum=np.cumsum(per)/pin
    # Include the evanescent tails to +/- 1.2 um, not a crop at the guide.
    sel=(y>=-1200)&(y<=1420); yvis=y[sel]; stride=max(1,nx//750); xs=xx[::stride]
    refs=dict(Ez=float(max(abs(ezm))),Ex=float(max(abs(exm))),Hy=float(max(abs(hm))),S=float(max(sm)))
    def field(v,key):
        a=v[sel][:,::stride]/max(refs[key],1e-30)
        return pack(np.stack([a.real,a.imag],-1))
    fields={key:field(v,key) for key,v in [('Ez',ez),('Ex',et),('Hy',H)]}
    flow=pack(np.stack([sx[sel][:,::stride],sz[sel][:,::stride]],-1)/max(refs['S'],1e-30))
    edges=np.r_[yvis-dy[sel]/2,yvis[-1]+dy[sel][-1]/2]
    return dict(ok=True,valid=res<1e-7 and launchError<1e-7,model='Planar TM0 finite-volume modal scattering; conservative face fields and flux',nx=len(xs),ny=len(yvis),x=xs.tolist(),y=yvis.tolist(),yEdges=edges.tolist(),field=fields['Ez'],fields=fields,fieldReference='incident TM0 component peak',flow=flow,launch=launch,thickness=t,length=L,metrics=dict(T=T,R=R,A=Abs,Tguided=tg,residual=res,overlap=fieldFrac,powerFraction=powerFrac,sectionX=float(xx[idx]/1000),tangentialRatio=float(np.mean(I[f,idx])/np.mean(I[(y>=0)&(y<220),idx]))),profile=dict(y=y.tolist(),intensity=(I[:,idx]/max(I[:,idx])).tolist(),sampleX=float(xx[idx]/1000),Ez=(abs(ez[:,idx])/max(abs(ez[:,idx]))).tolist(),Ex=(abs(et[:,idx])/max(abs(et[:,idx]))).tolist(),Hy=(abs(H[:,idx])/max(abs(H[:,idx]))).tolist(),inputEz=(abs(ezm)/refs['Ez']).tolist(),inputHy=(abs(hm)/refs['Hy']).tolist(),inputS=(sm/refs['S']).tolist()),curve=dict(x=(xx/1000).tolist(),absorbed=cum.tolist(),fluxX=((xx[:-1]+xx[1:])/2000).tolist(),flux=(sxface.T@dy*k/pin).tolist()),mesh=dict(dx=dx,dymax=dymax,ny=ny,nx=nx,extent=extent),regions=dict(siY0=0.,siY1=220.,filmY0=220.,filmY1=220.+t,filmX0=0.,filmX1=float(nfilm*dx)))
