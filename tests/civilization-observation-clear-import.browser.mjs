import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/';
const digest='0'.repeat(64),annualOutcome={status:'not-modelled',reason:'This fixture supplies no annual outcome model.'};
function artifact(body,domainId){
  const lineageId=`lin:${body}`,populations=['9007199254740993','9007199254741001','0'];
  const arcs=populations.map((population,index)=>({id:`arc:${body}:${lineageId}:${index}`,lineageId,population,era:index===2?null:2}));
  const populationSum=populations.reduce((sum,value)=>sum+BigInt(value),0n).toString();
  return {schemaVersion:'civ-lab-annual-body-observations-1',scope:'authored-scenario',body,
    provenance:{domainId,seed:`${domainId}-seed`,modelVersion:'fixture-model-1',inputBundleDigest:digest,manifestDigest:digest,recipeDigest:digest,resultDigest:digest,eventsDigest:digest,
      validation:'source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed'},
    interval:{fromYear:0,compiledUntilYear:10,configuredUntilYear:10},
    observationScope:'stepped-civilisation-arcs-in-supplied-inspections',eventScope:'domain-wide-compiled-events-through-last-requested-year',events:[],
    observations:[{year:0,sourceTick:'0',annualOutcome,eventIds:[],status:'observed',population:populationSum,era:2,arcs}]};
}
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({acceptDownloads:true}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}civilization-observation-lab.html`,{waitUntil:'networkidle'});
  const appliedArtifact=artifact('stub:s01:b0','clear-import-applied');
  await page.locator('#observation-file').setInputFiles({name:'applied.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(appliedArtifact))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Loaded applied.json'));
  const levelSummaryButton=page.locator('#download-level-summary');
  assert.equal(await levelSummaryButton.isEnabled(),true,'an observed supplied year enables its local level summary');
  const [summaryDownload]=await Promise.all([page.waitForEvent('download'),levelSummaryButton.click()]);
  try{
    assert.equal(summaryDownload.suggestedFilename(),'civilization-level-summary-0.json');
    const summaryPath=await summaryDownload.path();
    assert.ok(summaryPath,'the summary export creates a readable download');
    const summary=JSON.parse(await readFile(summaryPath,'utf8'));
    assert.deepEqual(summary,{
      format:'civ-observation-level-summary-review',version:1,status:'derived-local-review-unverified',
      providerReady:false,coverageVerified:false,provenanceVerified:false,labValidation:'not-performed',
      interpretation:'Derived local summary of supplied arc records only; no complete body population, transition date or timeline event is inferred. Not an observation import or provider event.',
      populationEncoding:'base-10-integer-string',
      declaredSource:{filename:'applied.json',schemaVersion:appliedArtifact.schemaVersion,scope:appliedArtifact.scope,body:appliedArtifact.body,
        provenance:appliedArtifact.provenance,interval:appliedArtifact.interval,observationScope:appliedArtifact.observationScope,eventScope:appliedArtifact.eventScope},
      selectedYear:0,totalSuppliedArcRecords:3,distinctLineageIdCount:1,
      groups:[{era:2,recordCount:2,populationSum:'18014398509481994'},{era:null,recordCount:1,populationSum:'0'}],
    },'downloaded JSON preserves exact decimal sums, declared source provenance and explicit unverified/limited-scope flags');
    assert.match(summary.interpretation,/no complete body population, transition date or timeline event is inferred/);
  }finally{await summaryDownload.delete();}
  const appliedSummaryStatus=await page.locator('#level-summary-download-status').textContent();
  assert.match(appliedSummaryStatus,/download requested for year 0/);

  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='read-failure-replacement.json')throw new Error('controlled file read failure');
      return original.call(this);
    };
    window.__restoreObservationArrayBuffer=()=>{Blob.prototype.arrayBuffer=original;};
  });
  await page.locator('#observation-file').setInputFiles({name:'read-failure-replacement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s06:b0','clear-import-read-failure')))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Could not import read-failure-replacement.json'));
  await page.evaluate(()=>window.__restoreObservationArrayBuffer());
  await page.waitForFunction(()=>document.querySelector('#observation-file').value==='');
  assert.match(await page.locator('#import-status').textContent(),/controlled file read failure.*Still displaying applied\.json/,
    'a browser file-read rejection reports failure while retaining the applied observation');
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: applied.json');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s01:b0','a failed replacement cannot change the applied body');
  assert.equal(await levelSummaryButton.isEnabled(),true,'the retained observed year remains available for summary export');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),appliedSummaryStatus,
    'a read failure preserves the previous local export feedback');

  await page.locator('#observation-file').setInputFiles({name:'rejected-replacement.json',mimeType:'application/json',buffer:Buffer.from('{ invalid json')});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Could not import rejected-replacement.json'));
  assert.match(await page.locator('#import-status').textContent(),/Still displaying applied\.json/,
    'a rejected replacement retains the currently applied observation');
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: applied.json');
  assert.equal(await levelSummaryButton.isEnabled(),true,
    'a rejected replacement leaves the retained observed year eligible for summary export');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),appliedSummaryStatus,
    'a rejected replacement does not misattribute or erase the prior local download result');
  assert.match(await page.locator('#arc-level-summary').textContent(),/supplied population sum: 18014398509481994/,
    'the retained level summary still describes the applied source after rejection');

  const duplicateSource=JSON.stringify(artifact('stub:s07:b0','duplicate-key-replacement'));
  const duplicateText=duplicateSource.replace('"body":"stub:s07:b0"','"body":"ambiguous:planet","bo\\u0064y":"stub:s07:b0"');
  assert.notEqual(duplicateText,duplicateSource,'the fixture inserts a duplicate decoded body key');
  await page.locator('#observation-file').setInputFiles({name:'duplicate-key-replacement.json',mimeType:'application/json',buffer:Buffer.from(duplicateText)});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('duplicate JSON object key'));
  await page.waitForFunction(()=>document.querySelector('#observation-file').value==='');
  assert.match(await page.locator('#import-status').textContent(),/Still displaying applied\.json/,
    'an escaped duplicate identity key rejects the replacement without hiding the applied artifact');
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: applied.json');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s01:b0','duplicate-key JSON cannot replace the active body identity');
  assert.equal(await levelSummaryButton.isEnabled(),true,'the prior observed year stays available after duplicate-key rejection');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),appliedSummaryStatus,
    'duplicate-key rejection preserves feedback for the previous source');

  await page.locator('#observation-file').setInputFiles({name:'malformed-utf8-replacement.json',mimeType:'application/json',buffer:Buffer.from([0x7b,0x22,0x62,0x6f,0xff,0x22,0x3a,0x31,0x7d])});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Could not import malformed-utf8-replacement.json'));
  await page.waitForFunction(()=>document.querySelector('#observation-file').value==='');
  assert.match(await page.locator('#import-status').textContent(),/Still displaying applied\.json/,
    'fatal UTF-8 decoding rejects a damaged replacement while retaining the applied artifact');
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: applied.json');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s01:b0','malformed UTF-8 cannot change the active body identity');
  assert.equal(await levelSummaryButton.isEnabled(),true,'the prior observed year stays available after UTF-8 rejection');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),appliedSummaryStatus,
    'UTF-8 rejection preserves feedback for the previous source');

  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='oversized-read-replacement.json')return {byteLength:16*1024*1024+1};
      return original.call(this);
    };
    window.__restoreOversizedObservationRead=()=>{Blob.prototype.arrayBuffer=original;};
  });
  await page.locator('#observation-file').setInputFiles({name:'oversized-read-replacement.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Could not import oversized-read-replacement.json'));
  await page.evaluate(()=>window.__restoreOversizedObservationRead());
  await page.waitForFunction(()=>document.querySelector('#observation-file').value==='');
  assert.match(await page.locator('#import-status').textContent(),/File exceeds the import byte limit.*Still displaying applied\.json/,
    'the actual decoded-byte guard reports oversized content while retaining the applied observation');
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: applied.json');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s01:b0','oversized bytes cannot replace the active body');
  assert.equal(await levelSummaryButton.isEnabled(),true,'the retained observed year remains available after the byte-limit rejection');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),appliedSummaryStatus,
    'oversized bytes preserve the previous local export feedback');

  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    window.__releasePendingObservationImport=()=>{Blob.prototype.arrayBuffer=original;release();};
    window.__pendingObservationReadFinished=false;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='pending-replacement.json'){
        await gate;
        const bytes=await original.call(this);
        window.__pendingObservationReadFinished=true;
        return bytes;
      }
      return original.call(this);
    };
  });
  await page.locator('#observation-file').setInputFiles({name:'pending-replacement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s02:b0','clear-import-pending')))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Reading pending-replacement.json'));
  await page.locator('#clear-review').click();
  assert.equal(await page.locator('#review').isHidden(),true,'clear immediately removes the applied timeline review');
  assert.equal(await page.locator('#loaded-file').textContent(),'','clear removes the prior source label');
  assert.equal(await levelSummaryButton.isDisabled(),true,'clear disables export when no observation is applied');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),'','clear retires stale export feedback');
  const clearedStatus=await page.locator('#import-status').textContent();
  assert.match(clearedStatus,/Review cleared.*pending import result was cancelled/i);
  await page.evaluate(()=>window.__releasePendingObservationImport());
  await page.waitForFunction(()=>window.__pendingObservationReadFinished===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#review').isHidden(),true,'the late file read cannot repopulate the cleared timeline');
  assert.equal(await page.locator('#loaded-file').textContent(),'','the stale replacement cannot restore its source label');
  assert.equal(await page.locator('#import-status').textContent(),clearedStatus,'the stale completion cannot overwrite clear feedback');
  assert.equal(await page.locator('#observation-file').inputValue(),'','clear retires the visible file selection');

  await page.locator('#observation-file').setInputFiles({name:'retry.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s03:b0','clear-import-retry')))});
  await page.waitForFunction(()=>!document.querySelector('#review').hidden&&document.querySelector('#import-status').textContent.includes('Loaded retry.json'));
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: retry.json','a fresh import remains available after clearing an in-flight one');
  assert.equal(await levelSummaryButton.isEnabled(),true,'the fresh observed import enables level summary export again');
  assert.equal(await page.locator('#level-summary-download-status').textContent(),'','a new source begins with clean export feedback');
  const reimportedHistoryChoice=await page.locator('#history-arc').inputValue();
  assert.match(reimportedHistoryChoice,/^arc:arc:stub:s03:b0:/,
    'the selected timeline history key belongs to the reimported body, not the cleared artifact');
  assert.doesNotMatch(reimportedHistoryChoice,/stub:s01:b0/);
  assert.equal(await page.locator('#history-rows tr').count(),1,
    'the reimported supplied timeline is immediately active after the clear/retry transition');

  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    window.__releaseSupersededObservationImport=()=>{Blob.prototype.arrayBuffer=original;release();};
    window.__supersededObservationReadFinished=false;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='superseded-replacement.json'){
        await gate;
        const bytes=await original.call(this);
        window.__supersededObservationReadFinished=true;
        return bytes;
      }
      return original.call(this);
    };
  });
  await page.locator('#observation-file').setInputFiles({name:'superseded-replacement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s04:b0','superseded-import')))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Reading superseded-replacement.json'));
  await page.locator('#observation-file').setInputFiles({name:'latest-replacement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s05:b0','latest-import')))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Loaded latest-replacement.json'));
  const latestStatus=await page.locator('#import-status').textContent();
  assert.equal(await page.locator('#body-id').textContent(),'stub:s05:b0','the newest completed replacement becomes the active artifact');
  await page.evaluate(()=>window.__releaseSupersededObservationImport());
  await page.waitForFunction(()=>window.__supersededObservationReadFinished===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: latest-replacement.json','the late earlier file read cannot replace the newest artifact');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s05:b0','the stale decode cannot restore the older body binding');
  assert.equal(await page.locator('#import-status').textContent(),latestStatus,'the stale completion cannot overwrite the latest import status');

  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    window.__releasePagehideObservationImport=()=>{Blob.prototype.arrayBuffer=original;release();};
    window.__pagehideObservationReadFinished=false;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='pagehide-replacement.json'){
        await gate;
        const bytes=await original.call(this);
        window.__pagehideObservationReadFinished=true;
        return bytes;
      }
      return original.call(this);
    };
  });
  await page.locator('#observation-file').setInputFiles({name:'pagehide-replacement.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact('stub:s06:b0','pagehide-import')))});
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Reading pagehide-replacement.json'));
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: latest-replacement.json',
    'returning after pagehide keeps the currently applied artifact');
  assert.equal(await page.locator('#import-status').textContent(),'Displaying latest-replacement.json. Select a file to replace it.',
    'pageshow restores the retained artifact status after retiring its pending replacement');
  await page.evaluate(()=>window.__releasePagehideObservationImport());
  await page.waitForFunction(()=>window.__pagehideObservationReadFinished===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: latest-replacement.json',
    'a file read that settles after pageshow cannot replace the retained artifact');
  assert.equal(await page.locator('#body-id').textContent(),'stub:s05:b0',
    'the pagehide-stale import cannot change the active body identity');
  assert.equal(await page.locator('#import-status').textContent(),'Displaying latest-replacement.json. Select a file to replace it.');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,appliedReviewCleared:true,readFailureRetainedAppliedReview:true,oversizedReadRetainedAppliedReview:true,lateImportIgnored:true,clearFeedbackRetained:true,
    historySelectionUsesReimportedBody:true,
    freshImportSucceeded:true,latestReplacementWins:true,lateSupersededImportIgnored:true,pagehideInvalidatesPendingImport:true}));
}finally{await browser.close();}
