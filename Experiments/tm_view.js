/* Shared, physically referenced longitudinal TM view. No field masks or synthetic rays. */
window.TMView=(()=>{
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function decode(s){const a=atob(s),b=new Uint8Array(a.length);for(let i=0;i<a.length;i++)b[i]=a.charCodeAt(i);return new Float32Array(b.buffer)}
function get(d,key){d._tm??={};return d._tm[key]??=decode(key==='S'?d.flow:d.fields[key]);}
function contrast(a,scale,mode){return clamp(mode==='log'?Math.log1p(2*a)/Math.log1p(2*scale):a/scale,0,1)}
function peak(d,key){const a=get(d,key);let p=0;for(let i=0;i<a.length;i+=2)p=Math.max(p,Math.hypot(a[i],a[i+1]));return p}
function auto(d,key){return {mode:'linear',scale:key==='Ez'?1.5:1}}
function draw(ctx,W,H,d,opt={}){
 const key=opt.key||'Ez',flow=key==='S',overlay=opt.arrows||flow,carrier=!!opt.carrier&&!flow,scale=flow?1:(opt.scale||1),mode=flow?'linear':(opt.mode||'linear'),a=get(d,key),s=overlay?get(d,'S'):null;
 const nx=d.nx,ny=d.ny,xe=d.x,ye=d.yEdges||d.y, xmin=xe[0]-d.mesh.dx/2,xmax=xe.at(-1)+d.mesh.dx/2, ymin=ye[0],ymax=ye.at(-1),th=d.thickness;
 const ml=18,mr=18,mt=34,mb=28,pw=W-ml-mr,ph=H-mt-mb;if(pw<20||ph<20)return;
 // A small explicit display-only magnification of the film for the field view.
 // Power plot uses the unmodified physical z coordinates.
 const ext=flow?0:Math.max(0,24-th),vmax=ymax+ext;
 const stretch=z=>z<=220?z:z<220+th?220+(z-220)*(th+ext)/th:z+ext;
 const inv=z=>z<=220?z:z<220+th+ext?220+(z-220)*th/(th+ext):z-ext;
 const X=x=>ml+(x-xmin)*pw/(xmax-xmin),Y=z=>mt+(vmax-stretch(z))*ph/(vmax-ymin);
 let raster=document.createElement('canvas');raster.width=nx;raster.height=Math.max(160,Math.min(450,Math.round(ph*1.1)));let rc=raster.getContext('2d'),im=rc.createImageData(nx,raster.height),row=ny-1;
 const co=Math.cos(opt.phase||0),si=Math.sin(opt.phase||0);
 for(let j=0;j<raster.height;j++){
   const z=inv(vmax-(j+.5)/raster.height*(vmax-ymin));while(row>0&&z<ye[row])row--;
   const base=z<0?[230,238,242]:z<220?[213,231,236]:[249,251,251];
   for(let i=0;i<nx;i++){
    const k=2*(row*nx+i),x=xe[i],film=x>=d.regions.filmX0&&x<d.regions.filmX1&&z>=220&&z<220+th;
    const bg=film?[242,220,187]:base;
    const v=flow?a[k]:carrier?a[k]*co+a[k+1]*si:Math.hypot(a[k],a[k+1]);let q=contrast(Math.abs(v),scale,mode);
    // Signed carrier/axial flux, with zero at the material background. No opacity floor.
    let color=flow?(v<0?[184,51,86]:[15,112,123]):carrier?(v<0?[23,112,175]:[192,44,82]):[17,116,157];
    const pos=4*(j*nx+i);for(let c=0;c<3;c++)im.data[pos+c]=Math.round(bg[c]+q*(color[c]-bg[c]));im.data[pos+3]=255;
   }
 }
 rc.putImageData(im,0,0);ctx.fillStyle='#f9fbfb';ctx.fillRect(0,0,W,H);ctx.imageSmoothingEnabled=true;ctx.drawImage(raster,ml,mt,pw,ph);
 ctx.strokeStyle='#7898a4';ctx.lineWidth=1;ctx.strokeRect(ml,Y(220),pw,Y(0)-Y(220));
 ctx.strokeStyle='#a98049';ctx.strokeRect(X(0),Y(220+th),X(d.regions.filmX1)-X(0),Math.max(flow?1:2,Y(220)-Y(220+th)));
 // Sample the signed vector field on a regular physical grid. Direction is
 // drawn in physical x,z coordinates; length is proportional to local flux
 // up to a stated reference saturation. No invented streamline directions.
 if(overlay){let cols=Math.max(12,Math.floor(pw/40)),rows=Math.max(5,Math.floor(ph/23));for(let j=0;j<rows;j++){let z=inv(vmax-(j+.5)/rows*(vmax-ymin)),iy=0;while(iy<ny-1&&ye[iy+1]<z)iy++;for(let i=0;i<cols;i++){let ix=Math.round((i+.5)*(nx-1)/cols),k=2*(iy*nx+ix),sx=s[k],sz=s[k+1],m=Math.hypot(sx,sz);if(m<.045)continue;let len=30*Math.min(1,m),ux=sx/m,uz=-sz/m,x=X(xe[ix]),y=Y(z),dx=len*ux,dy=len*uz,angle=Math.atan2(dy,dx),head=Math.min(5,len*.45);ctx.strokeStyle=flow?'#153b46':'#123f45';ctx.fillStyle=ctx.strokeStyle;ctx.globalAlpha=Math.min(.94,.30+.7*m);ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x-dx/2,y-dy/2);ctx.lineTo(x+dx/2,y+dy/2);ctx.stroke();ctx.beginPath();ctx.moveTo(x+dx/2,y+dy/2);ctx.lineTo(x+dx/2-head*Math.cos(angle-.48),y+dy/2-head*Math.sin(angle-.48));ctx.lineTo(x+dx/2-head*Math.cos(angle+.48),y+dy/2-head*Math.sin(angle+.48));ctx.closePath();ctx.fill();}}ctx.globalAlpha=1}
 function label(str,x,y,align='left',size=15,color='#355463'){ctx.font=`700 ${size}px system-ui`;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(str,x,y)}
 label('Air',ml+7,mt+18);label('SiO₂',ml+7,mt+ph-8);label('Si',ml+7,(Y(0)+Y(220))/2+5);
 if(!flow){label('ITO · '+th+' nm (enlarged)',X(0)+5,Y(220+th)-7,'left',14,'#91662e')}
 label('TM₀ →',ml+3,H-9);label('Output',W-mr,opt.outputTop?mt-6:H-9,'right');
 }
 return {get,peak,auto,draw};
})();
