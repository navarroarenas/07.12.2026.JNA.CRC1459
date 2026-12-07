const $=id=>document.getElementById(id);const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));const max=a=>a.reduce((m,x)=>Math.max(m,x),0);const fmt=(x,n=2)=>Number(x).toFixed(n);
function resize(){document.documentElement.style.setProperty('--scale',Math.min(innerWidth/1200,innerHeight/660));}addEventListener('resize',resize);resize();
function canvas(id,w,h){const c=$(id);c.width=w*2;c.height=h*2;const g=c.getContext('2d');g.scale(2,2);return g;}
function path(g,a,x0,y0,w,h,top,color,width=2,dash=[]){g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.beginPath();for(let i=0;i<a.length;i++){const x=x0+w*i/(a.length-1),y=y0+h-h*a[i]/top;i?g.lineTo(x,y):g.moveTo(x,y)}g.stroke();g.setLineDash([])}
function text(g,s,x,y,color='#637983',size=13,align='left',bold=false){g.fillStyle=color;g.font=`${bold?'bold ':''}${size}px Arial`;g.textAlign=align;g.fillText(s,x,y)}
function trap(a,dt,lo=0,hi=a.length-1){let s=0;for(let i=lo;i<hi;i++)s+=(a[i]+a[i+1])*.5*dt;return s;}
function gaussian(t,c,a){return a*Math.exp(-(((t-c)/20)**2));}
