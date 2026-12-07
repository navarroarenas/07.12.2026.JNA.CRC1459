/* Shared SVG scene engine. Every scientific graphic is composed of editable primitives. */
(()=>{'use strict';
const SVGNS='http://www.w3.org/2000/svg',W=1280,H=720;
const P={W,H};
const el=(tag,attrs={},txt)=>{const x=document.createElementNS(SVGNS,tag);for(const [k,v] of Object.entries(attrs)){if(v!==undefined&&v!==null)x.setAttribute(k,String(v))}if(txt!==undefined)x.textContent=txt;return x};
const percent=p=>Math.max(0,Math.min(1,Number(p)||0));
const radians=a=>(a-90)*Math.PI/180;
const pol=(cx,cy,r,a)=>[cx+r*Math.cos(radians(a)),cy+r*Math.sin(radians(a))];
function arcD(cx,cy,r,start,end,reverse=false){let a=start,b=end;if(b<=a)b+=360;const d=b-a;const p0=pol(cx,cy,r,reverse?b:a),p1=pol(cx,cy,r,reverse?a:b);return `M ${p0[0]} ${p0[1]} A ${r} ${r} 0 ${d>180?1:0} ${reverse?0:1} ${p1[0]} ${p1[1]}`}
function sectorD(cx,cy,r,start,end,inner=0.63){let a=start,b=end;if(b<=a)b+=360;const p0=pol(cx,cy,r,a),p1=pol(cx,cy,r,b),p2=pol(cx,cy,r*inner,b),p3=pol(cx,cy,r*inner,a);return `M ${p0.join(' ')} A ${r} ${r} 0 ${b-a>180?1:0} 1 ${p1.join(' ')} L ${p2.join(' ')} A ${r*inner} ${r*inner} 0 ${b-a>180?1:0} 0 ${p3.join(' ')} Z`}
function pathPolygon(points,w,h,closed=true){if(!points?.length)return'';return points.map((p,i)=>`${i?'L':'M'} ${p[0]*w} ${p[1]*h}`).join(' ')+(closed?' Z':'')}
function escapeText(t){return String(t??'')}
function wrapped(s,width,size){const lines=[];const paras=escapeText(s).split('\n');for(const p of paras){if(p.length===0){lines.push('');continue}const max=Math.max(6,Math.floor(width/(size*.52)));let current='';for(const word of p.split(/\s+/)){if(!current){current=word;continue}if((current+' '+word).length>max){lines.push(current);current=word}else current+=' '+word}lines.push(current)}return lines}
function shapeGraphic(o,defs,prefix){const w=o.w===undefined?10:Number(o.w),h=o.h===undefined?10:Number(o.h),t=o.type;let g=null;const outline=o.stroke||'none',sw=o.strokeWidth??1, op=o.fillOpacity??1,sop=o.strokeOpacity??1;
 let fill=o.fill??'none';if(o.gradient&&Array.isArray(o.gradient.stops)){const id=`${prefix}_grad_${o.id}`;const grad=el('linearGradient',{id,x1:'0%',y1:'0%',x2:o.gradient.angle===0?'0%':'100%',y2:o.gradient.angle===0?'100%':'0%'});o.gradient.stops.forEach((c,i)=>grad.append(el('stop',{offset:Math.round(i/(o.gradient.stops.length-1)*100)+'%','stop-color':c.color,'stop-opacity':c.opacity??1})));defs.append(grad);fill=`url(#${id})`}
 const A={'fill':fill,'stroke':outline,'stroke-width':sw,'fill-opacity':op,'stroke-opacity':sop,'stroke-linejoin':'round','stroke-linecap':'round'};
 if(t==='sector'){g=el('path',{d:sectorD(w/2,h/2,Math.min(w,h)/2,o.startAngle??0,o.endAngle??120,o.innerRadius??.62),...A})}
 else if(t==='arcText'){
   let pathId=`${prefix}_arc_${o.id}`;const reverse=!!o.reverse;defs.append(el('path',{id:pathId,d:arcD(w/2,h/2,Math.min(w,h)*(o.radiusFactor??.405),o.startAngle??0,o.endAngle??120,reverse)}));
   const txt=el('text',{'font-family':o.fontFamily||'Georgia','font-size':o.fontSize||22,'font-weight':o.weight||600,'font-style':o.fontStyle||'normal',fill:o.color||'#34424b','text-anchor':'middle','dominant-baseline':'central',style:'pointer-events:visiblePainted;cursor:move'});
   const tp=el('textPath',{href:'#'+pathId,startOffset:'50%'},o.text||'');txt.append(tp);g=txt;
 }
 else if(t==='text'){
   const font=o.fontSize||24,align=o.align||'left',anchor=align==='center'?'middle':align==='right'?'end':'start';const xx=align==='center'?w/2:align==='right'?w-2:2;
   const txt=el('text',{'font-family':o.fontFamily||'Arial','font-size':font,'font-weight':o.weight||400,'font-style':o.fontStyle||'normal','letter-spacing':o.letterSpacing||0,fill:o.color||'#29323a','text-anchor':anchor,'xml:space':'preserve'});
   const lines=wrapped(o.text||'',w,font),lineH=font*(o.lineHeight||1.12),total=lines.length*lineH;
   let yy=o.valign==='center'?(h-total)/2+font*.93:o.valign==='bottom'?h-total+font*.93:font*.94;
   for(const line of lines){txt.append(el('tspan',{x:xx,y:yy},line));yy+=lineH}g=txt;
 }
 else if(t==='fraction'){
   // Native editable fraction primitive: edit numerator, denominator, bar and typography
   // in the Properties pane. No raster image or network math library is involved.
   const cx=w/2, yBar=h*.52, f=o.fontSize||42;
   const fontAttrs={'font-family':o.fontFamily||'Aptos','font-style':o.fontStyle||'italic',fill:o.color||'#31414A','text-anchor':'middle','dominant-baseline':'middle'};
   const wrapper=el('g',{});
   function mathLine(raw,y,size){
     const t=el('text',{x:cx,y,'font-size':size,...fontAttrs});
     // Small, editable TeX-like markup: Γ_{rad}, χ^{(3)}, n_{g}.
     // This avoids formula PNGs while retaining typographic subscripts.
     const pattern=/([_^])\{([^{}]+)\}/g;let offset=0,m;
     while((m=pattern.exec(raw||''))!==null){
       if(m.index>offset)t.append(el('tspan',{},(raw||'').slice(offset,m.index)));
       t.append(el('tspan',{'font-size':'65%','baseline-shift':m[1]==='_'?'sub':'super'},m[2]));
       offset=pattern.lastIndex;
     }
     if(offset<(raw||'').length)t.append(el('tspan',{},(raw||'').slice(offset)));
     return t;
   }
   wrapper.append(mathLine(o.numerator||'',h*.26,o.numFontSize||f*.78));
   wrapper.append(el('line',{x1:0,y1:yBar,x2:w,y2:yBar,stroke:o.stroke||o.color||'#31414A','stroke-width':o.strokeWidth??1.8}));
   wrapper.append(mathLine(o.denominator||'',h*.78,o.denFontSize||f*.75));
   g=wrapper;
 }
 else if(t==='image'){g=el('image',{href:o.src||'',width:w,height:h,preserveAspectRatio:o.fit==='cover'?'xMidYMid slice':o.fit==='fill'?'none':'xMidYMid meet'});}
 else if(t==='iframe'){
   g=el('rect',{x:0,y:0,width:w,height:h,rx:12,fill:'#e7eff3',stroke:'#6b91a5','stroke-width':2});
   // Live iframe is mounted by the editor/player separately, not re-created on every move.
 }
 else if(t==='shape'){
   const kind=o.shape||'rect';if(kind==='ellipse')g=el('ellipse',{cx:w/2,cy:h/2,rx:w/2,ry:h/2,...A});
   else if(kind==='roundrect')g=el('rect',{width:w,height:h,rx:o.radius||12,ry:o.radius||12,...A});
   else if(kind==='line')g=el('path',{d:`M 0 0 L ${w} ${h}`,fill:'none',stroke:outline,'stroke-width':sw,'stroke-linecap':'round'});
   else if(kind==='arrow')g=el('path',{d:`M 0 ${h*.31} L ${w*.75} ${h*.31} L ${w*.75} 0 L ${w} ${h/2} L ${w*.75} ${h} L ${w*.75} ${h*.69} L 0 ${h*.69} Z`,...A});
   else if(kind==='triangle')g=el('polygon',{points:`${w/2},0 ${w},${h} 0,${h}`,...A});
   else if(kind==='diamond')g=el('polygon',{points:`${w/2},0 ${w},${h/2} ${w/2},${h} 0,${h/2}`,...A});
   else if(kind==='hexagon')g=el('polygon',{points:`${w*.25},0 ${w*.75},0 ${w},${h/2} ${w*.75},${h} ${w*.25},${h} 0,${h/2}`,...A});
   else g=el('rect',{width:w,height:h,...A});
 }
 else if(t==='polygon'||t==='polyline'){g=el('path',{d:pathPolygon(o.points||[],w,h,t==='polygon'),...A,fill:t==='polyline'?'none':fill});}
 else if(t==='bezier'){const pp=(o.points||[[0,.5],[.3,0],[.7,1],[1,.5]]).map(q=>[q[0]*w,q[1]*h]);g=el('path',{d:`M ${pp[0].join(' ')} C ${pp[1].join(' ')} ${pp[2].join(' ')} ${pp[3].join(' ')}`,fill:'none',stroke:outline,'stroke-width':sw,'stroke-linecap':'round'})}
 else if(t==='path'){g=el('path',{d:o.d||'',...A})}
 if(!g)g=el('rect',{width:w,height:h,fill:'none',stroke:'#7d929f','stroke-dasharray':'6 4'});
 return g;
}
function objectNode(o,defs,prefix,options={},depth=0){if(o.hidden|| (options.build!==undefined&&o.appearAt!==undefined&&o.appearAt>options.build))return null;
 const group=el('g',{'data-eid':o.id,'data-type':o.type,'data-depth':depth,opacity:o.opacity??1});
 if(options.play&&options.animate&&options.build>0&&o.appearAt===options.build)group.setAttribute('class','reveal-in');
 if(o.type==='group'){
  const bx=o.baseW||o.w||1,by=o.baseH||o.h||1;const sx=(o.w||bx)/bx,sy=(o.h||by)/by;
  group.setAttribute('transform',`translate(${o.x||0} ${o.y||0}) rotate(${o.rotation||0} ${(o.w||bx)/2} ${(o.h||by)/2}) scale(${sx} ${sy})`);
  for(const kid of (o.children||[])){const n=objectNode(kid,defs,prefix,options,depth+1);if(n)group.append(n)}
  // Transparent hit surface beneath children for selecting group.
  const r=el('rect',{x:0,y:0,width:bx,height:by,fill:'transparent',style:'pointer-events:none'});group.prepend(r);return group;
 }
 const x=o.x||0,y=o.y||0,w=o.w||1,h=o.h||1;group.setAttribute('transform',`translate(${x} ${y}) rotate(${o.rotation||0} ${w/2} ${h/2})`);
 const graphic=shapeGraphic(o,defs,prefix);group.append(graphic);
 if(o.type==='arcText')group.style.pointerEvents='none';
 if(o.type==='iframe'){
  if(options.play){const fo=el('foreignObject',{x:0,y:0,width:w,height:h}); const frame=document.createElement('iframe');frame.style.cssText='width:100%;height:100%;border:0;background:white;display:block';frame.src=/^(javascript|data|vbscript):/i.test(o.src||'')?'about:blank':o.src||'';frame.title=o.label||'HTML experiment';fo.append(frame);group.append(fo)}
  else{group.append(el('text',{x:14,y:h/2,fill:'#58778a','font-size':'18'},`HTML experiment: ${o.src||'...'}`))}
 }
 return group;
}
function render(svg,slide,opts={}){svg.replaceChildren();svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.append(el('rect',{x:0,y:0,width:W,height:H,fill:slide.background||'#fafaf8'}));const defs=el('defs');svg.append(defs);
 if(opts.grid){const lines=el('g');for(let x=0;x<W;x+=25){lines.append(el('line',{x1:x,y1:0,x2:x,y2:H,stroke:'#9eafb7','stroke-width':.5,opacity:.25}))}for(let y=0;y<H;y+=25){lines.append(el('line',{x1:0,y1:y,x2:W,y2:y,stroke:'#9eafb7','stroke-width':.5,opacity:.25}))}svg.append(lines)}
 for(const o of slide.elements||[]){const n=objectNode(o,defs,opts.prefix||'edit',opts);if(n)svg.append(n)}return svg;
}
function findObject(slide,id){function search(list,absX=0,absY=0,sx=1,sy=1,parent=null){for(const obj of list){const rect={x:absX+(obj.x||0)*sx,y:absY+(obj.y||0)*sy,w:(obj.w||1)*sx,h:(obj.h||1)*sy};if(obj.id===id)return{obj,parent,list,rect,sx,sy};if(obj.type==='group'){const w=obj.w||1,h=obj.h||1;const got=search(obj.children||[],rect.x,rect.y,sx*w/(obj.baseW||w),sy*h/(obj.baseH||h),obj);if(got)return got}}return null}return search(slide.elements||[])}
function allObjects(slide){const r=[];function walk(items,depth=0){for(let i=items.length-1;i>=0;i--){const o=items[i];r.push({obj:o,depth});if(o.children?.length)walk(o.children,depth+1)}}walk(slide.elements||[]);return r}
function normalizeProject(data){if(!data||!Array.isArray(data.slides)||!data.slides.length||data.slides.length>250)throw Error('Not a valid PhotonSlides project');for(const s of data.slides){if(!Array.isArray(s.elements))throw Error('Invalid slide elements');s.id||='slide_'+Math.random().toString(36).slice(2);s.background||='#faf9f6';s.buildSteps??=Math.max(1,...s.elements.map(x=>(x.appearAt||0)+1));s.notes??=''}data.version=Math.max(10,Number(data.version)||10);data.name||='Untitled Presentation';return data}
P.el=el;P.render=render;P.shapeGraphic=shapeGraphic;P.sectorD=sectorD;P.arcD=arcD;P.findObject=findObject;P.allObjects=allObjects;P.normalizeProject=normalizeProject;P.pathPolygon=pathPolygon;window.PhotonRenderer=P;
})();
