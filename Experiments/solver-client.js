'use strict';
(()=>{
 const scriptURL=document.currentScript.src;
 // A single worker survives navigation between the experiment iframes.
 let owner=window;try{if(parent!==window&&parent.location.origin===location.origin)owner=parent;}catch{}
 if(!owner.__photonSolverBackend){
  let worker=null, seq=0, pending=new Map(), ready=false;
  const rejectAll=e=>{for(const p of pending.values()){p.cleanup();p.reject(e);}pending.clear();};
  function failed(e){rejectAll(e);worker?.terminate();worker=null;ready=false;}
  function ensure(){if(worker)return worker;
   worker=new Worker(new URL('solver-worker.js',scriptURL));
   worker.onmessage=({data:m})=>{
    if(m.type==='ready'){ready=true;return;}
    if(m.type==='init-error'){failed(Error(m.error));return;}
    const p=pending.get(m.id);if(!p)return;pending.delete(m.id);p.cleanup();
    if(m.error)p.reject(Error(m.error));else if(!m.result?.ok)p.reject(Error(m.result?.error||'Solver error'));else p.resolve(m.result);
   };
   worker.onerror=e=>failed(Error(e.message||'WebAssembly worker failed'));
   return worker;
  }
  owner.__photonSolverBackend={warmup(){ensure().postMessage({type:'warmup'});},get ready(){return ready;},solve(settings,signal){
   return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException('Aborted','AbortError'));return;}
    const w=ensure(), id=++seq;
    const abort=()=>{pending.delete(id);cleanup();w.postMessage({type:'cancel',id});reject(new DOMException('Aborted','AbortError'));};
    const cleanup=()=>signal?.removeEventListener('abort',abort);
    pending.set(id,{resolve,reject,cleanup});signal?.addEventListener('abort',abort,{once:true});
    w.postMessage({type:'solve',id,settings});
   });
  }};
 }
 const backend=owner.__photonSolverBackend, local=new Set();
 addEventListener('pagehide',()=>{for(const c of local)c.abort();local.clear();});
 window.PhotonSolver={get ready(){return backend.ready;},warmup(){backend.warmup();},async solve(settings,signal){
  const c=new AbortController(), abort=()=>c.abort();local.add(c);
  if(signal?.aborted)c.abort();else signal?.addEventListener('abort',abort,{once:true});
  try{return await backend.solve(settings,c.signal);}finally{local.delete(c);signal?.removeEventListener('abort',abort);}
 }};
})();
