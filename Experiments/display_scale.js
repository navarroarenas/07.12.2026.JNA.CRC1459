/* Field contrast only. No modification of Maxwell solutions. */
window.FieldScale={
 stats(x,y,get){let lead=[],peak=0;for(let j=0;j<y.length;j++)for(let i=0;i<x.length;i++){let a=get(j,i);if(!Number.isFinite(a))continue;peak=Math.max(peak,a);if(x[i]<-1000&&y[j]>-300&&y[j]<500)lead.push(a)}lead.sort((a,b)=>a-b);let ref=Math.max(1e-15,lead.length?lead[Math.floor((lead.length-1)*.99)]:peak);return {ref,ratio:peak/ref}},
 auto(stats){let log=stats.ratio>8;return {mode:log?'log':'linear',scale:log?Math.min(1000,Math.max(1,Math.sqrt(stats.ratio))):1}},
 map(a,ref,scale,mode){let v=Math.max(0,a/Math.max(ref,1e-15));return Math.min(1,mode==='log'?Math.log1p(10*v)/Math.log1p(10*scale):v/scale)},
 label(s){return (s>=100?s.toFixed(0):s>=10?s.toFixed(1):s.toFixed(2))+'×'}
};
