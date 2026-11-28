/** No screenshots or allocation-heavy planetary diagnostics during sampling. frames must be a positive safe integer (default 180). */
export async function samplePlanetFrameWindow(page,{frames=180}={}){
 if(!Number.isSafeInteger(frames)||frames<1)throw new RangeError('frames must be a positive safe integer');
 return page.evaluate(({frames})=>new Promise((resolve,reject)=>{
  const FRAME_WINDOW_TIMEOUT_MS=30_000;
  const a=window.__atlas,renderer=a.renderDebug().renderer,gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const state=()=>{const t=a.travel,center=t.bodies.find(b=>b.id===a.state.body.id).positionM;return {date:a.date.offsetNs,bodyRelativeM:t.position.map((v,i)=>v-center[i]),cameraMatrix:[...a.renderDebug().camera.matrixWorld.elements]};},before=state();
  const original=renderer.render,queries=[],ownedQueries=new Set(),intervals=[],longFrames=[],gpu=new Map(),cpu=new Map(),expected=new Map(),received=new Map(),invalid=new Set();
  let frame=-3,previous=null,nested=false,disjoint=0,skippedQueries=0,settled=false,deadline,frameWait,activeQuery=null;
  function settle(succeeded,value){
   if(settled)return;
   settled=true;
   let cleanupFailed=false,cleanupError;
   const cleanup=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
   cleanup(()=>{if(deadline!==undefined)clearTimeout(deadline);});deadline=undefined;
   const pendingFrame=frameWait;frameWait=undefined;
   cleanup(()=>{if(pendingFrame?.id!==undefined)cancelAnimationFrame(pendingFrame.id);});
   cleanup(()=>{if(renderer.render===sampleRender)renderer.render=original;});
   cleanup(()=>{if(activeQuery&&ext&&!gl.isContextLost()&&gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)===activeQuery)gl.endQuery(ext.TIME_ELAPSED_EXT);});
   activeQuery=null;
   for(const q of ownedQueries)cleanup(()=>gl.deleteQuery(q));
   ownedQueries.clear();queries.length=0;
   if(!succeeded)reject(value);else if(cleanupFailed)reject(cleanupError);else resolve(value);
  }
  function schedule(callback){
   if(settled)return;
   const request={id:undefined};frameWait=request;
   try{
    request.id=requestAnimationFrame(timestamp=>{
     if(settled||frameWait!==request)return;
     frameWait=undefined;
     try{callback(timestamp);}catch(error){settle(false,error);}
    });
    // Synchronous callbacks may settle or schedule a successor before returning an ID.
    if(settled||frameWait!==request)cancelAnimationFrame(request.id);
   }catch(error){settle(false,error);}
  }
  function sampleRender(...args){
   if(settled||nested)return original.apply(this,args);
   try{
    const measured=frame>=0&&frame<frames,q=measured&&ext&&queries.length<24&&!gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)?gl.createQuery():null;
    if(measured&&ext&&!q){invalid.add(frame);skippedQueries++;}
    if(q){ownedQueries.add(q);activeQuery=q;expected.set(frame,(expected.get(frame)??0)+1);gl.beginQuery(ext.TIME_ELAPSED_EXT,q);}
    const start=performance.now();nested=true;let renderFailed=false;
    try{return original.apply(this,args);}catch(error){renderFailed=true;throw error;}
    finally{
     nested=false;
     try{
      if(!settled){
       if(measured)cpu.set(frame,(cpu.get(frame)??0)+performance.now()-start);
       if(q){
        if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==q)throw new Error('Planet frame sampler lost GPU timer query ownership');
        gl.endQuery(ext.TIME_ELAPSED_EXT);activeQuery=null;queries.push({q,frame});
       }
      }
     }catch(error){if(!renderFailed)throw error;}
    }
   }catch(error){settle(false,error);throw error;}
  }
  const collect=()=>{if(!ext)return;for(let i=queries.length-1;i>=0;i--){const item=queries[i];if(gl.getQueryParameter(item.q,gl.QUERY_RESULT_AVAILABLE)){
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){disjoint++;invalid.add(item.frame);}else{
      const elapsedNs=/** @type {unknown} */(gl.getQueryParameter(item.q,gl.QUERY_RESULT));
      if(typeof elapsedNs==='number'&&Number.isFinite(elapsedNs)&&elapsedNs>=0){gpu.set(item.frame,(gpu.get(item.frame)??0)+elapsedNs/1e6);received.set(item.frame,(received.get(item.frame)??0)+1);}
      else invalid.add(item.frame);
    }gl.deleteQuery(item.q);ownedQueries.delete(item.q);queries.splice(i,1);}}};
  const stats=values=>{values.sort((a,b)=>a-b);return {samples:values.length,p50:values[Math.floor(values.length*.5)]??null,p95:values[Math.floor(values.length*.95)]??null,max:values.at(-1)??null};};
  function drain(drains=0){collect();if(queries.length&&drains<30){schedule(()=>drain(drains+1));return;}
   for(const {frame} of queries)invalid.add(frame);
   settle(true,{scope:'uncaptured desktop rAF intervals; GPU queries start/end synchronously around each outer renderer.render call and sum every measured render pass perframe; no interframe idle time inside queries',
    frameIntervalsMs:stats(intervals),renderCpuMs:stats([...cpu.values()]),gpuMs:stats([...gpu].filter(([f])=>!invalid.has(f)&&received.get(f)===expected.get(f)).map(([,ms])=>ms)),
    disjoint,skippedQueries,invalidGpuFrames:invalid.size,longFrames,gpuTimerAvailable:!!ext,before,after:state()});}
  function tick(now){collect();if(frame<0){frame++;previous=null;schedule(tick);return;}
   if(previous!==null){const delta=now-previous;intervals.push(delta);if(delta>250)longFrames.push({intervalMs:delta,backlog:a.perfSample().backlog});}previous=now;
   if(++frame>=frames){if(renderer.render===sampleRender)renderer.render=original;drain();return;}schedule(tick);
  }
  try{
   deadline=setTimeout(()=>settle(false,new Error(`Planet frame window timed out after ${FRAME_WINDOW_TIMEOUT_MS} ms during sampling or query drain`)),FRAME_WINDOW_TIMEOUT_MS);
   if(settled){clearTimeout(deadline);deadline=undefined;return;}
   renderer.render=sampleRender;schedule(tick);
  }catch(error){settle(false,error);}
 }),{frames});
}

