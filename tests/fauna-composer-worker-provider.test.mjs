import test from 'node:test';
import assert from 'node:assert/strict';
import {createFaunaComposerWorkerProvider} from '../src/fauna-composer-worker-provider.ts';

class FakeWorker {
  onmessage=null;
  onerror=null;
  onmessageerror=null;
  sent=null;
  terminateCount=0;
  postMessage(message){this.sent=message;}
  terminate(){this.terminateCount++;}
}

const job=key=>({key,definition:{}});

test('an already-aborted Composer build never constructs its worker',async()=>{
  let factories=0;
  const provider=createFaunaComposerWorkerProvider(()=>{factories++;return new FakeWorker();});
  const controller=new AbortController();
  controller.abort();

  await assert.rejects(provider.build(job('before-start'),controller.signal),/Composer worker cancelled/);
  assert.equal(factories,0,'a cancelled request does not allocate worker resources');
  provider.dispose();
});

test('aborting an active Composer build terminates its worker, ignores late messages and permits retry',async()=>{
  const workers=[],progress=[];
  const provider=createFaunaComposerWorkerProvider(()=>{
    const worker=new FakeWorker();workers.push(worker);return worker;
  },1000,{onProgress:event=>progress.push(event)});
  const firstController=new AbortController();
  const firstBuild=provider.build(job('cancelled-source'),firstController.signal);
  const first=workers[0];
  assert.deepEqual(first.sent,{job:job('cancelled-source')},'the worker received the request before cancellation');
  const lateMessage=first.onmessage;
  assert.equal(typeof lateMessage,'function');

  firstController.abort();
  await assert.rejects(firstBuild,/Composer worker cancelled/);
  assert.equal(first.terminateCount,1,'cancellation releases the active worker');
  assert.equal(first.onmessage,null,'the terminated worker no longer retains its event callback');
  lateMessage({data:{type:'progress',key:'cancelled-source',phase:'source',elapsedMs:1}});
  assert.equal(progress.some(event=>event.phase==='source'),false,'a late callback cannot revive cancelled progress');
  assert.equal(progress.filter(event=>event.phase==='cancelled').length,1);

  const retryController=new AbortController();
  const retryBuild=provider.build(job('retry-source'),retryController.signal);
  assert.equal(workers.length,2,'the provider can create a fresh worker after cancellation');
  assert.deepEqual(workers[1].sent,{job:job('retry-source')});
  retryController.abort();
  await assert.rejects(retryBuild,/Composer worker cancelled/);
  assert.equal(workers[1].terminateCount,1);
  provider.dispose();
});
