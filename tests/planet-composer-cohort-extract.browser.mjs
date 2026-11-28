/** Actual ordinary-route cohort inputs, never a capacity/visibility pass. */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {startDistPreview,stopServer} from './helpers/free-port.mjs';
import {enterOrdinaryHabitat,canonicalControl,failureDiagnostics} from './helpers/planet-composer-collector.mjs';
import {faunaGroundHeight,FAUNA_GROUND_N,FAUNA_GROUND_HALF_M,FAUNA_GROUND_STEP_M} from '../src/fauna-ground.ts';
assert.equal(process.env.PLANET_COMPOSER_COHORT_START,'1');process.env.PLANET_COMPOSER_COHORT_EXTRACT_ONLY='1';
const out=resolve(process.env.ATLAS_RESULTS);await mkdir(out,{recursive:true});const fixture=JSON.parse(await readFile(new URL('./fixtures/planet-composer-migration-scenarios.json',import.meta.url),'utf8')).worlds.find(x=>x.index===0);
const require=createRequire('C:/LLM/IWSDK/universe-atlas/package.json'),{chromium}=require('playwright'),report={scope:'actual ordinary paused arrival input extraction only; NOT migration acceptance',ok:false};let server,lock,browser,page,operationFailed=false;
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2);
const errorText=error=>{try{return String(error?.stack??error);}catch{return 'Unable to format error';}};
try{
 server=await startDistPreview({root:process.env.ATLAS_BUILD_ROOT,dist:process.env.ATLAS_DIST});report.build=await(await fetch(new URL('build-info.json',server.base))).json();assert.equal(report.build.commit,process.env.ATLAS_EXPECT_SHA);assert.equal(report.build.dirty,false);
 lock=await acquireGpuLock({owner:'actual paused planetary cohort fixture extraction',capture:true,retryMs:10000,timeoutMs:60000});browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu']});page=await browser.newPage({viewport:{width:1440,height:1000}});report.errors=[];page.on('pageerror',e=>report.errors.push(String(e)));report.arrival=await enterOrdinaryHabitat(page,server.base,fixture);
 const data=await page.evaluate(()=>{const a=window.__atlas,p=a.renderDebug().planet,r=p.faunaComposer,copy=v=>ArrayBuffer.isView(v)?Array.from(v):Array.isArray(v)?v.map(copy):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])):v,profiles=new Map(),candidates=[];
 for(const c of r.desired.values()){const item=p.faunaVisibleList.find(x=>x.member.id===c.id),resident=p.faunaSurfaces[item.anchor];if(!profiles.has(resident.cell.id)){const grid=Array.from(resident.ground);profiles.set(resident.cell.id,{cellId:resident.cell.id,direction:copy(resident.cell.direction),rawGrid:grid,relief:p.relief,samples:[[-24,-24],[24,24],[0,0],[c.activity.pose.x,c.activity.pose.z],[c.activity.pose.x+.31,c.activity.pose.z-.27]].map(([x,z])=>({x,z,heightM:c.ground(x,z)}))});}
 candidates.push({id:c.id,sourceKey:c.sourceKey,definition:copy(c.definition),member:copy(c.member),distanceM:c.distanceM,cameraVisible:c.cameraVisible,shadowVisible:!!c.shadowVisible,matrix:c.matrix.toArray(),rigSeconds:c.rigSeconds,activity:copy(c.activity),poseKey:c.poseKey,groundRevision:c.groundRevision,groundProfileId:resident.cell.id,represented:r.drawn.has(c.id),actualTier:r.actors.get(c.id)?.tier??null});}
 const life=p.lifeContext,residents=[...p.lifeResidents.values()].filter(x=>x.cell.layer==='fauna');return {schema:'actual-planet-composer-cohort-1',body:copy(p.body),worldNs:String(p.faunaTraceNs),paused:a.explorationPaused??null,airborne:!a.travel.walking&&!a.travel.landing,camera:{bodyRelativeM:a.travel.position.map((x,i)=>x-a.travel.bodies.find(b=>b.id===a.state.body.id).positionM[i]),heading:copy(a.travel.heading),clearanceM:a.travel.surface.terrainClearance},lifeOrigin:p.lifeOrigin.toArray(),gate:{stage:life.faunaStage,availableArchetypes:copy(life.faunaAvailableArchetypes),species:copy(life.faunaSpecies)},residents:residents.map(x=>({cell:copy(x.cell),biome:copy(x.biome),members:x.herd?.present?copy(x.herd.members):[]})),candidates,groundProfiles:[...profiles.values()],capacityMetadata:copy(r.diagnostics()),wholePlanet:{backlog:copy(p.backlog()),diagnostics:copy(p.diagnostics())},nonfiniteEncoding:'activity.revolutionS Infinity is the string Infinity in JSON; restore explicitly'};});
 data.groundStencil={n:FAUNA_GROUND_N,halfM:FAUNA_GROUND_HALF_M,stepM:FAUNA_GROUND_STEP_M,sampling:'clamped bilinear faunaGroundHeight(rawGrid,x,z)*relief'};data.sourceBuild=report.build;data.kitCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:process.env.PLANET_COMPOSER_KIT,encoding:'utf8'}).trim();await writeFile(out+'/cohort.json',stringify(data));
 assert(data.airborne);const pausedDate=await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(window.__atlas.date.offsetNs)))));assert.equal(pausedDate,data.worldNs,'actual dated clock remains paused');const control=canonicalControl(data),expected=new Map(control.members.map(x=>[x.id,x.member])),residentMembers=data.residents.flatMap(x=>x.members);assert.equal(expected.size,residentMembers.length);let maxAnchorDifferenceM=0;const compareMember=(actual,want)=>{const a={...actual},b={...want};for(const key of ['anchorOffsetX','anchorOffsetZ']){const delta=Math.abs(a[key]-b[key]);assert(delta<=1e-12,'owner-approved cross-engine elementary trig bound');maxAnchorDifferenceM=Math.max(maxAnchorDifferenceM,delta);delete a[key];delete b[key];}assert.deepEqual(a,b,'all canonical identity/genome fields exact');};for(const member of residentMembers)compareMember(member,expected.get(member.id));
 const core=await import(pathToFileURL(resolve(process.env.PLANET_COMPOSER_KIT,'src/planet-composer.ts')).href);for(const c of data.candidates){compareMember(c.member,expected.get(c.id));assert.equal(core.planetComposerSourceIdentity(c.definition,{presentation:'realism-1',codePin:data.kitCommit}).key,c.sourceKey);assert(c.matrix.length===16&&c.matrix.every(Number.isFinite));}
 let maxGroundDifferenceM=0;for(const p of data.groundProfiles)for(const s of p.samples)maxGroundDifferenceM=Math.max(maxGroundDifferenceM,Math.abs(faunaGroundHeight(Float64Array.from(p.rawGrid),s.x,s.z)*p.relief-s.heightM));assert(maxGroundDifferenceM<1e-10);
 const bytes=await readFile(out+'/cohort.json');report.receipt={path:out+'/cohort.json',sha256:createHash('sha256').update(bytes).digest('hex'),candidates:data.candidates.length,canonicalResidents:control.members.length,groundProfiles:data.groundProfiles.length,maxGroundDifferenceM,sourceIdentitiesExact:true,canonicalIdentityGenomesExact:true,canonicalAnchorToleranceM:1e-12,maxAnchorDifferenceM,actualClockPaused:true};report.diagnostics=await failureDiagnostics(page);await page.screenshot({path:out+'/ordinary-paused-arrival.png'});assert.deepEqual(report.errors,[]);assert.deepEqual(await(await fetch(new URL('build-info.json',server.base))).json(),report.build);report.ok=true;
}catch(e){
 operationFailed=true;report.ok=false;report.failure=errorText(e);
 try{if(page)report.diagnostics=await failureDiagnostics(page);}catch(error){report.diagnostics={error:errorText(error)};}
 try{await page?.screenshot({path:out+'/failure.png'});}catch{}
 throw e;
}finally{
 let finalizationFailed=false,finalizationError;
 const recordFinalizationFailure=error=>{report.ok=false;if(!finalizationFailed){finalizationFailed=true;finalizationError=error;}};
 try{await browser?.close();}catch(error){recordFinalizationFailure(error);}
 try{await lock?.release();}catch(error){recordFinalizationFailure(error);}
 try{if(server?.child)await stopServer(server.child);}catch(error){recordFinalizationFailure(error);}
 try{await writeFile(out+'/report.json',stringify(report));}catch(error){recordFinalizationFailure(error);}
 if(!operationFailed&&finalizationFailed)throw finalizationError;
}
