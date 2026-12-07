import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(), prefix='/CRC1459/', mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.py':'text/plain; charset=utf-8','.png':'image/png','.json':'application/json'};
const server=createServer(async(req,res)=>{try{
 const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(!p.startsWith(prefix))throw Error('wrong path');const f=resolve(root,p.slice(prefix.length)||'index.html');if(!f.startsWith(root+sep))throw Error('outside site');
 const data=await readFile(f);res.writeHead(200,{'Content-Type':mime[extname(f)]||'application/octet-stream'});res.end(data);
}catch{res.writeHead(404);res.end('Not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}${prefix}`;
const fixtures=JSON.parse(await readFile('.github/validation/fixtures.json','utf8')), results=[];
await mkdir('browser-validation',{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[], badRequests=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))badRequests.push(r.url());});
 await page.goto(url);await page.waitForFunction(()=>window.PhotonSolver && document.querySelector('#count').textContent.includes('/ 18'));
 for(const f of fixtures){
  const result=await page.evaluate(async f=>{
   const start=performance.now(), controller=new AbortController(), timer=setTimeout(()=>controller.abort(),300000);
   try{
    const d=await window.PhotonSolver.solve(f.settings,controller.signal);const issues=[];
    if(d.nx!==f.nx||d.ny!==f.ny)issues.push('grid dimensions');if(d.valid!==f.valid||!d.valid)issues.push('solver audit');
    const close=(a,b)=>typeof b==='number'?typeof a==='number'&&Number.isFinite(a)&&Math.abs(a-b)<=1e-5+2e-5*Math.abs(b):a===b;
    for(const [k,v] of Object.entries(f.metrics))if(!close(d.metrics[k],v))issues.push(`metric ${k}: ${d.metrics[k]} vs ${v}`);
    for(const x of f.fieldSamples){
     // A Hermitian eigenvector has arbitrary global phase; compare its gauge-invariant intensity/flow instead.
     if(f.settings.experiment==='superradiance'&&x.key==='field')continue;
     const bytes=Uint8Array.from(atob(d[x.key]),c=>c.charCodeAt(0)), view=new DataView(bytes.buffer);
     if(bytes.length!==x.count*4){issues.push(x.key+' size');continue;}
     const actual=x.indices.map(i=>view.getFloat32(i*4,true));
     const matches=sign=>actual.every((v,i)=>close(sign*v,x.values[i]));
     // A modal eigenvector may have a global sign difference across LAPACK builds.
     if(!matches(1)&&!(f.settings.geometry==='soi'&&x.key==='field'&&matches(-1)))issues.push(x.key+' samples');
    }
    return {name:f.name,seconds:(performance.now()-start)/1000,metrics:d.metrics,issues};
   }finally{clearTimeout(timer);}
  },f);
  results.push(result);console.log(JSON.stringify(result));assert.equal(result.issues.length,0,f.name+': '+result.issues.join('; '));
 }
 // Verify slide count and navigation. The same browser worker is reused across iframes.
 for(let i=0;i<100;i++){const c=await page.locator('#count').innerText();if(c.startsWith('18 / 18'))break;await page.locator('#next').click();}
 assert.match(await page.locator('#count').innerText(),/^18 \/ 18/);
 // The three already-JS experiments must load and respond to their main controls.
 for(const [file,control] of [['tco_lif.html','#launch'],['tco_feedforward.html','#random'],['enz_intelligent_cells_concept.html','#exciteAll']]){
  await page.goto(url+'Experiments/'+file);await page.locator(control).click();await page.waitForTimeout(600);assert.ok(await page.locator('canvas').count());await page.screenshot({path:`browser-validation/${file}.png`});
 }
 // Exercise the interactive Maxwell and quantum controls on their actual pages.
 await page.goto(url+'Experiments/enz_supercoupling_2d.html?mode=transport');
 const wait=()=>page.waitForFunction(()=>data!==null&&data.valid,{},{timeout:300000});
 const change=async (selector,expected)=>{const prev=await page.evaluate(()=>revision);await page.locator(selector).click();await page.waitForFunction(({prev,expected})=>data?.valid&&revision>prev&&Math.abs(state.eps-expected)<1e-8,{prev,expected},{timeout:300000});};
 await wait();await change('#transportTune',.005);await page.screenshot({path:'browser-validation/transport.png'});
 await change('#transportOff',1);
 await page.locator('#bottomLeftViews [data-view="Flow"]').click();assert.equal(await page.evaluate(()=>view),'Flow');
 await page.goto(url+'Experiments/enz_supercoupling_2d.html?mode=enz');await wait();await change('[data-enz-mode="tune"]',0);await change('[data-enz-mode="detune"]',.7);await page.screenshot({path:'browser-validation/enz.png'});
 await page.locator('[data-enz-mode="modulate"]').click();await page.waitForFunction(()=>document.querySelector('#plotTitle').textContent==='Periodic modulation'&&document.querySelector('#enzProgress').textContent===''&&data?.valid,{},{timeout:900000});
 for(const [id,value] of [['enzPeriod','2.5'],['enzAmp','0.5']])await page.locator('#'+id).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
 const t1=await page.locator('#enzEpsVal').evaluate(el=>el.value);await page.waitForTimeout(430);const t2=await page.locator('#enzEpsVal').evaluate(el=>el.value);assert.notEqual(t1,t2,'modulation must change epsilon');
 await page.screenshot({path:'browser-validation/modulation.png'});
 await page.goto(url+'Experiments/enz_supercoupling_2d.html?mode=quantum');await wait();await change('#dickeOff',2);await change('#dickePreset',.05);await page.locator('#excite').click();await page.waitForTimeout(500);await page.screenshot({path:'browser-validation/quantum.png'});
 assert.deepEqual(badRequests,[],'no backend requests permitted');assert.deepEqual(errors,[],'browser errors');
}finally{await writeFile('browser-validation/results.json',JSON.stringify(results,null,2));await browser.close();server.close();}
