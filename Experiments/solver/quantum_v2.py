"""Finite-volume current/field-consistent 2D Green channel model.
Reference: unit Gaussian y-current in a straight PEC air guide, same grid.
No claim of vacuum/3D Purcell factor. The discrete absorption includes source cells.
"""
import numpy as np
from scipy import ndimage
from functools import lru_cache
from transport_v2 import System, pack
from green_quantum import compute

def current(sys,x,y,theta):
    rad=1.15*sys.scale; dx=sys.ex-x;dy=sys.ey-y
    g=np.exp(-.5*(dx*dx+dy*dy)/rad**2)
    t=np.deg2rad(theta); j=np.zeros_like(g)
    for ax,amp in [(0,np.sin(t)),(1,-np.cos(t))]:
        a=sys.axis==ax; j[a]=g[a]*amp/max(1e-30,g[a].sum())
    return j

def response(sys,j):
    q=-sys.D.T@(sys.ac*j);h=sys.lu.solve(q);f=sys.D@h-j
    return h,f,sys.ac*f

@lru_cache(maxsize=2)
def ref(scale):
    a=System({'geometry':'air','resolution':scale});j=current(a,a.nx//2,a.ports['inY'],90);h,f,af=response(a,j);return float(np.imag(j@af))

def solve(s):
    kind=s.get('qGeometry','blob');sys=System(dict(s,geometry=kind if kind in ('blob','dicke') else 'blob'));n=int(np.clip(s.get('N',4),1,6));ang=float(s.get('angle',90));pts=s.get('emitters',[[.42,.46],[.48,.55],[.54,.46],[.6,.53],[.43,.57],[.57,.57]])
    allowed=np.argwhere(ndimage.binary_erosion(sys.cav&sys.mask,iterations=(sys.scale if kind=='dicke' else 4*sys.scale)));sites=[];js=[];hs=[];fs=[];afs=[]
    if len(allowed)<n: raise ValueError('Too little cavity area for the emitters; reduce the inclusion or emitter count.')
    for px,py in pts[:n]:
        if not len(allowed): raise ValueError('Not enough separated emitter sites; reduce inclusion size or N.')
        y,x=allowed[np.argmin((allowed[:,0]-py*(sys.ny-1))**2+(allowed[:,1]-px*(sys.nx-1))**2)];sites.append([float(x/(sys.nx-1)),float(y/(sys.ny-1))]);allowed=allowed[(allowed[:,0]-y)**2+(allowed[:,1]-x)**2>=(2*sys.scale)**2];j=current(sys,x,y,ang);h,f,af=response(sys,j);js.append(j);hs.append(h);fs.append(f);afs.append(af)
    n=len(hs);H=np.array(hs);F=np.array(fs);Jsrc=np.array(js);AF=np.array(afs);p=ref(sys.scale)
    modes=np.array([sys.modes(h) for h in hs]);L=modes[:,0,0]*np.sqrt(sys.flux[0]/p);R=modes[:,1,0]*np.sqrt(sys.flux[0]/p)
    GL=np.outer(L.conj(),L);GR=np.outer(R.conj(),R)
    weighted=F*np.sqrt(np.maximum(0,-sys.ac.imag));mag=H*np.sqrt(np.maximum(0,sys.k**2*sys.mu.imag));GA=(weighted.conj()@weighted.T+mag.conj()@mag.T)/p;G=GL+GR+GA
    response_matrix=Jsrc@AF.T/p;work=(response_matrix-response_matrix.conj().T)/(2j);err=float(np.max(abs(G-work))/max(1e-20,np.max(abs(G))))
    # Real symmetric off-diagonal reactive response; self shift excluded. Model-relative coupling only.
    J=.5*np.real((response_matrix+response_matrix.T)/2);np.fill_diagonal(J,0)
    ev,V=np.linalg.eigh(G);coeff=V[:,-1];h=coeff@H;cur=coeff@Jsrc
    data=sys.data(h,cur);q=compute(dict(gL=[[float(z.real),float(z.imag)] for z in L],gR=[[float(z.real),float(z.imag)] for z in R],Gabs=GA.real.tolist(),GabsImag=GA.imag.tolist(),J=J.tolist(),tau0=1,QY=1,dephasing=float(s.get('dephasing',0)),detailed=True))
    curve=q['curve']
    # Time-dependent normally ordered magnetic-field intensity. Same Green
    # responses as the outgoing channel rates; no classical phase locking.
    # Uniform display raster, at base-grid resolution regardless of solver mesh.
    stride=sys.scale; images=np.array([sys.image(hh)[stride//2::stride,stride//2::stride] for hh in H])
    norm=sys.ports['width']*sys.flux[0]/p
    fields=images.reshape(n,-1)*np.sqrt(norm)
    corr=np.asarray(curve['correlationsReal'])+1j*np.asarray(curve['correlationsImag'])
    products=(fields.conj()[:,None,:]*fields[None,:,:]).reshape(n*n,-1)
    intensity=np.maximum(0,(corr.reshape(len(corr),n*n).real@products.real-corr.reshape(len(corr),n*n).imag@products.imag)).astype(np.float32)
    # Encode with an explicitly recorded linear scale; avoid framewise autoscaling.
    # The display level is common to tuned and detuned states in reference units.
    display_ref=12.0
    raster=np.rint(np.clip(intensity/display_ref,0,1)*255).astype('u1')
    data['emission']=dict(nx=images.shape[2],ny=images.shape[1],frames=len(corr),intensity=pack(raster,'u1'),reference=display_ref,peak=float(intensity.max()),units='H intensity relative to unit air-port flux',clippedFraction=float(np.mean(intensity>display_ref)))
    peak_ix=int(np.argmax(curve['ports'])); data.update(ok=True,valid=bool(err<1e-6 and ev.min()>-1e-8 and curve['traceErrorMax']<1e-8 and curve['minDensityEigenvalue']>-1e-8 and curve['correlationAudit']<1e-7),sites=sites,metrics=dict(single=float(G[0,0].real),bright=float(ev[-1]),dark=float(ev[0]),portSingle=float((GL+GR)[0,0].real),residual=err,p=q['fit']['p'],burst=curve['burst'],peakRatio=float(curve['peak']/max(curve['initial'],1e-30)),brightShare=float(ev[-1]/max(ev.sum(),1e-30)),dickeWeight=curve['symmetricWeight'][peak_ix],peakTime=curve['peakTime'],correlationAudit=curve['correlationAudit']),quantum=q,model='2D regularized line currents; rates in straight air-guide reference units',Greal=G.real.tolist(),Gimag=G.imag.tolist(),J=J.tolist(),purcellValidated=False)
    return data
