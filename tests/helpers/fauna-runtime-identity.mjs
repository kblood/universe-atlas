/** Independent acceptance checks for dated canonical runtime receipts. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export function compareFaunaRuntimeIdentity(control,candidate){
 assert.equal(candidate.body.id,control.body.id);assert.equal(candidate.date.offsetNs,control.date.offsetNs);
 for(const [name,run]of [['control',control],['candidate',candidate]])for(const [field,length]of [['bodyRelativeM',3],['heading',4]]){
  const vector=run[field];
  assert((Array.isArray(vector)||ArrayBuffer.isView(vector))&&vector.length===length,`${name} ${field} must contain exactly ${length} numeric components`);
  for(let i=0;i<length;i++)assert(typeof vector[i]==='number'&&Number.isFinite(vector[i]),`${name} ${field}[${i}] must be a finite number`);
 }
 const cameraPositionDeltaM=Math.hypot(...candidate.bodyRelativeM.map((v,i)=>v-control.bodyRelativeM[i]));
 const cameraQuaternionMaxComponentDelta=Math.max(...candidate.heading.map((v,i)=>Math.abs(v-control.heading[i])));
 assert(cameraPositionDeltaM<=1e-5,'matched body-relative camera within10 micrometres');assert(cameraQuaternionMaxComponentDelta<=1e-12,'matched orientation within floating-point normalization error');
 const a=new Map(control.faunaTrace.individuals.map(x=>[x.id,x])),b=new Map(candidate.faunaTrace.individuals.map(x=>[x.id,x]));
 assert.equal(a.size,control.faunaTrace.individuals.length,'control fauna trace has unique individual IDs');
 assert.equal(b.size,candidate.faunaTrace.individuals.length,'candidate fauna trace has unique individual IDs');
 assert.deepEqual([...b.keys()].sort(),[...a.keys()].sort(),'canonical population draw census');
 const controlDrawn=new Map(control.tiles.faunaDrawn.map(x=>[x.id,x])),candidateDrawn=new Map(candidate.tiles.faunaDrawn.map(x=>[x.id,x]));
 assert.equal(controlDrawn.size,control.tiles.faunaDrawn.length,'control drawn fauna has unique IDs');
 assert.equal(candidateDrawn.size,candidate.tiles.faunaDrawn.length,'candidate drawn fauna has unique IDs');
 assert.deepEqual([...candidateDrawn.keys()].sort(),[...controlDrawn.keys()].sort(),'actual drawn fauna IDs');
 let cameraVisible=0,shadowVisible=0;
 for(const [id,x] of a){const y=b.get(id);assert.deepEqual(y.position,x.position,`${id} canonical position`);assert.deepEqual(y.pose,x.pose,`${id} canonical dated pose`);
  assert.deepEqual(y.census.member,x.census.member,`${id} canonical individual`);assert.equal(y.cameraVisible,x.cameraVisible,`${id} camera visibility bound`);assert.equal(y.shadowVisible,x.shadowVisible,`${id} shadow visibility bound`);
  const controlItem=controlDrawn.get(id),candidateItem=candidateDrawn.get(id);assert.deepEqual(candidateItem?.genome,controlItem?.genome,`${id} actual drawn genome`);
  if(x.cameraVisible)cameraVisible++;if(x.shadowVisible)shadowVisible++;}
 const genomes=[...candidateDrawn.values()].filter(x=>b.get(x.id)?.cameraVisible).map(x=>createHash('sha256').update(JSON.stringify(x.genome)).digest('hex'));
 return {canonicalIds:a.size,drawnIds:candidateDrawn.size,positionsExact:true,datedPosesExact:true,censusExact:true,drawnGenomesExact:true,cameraPositionDeltaM,cameraQuaternionMaxComponentDelta,controlCameraVisible:cameraVisible,controlShadowVisible:shadowVisible,visibleDistinctGenomes:new Set(genomes).size,
  scope:'canonical identity and actual drawn-genome parity only; representation ownership and actual pixel drawing require separate checks'};
}
export function auditFaunaCoverage(rows,expectedIds){
 assert.equal(new Set(expectedIds).size,expectedIds.length,'expected fauna coverage IDs must not contain duplicates');
 const byId=new Map();for(const row of rows){assert(expectedIds.includes(row.id),'representation belongs to a canonical submitted individual');assert(Number.isFinite(row.low)&&Number.isFinite(row.high)&&row.low>=0&&row.high<=1&&row.high>=row.low);
  if(row.high===row.low)continue;const list=byId.get(row.id)??[];list.push(row);byId.set(row.id,list);}
 const tiers={};let overlappingTransitions=0;
 for(const id of expectedIds){const list=byId.get(id);assert(list?.length,`${id} has an active representation`);list.sort((a,b)=>a.low-b.low);let end=0;
  for(const row of list){assert.equal(row.low,end,`${id} half-open coverage has no overlap or hole`);end=row.high;tiers[row.tier]=(tiers[row.tier]??0)+1;}assert.equal(end,1,`${id} total coverage is complete`);if(list.length>1)overlappingTransitions++;}
 return {represented:byId.size,tiers,overlappingTransitions,coverageComplete:true,scope:'half-open screen-hash intervals; actual same-geometry GPU mask proof required separately'};
}
