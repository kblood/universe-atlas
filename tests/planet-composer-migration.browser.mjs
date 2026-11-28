/** Bounded runner; the collector reads new production hooks once they exist.
 * No browser starts without explicit coordinator start, approved pins and a
 * frozen built app. Source/ground/budget collection is intentionally separate
 * from this independent acceptance oracle. */
import assert from 'node:assert/strict';
import {compactEvidence} from './helpers/planet-qa-pressure.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {startDistPreview,stopServer} from './helpers/free-port.mjs';
import {requirePlanetComposerPins,auditPlanetCanonicalCensus,auditPlanetComposerSource,auditPlanetComposerOwnership,auditPlanetComposerFeet,auditPlanetComposerBudgets} from './helpers/planet-composer-acceptance.mjs';

assert.equal(process.env.PLANET_COMPOSER_VERIFY_START,'1','NOT RUN: coordinator must authorize a frozen candidate/window');
assert(process.env.PLANET_COMPOSER_POLICY,'NOT RUN: approved owner policy path required');
assert(process.env.PLANET_COMPOSER_COLLECTOR,'NOT RUN: actual new renderer-hook collector required');
const policy=requirePlanetComposerPins(JSON.parse(await readFile(resolve(process.env.PLANET_COMPOSER_POLICY),'utf8')));
const collector=await import(pathToFileURL(resolve(process.env.PLANET_COMPOSER_COLLECTOR)).href);
for(const name of ['enterOrdinaryHabitat','collect','independentKitSource','replaySeeks','moveObserver','sessionTransition','disposeAndRevisit'])assert.equal(typeof collector[name],'function','missing actual collector method: '+name);
const fixtures=JSON.parse(await readFile(new URL('./fixtures/planet-composer-migration-scenarios.json',import.meta.url),'utf8'));
const requestedWorlds=new Set((process.env.PLANET_COMPOSER_WORLD_INDICES??fixtures.worlds.map(x=>x.index).join(',')).split(',').map(Number));
for(const index of requestedWorlds)assert(fixtures.worlds.some(x=>x.index===index),'PLANET_COMPOSER_WORLD_INDICES: invalid fixture index '+index);
const worlds=fixtures.worlds.filter(x=>requestedWorlds.has(x.index));assert(worlds.length>0,'requested preserved world fixture exists');
const out=resolve(process.env.ATLAS_RESULTS||'C:/LLM/IWSDK/Assets/_assetctl/planet-composer-migration-20261011/independent-runtime');await mkdir(out,{recursive:true});
const require=createRequire('C:/LLM/IWSDK/universe-atlas/package.json'),{chromium}=require('playwright');
const report={scope:'functional/source/ground/ownership/owned-resource gates only; no timing or physical headset claim',class:'HARD+CONTRACT',policy,checks:[],worlds:[],errors:[],ok:false};let server,lock,browser,page;
const progress=async(phase,world)=>writeFile(out+'/progress.json',JSON.stringify({phase,bodyId:world?.bodyId,at:new Date().toISOString(),initialAudit:world?.initialAudit,runningAnimation:world?.runningAnimation,labReplay:world?.labReplay,seekAudit:world?.seekAudit,xrAudit:world?.xrAudit,desktopResume:world?.desktopResume},null,2));
const audit=async(snapshot,control)=>{
 const result={canonical:auditPlanetCanonicalCensus(control,snapshot.canonical),ownership:auditPlanetComposerOwnership(snapshot.ownership,snapshot.submittedIds),budgets:auditPlanetComposerBudgets(snapshot.measured,policy),sources:[]};
 assert(snapshot.automaticComposer===true&&snapshot.airborne===true,'ordinary airborne visit selects Composer');
 for(const source of snapshot.sources){const expected=await collector.independentKitSource(source.definition,source.id,policy);result.sources.push(auditPlanetComposerSource(source,expected,policy));}
 assert(result.sources.length>0,'actual source draw required; metadata-only collection cannot pass');
 assert(snapshot.feet,'actual deformed nonflat production-foot evidence is required');result.feet=auditPlanetComposerFeet(snapshot.feet,policy);
 return result;
};
try{
 server=process.env.ATLAS_URL?{base:process.env.ATLAS_URL}:await startDistPreview({root:process.env.ATLAS_BUILD_ROOT||'.',dist:process.env.ATLAS_DIST||'dist'});
 report.build=await(await fetch(new URL('build-info.json',server.base))).json();assert.equal(report.build.commit,process.env.ATLAS_EXPECT_SHA,'frozen candidate build');assert.equal(report.build.dirty,false);
 lock=await acquireGpuLock({owner:'independent planet Composer migration gates',capture:true,retryMs:10000,timeoutMs:60000});browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu']});const context=await browser.newContext({viewport:{width:1440,height:1000}});page=await context.newPage();page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
 assert.equal(typeof collector.startupReference,'function');report.independentReference=await collector.startupReference(page);await writeFile(out+'/report.json',JSON.stringify(report,null,2));
 for(const scenario of worlds){
  const arrival=await collector.enterOrdinaryHabitat(page,server.base,scenario,policy);assert(arrival.ordinaryUiUsed===true&&arrival.airborne===true,'no forced query, landing or walking prerequisite');if(arrival.mappingOnly){report.worlds.push({bodyId:scenario.bodyId,arrival});await page.screenshot({path:out+'/mapping-only.png'});report.mappingComplete=true;break;}
  const world={bodyId:scenario.bodyId,arrival,snapshots:[]};report.worlds.push(world);await writeFile(out+'/report.json',JSON.stringify(report,null,2));let initial=await collector.collect(page,scenario,policy),control=initial.control;assert(control,'legacy canonical control collected independently');
  world.snapshots.push(initial);await writeFile(out+'/report.json',JSON.stringify(report,null,2));world.initialAudit=await audit(initial,control);await progress('initial all gates passed',world);await page.screenshot({path:out+'/world-'+scenario.index+'-arrival.png'});
  if(process.env.PLANET_COMPOSER_LIFECYCLE_ONLY!=='1'){
  if(report.worlds.length===1){assert.equal(typeof collector.runningAnimationWindow,'function');world.runningAnimation=await collector.runningAnimationWindow(page);assert(world.runningAnimation.dateAfter!==world.runningAnimation.dateBefore&&world.runningAnimation.actualPoseChanged&&world.runningAnimation.walkingIds.length>0&&world.runningAnimation.swingObservations>0,'actual unpaused clock, poses and walking feet');await progress('unpaused animation passed',world);}
  assert.equal(typeof collector.verifyLabReplay,'function');world.labReplay=await collector.verifyLabReplay(page,server.base,initial);await progress('actual Lab replay passed',world);
  const seeks=await collector.replaySeeks(page,scenario,policy);assert(seeks.a.worldNs===seeks.replayedA.worldNs);world.seekAudit=auditPlanetCanonicalCensus(seeks.a,seeks.replayedA);assert.deepEqual(seeks.a.rigPoseDigests,seeks.replayedA.rigPoseDigests,'exact A-B-A rig pose replay');assert(seeks.actualMotionChanged===true,'seekB must exercise actual motion');await progress('A-B-A passed',world);
  const moved=await collector.moveObserver(page,scenario,policy);assert(moved.reseededIds.length===0,'camera movement cannot reseed canonical IDs');world.movement=moved;await progress('camera movement passed',world);
  const xr=await collector.sessionTransition(page,'xr-simulated',scenario,policy);await writeFile(out+'/world-'+scenario.index+'-xr-snapshot.json',JSON.stringify(xr.snapshot));world.xrAudit=await audit(xr.snapshot,xr.control);assert(xr.sessionObserved===true,'production immersive flag observed; retained Composer resources permitted');assert.equal(xr.snapshot.session,'xr-simulated');world.xrScope='renderer/session simulation only; physical Quest acceptance not done';await progress('simulated XR passed',world);
  const resumed=await collector.sessionTransition(page,'desktop',scenario,policy);await writeFile(out+'/world-'+scenario.index+'-desktop-resume-snapshot.json',JSON.stringify(resumed.snapshot));world.desktopResume=await audit(resumed.snapshot,resumed.control);await progress('desktop resume passed',world);
  }
  const initialArtifact=out+'/world-'+scenario.index+'-initial-snapshot.json';await writeFile(initialArtifact,JSON.stringify(initial));world.snapshots=[compactEvidence(initial,initialArtifact)];initial=null;control=null;world.revisitAudits=[];world.qaPressure=[];
  const revisit=await collector.disposeAndRevisit(page,server.base,scenario,policy,{
   persistCompleted:async()=>{await writeFile(out+'/report.json',JSON.stringify(report,null,2));},
   recordPressure:async(receipt,index)=>{world.qaPressure.push({index,...receipt});await writeFile(out+'/qa-pressure.json',JSON.stringify(world.qaPressure,null,2));},
   acceptSnapshot:async(run,index)=>{const artifact=out+'/world-'+scenario.index+'-revisit-'+index+'-snapshot.json';await writeFile(artifact,JSON.stringify(run.snapshot));const result=await audit(run.snapshot,run.control);world.revisitAudits.push(result);await writeFile(out+'/world-'+scenario.index+'-revisit-'+index+'-audit.json',JSON.stringify(result,null,2));await progress('revisit '+index+' all gates passed',world);return {snapshot:compactEvidence(run.snapshot,artifact),audit:result};}
  });assert(revisit.oldWorkerTerminated&&revisit.oldBindingsCleared&&revisit.staleAdoptions===0,'no stale/cancelled source may adopt');world.revisitAudit=world.revisitAudits.at(-1);assert(revisit.residencyPlateauWithinPins===true,'measured repeated-visit residency plateau');world.lifecycle=revisit;
  await writeFile(out+'/report.json',JSON.stringify(report,null,2));
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(await(await fetch(new URL('build-info.json',server.base))).json(),report.build);if(report.mappingComplete){report.scope='ordinary route and 20s backlog hook mapping only; NOT migration acceptance';report.ok=false;}else{report.ok=true;if(process.env.PLANET_COMPOSER_LIFECYCLE_ONLY==='1')report.scope='bounded ordinary navigation/disposal/revisit plus actual-source/resource gates; NOT full migration acceptance';}
}catch(error){report.failure=String(error.stack||error);if(page&&collector.failureDiagnostics)report.failureDiagnostics=await collector.failureDiagnostics(page).catch(e=>({collectorError:String(e)}));await page?.screenshot({path:out+'/failure.png'}).catch(()=>{});throw error;}finally{await collector.closeReference?.();await browser?.close();await lock?.release();if(server?.child)await stopServer(server.child);await writeFile(out+'/report.json',JSON.stringify(report,null,2));}
