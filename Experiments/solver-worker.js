'use strict';
// All numerical work runs in this worker; no backend or remote solver calls.
const runtime='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const modules=['transport_v2','soi_tm','quantum_v2','green_quantum','crc_geometry','dispatch'];
let ready, queue=Promise.resolve(), cancelled=new Set();
function init(){return ready ||= (async()=>{
 importScripts(runtime+'pyodide.js');
 const py=await loadPyodide({indexURL:runtime});
 await py.loadPackage(['numpy','scipy','pillow']);
 py.FS.mkdir('/photon_solvers');
 await Promise.all(modules.map(async name=>{
  const r=await fetch(new URL('solver/'+name+'.py',self.location.href));
  if(!r.ok)throw Error('Missing solver module '+name+' ('+r.status+')');
  py.FS.writeFile('/photon_solvers/'+name+'.py',await r.text());
 }));
 py.runPython("import sys\nsys.path.insert(0, '/photon_solvers')\nfrom dispatch import solve_json");
 self.postMessage({type:'ready'});return py;
})().catch(e=>{self.postMessage({type:'init-error',error:String(e)});throw e;});}
self.onmessage=({data:m})=>{
 if(m.type==='cancel'){cancelled.add(m.id);return;}
 if(m.type==='warmup'){init().catch(()=>{});return;}
 if(m.type!=='solve')return;
 queue=queue.then(async()=>{
  if(cancelled.delete(m.id))return;
  try{
   const py=await init();if(cancelled.delete(m.id))return;
   const fn=py.globals.get('solve_json');let raw;
   try{raw=fn(JSON.stringify(m.settings));}finally{fn.destroy();}
   self.postMessage({id:m.id,result:JSON.parse(raw)});
  }catch(e){self.postMessage({id:m.id,error:String(e)});}
 });
};
