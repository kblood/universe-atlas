import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {withGpuLock} from './helpers/gpu-lock.mjs';

const base=new URL(process.env.ATLAS_URL??'http://127.0.0.1:5186/creature-lab.html?mode=composer');
base.searchParams.set('mode','composer');
await withGpuLock({owner:'creature-lab-seed-draft-and-build-retry',timeoutMs:60000,staleMs:Infinity},async()=>{
  const browser=await chromium.launch({headless:true,args:browserArgs});
  try{
    const duplicateSeedPage=await browser.newPage({viewport:{width:1280,height:900}}),duplicateSeedErrors=[];
    duplicateSeedPage.on('pageerror',error=>duplicateSeedErrors.push(error.message));
    const duplicateSeedUrl=new URL(base.href);
    duplicateSeedUrl.searchParams.set('mode','skin');
    duplicateSeedUrl.searchParams.delete('seed');
    duplicateSeedUrl.searchParams.append('seed','PRIMARY-SPECIMEN');
    duplicateSeedUrl.searchParams.append('seed','SECONDARY-SPECIMEN');
    await duplicateSeedPage.goto(duplicateSeedUrl.href,{waitUntil:'networkidle'});
    await duplicateSeedPage.waitForFunction(()=>window.__creatureLab?.ready,undefined,{timeout:60000});
    assert.equal(await duplicateSeedPage.evaluate(()=>window.__creatureLab.world.seed),'PRIMARY-SPECIMEN');
    assert.match(await duplicateSeedPage.locator('#input-notices').textContent(),
      /Seed identity: repeated seed parameter; using the first supplied value/);
    await duplicateSeedPage.evaluate(()=>{
      window.__creatureLabCopiedLinks=[];
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async url=>window.__creatureLabCopiedLinks.push(url)}});
    });
    await duplicateSeedPage.locator('#seed').fill('UNAPPLIED-BIOSPHERE-SEED');
    assert.match(await duplicateSeedPage.locator('#seed-draft-notice').textContent(),/Share links and JSON export still use PRIMARY-SPECIMEN/);
    const appliedSpecimen=await duplicateSeedPage.evaluate(()=>window.__creatureLab.specimenState);
    await duplicateSeedPage.locator('#share-specimen').click();
    await duplicateSeedPage.waitForFunction(()=>document.querySelector('#share-status')?.textContent==='Specimen link copied.');
    const pendingDraftLink=new URL(await duplicateSeedPage.evaluate(()=>window.__creatureLabCopiedLinks.at(-1)));
    assert.equal(pendingDraftLink.searchParams.get('seed'),'PRIMARY-SPECIMEN',
      'a non-Composer seed draft is excluded from the shared Biosphere specimen identity');
    assert.equal(pendingDraftLink.searchParams.get('profile'),appliedSpecimen.profile);
    assert.equal(pendingDraftLink.searchParams.get('species'),appliedSpecimen.species);
    assert.equal(pendingDraftLink.searchParams.get('date'),String(appliedSpecimen.date));
    assert.ok(pendingDraftLink.searchParams.get('biosphereVersion'),
      'the shared dated specimen identifies its Biosphere generator version');
    assert.equal(await duplicateSeedPage.locator('#seed-draft-notice').isHidden(),false,
      'sharing does not accidentally apply or discard the seed draft');
    await duplicateSeedPage.locator('#regenerate').click();
    await duplicateSeedPage.waitForFunction(()=>window.__creatureLab?.ready
      &&window.__creatureLab.world.seed==='UNAPPLIED-BIOSPHERE-SEED',undefined,{timeout:60000});
    assert.equal(await duplicateSeedPage.locator('#seed-draft-notice').isHidden(),true,
      'regeneration applies the draft before the new specimen is shared');
    const regeneratedSpecimen=await duplicateSeedPage.evaluate(()=>window.__creatureLab.specimenState);
    await duplicateSeedPage.locator('#share-specimen').click();
    await duplicateSeedPage.waitForFunction(()=>window.__creatureLabCopiedLinks.length===2
      &&document.querySelector('#share-status')?.textContent==='Specimen link copied.');
    const regeneratedLink=new URL(await duplicateSeedPage.evaluate(()=>window.__creatureLabCopiedLinks.at(-1)));
    assert.equal(regeneratedLink.searchParams.get('seed'),'UNAPPLIED-BIOSPHERE-SEED');
    assert.equal(regeneratedLink.searchParams.get('profile'),regeneratedSpecimen.profile);
    assert.equal(regeneratedLink.searchParams.get('species'),regeneratedSpecimen.species,
      'the regenerated link names the species actually selected in the new Biosphere world');
    assert.equal(regeneratedLink.searchParams.get('date'),String(regeneratedSpecimen.date));
    assert.ok(regeneratedLink.searchParams.get('biosphereVersion'));
    assert.deepEqual(duplicateSeedErrors,[],'the user is warned without breaking specimen generation');
    await duplicateSeedPage.close();

    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      window.__creatureLabJsonExports=0;
      window.__creatureLabJsonPayloads=[];
      const createObjectURL=URL.createObjectURL.bind(URL);
      URL.createObjectURL=blob=>{
        if(blob.type==='application/json'){
          window.__creatureLabJsonExports++;
          blob.text().then(text=>window.__creatureLabJsonPayloads.push(JSON.parse(text)));
        }
        return createObjectURL(blob);
      };
      const requestFrame=window.requestAnimationFrame.bind(window);
      const cancelFrame=window.cancelAnimationFrame.bind(window);
      window.__failComposerBuildFrame=false;
      window.__holdComposerFrames=false;
      window.__heldComposerFrames=[];
      window.requestAnimationFrame=callback=>{
        if(window.__holdComposerFrames&&window.__creatureLab?.composer?.building){
          const frame={id:1_000_000_000+window.__heldComposerFrames.length,callback,cancelled:false};
          window.__heldComposerFrames.push(frame);
          return frame.id;
        }
        if(window.__failComposerBuildFrame&&window.__creatureLab?.composer?.building
          &&window.__creatureLab.composer.herdBuilt>=(window.__failComposerBuildAfterMembers??0)){
          window.__failComposerBuildFrame=false;
          throw new Error('Controlled Composer build scheduling failure');
        }
        return requestFrame(callback);
      };
      window.cancelAnimationFrame=id=>{
        const held=window.__heldComposerFrames.find(frame=>frame.id===id);
        if(held){held.cancelled=true;return;}
        cancelFrame(id);
      };
    });
    await page.goto(base.href,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.__creatureLab?.ready&&window.__creatureLab.composer&&!window.__creatureLab.composer.building,undefined,{timeout:60000});
    await page.locator('#composer-play').click();
    await page.waitForFunction(()=>window.__creatureLab.composer.playing===false);
    const snapshot=()=>page.evaluate(()=>({
      seed:window.__creatureLab.composer.seed,
      draft:window.__creatureLab.composer.seedDraft,
      pending:window.__creatureLab.composer.seedPending,
      builds:window.__creatureLab.composer.builds,
      herd:window.__creatureLab.composer.herd,
      herdBuilt:window.__creatureLab.composer.herdBuilt,
      building:window.__creatureLab.composer.building,
      buildCancelled:window.__creatureLab.composer.buildCancelled,
      recipe:window.__creatureLab.composer.actors[0]?.encoded,
      actors:window.__creatureLab.composer.actors.map(actor=>({index:actor.index,visible:actor.visible,encoded:actor.encoded})),
      status:document.querySelector('#status')?.textContent,
      shareUrl:window.__creatureLab.specimenUrl,
      renderer:window.__creatureLab.renderer,
      cpuMs:window.__creatureLab.cpuMs,
      fps:window.__creatureLab.fps,
    }));
    const applied=await snapshot();
    assert.ok(applied.seed);
    assert.equal(await page.locator('#composer-discard-seed-draft').isDisabled(),true);

    await page.locator('#composer-seed').fill(`${applied.seed}  `);
    const equivalentDraft=await snapshot();
    assert.equal(equivalentDraft.pending,false,'surrounding whitespace normalizes to the applied seed');
    assert.equal(await page.locator('#composer-discard-seed-draft').isDisabled(),false,'literal text draft remains discardable');
    assert.match(await page.locator('#composer-seed-status').innerText(),/text differs but normalizes to applied seed/);
    assert.equal(equivalentDraft.builds,applied.builds,'editing equivalent text does not rebuild the animal');
    assert.equal(equivalentDraft.recipe,applied.recipe);
    assert.equal(equivalentDraft.shareUrl,applied.shareUrl,'draft text is excluded from the shared applied state');

    await page.locator('#composer-discard-seed-draft').click();
    assert.equal(await page.locator('#composer-seed').inputValue(),applied.seed);
    assert.equal(await page.locator('#composer-discard-seed-draft').isDisabled(),true);
    assert.match(await page.locator('#composer-seed-status').innerText(),/^Applied random seed:/);

    await page.locator('#composer-seed').fill('different-unapplied-seed');
    assert.match(await page.locator('#composer-seed-status').innerText(),/^Unapplied seed\./);
    const pendingSeed=await snapshot();
    assert.equal(pendingSeed.pending,true,'the edited seed remains a draft until explicitly applied');
    assert.equal(pendingSeed.renderer.available,true,
      'renderer measurements remain valid for the still-applied preview while only its seed draft changes');
    assert.deepEqual(pendingSeed.actors,applied.actors,
      'an unapplied seed draft does not replace the measured specimen');
    assert.equal(pendingSeed.shareUrl,applied.shareUrl,'share output continues to identify the measured applied specimen');
    await page.locator('#export-json').click();
    await page.waitForFunction(()=>window.__creatureLabJsonPayloads.length===1,undefined,{timeout:15000});
    const draftExport=await page.evaluate(()=>window.__creatureLabJsonPayloads[0]);
    assert.equal(draftExport.composer.seed,applied.seed,'the complete JSON export keeps the generated seed as the applied Composer identity');
    assert.equal(draftExport.composer.seedDraft,'different-unapplied-seed','the export records the separate visible seed draft');
    assert.equal(draftExport.composer.seedPending,true,'the export explicitly marks the Composer seed draft as unapplied');
    assert.equal(new URL(draftExport.specimenUrl).searchParams.get('composerSeed'),applied.seed,
      'the exported specimen link identifies the applied seed instead of the draft');
    await page.evaluate(()=>{window.__creatureLabJsonExports=0;window.__creatureLabJsonPayloads=[];});
    await page.locator('#composer-discard-seed-draft').click();
    const restored=await snapshot();
    assert.equal(restored.seed,applied.seed);
    assert.equal(restored.builds,applied.builds);
    assert.equal(restored.recipe,applied.recipe);

    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herdBuilt<window.__creatureLab.composer.herd);
    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===1&&window.__creatureLab.composer.herdBuilt===1);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    const replacedGeneration=await snapshot();
    assert.equal(replacedGeneration.builds,restored.builds+2,'both the superseded herd and replacement are counted once');
    assert.equal(replacedGeneration.herd,1);
    assert.equal(replacedGeneration.herdBuilt,1,'queued frames from the old herd cannot append stale animals');
    assert.equal(replacedGeneration.building,false);
    assert.equal(replacedGeneration.actors.length,1,'settled details contain only the replacement actor');
    assert.equal(replacedGeneration.actors[0].index,0);
    assert.equal(replacedGeneration.recipe,restored.recipe,'the replacement retains the applied individual recipe');
    assert.match(replacedGeneration.status,/Modular composer \(experimental\) \| 1 animal/,
      'the settled status reports the applied one-animal specimen');
    assert.doesNotMatch(replacedGeneration.status,/Building/);
    assert.equal(await page.locator('#composer-herd').isEnabled(),true,'the herd control is available after replacement settles');
    assert.equal(await page.locator('#composer-seed').isEnabled(),true,'the applied seed control is available after replacement settles');

    const beforeVisibilityBuild=await snapshot();
    await page.evaluate(()=>{window.__heldComposerFrames.length=0;window.__holdComposerFrames=true;});
    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>window.__creatureLab.composer.building
      &&window.__heldComposerFrames.length>0,undefined,{timeout:15000});
    const pendingVisibilityBuild=await snapshot();
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hiddenBuild=await snapshot();
    assert.equal(hiddenBuild.building,true,'the staged Composer replacement remains pending while the tab is hidden');
    assert.equal(hiddenBuild.herdBuilt,pendingVisibilityBuild.herdBuilt,'hidden time does not advance the controlled animation-frame build');
    assert.deepEqual(hiddenBuild.actors,beforeVisibilityBuild.actors,'the last applied herd remains the only committed preview while hidden');
    assert.ok(hiddenBuild.actors.every(actor=>actor.visible),'the committed preview stays visible during the hidden replacement');

    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:false});
      document.dispatchEvent(new Event('visibilitychange'));
      const held=window.__heldComposerFrames.splice(0);
      window.__holdComposerFrames=false;
      for(const frame of held)if(!frame.cancelled)frame.callback(performance.now());
    });
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===12&&window.__creatureLab.composer.herdBuilt===12,undefined,{timeout:60000});
    const visibleBuild=await snapshot();
    assert.equal(visibleBuild.builds,beforeVisibilityBuild.builds+1,'resuming visibility completes one replacement build');
    assert.equal(visibleBuild.actors.length,12,'the resumed build commits the complete herd, not a partial staging set');
    assert.ok(visibleBuild.actors.every(actor=>actor.visible&&actor.encoded),'every committed replacement animal is visible and fully encoded');
    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===1&&window.__creatureLab.composer.herdBuilt===1,undefined,{timeout:60000});

    const lastGoodPreview=await snapshot();
    await page.evaluate(()=>{window.__failComposerBuildFrame=true;window.__failComposerBuildAfterMembers=2;});
    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&document.querySelector('#status')?.textContent.includes('Build failed; previous preview retained'),undefined,{timeout:15000});
    const failedBuild=await snapshot();
    assert.match(failedBuild.status,/Build failed; previous preview retained: Controlled Composer build scheduling failure/,
      'a failed herd replacement reports the error while identifying the retained preview');
    assert.equal(failedBuild.building,false,'failed herd scheduling releases the building state');
    assert.equal(failedBuild.herd,12,'the replacement request remains visible for retry');
    assert.deepEqual(failedBuild.actors,lastGoodPreview.actors,'the last successful specimen remains applied after replacement failure');
    assert.ok(failedBuild.actors.every(actor=>actor.visible),'the retained successful specimen remains visible while the failed herd is discarded');
    assert.equal(failedBuild.renderer.available,false,
      'a retained preview after a failed replacement is not reported as a current renderer measurement');
    assert.equal(failedBuild.renderer.measurementFresh,false);
    assert.equal(failedBuild.cpuMs,null,'CPU timing is unavailable while the Composer replacement has failed');
    assert.equal(failedBuild.fps,null,'frame rate is unavailable while the Composer replacement has failed');
    assert.equal(await page.locator('#composer-herd').isEnabled(),true,'the failed build leaves herd selection available for retry');
    await page.locator('#export-json').click();
    await page.waitForFunction(()=>document.querySelector('#json-export-status')?.textContent
      .includes('previous successful preview remains visible'));
    assert.match(await page.locator('#json-export-status').textContent(),
      /requested Composer build failed: Controlled Composer build scheduling failure.*Complete a successful rebuild before exporting lab JSON/);
    assert.equal(await page.evaluate(()=>window.__creatureLabJsonExports),0,
      'a failed replacement cannot export the retained preview with the failed request identity');

    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===1&&window.__creatureLab.composer.herdBuilt===1,undefined,{timeout:60000});
    await page.waitForFunction(()=>window.__creatureLab.renderer.available
      &&Number.isFinite(window.__creatureLab.cpuMs),undefined,{timeout:15000});
    const recoveredBuild=await snapshot();
    assert.equal(recoveredBuild.actors.length,1,'retry commits the complete replacement actor');
    assert.equal(recoveredBuild.renderer.available,true,'a successful retry restores current renderer measurements');
    assert.match(recoveredBuild.status,/Modular composer \(experimental\) \| 1 animal/,
      'retry clears the prior build failure status');
    assert.doesNotMatch(recoveredBuild.status,/Creature lab error|Building/);

    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herdBuilt<window.__creatureLab.composer.herd);
    await page.locator('#mode').selectOption('skin');
    await page.waitForFunction(()=>window.__creatureLab?.ready&&window.__creatureLab.mode==='skin',undefined,{timeout:60000});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    assert.equal(await page.evaluate(()=>window.__creatureLab.composer),null,
      'leaving Composer retires its pending staged build before the skin preview is applied');
    assert.equal(await page.evaluate(()=>window.__creatureLab.actorCount),1,
      'late Composer frames do not append actors to the replacement skin preview');
    await page.locator('#mode').selectOption('composer');
    await page.waitForFunction(()=>window.__creatureLab?.ready&&!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===12&&window.__creatureLab.composer.actors.length===12,undefined,{timeout:90000});
    const modeRecovered=await snapshot();
    assert.equal(modeRecovered.builds,recoveredBuild.builds+2,
      'one interrupted herd and one fresh re-entry are counted; stale queued frames do not start another build');
    assert.deepEqual(modeRecovered.actors.map(actor=>actor.index),Array.from({length:12},(_,index)=>index),
      're-entering Composer produces exactly one complete fresh herd');
    assert.ok(modeRecovered.actors.every(actor=>actor.visible&&actor.encoded),
      'every fresh herd actor has a visible applied recipe');

    const motionSelect=page.locator('#composer-motion');
    const motionOptions=await motionSelect.locator('option').evaluateAll(options=>options.map(option=>option.value));
    const currentMotion=await motionSelect.inputValue();
    const nextMotion=motionOptions.find(value=>value!==currentMotion);
    assert.ok(nextMotion,'the Composer offers another motion for a staged replacement');
    await motionSelect.selectOption(nextMotion);
    await page.waitForFunction(()=>window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herdBuilt<window.__creatureLab.composer.herd);
    await page.locator('#composer-seed').fill('seed-changed-during-herd-build');
    await page.locator('#composer-randomize').click();
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===12&&window.__creatureLab.composer.actors.length===12,undefined,{timeout:60000});
    const seedReplacement=await snapshot();
    assert.equal(seedReplacement.seed,'seed-changed-during-herd-build','randomizing applies the seed edited during the pending build');
    assert.equal(seedReplacement.pending,false,'the generated seed is now the applied seed');
    assert.equal(seedReplacement.builds,modeRecovered.builds+2,
      'the old in-flight herd build and seed replacement each start once');
    assert.deepEqual(seedReplacement.actors.map(actor=>actor.index),Array.from({length:12},(_,index)=>index));
    assert.ok(seedReplacement.actors.every(actor=>actor.visible&&actor.encoded),
      'the new seed replacement commits one complete visible herd');
    assert.notEqual(seedReplacement.recipe,modeRecovered.recipe,
      'the final actor recipe comes from the newly applied seed');
    assert.equal(seedReplacement.building,false);

    await page.evaluate(()=>{
      const state={started:false,url:'',resolve:null};
      Object.defineProperty(window,'__creatureShareGate',{value:state});
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:url=>new Promise(resolve=>{
        state.started=true;state.url=url;state.resolve=resolve;
      })}});
    });
    await page.locator('#share-specimen').click();
    await page.waitForFunction(()=>window.__creatureShareGate.started);
    const pendingShare=await page.evaluate(()=>({url:window.__creatureShareGate.url,
      appliedUrl:window.__creatureLab.specimenUrl}));
    assert.equal(pendingShare.url,pendingShare.appliedUrl,'the pending clipboard request uses the applied specimen state');
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await page.evaluate(()=>window.__creatureShareGate.resolve());
    await page.waitForTimeout(0);
    assert.doesNotMatch(await page.locator('#share-status').textContent(),/Specimen link copied\./,
      'a clipboard completion delivered after pagehide cannot report success for the abandoned page');
    assert.equal(await page.locator('#share-fallback').isHidden(),true,
      'the stale clipboard completion does not reveal a manual-copy fallback after pagehide');

    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===1&&window.__creatureLab.composer.actors.length===1,undefined,{timeout:60000});
    const beforePagehideBuild=await snapshot();
    await page.evaluate(()=>{window.__heldComposerFrames.length=0;window.__holdComposerFrames=true;});
    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>window.__creatureLab.composer.building
      &&window.__heldComposerFrames.length>0,undefined,{timeout:15000});
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    const cancelledPagehideBuild=await snapshot();
    assert.equal(cancelledPagehideBuild.building,false,'pagehide retires the staged Composer build');
    assert.equal(cancelledPagehideBuild.buildCancelled,true,'the cancelled request is identified as a pagehide interruption');
    assert.deepEqual(cancelledPagehideBuild.actors,beforePagehideBuild.actors,
      'pagehide preserves the last committed preview and discards staged herd actors');
    assert.match(cancelledPagehideBuild.status,/Build cancelled while leaving the page; previous preview retained/);
    await page.locator('#export-json').click();
    await page.waitForFunction(()=>document.querySelector('#json-export-status')?.textContent
      .includes('Composer build was cancelled'));
    assert.match(await page.locator('#json-export-status').textContent(),
      /Composer build was cancelled.*previous successful preview remains visible.*Complete a successful rebuild before exporting lab JSON/);
    assert.equal(await page.evaluate(()=>window.__creatureLabJsonExports),0,
      'a cancelled replacement cannot export the retained preview with the cancelled request identity');
    await page.evaluate(()=>{
      const held=window.__heldComposerFrames.splice(0);
      window.__holdComposerFrames=false;
      for(const frame of held)frame.callback(performance.now());
    });
    const latePagehideFrame=await snapshot();
    assert.equal(latePagehideFrame.building,false,'a callback already queued at pagehide cannot restart the herd build');
    assert.equal(latePagehideFrame.builds,cancelledPagehideBuild.builds,'a late callback cannot add another Composer build');
    assert.deepEqual(latePagehideFrame.actors,beforePagehideBuild.actors,'a late callback cannot alter the retained preview');
    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building&&window.__creatureLab.composer.herd===1);
    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===12&&window.__creatureLab.composer.actors.length===12,undefined,{timeout:90000});

    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&window.__creatureLab.composer.herd===1&&window.__creatureLab.composer.actors.length===1,undefined,{timeout:60000});
    const acceptedImportUrl=await page.evaluate(()=>window.__creatureLab.specimenUrl);
    const acceptedImport=await page.evaluate(()=>({worldDigest:window.__creatureLab.world.digest,
      selectedSpeciesId:window.__creatureLab.selectedSpeciesId,composerSeed:window.__creatureLab.composer.seed,
      actors:window.__creatureLab.composer.actors.map(actor=>({index:actor.index,encoded:actor.encoded,visible:actor.visible}))}));
    await page.goto(acceptedImportUrl,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>window.__creatureLab?.ready&&window.__creatureLab.mode==='composer'
      &&!window.__creatureLab.composer.building&&!window.__creatureLab.composer.error,undefined,{timeout:60000});
    const replayedImport=await page.evaluate(()=>({href:location.href,worldDigest:window.__creatureLab.world.digest,
      selectedSpeciesId:window.__creatureLab.selectedSpeciesId,composerSeed:window.__creatureLab.composer.seed,
      actors:window.__creatureLab.composer.actors.map(actor=>({index:actor.index,encoded:actor.encoded,visible:actor.visible}))}));
    assert.equal(replayedImport.href,acceptedImportUrl,'the shared Composer specimen opens as the exact accepted state URL');
    assert.deepEqual({...replayedImport,href:undefined},{...acceptedImport,href:undefined},
      'the imported page rebuilds the same world, selected species, seed and committed actor');

    await page.evaluate(()=>{window.__failComposerBuildFrame=true;window.__failComposerBuildAfterMembers=1;});
    await page.locator('#composer-herd').selectOption('12');
    await page.waitForFunction(()=>!window.__creatureLab.composer.building
      &&document.querySelector('#status')?.textContent.includes('Build failed; previous preview retained'),undefined,{timeout:15000});
    const failedImportedReplacement=await page.evaluate(()=>({href:location.href,worldDigest:window.__creatureLab.world.digest,
      selectedSpeciesId:window.__creatureLab.selectedSpeciesId,composerSeed:window.__creatureLab.composer.seed,
      actors:window.__creatureLab.composer.actors.map(actor=>({index:actor.index,encoded:actor.encoded,visible:actor.visible})),
      status:document.querySelector('#status')?.textContent}));
    assert.equal(failedImportedReplacement.href,acceptedImportUrl,
      'a failed imported-specimen replacement leaves the accepted replay URL unchanged');
    assert.deepEqual({worldDigest:failedImportedReplacement.worldDigest,selectedSpeciesId:failedImportedReplacement.selectedSpeciesId,
      composerSeed:failedImportedReplacement.composerSeed,actors:failedImportedReplacement.actors},acceptedImport,
      'a failed asynchronous replacement retains the imported specimen identity and visible actor');
    assert.match(failedImportedReplacement.status,/Build failed; previous preview retained/);
    await page.locator('#composer-herd').selectOption('1');
    await page.waitForFunction(()=>window.__creatureLab?.ready&&!window.__creatureLab.composer.building
      &&!window.__creatureLab.composer.error&&window.__creatureLab.composer.herd===1
      &&window.__creatureLab.composer.actors.length===1,undefined,{timeout:60000});
    assert.deepEqual(await page.evaluate(()=>window.__creatureLab.composer.actors.map(actor=>({index:actor.index,encoded:actor.encoded,visible:actor.visible}))),acceptedImport.actors,
      'retry recovers the exact imported individual instead of the failed herd request');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({ok:true,seed:applied.seed,equivalentDraftDiscardable:true,builds:seedReplacement.builds,
      staleHerdStopped:true,failedHerdRetry:true,lastGoodPreviewRetained:true,visibilityPauseRetainsAppliedPreview:true,
      visibilityResumeCommitsCompleteHerd:true,seedChangeSupersedesPendingBuild:true,pagehideCancelsStaleShare:true,
      pagehideCancelsStagedHerdBuild:true,latePagehideFrameRejected:true,pagehideBuildCanRetry:true,
      importedComposerFailureRetainsAcceptedIdentity:true,importedComposerFailureRetries:true}));
  }finally{
    await browser.close();
  }
});
