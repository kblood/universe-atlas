import test from 'node:test';
import assert from 'node:assert/strict';
import {bindPlanetWorkerFailureHandlers} from '../src/planet-worker-errors.ts';

test('planet worker runtime and result-decode errors share the retry path',()=>{
  const worker={onerror:null,onmessageerror:null};let failures=0;
  bindPlanetWorkerFailureHandlers(worker,()=>failures++);

  const runtimeError=new Event('error',{cancelable:true});
  worker.onerror(runtimeError);
  assert.equal(runtimeError.defaultPrevented,true,'runtime worker errors stay handled locally');
  assert.equal(failures,1);

  worker.onmessageerror(new MessageEvent('messageerror'));
  assert.equal(failures,2,'a result decode error invokes the same recovery callback');
});
