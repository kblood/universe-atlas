import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const browser=await chromium.launch({headless:true,args:browserArgs});
const errors=[];
let page;
try{
  page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.addInitScript(()=>{
    const NativeWorker=window.Worker;
    window.__planetWorkerDecodeFault={created:0,injected:0,terminated:0,handlerAssigned:false,handlerCalled:false};
    window.Worker=class extends NativeWorker{
      constructor(url,options){
        super(url,options);
        this.isPlanetWorker=String(url).includes('planet-worker');
        if(this.isPlanetWorker)window.__planetWorkerDecodeFault.created++;
      }
      postMessage(...args){
        super.postMessage(...args);
        const state=window.__planetWorkerDecodeFault;
        if(this.isPlanetWorker&&state.injected===0){
          state.injected++;
          state.handlerAssigned=typeof this.onmessageerror==='function';
          if(this.onmessageerror){
            state.handlerCalled=true;
            this.onmessageerror(new MessageEvent('messageerror'));
          }
        }
      }
      terminate(){
        if(this.isPlanetWorker)window.__planetWorkerDecodeFault.terminated++;
        super.terminate();
      }
    };
  });
  const query=new URLSearchParams({seed:'LETHRA-001',g:'G001',system:'G001/C2128,0,1/0',body:'G001/C2128,0,1/0/planet/1'});
  await page.goto(base+'?'+query);
  try{await page.waitForFunction(()=>window.__planetWorkerDecodeFault?.injected===1,undefined,{timeout:90000});}
  catch(error){
    const debug=await page.evaluate(()=>({fault:window.__planetWorkerDecodeFault,ready:window.__atlas?.ready,tiles:window.__atlas?.terrain?.tiles&&{
      failuresTotal:window.__atlas.terrain.tiles.failuresTotal,ready:window.__atlas.terrain.tiles.ready,pending:window.__atlas.terrain.tiles.pending,resident:window.__atlas.terrain.tiles.resident,
    }})).catch(()=>null);
    console.error(JSON.stringify({workerMessageerrorDebug:debug,errors}));
    throw error;
  }
  const result=await page.evaluate(()=>({fault:window.__planetWorkerDecodeFault,failuresTotal:window.__atlas.terrain.tiles.failuresTotal}));
  console.log(JSON.stringify({workerMessageerrorResult:result}));
  assert.equal(result.fault.injected,1);
  assert.ok(result.fault.handlerAssigned,'the renderer assigned its messageerror recovery callback');
  assert.ok(result.fault.handlerCalled,'the worker messageerror callback received a decode failure');
  assert.ok(result.fault.created>=2,'the failed worker was replaced');
  assert.ok(result.fault.terminated>=1,'the undecodable worker was terminated');
  assert.ok(result.failuresTotal>=1,'the pending tile entered the normal retry path');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,...result}));
}finally{
  await page?.close().catch(()=>{});
  await browser.close();
}
