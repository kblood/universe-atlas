import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {Box3,MathUtils,Matrix4,Quaternion,Sphere,Vector3} from 'three';
import {specimenTraits} from '../src/biosphere-model.ts';
import {createSpeciesGeometry} from '../src/biosphere-geometry.ts';
const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biosphere-lab.html';
const out=process.env.ATLAS_RESULTS||'test-results/biosphere-lab';
await mkdir(out,{recursive:true});
await rm(path.join(out,'report.json'),{force:true});
const browser=await chromium.launch({headless:true,args:browserArgs});
const errors=[];
const inspect=page=>page.evaluate(()=>{
  const d=window.__biosphereLab;
  return d&&{ready:d.ready,error:d.error,world:d.world,dated:d.dated,mode:d.mode,selectedSpeciesId:d.selectedSpeciesId,habitatId:d.habitatId,placements:d.placements,memberships:d.memberships,renderer:d.renderer,accountedBytes:d.accountedBytes,camera:d.camera,geometryValidation:d.geometryValidation};
});
const settle=async page=>{
  await page.waitForFunction(()=>window.__biosphereLab?.ready,undefined,{timeout:30000});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const d=await inspect(page);assert.equal(d.error,null);assert.deepEqual(d.geometryValidation.failures,[]);
  assert.ok(Number.isInteger(d.renderer.triangles));assert.ok(Number.isFinite(d.accountedBytes));return d;
};
const date=async(page,value)=>{await page.locator('#date-myr').fill(String(value));await page.locator('#date-myr').press('Tab');return settle(page);};
const shot=async(page,name)=>page.screenshot({path:path.join(out,name+'.png'),fullPage:true});
const assertGrowthStage=async(page,d,stage)=>{
  const community=d.mode==='community',select=page.getByRole('combobox',{name:'Growth stage',exact:true});
  const notice=page.locator('#growth-stage-notice');
  assert.equal(await select.isDisabled(),community,'only Community locks the growth selector');
  assert.equal(await select.inputValue(),stage,'selector shows the rendered stage');
  assert.equal(await notice.isVisible(),community,'adult-only explanation follows Community mode');
  if(community){
    assert.equal(await select.getAttribute('aria-describedby'),'growth-stage-notice');
    assert.match(await notice.innerText(),/Community is adult-only/i);
    assert.match(await notice.innerText(),/choice is kept for Nursery and Lineage/i);
  }
  const aspect=await page.locator('#viewport').evaluate(el=>Math.max(1,el.clientWidth)/Math.max(1,el.clientHeight));
  const expected=(()=>{
    const s=d.world.species.find(s=>s.id===d.selectedSpeciesId);
    const variants=Array.from({length:4},(_,i)=>{const t=specimenTraits(s,i,stage);return `v${i+1}: ${t.heightM.toFixed(2)}m · ${t.widthRatio.toFixed(2)}w · ${t.branchCount} branches`;}).join('\n');
    const placement=community?d.placements.find(p=>p.speciesId===s.id):null;
    if(community)assert.ok(placement,'selected species has a Community representation');
    const geometries=Array.from({length:d.mode==='nursery'?4:1},(_,i)=>{
      const g=createSpeciesGeometry(s,community?placement.variant:i,stage);g.computeBoundingBox();return g;
    });
    const spacing=Math.max(3,geometries[0].boundingBox.getSize(new Vector3()).x*1.6),bounds=new Box3();
    for(const [i,g] of geometries.entries()){
      const position=community?new Vector3(placement.x,0,placement.z):new Vector3(d.mode==='nursery'?(i-1.5)*spacing:0,0,0);
      const rotation=community?placement.rotation:d.mode==='nursery'?(i-.5)*.24:0,scale=community?placement.scale:1;
      const transform=new Matrix4().compose(position,new Quaternion().setFromAxisAngle(new Vector3(0,1,0),rotation),new Vector3().setScalar(scale));
      bounds.union(g.boundingBox.clone().applyMatrix4(transform));g.dispose();
    }
    const sphere=bounds.getBoundingSphere(new Sphere()),verticalHalfFov=MathUtils.degToRad(48)/2;
    const halfFov=Math.min(verticalHalfFov,Math.atan(Math.tan(verticalHalfFov)*aspect));
    const distance=Math.max(4,Math.max(.05,sphere.radius)*1.1/Math.sin(halfFov));
    return {variants,target:sphere.center.toArray(),position:sphere.center.clone().addScaledVector(new Vector3(1,.48,1).normalize(),distance).toArray()};
  })();
  const variants=page.locator('#species-detail .detail-row').filter({has:page.getByText(`4 variants · ${stage}`,{exact:true})}).locator('span');
  assert.equal(await variants.innerText(),expected.variants,'variant details match the rendered stage');
  // Keyboard activation also works when the narrow Lineage panel overlaps the caption.
  await page.locator('#focus-view').focus();await page.locator('#focus-view').press('Enter');const focused=await settle(page);
  for(const key of ['target','position'])for(let i=0;i<3;i++)assert.ok(Math.abs(focused.camera[key][i]-expected[key][i])<1e-4,`${d.mode} ${stage} focus ${key}[${i}] matches specimen bounds`);
};
const assertArchivedHandoff=async(page,d)=>{
  const link=page.locator('#creature-inspect'),notice=page.locator('#creature-inspect-notice');
  const specimen=d.world.species.find(s=>s.id===d.selectedSpeciesId);
  const visible=Boolean(specimen?.creature);
  assert.equal(await link.isVisible(),visible,'archived link remains creature-only');
  assert.equal(await notice.isVisible(),visible,'visible explanation follows the archived link');
  assert.match(await link.innerText(),/archived Creature Lab/i);
  assert.equal(await link.getAttribute('aria-describedby'),'creature-inspect-notice');
  const text=await notice.textContent();
  assert.match(text,/separate historical experiment/i);
  assert.match(text,/does not preserve selected specimen identity, date or growth stage/i);
  assert.match(text,/current Composer animals/i);
  assert.equal(await notice.locator('a').getAttribute('href'),'./animal-lab/');
  if(visible)assert.ok(await notice.getByRole('link',{name:'Animal Lab',exact:true}).isVisible());
  const url=new URL(await link.getAttribute('href'),page.url());
  assert.equal(url.pathname,new URL('./creature-lab.html',page.url()).pathname,'keep the archived destination');
  assert.deepEqual([...url.searchParams],[['seed',d.world.seed],['profile',d.world.profile],['species',specimen?.id??'']],'keep existing query mechanics without claiming date/growth/mode continuity');
};
let primaryOperationFailed=false;
try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(base,{waitUntil:'networkidle'});let d=await settle(page);
  assert.equal(d.mode,'nursery');assert.ok(d.world.species.length>=15);
  const initialWorld=d.world.digest;
  const archivedNav=page.getByRole('navigation',{name:'Related views'}).getByRole('link',{name:'Archived Creature Lab',exact:true});
  assert.ok(await archivedNav.isVisible());assert.equal(await archivedNav.getAttribute('href'),'./creature-lab.html');
  await assertArchivedHandoff(page,d);
  await shot(page,'01-nursery');
  const samples=[];
  for(const family of ['branching','spire','bush','blade','quadruped']){
    const s=d.world.species.find(s=>s.family===family&&s.deathMyr===null);assert.ok(s);
    await page.locator('#species-select').selectOption(s.id);d=await settle(page);
    assert.equal(d.selectedSpeciesId,s.id);assert.ok(d.renderer.triangles>0);
    await assertArchivedHandoff(page,d);
    await shot(page,'nursery-'+family);
    samples.push({family,id:s.id,triangles:d.renderer.triangles,bytes:d.accountedBytes});
  }
  await page.locator('#growth-stage').selectOption('juvenile');d=await settle(page);
  await assertGrowthStage(page,d,'juvenile');
  await assertArchivedHandoff(page,d);
  await page.locator('#neutral-material').check();await settle(page);await shot(page,'02-juvenile-neutral');
  await page.locator('#neutral-material').uncheck();
  await page.locator('#lab-mode').selectOption('community');d=await settle(page);
  const h=d.world.habitats.find(h=>h.reachable);await page.locator('#habitat-select').selectOption(h.id);d=await settle(page);
  await assertArchivedHandoff(page,d);
  const populated=d.placements;assert.ok(populated.some(p=>p.speciesId),'community renders generated organisms');
  const communityMetrics={members:populated.length,bytes:d.accountedBytes,...d.renderer};
  assert.ok(d.accountedBytes<64*1024*1024,'community prototype buffers stay inside the 64 MiB lab cap');
  assert.ok(d.renderer.calls<=100,'community batches variants instead of drawing every individual separately');
  const digestAtZero=d.dated.digest;
  await assertGrowthStage(page,d,'adult');
  for(const mode of ['nursery','lineage']){
    await page.locator('#lab-mode').selectOption(mode);d=await settle(page);
    await assertGrowthStage(page,d,'juvenile');
  }
  await page.locator('#lab-mode').selectOption('community');d=await settle(page);
  await assertGrowthStage(page,d,'adult');
  assert.equal(d.world.digest,initialWorld);assert.equal(d.dated.digest,digestAtZero);
  assert.deepEqual(d.placements,populated,'mode changes preserve Community placements and IDs');
  // Enter again with an adult preference: population, details and focus must be identical.
  const juvenilePreferenceCamera=(await inspect(page)).camera;
  await page.locator('#lab-mode').selectOption('nursery');await settle(page);
  await page.locator('#growth-stage').selectOption('adult');await settle(page);
  await page.locator('#lab-mode').selectOption('community');d=await settle(page);
  await assertGrowthStage(page,d,'adult');
  assert.deepEqual(d.placements,populated,'Community placements do not depend on the inspection preference');
  assert.equal(d.world.digest,initialWorld);assert.equal(d.dated.digest,digestAtZero);
  const adultPreferenceCamera=(await inspect(page)).camera;
  for(const key of ['target','position'])for(let i=0;i<3;i++)assert.ok(Math.abs(adultPreferenceCamera[key][i]-juvenilePreferenceCamera[key][i])<1e-4,'Community focus does not depend on the inspection preference');
  await page.locator('#lab-mode').selectOption('nursery');d=await settle(page);
  await assertGrowthStage(page,d,'adult');
  await page.locator('#growth-stage').selectOption('juvenile');await settle(page);
  await page.locator('#lab-mode').selectOption('community');d=await settle(page);
  await page.locator('#overhead-view').click();await settle(page);await shot(page,'03-community');
  const island=d.world.habitats.find(h=>!h.reachable);await page.locator('#habitat-select').selectOption(island.id);d=await settle(page);
  assert.equal(d.placements.filter(p=>p.speciesId).length,0,'dispersal blocks island organisms');
  await page.locator('#habitat-select').selectOption(h.id);await settle(page);
  d=await date(page,d.world.formationMyr-1);
  assert.equal(d.dated.stage,'unformed');assert.equal(d.placements.length,0);await shot(page,'04-unformed');
  d=await date(page,d.world.microbialMyr);
  await assertArchivedHandoff(page,d);
  assert.equal(d.dated.stage,'microbial');assert.equal(d.placements.filter(p=>p.speciesId).length,0);await shot(page,'05-microbial');
  d=await date(page,0);assert.equal(d.dated.digest,digestAtZero);assert.deepEqual(d.placements,populated);
  await page.locator('#lab-mode').selectOption('lineage');d=await settle(page);
  await assertGrowthStage(page,d,'juvenile');
  const graphLayout=await page.locator('#lineage-main-panel').evaluate(el=>{
    const box=el.getBoundingClientRect(),svg=el.querySelector('svg').getBoundingClientRect();
    return {width:box.width,right:box.right,top:box.top,svgRight:svg.right,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
  });
  assert.ok(graphLayout.width>600&&graphLayout.right<1150,'lineage occupies the main viewport outside the control sidebar');
  assert.ok(graphLayout.svgRight<=graphLayout.right&&graphLayout.scrollWidth<=graphLayout.clientWidth+1,'timeline is not clipped horizontally');
  const extinct=d.world.species.find(s=>s.deathMyr!==null);assert.ok(extinct);
  const node=page.locator('[data-species-id='+JSON.stringify(extinct.id)+']').first();
  assert.ok(await node.count(),'lineage provides actual clickable ancestor nodes');await node.click();d=await settle(page);
  assert.equal(d.selectedSpeciesId,extinct.id);await shot(page,'06-lineage');
  const descendant=d.world.species.find(s=>s.parentId===extinct.id);
  const descendantNode=page.locator('[data-species-id='+JSON.stringify(descendant.id)+']').first();
  await descendantNode.focus();await descendantNode.press('Enter');d=await settle(page);
  assert.equal(d.selectedSpeciesId,descendant.id,'lineage keyboard selection works on SVG rows');
  d=await date(page,extinct.birthMyr);assert.ok(d.dated.species.some(s=>s.id===extinct.id));
  d=await date(page,extinct.deathMyr);assert.ok(!d.dated.species.some(s=>s.id===extinct.id));
  await date(page,0);
  await page.locator('#lab-mode').selectOption('nursery');await settle(page);
  await page.locator('#ground-view').click();d=await settle(page);const beforeCamera=d.camera;
  await page.mouse.move(450,470);await page.mouse.down();await page.mouse.move(600,410,{steps:8});await page.mouse.up();await page.mouse.wheel(0,-180);await page.waitForTimeout(250);
  assert.notDeepEqual((await inspect(page)).camera,beforeCamera);
  const downloading=page.waitForEvent('download');
  // Orbit damping continues between browser tasks; capture and export in the same task.
  const exportState=await page.locator('#export-json').evaluate(button=>{
    const camera=window.__biosphereLab.camera;button.click();return {camera};
  });
  const download=await downloading;
  const file=path.join(out,'export.json');await download.saveAs(file);const json=JSON.parse(await readFile(file,'utf8'));
  assert.ok(json.world&&json.dated);assert.equal(json.world.digest,initialWorld);assert.ok(json.dated.dateNs);
  assert.deepEqual(Object.keys(json.camera).sort(),['aspect','far','fov','near','position','projectionMatrix','quaternion','target','up','zoom'].sort());
  assert.deepEqual(json.camera.position,exportState.camera.position,'export snapshots the current camera position');
  assert.deepEqual(json.camera.target,exportState.camera.target,'export snapshots the current orbit target');
  for(const [field,length] of [['position',3],['quaternion',4],['up',3],['target',3],['projectionMatrix',16]]){
    assert.equal(json.camera[field].length,length,`camera ${field} has the expected component count`);
    assert.ok(json.camera[field].every(Number.isFinite),`camera ${field} contains finite values`);
  }
  for(const field of ['fov','aspect','near','far','zoom'])assert.ok(Number.isFinite(json.camera[field]),`camera ${field} is finite`);
  const resourceRows=[];
  for(let i=0;i<7;i++){
    await page.locator('#biosphere-seed').fill('RESOURCE-'+i);await page.locator('#regenerate').click();d=await settle(page);
    resourceRows.push({bytes:d.accountedBytes,...d.renderer.memory});
  }
  assert.ok(Math.max(...resourceRows.map(r=>r.bytes))<64*1024*1024,'prototype cache stays inside proposed 64 MiB cap');
  assert.ok(resourceRows.at(-1).geometries<=resourceRows[0].geometries+8,'old world geometries released');
  await page.locator('#planet-profile').selectOption('airless');d=await settle(page);
  await assertArchivedHandoff(page,d);
  assert.equal(d.world.species.length,0);assert.equal(d.dated.stage,'sterile');await shot(page,'07-airless');
  await page.locator('#planet-profile').selectOption('arid');d=await settle(page);
  assert.equal(d.world.profile,'arid');assert.equal(d.world.species.length,24);await shot(page,'08-arid');
  await page.locator('#planet-profile').selectOption('cold');d=await settle(page);assert.equal(d.world.profile,'cold');
  await shot(page,'08-cold');
  const narrow=await browser.newPage({viewport:{width:390,height:844}});
  narrow.on('pageerror',e=>errors.push(e.message));await narrow.goto(base,{waitUntil:'networkidle'});await settle(narrow);
  assert.ok(await narrow.locator('#planet-profile').isVisible());
  assert.ok(await narrow.locator('#lab-mode').isVisible());await shot(narrow,'09-narrow');
  const narrowWorld=await inspect(narrow),creature=narrowWorld.world.species.find(s=>s.creature);
  assert.ok(creature);await narrow.locator('#species-select').selectOption(creature.id);
  await assertArchivedHandoff(narrow,await settle(narrow));
  await narrow.locator('#creature-inspect-notice').scrollIntoViewIfNeeded();
  await shot(narrow,'09-narrow-archived-handoff');
  await narrow.locator('#growth-stage').selectOption('juvenile');await settle(narrow);
  await narrow.locator('#lab-mode').selectOption('community');const narrowCommunity=await settle(narrow);
  await assertGrowthStage(narrow,narrowCommunity,'adult');
  await narrow.locator('#growth-stage-notice').scrollIntoViewIfNeeded();
  const noticeLayout=await narrow.locator('#growth-stage-notice').evaluate(el=>{
    const box=el.getBoundingClientRect(),panel=el.closest('.side-panel').getBoundingClientRect(),style=getComputedStyle(el);
    return {left:box.left,right:box.right,top:box.top,bottom:box.bottom,panelTop:panel.top,panelBottom:panel.bottom,fontSize:parseFloat(style.fontSize),scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};
  });
  assert.ok(noticeLayout.fontSize>=12&&noticeLayout.scrollWidth<=noticeLayout.clientWidth,'adult-only copy is readable and wraps at narrow widths');
  assert.ok(noticeLayout.left>=0&&noticeLayout.right<=390&&noticeLayout.top>=noticeLayout.panelTop&&noticeLayout.bottom<=noticeLayout.panelBottom,'complete explanation can be scrolled into the narrow panel');
  await shot(narrow,'09-narrow-community-growth');
  await narrow.locator('#lab-mode').selectOption('lineage');await settle(narrow);
  await assertGrowthStage(narrow,await inspect(narrow),'juvenile');
  assert.ok(await narrow.locator('#lineage-main-panel').isVisible());
  assert.ok(await narrow.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'narrow layout does not overflow horizontally');
  await shot(narrow,'10-narrow-lineage');await narrow.close();
  assert.deepEqual(errors,[]);
  const report={ok:true,base,samples,communityMetrics,resourceRows,errors};await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){
  primaryOperationFailed=true;
  throw error;
}finally{
  try{await browser.close();}catch(error){if(!primaryOperationFailed)throw error;}
}