/** Separate window: the app profiler owns GPU queries and full callback CPU. frames must be a positive safe integer (default 180). */
export async function samplePlanetCpuWindow(page,{frames=180}={}){
 if(!Number.isSafeInteger(frames)||frames<1)throw new RangeError('frames must be a positive safe integer');
 return page.evaluate(({frames})=>new Promise((resolve,reject)=>{
  const CPU_WINDOW_TIMEOUT_MS=30_000;
  const a=window.__atlas,renderer=a.renderDebug().renderer,autoReset=renderer.info.autoReset,initialProfile=a.renderProfile,wasEnabled=initialProfile.enabled,history=initialProfile.historyLimit;
  const state=()=>{const t=a.travel,center=t.bodies.find(b=>b.id===a.state.body.id).positionM;return {date:a.date.offsetNs,bodyRelativeM:t.position.map((v,i)=>v-center[i]),cameraMatrix:[...a.renderDebug().camera.matrixWorld.elements]};},before=state();
  let drain=3,count=0,settled=false,restorationRequired=false,deadline,frameWait;
  function settle(succeeded,value){
   if(settled)return;
   settled=true;
   let cleanupFailed=false,cleanupError;
   const cleanup=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
   cleanup(()=>{if(deadline!==undefined)clearTimeout(deadline);});deadline=undefined;
   const pendingFrame=frameWait;frameWait=undefined;
   cleanup(()=>{if(pendingFrame?.id!==undefined)cancelAnimationFrame(pendingFrame.id);});
   if(restorationRequired){
    cleanup(()=>a.setProfiling(wasEnabled));
    cleanup(()=>a.setProfileHistory(history));
    cleanup(()=>{renderer.info.autoReset=autoReset;});
    if(!wasEnabled)cleanup(()=>renderer.info.reset());
   }
   if(!succeeded)reject(value);else if(cleanupFailed)reject(cleanupError);else resolve(value);
  }
  function schedule(callback){
   if(settled)return;
   const request={id:undefined};frameWait=request;
   try{
    request.id=requestAnimationFrame(()=>{
     if(settled||frameWait!==request)return;
     frameWait=undefined;
     try{callback();}catch(error){settle(false,error);}
    });
    // Retire handles returned after synchronous completion or successor scheduling.
    if(settled||frameWait!==request)cancelAnimationFrame(request.id);
   }catch(error){settle(false,error);}
  }
  function tick(){if(drain-->0){schedule(tick);return;}if(++count<frames){schedule(tick);return;}
   const profile=a.renderProfile;const result={scope:'separate uncaptured window with native app profiler; cpu/frameWorkMs spans actual whole animation callback, GPU uses native non-overlapping pass queries',profile,before,after:state()};
   settle(true,result);
  }
  try{
   deadline=setTimeout(()=>settle(false,new Error(`Planet CPU profile window timed out after ${CPU_WINDOW_TIMEOUT_MS} ms`)),CPU_WINDOW_TIMEOUT_MS);
   if(settled){clearTimeout(deadline);deadline=undefined;return;}
   restorationRequired=true;
   a.setProfiling(true);a.resetProfile();a.setProfileHistory(frames);
   schedule(tick);
  }catch(error){settle(false,error);}
 }),{frames});
}
