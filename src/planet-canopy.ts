import * as THREE from 'three';
import type {Body,V3} from './catalog.ts';
import {ForestImpostors,type ForestFamilyPresentation} from './forest-impostor.ts';
import type {ForestTreeKind} from './forest-tree-family-library.ts';
import {ForestSlotAllocator,type ForestSlotRange} from './forest-slot-allocator.ts';
import {type ForestCensusPatch,FOREST_CENSUS_STRIDE} from './forest-census.ts';
import {type ForestPatchAddress,validateForestPatchAddress} from './forest-patch.ts';
import {treeQuaternion} from './tree-shape.ts';
import {quantizeForestCoverage} from './forest-coverage.ts';
import {PLANET_DETAIL} from './planet-detail.ts';
import {forestWaterIntervalContains,validForestWaterInterval,type ForestWaterInterval} from './forest-water-validity.ts';
import {TREE_ALLOMETRY_IDENTITY_CODE} from './tree-allometry.ts';

/** Far presentation for one canonical tree. A bare number is a presentation
 * code drawn at the canonical height with identity proportions. */
export type CanopyPresentation=number|{code:number;heightM:number;ratioCode:number};

const patchKey=(a:ForestPatchAddress)=>`${a.face}/${a.n}/${a.x}/${a.y}`;
const MAX_DIRTY_CURRENT_PATCH_KEYS=8192;
export function forestCellPatchKey(id:string){
  // Same result as destructuring id.split('/').map(Number), without the arrays.
  const a=id.indexOf('/'),b=a<0?-1:id.indexOf('/',a+1),c=b<0?-1:id.indexOf('/',b+1);
  if(c<0){const [face,n,x,y]=id.split('/').map(Number);return `${face}/${n}/${Math.floor(x/8)}/${Math.floor(y/8)}`;}
  const d=id.indexOf('/',c+1),x=Number(id.slice(b+1,c)),y=Number(d<0?id.slice(c+1):id.slice(c+1,d));
  return `${Number(id.slice(0,a))}/${Number(id.slice(a+1,b))}/${Math.floor(x/8)}/${Math.floor(y/8)}`;
}
type Installed={address:ForestPatchAddress;range:ForestSlotRange;ids:string[];water:number;family:string|null;waterInterval?:ForestWaterInterval};
type Request={id:number;keys:Set<string>;progressAt:number};
type SelectionApply={packed:Float64Array;offset:number;desired:Map<string,ForestPatchAddress>;order:string[];
  phase:'addresses'|'evictions'|'retries';iterator:MapIterator<string>|null;evictions:string[];workMs:number;workerMs:number};

/** Bounded host for complete census patches. prepare -> near ownership ->
 * finish is one render-frame transaction. Message callbacks only queue work. */
export class PlanetCanopy {
  readonly group=new THREE.Group();readonly renderer:ForestImpostors;
  private allocator:ForestSlotAllocator;
  private installed=new Map<string,Installed>();private slots=new Map<string,number>();
  private desired=new Map<string,ForestPatchAddress>();private order:string[]=[];
  private pending:ForestCensusPatch[]=[];private evictions:string[]=[];
  private retries=new Map<string,{attempts:number;after:number}>();
  private requestCursor=0;private retryWakeAt=Infinity;private selectionRetryAt=0;
  private worker:Worker|null=null;private ready=false;private disposed=false;
  private generation=0;private serial=0;private request:Request|null=null;
  private selection:{id:number;center:V3;started:number}|null=null;private context='';
  private selectionApply:SelectionApply|null=null;private selectionApplySliceMs=0;
  private family:string|null=null;private reuse:MapIterator<Installed>|null=null;private reusedPatches=0;
  private configuredAt=0;private terminalFailure=false;private timeouts=0;
  private streaming=false;
  private water=NaN;private configuredWater=NaN;
  private configuredRivers:Body['canonicalRivers'];private configuredHydrology:Body['hydrology'];
  private center=new THREE.Vector3(Infinity,Infinity,Infinity);
  private origin=new THREE.Vector3();private originReady=false;
  private bodyPositions:Float64Array;private heights:Float64Array;
  /** Canonical census height (10–22 m proxy); the drawn height is presentation. */
  private canonicalHeights:Float32Array;
  private presentationVersions:Uint32Array;
  private presentationKey='';private presentationVersion=0;
  private presentationResolve:(id:string,canonicalHeightM:number)=>CanopyPresentation=()=>0;
  private presentationRetag:MapIterator<[string,number]>|null=null;
  private presentationPassVersion=0;
  private presentationRetagged=0;private presentationSliceMs=0;
  private rebase:{origin:THREE.Vector3;positions:Float32Array;cursor:number}|null=null;
  // Slots owned by the near forest this frame and last frame. A slot freed or
  // reused since last frame was reset to zero ownership by retire/write.
  // Near-owned slots of this and the previous frame, in first-owned order
  // (insertion-ordered sets); `seenStamp[slot]===frameStamp` marks this frame's.
  private seen:number[]=[];private previous:number[]=[];private seenStamp:Uint32Array;private frameStamp=1;
  // Revision of the id -> slot map (install/remove), for owners caching slots.
  private slotVersion=0;
  // Inverse of `slots` (slot -> id) and a revision advanced only by installs:
  // a cached slot still holding its id, or a cached miss with no install
  // since, is still the answer of slotOf.
  private slotIds:(string|undefined)[];private installVersion=0;
  private position=new THREE.Vector3();private direction=new THREE.Vector3();
  private rotation=new THREE.Quaternion();private yaw=new THREE.Quaternion();
  private workerRestarts=0;private failures=0;private installedThisFrame=0;private installMs=0;private uploadBytes=0;
  private selectionMs=0;private selectionApplyMs=0;private capacityMisses=0;
  private nearPresentNotInCensus=0;private nearAbsentInCensus=0;
  private closeCandidates:string[]=[];private farForcedClose=0;
  // currentPatch is queried once in the near ownership gate and again inside
  // noteNear. Many canonical trees share each census patch, so keep this
  // read-only answer for the current prepare -> finish transaction.
  private frameCurrentPatches=new Map<string,boolean>();
  private patchLookupCacheHits=0;private patchLookupCacheMisses=0;
  private currentPatchVersion=0;
  private currentPatchEpoch=0;
  // Revision of every host answer the near loop reads (currentPatch, slot
  // membership, handoff pairing, close bounds). A near owner may replay its
  // previous frame only while this, and its own inputs, are unchanged.
  private nearStateVersion=0;
  private repeatNear=false;private repeatCounts=[0,0];private repeatClose:string[]=[];
  private dirtyCurrentPatchKeys=new Map<string,number>();
  private body:Body;
  private invalidateCurrentPatchAnswers(key?:string){
    this.currentPatchVersion++;this.nearStateVersion++;
    if(key){
      if(!this.dirtyCurrentPatchKeys.has(key)&&this.dirtyCurrentPatchKeys.size>=MAX_DIRTY_CURRENT_PATCH_KEYS){
        this.currentPatchEpoch++;this.dirtyCurrentPatchKeys.clear();return;
      }
      this.dirtyCurrentPatchKeys.set(key,this.currentPatchVersion);return;
    }
    this.currentPatchEpoch++;this.dirtyCurrentPatchKeys.clear();
  }
  /** Wall-clock budget (ms) of each bounded work slice in prepare() (selection decode, reuse, evictions,
   * installs, presentation retag, rebase, request scan). Production keeps 2 ms. Tests that verify the
   * deterministic operation quotas set it to Infinity (a non-timing hook), so machine load cannot cut a
   * slice short; the deadline itself is tested with an injected clock. */
  sliceMs=2;
  /** Monotonic millisecond clock behind every time read of this host: the work-slice deadlines, the 10 s worker
   * watchdogs and the retry back-offs. Production keeps performance.now(). Tests inject a manual clock (a
   * non-timing hook) so no assertion depends on how fast the machine runs or how loaded it is. */
  clock:()=>number=()=>performance.now();
  constructor(body:Body,capacity=229376){
    this.body=body;this.allocator=new ForestSlotAllocator(capacity);this.renderer=new ForestImpostors(capacity);
    this.bodyPositions=new Float64Array(capacity*3);this.heights=new Float64Array(capacity);this.canonicalHeights=new Float32Array(capacity);
    this.presentationVersions=new Uint32Array(capacity);this.slotIds=new Array<string|undefined>(capacity).fill(undefined);this.seenStamp=new Uint32Array(capacity);
    this.renderer.mesh.scale.setScalar(1/body.radiusM);this.group.add(this.renderer.mesh);this.group.name='Complete canonical canopy';this.group.visible=false;
  }
  /** Persistent CPU-only host arrays and current rebase scratch. Map/set/
   * string/worker runtime heap is not a byte-exact measurable buffer. */
  memoryUsage(){return {hostPersistentCpuBytes:this.bodyPositions.byteLength+this.heights.byteLength+this.canonicalHeights.byteLength+
      this.presentationVersions.byteLength+this.seenStamp.byteLength+this.renderer.memorySidecarBytes(),
    hostScratchCpuBytes:this.rebase?.positions.byteLength??0,hostScratchPeakCpuBytes:this.renderer.positions.array.byteLength};}
  canonicalHeightBytes(){return this.canonicalHeights.byteLength;}
  /** The near owner supplies its existing dated catalogue and adopted library.
   * Replacement touches bounded parameter slices, never population identity. */
  setPresentation(key:string,resolve:(id:string,canonicalHeightM:number)=>CanopyPresentation,families:ReadonlyMap<ForestTreeKind,ForestFamilyPresentation>){
    if(key===this.presentationKey)return;
    this.renderer.setFamilyPresentations(families);
    this.presentationKey=key;this.presentationResolve=resolve;
    this.presentationVersion++;this.nearStateVersion++;
    if(this.presentationVersion>0xffffffff){this.presentationVersions.fill(0);this.presentationVersion=1;}
    // Keep the cursor moving under rapid date/library changes. Restarting at
    // the first slot on every key change can starve the far end indefinitely.
    if(!this.presentationRetag){this.presentationRetag=this.slots.entries();this.presentationPassVersion=this.presentationVersion;}
    this.presentationRetagged=0;
  }
  private tagPresentation(id:string,index:number){
    if(this.presentationVersions[index]===this.presentationVersion)return;
    const canonical=this.canonicalHeights[index],value=this.presentationResolve(id,canonical);
    const presentation=typeof value==='number'?{code:value,heightM:canonical,ratioCode:TREE_ALLOMETRY_IDENTITY_CODE}:value;
    this.renderer.setPresentation(index,presentation.code);
    this.renderer.setAllometry(index,presentation.heightM,presentation.ratioCode);
    // A rebase already past this slot copied the previous drawn height.
    if(this.rebase&&index<this.rebase.cursor)this.rebase.positions[index*4+3]=this.renderer.positions.getW(index);
    this.presentationVersions[index]=this.presentationVersion;this.presentationRetagged++;this.nearStateVersion++;
  }
  private start(){
    if(this.disposed||typeof Worker==='undefined')return;
    try{
      const worker=new Worker(new URL('./forest-census-worker.ts',import.meta.url),{type:'module'});this.worker=worker;
      worker.onmessage=({data})=>{if(this.worker===worker){try{this.receive(data);}catch{this.failWorker(worker);}}};
      worker.onerror=e=>{e.preventDefault();this.failWorker(worker);};worker.onmessageerror=()=>this.failWorker(worker);
      this.configure(true);
    }catch{this.worker=null;this.failures++;this.terminalFailure=true;this.streaming=false;this.group.visible=false;this.invalidateCurrentPatchAnswers();}
  }
  private configure(forceBody=false){
    const sameBody=this.configuredRivers===this.body.canonicalRivers&&this.configuredHydrology===this.body.hydrology;
    const family=!forceBody&&sameBody?this.family:null;
    this.configuredWater=this.water;this.configuredRivers=this.body.canonicalRivers;this.configuredHydrology=this.body.hydrology;
    this.generation++;this.configuredAt=this.clock();this.ready=false;this.context='';this.request=null;this.selection=null;this.selectionApply=null;this.pending=[];this.retries.clear();this.reuse=null;this.reusedPatches=0;this.invalidateCurrentPatchAnswers();
    // Patch addresses depend on position, not water. Keep the existing window.
    if(!this.order.length)this.center.set(Infinity,Infinity,Infinity);
    this.requestCursor=0;this.retryWakeAt=Infinity;this.selectionRetryAt=0;
    this.worker?.postMessage({type:'configure',generation:this.generation,...(family?{family}:{body:this.body}),waterLevelM:this.configuredWater});
  }
  private failWorker(worker:Worker){
    if(this.worker!==worker)return;worker.terminate();this.worker=null;this.ready=false;this.request=null;this.selection=null;this.selectionApply=null;this.pending=[];this.reuse=null;this.failures++;this.invalidateCurrentPatchAnswers();
    if(this.workerRestarts<1){this.workerRestarts++;this.start();}
    else{this.terminalFailure=true;this.streaming=false;this.group.visible=false;}
  }
  private receive(data:any){
    if(!data||!Number.isSafeInteger(data.generation))throw new Error('Invalid census response');
    if(data.generation!==this.generation)return;
    if(data.type==='ready'){
      if(typeof data.context!=='string'||data.context.length!==64||data.n!==Math.ceil(2*this.body.radiusM/18))throw new Error('Invalid census ready');
      if(data.family!==undefined&&(typeof data.family!=='string'||!/^[a-f0-9]{64}$/.test(data.family)))throw new Error('Invalid census family');
      this.ready=true;this.context=data.context;this.family=data.family??null;this.invalidateCurrentPatchAnswers();
      this.reuse=this.family?this.installed.values():null;return;
    }
    if(data.type==='error'){
      if(data.phase==='configure'){if(this.worker)this.failWorker(this.worker);return;}
      if(data.phase==='selection'&&data.requestId===this.selection?.id){this.selection=null;this.selectionApply=null;this.selectionRetryAt=this.clock()+2000;this.failures++;return;}
      if(this.request&&data.requestId===this.request.id){
        // Completed replies have already left this set and remain installable.
        for(const key of this.request.keys){const attempts=(this.retries.get(key)?.attempts??0)+1,after=attempts>=3?Infinity:this.clock()+1000*2**attempts;
          this.retries.set(key,{attempts,after});this.retryWakeAt=Math.min(this.retryWakeAt,after);}
        this.request=null;this.failures++;
      }
      return;
    }
    if(data.context!==this.context)return;
    if(data.type==='selection'){
      const selection=this.selection;if(!selection||data.requestId!==selection.id)return;
      if(!(data.packed instanceof Float64Array)||data.packed.length%4||data.packed.length>32768*4||!Number.isFinite(data.selectionMs)||data.selectionMs<0)throw new Error('Invalid census selection');
      if(!this.selectionApply)this.selectionApply={packed:data.packed,offset:0,desired:new Map(),order:[],phase:'addresses',iterator:null,evictions:[],workMs:0,workerMs:data.selectionMs};
      selection.started=this.clock();return;
    }
    const request=this.request;if(data.type!=='patches'||!request||data.requestId!==request.id)return;
    request.progressAt=this.clock();
    if(!Array.isArray(data.patches)||data.patches.length>8||this.pending.length+data.patches.length>64)throw new Error('Census queue limit');
    for(const p of data.patches as ForestCensusPatch[]){
      validateForestPatchAddress(p.address);const key=patchKey(p.address);
      const tested=Math.min(8,p.address.n-p.address.x*8)*Math.min(8,p.address.n-p.address.y*8);
      if(!request.keys.delete(key)||p.context!==this.context||!(p.records instanceof Float64Array)||p.records.length!==p.present*FOREST_CENSUS_STRIDE||
        !Number.isInteger(p.present)||p.present<0||p.present>64||p.testedCells!==tested||
        !Number.isInteger(p.candidates)||p.candidates<p.present||p.candidates>tested||!Number.isInteger(p.representatives)||p.representatives<0||p.representatives>p.present)throw new Error('Invalid census patch');
      if(p.waterInterval!==undefined&&(!validForestWaterInterval(p.waterInterval)||!forestWaterIntervalContains(p.waterInterval,this.configuredWater)))throw new Error('Invalid census water interval');
      const offsets=new Set<number>();let representatives=0;
      for(let i=0;i<p.records.length;i+=FOREST_CENSUS_STRIDE){
        const r=p.records.subarray(i,i+FOREST_CENSUS_STRIDE),offset=r[0];
        if(!Array.from(r).every(v=>Number.isFinite(Math.fround(v)))||!Number.isInteger(offset)||offset<0||offset>63||offsets.has(offset)||
          p.address.x*8+offset%8>=p.address.n||p.address.y*8+Math.floor(offset/8)>=p.address.n||
          Math.abs(Math.hypot(r[1],r[2],r[3])-1)>1e-6||r[4]<0||r[4]>=1||r[5]<10||r[5]>22||r[6]<0||r[6]>=Math.PI*2||![0,1].includes(r[8]))throw new Error('Invalid census record');
        offsets.add(offset);representatives+=r[8];
      }
      if(representatives!==p.representatives)throw new Error('Invalid census representative count');
      this.pending.push(p);
    }
    if(data.done){if(request.keys.size)throw new Error('Incomplete census batch');this.request=null;}
  }
  private applySelectionSlice(started:number){
    const apply=this.selectionApply,selection=this.selection;if(!apply||!selection)return;
    const sliceStart=this.clock();let steps=0;
    while(steps++<512&&this.clock()-started<this.sliceMs){
      if(apply.phase==='addresses'){
        if(apply.offset<apply.packed.length){
          const i=apply.offset,a=apply.packed,address={face:a[i],n:a[i+1],x:a[i+2],y:a[i+3]};validateForestPatchAddress(address);
          if(address.n!==Math.ceil(2*this.body.radiusM/18))throw new Error('Census selection grid mismatch');
          const key=patchKey(address);if(apply.desired.has(key))throw new Error('Duplicate census patch');
          apply.desired.set(key,address);apply.order.push(key);apply.offset+=4;continue;
        }
        apply.phase='evictions';apply.iterator=this.installed.keys();
      }
      if(apply.phase==='evictions'){
        const next=apply.iterator!.next();if(!next.done){if(!apply.desired.has(next.value))apply.evictions.push(next.value);continue;}
        apply.phase='retries';apply.iterator=this.retries.keys();
      }
      const next=apply.iterator!.next();if(!next.done){if(!apply.desired.has(next.value))this.retries.delete(next.value);continue;}
      this.desired=apply.desired;this.order=apply.order;this.evictions=apply.evictions;this.requestCursor=0;
      this.center.set(...selection.center);this.selectionMs=apply.workerMs;this.selection=null;this.selectionApply=null;break;
    }
    this.selectionApplySliceMs=this.clock()-sliceStart;apply.workMs+=this.selectionApplySliceMs;
    this.selectionApplyMs=apply.workMs;selection.started=this.clock();
  }
  private remove(key:string){
    const patch=this.installed.get(key);if(!patch)return 0;
    for(let i=0;i<patch.ids.length;i++){
      const index=patch.range.start+i;this.slots.delete(patch.ids[i]);this.slotIds[index]=undefined;
      this.renderer.retire(index);
      this.presentationVersions[index]=0;
      if(this.rebase)this.rebase.positions.fill(0,index*4,index*4+4);
    }
    this.allocator.free(patch.range);this.installed.delete(key);this.slotVersion++;this.invalidateCurrentPatchAnswers(key);return patch.ids.length;
  }
  private install(patch:ForestCensusPatch){
    const key=patchKey(patch.address);if(!this.desired.has(key))return;
    if(this.selectionApply&&this.selectionApply.phase!=='addresses'&&!this.selectionApply.desired.has(key))return;
    let range=this.allocator.allocate(patch.present);
    // A full cache must not pin stale water patches forever. Retire and retry
    // within this same frame transaction; if it still cannot fit, that entire
    // patch becomes missing and the existing near/legacy path remains owner.
    if(!range&&this.installed.has(key)){
      this.remove(key);range=this.allocator.allocate(patch.present);
    }
    if(!range){const after=this.clock()+1000;this.capacityMisses++;this.retries.set(key,{attempts:1,after});this.retryWakeAt=Math.min(this.retryWakeAt,after);return;}
    this.remove(key);const ids:string[]=[];this.slotVersion++;this.installVersion++;
    for(let i=0;i<patch.present;i++){
      const r=patch.records.subarray(i*FOREST_CENSUS_STRIDE,(i+1)*FOREST_CENSUS_STRIDE),index=range.start+i,offset=r[0],a=patch.address;
      const id=`${a.face}/${a.n}/${a.x*8+offset%8}/${a.y*8+Math.floor(offset/8)}`;ids.push(id);this.slots.set(id,index);this.slotIds[index]=id;
      this.direction.set(r[1],r[2],r[3]);this.position.copy(this.direction).multiplyScalar(this.body.radiusM+r[7]);
      this.position.toArray(this.bodyPositions,index*3);this.heights[index]=r[7];this.canonicalHeights[index]=r[5];
      if(this.rebase)this.rebase.positions.set([this.position.x-this.rebase.origin.x,this.position.y-this.rebase.origin.y,this.position.z-this.rebase.origin.z,r[5]],index*4);
      this.position.sub(this.origin);treeQuaternion(this.direction,r[6],this.rotation,this.yaw);
      this.renderer.write(index,this.position,r[5],this.rotation,r[4],r[7]);
      this.presentationVersions[index]=0;this.tagPresentation(id,index);
    }
    this.installed.set(key,{address:patch.address,range,ids,water:this.configuredWater,family:this.family,waterInterval:patch.waterInterval});this.invalidateCurrentPatchAnswers(key);this.retries.delete(key);this.installedThisFrame+=patch.present;
  }
  /** Call after the near render origin is chosen, before the near draw loop. */
  prepare(eye:THREE.Vector3,ground:V3,altitudeM:number,water:number,enabled:boolean,immersive:boolean,nearOrigin:THREE.Vector3){
    if(!Number.isFinite(water))throw new Error('Canopy water level must be finite');
    this.frameCurrentPatches.clear();this.patchLookupCacheHits=0;this.patchLookupCacheMisses=0;
    const now=this.clock();
    if(this.worker&&(!this.ready&&now-this.configuredAt>10000||this.request&&now-this.request.progressAt>10000||this.selection&&!this.selectionApply&&now-this.selection.started>10000)){
      this.timeouts++;this.failWorker(this.worker);
    }
    const previousVisible=this.group.visible,previousWater=this.water;
    this.streaming=enabled&&!immersive&&!this.terminalFailure&&altitudeM<PLANET_DETAIL.forestStreamAltitudeM;
    this.group.visible=this.streaming&&altitudeM<PLANET_DETAIL.forestPrepareAltitudeM;
    if(previousVisible!==this.group.visible)this.invalidateCurrentPatchAnswers();
    this.installedThisFrame=0;this.installMs=0;this.uploadBytes=0;this.seen.length=0;
    if(++this.frameStamp>0xffffffff){this.seenStamp.fill(0);this.frameStamp=1;}
    this.nearPresentNotInCensus=0;this.nearAbsentInCensus=0;this.closeCandidates.length=0;this.farForcedClose=0;this.repeatNear=false;
    if(!this.streaming)return false;
    this.renderer.uniforms.treeRuntime.value=1;
    this.renderer.uniforms.treeAltitudeCoverage.value=1-THREE.MathUtils.smoothstep(altitudeM,3000,3500);
    this.renderer.uniforms.treeWater.value=water;this.renderer.uniforms.treeHasWater.value=Number(this.body.water>0);
    if(!this.originReady){this.origin.set(...ground).multiplyScalar(this.body.radiusM);this.originReady=true;}
    this.water=water;if(previousWater!==water)this.invalidateCurrentPatchAnswers();
    const bodyChanged=this.configuredRivers!==this.body.canonicalRivers||this.configuredHydrology!==this.body.hydrology;
    // One configuration in flight. Target water still updates the shader every
    // frame; replies are validated against their configured water snapshot.
    if(this.worker&&this.ready&&(water!==this.configuredWater||bodyChanged)){try{this.configure();}catch{this.failWorker(this.worker);}}
    if(bodyChanged&&this.family!==null){this.family=null;this.invalidateCurrentPatchAnswers();}
    if(!this.worker&&this.failures===0)this.start();
    if(this.ready&&this.worker&&!this.selection&&this.clock()>=this.selectionRetryAt&&this.direction.set(...ground).distanceTo(this.center)*this.body.radiusM>150){
      this.selection={id:++this.serial,center:[...ground],started:this.clock()};
      try{this.worker.postMessage({type:'select',generation:this.generation,requestId:this.selection.id,center:ground,rangeM:4500});}catch{this.failWorker(this.worker);}
    }
    const started=this.clock();let work=0;this.selectionApplySliceMs=0;
    try{this.applySelectionSlice(started);}catch{if(this.worker)this.failWorker(this.worker);}
    // Retag only after the worker confirms the immutable body/version family.
    // Bound metadata work too; no tree transform/ownership writes are needed.
    while(this.reuse&&work<512&&this.clock()-started<this.sliceMs){
      const next=this.reuse.next();if(next.done){this.reuse=null;break;}work++;
      const patch=next.value;
      if(patch.water!==water&&patch.family===this.family&&forestWaterIntervalContains(patch.waterInterval,water)){
        patch.water=water;this.reusedPatches++;this.invalidateCurrentPatchAnswers(patchKey(patch.address));
      }
    }
    while(this.evictions.length&&work<512&&this.clock()-started<this.sliceMs){
      const key=this.evictions[this.evictions.length-1],count=this.installed.get(key)?.ids.length??0;if(count>512-work)break;
      this.evictions.pop();if(!this.desired.has(key))work+=Math.max(1,this.remove(key));
    }
    while(this.pending.length&&work<512&&this.clock()-started<this.sliceMs){
      const patch=this.pending[0],cost=Math.max(1,patch.present+(this.installed.get(patchKey(patch.address))?.ids.length??0));if(cost>512-work)break;
      this.pending.shift();this.install(patch);work+=cost;
    }
    this.installMs=this.clock()-started;
    // Nearby handoffs are updated on demand below. Other retained trees use a
    // bounded slice, so a dated catalogue/library change cannot block a frame.
    const presentationStarted=this.clock();let presentationCount=0;
    while(this.presentationRetag&&presentationCount++<2048&&this.clock()-presentationStarted<this.sliceMs){
      const next=this.presentationRetag.next();if(next.done){
        if(this.presentationPassVersion!==this.presentationVersion){this.presentationRetag=this.slots.entries();this.presentationPassVersion=this.presentationVersion;}
        else this.presentationRetag=null;
        break;
      }
      this.tagPresentation(next.value[0],next.value[1]);
    }
    this.presentationSliceMs=this.clock()-presentationStarted;
    if(!this.rebase&&this.position.copy(eye).multiplyScalar(this.body.radiusM).distanceTo(this.origin)>8000){
      this.rebase={origin:this.position.clone(),positions:new Float32Array(this.renderer.positions.array.length),cursor:0};
    }
    if(this.rebase){
      const r=this.rebase,started=this.clock();let count=0;
      while(r.cursor<this.renderer.mesh.geometry.instanceCount&&count++<2048&&this.clock()-started<this.sliceMs){
        const index=r.cursor++,height=this.renderer.positions.getW(index);
        if(height>0)r.positions.set([this.bodyPositions[index*3]-r.origin.x,this.bodyPositions[index*3+1]-r.origin.y,this.bodyPositions[index*3+2]-r.origin.z,height],index*4);
      }
      if(r.cursor>=this.renderer.mesh.geometry.instanceCount){this.origin.copy(r.origin);this.uploadBytes+=this.renderer.replacePositions(r.positions);this.rebase=null;this.nearStateVersion++;}
    }
    this.group.position.copy(this.origin).multiplyScalar(1/this.body.radiusM).sub(nearOrigin);
    if(this.ready&&this.worker&&!this.request&&!this.pending.length&&!this.selection&&!this.reuse){
      const now=this.clock(),addresses:ForestPatchAddress[]=[];
      if(now>=this.retryWakeAt){this.requestCursor=0;this.retryWakeAt=Infinity;}
      let inspected=0;
      while(this.requestCursor<this.order.length&&addresses.length<64&&inspected++<512&&this.clock()-started<this.sliceMs){
        const key=this.order[this.requestCursor++],installed=this.installed.get(key);if(installed?.water===water&&installed.family===this.family)continue;
        const after=this.retries.get(key)?.after??0;if(after>now){this.retryWakeAt=Math.min(this.retryWakeAt,after);continue;}
        addresses.push(this.desired.get(key)!);
      }
      if(addresses.length){this.request={id:++this.serial,keys:new Set(addresses.map(patchKey)),progressAt:this.clock()};
        try{this.worker.postMessage({type:'patches',generation:this.generation,requestId:this.request.id,addresses});}catch{this.failWorker(this.worker);}}
    }
    return this.group.visible;
  }
  currentPatch(key:string){
    const cached=this.frameCurrentPatches.get(key);
    if(cached!==undefined){this.patchLookupCacheHits++;return cached;}
    this.patchLookupCacheMisses++;
    const patch=this.installed.get(key),current=this.group.visible&&this.ready&&patch?.water===this.water&&patch.family===this.family;
    this.frameCurrentPatches.set(key,current);return current;
  }
  currentPatchRevision(){return this.currentPatchVersion;}
  /** Slot of a canonical id, or -1; valid while slotRevision() is unchanged. */
  slotOf(id:string){return this.slots.get(id)??-1;}
  slotRevision(){return this.slotVersion;}
  installRevision(){return this.installVersion;}
  /** Whether `slot` currently holds `id` (then slotOf(id)===slot). */
  slotHolds(slot:number,id:string){return this.slotIds[slot]===id;}
  /** First element of nearFrameState(): changes with any answer of currentPatch,
   * canHandoff or observeClose (and with visibility and water). */
  nearStateRevision(){return this.nearStateVersion;}
  /** Changes whenever any near-loop answer or the drawn state it gates may
   * change; includes visibility, streaming and the water bucket. */
  nearFrameState(){return [this.nearStateVersion,Number(this.group.visible),Number(this.streaming),this.water] as const;}
  /** Replace this frame's near ownership pass with the previous frame's. Only
   * valid when the owner's inputs and nearFrameState() match that frame. */
  repeatNearFrame(){
    if(!this.streaming)return;
    this.repeatNear=true;[this.nearPresentNotInCensus,this.nearAbsentInCensus]=this.repeatCounts;
    this.closeCandidates.length=0;for(const id of this.repeatClose)this.closeCandidates.push(id);
  }
  currentPatchChanges(){return {globalRevision:this.currentPatchEpoch,revision:this.currentPatchVersion,keys:[...this.dirtyCurrentPatchKeys.entries()] as [string,number][]};}
  acknowledgeCurrentPatchChanges(snapshot:{globalRevision:number;revision:number;keys:readonly (readonly [string,number])[]}){
    if(snapshot.globalRevision!==this.currentPatchEpoch)return;
    for(const [key,version] of snapshot.keys)if(this.dirtyCurrentPatchKeys.get(key)===version)this.dirtyCurrentPatchKeys.delete(key);
  }
  presentationSample(id:string){
    const index=this.slots.get(id);if(index===undefined)return null;
    const allometry=this.renderer.allometry(index);
    return {id,heightM:allometry.heightM,canonicalHeightM:this.canonicalHeights[index],ratioCode:allometry.ratioCode,crownRatio:allometry.crownRatio,trunkRatio:allometry.trunkRatio,
      groundHeightM:this.heights[index],code:this.renderer.parameters.getZ(index),
      current:this.presentationVersions[index]===this.presentationVersion,ownership:this.renderer.ownership.getX(index)};
  }
  /** `treeHeightM` and `ratioCode` are the near tree's rendered dimensions. */
  canHandoff(id:string,height:number,key=forestCellPatchKey(id),treeHeightM?:number,presentationCode=0,ratioCode?:number){
    const index=this.slots.get(id);
    // Canonical shape is independent of water. Matching roots may keep pairing
    // while current near absence/submersion suppresses obsolete far presence.
    if(!this.group.visible||index===undefined||this.installed.get(key)?.family!==this.family||Math.abs(this.heights[index]-height)>=1e-6)return false;
    this.tagPresentation(id,index);
    return (treeHeightM===undefined||Math.abs(this.renderer.positions.getW(index)-treeHeightM)<1e-5)&&
      (ratioCode===undefined||this.renderer.allometry(index).ratioCode===ratioCode)&&
      this.presentationVersions[index]===this.presentationVersion&&this.renderer.parameters.getZ(index)===presentationCode;
  }
  noteNear(id:string,key:string,present:boolean,water:number){
    if(!this.group.visible)return;
    this.noteNearSlot(this.slotOf(id),water===this.water&&this.currentPatch(key),present,water);
  }
  /** noteNear with the caller's cached slot and currentPatch answer. */
  noteNearSlot(slot:number,current:boolean,present:boolean,water:number){
    if(!this.group.visible)return;
    if(water===this.water&&current){
      if(present&&slot<0)this.nearPresentNotInCensus++;
      if(!present&&slot>=0)this.nearAbsentInCensus++;
    }
    if(!present&&water===this.water)this.ownSlot(slot,1);
  }
  own(id:string,coverage:number){this.ownSlot(this.slotOf(id),coverage);}
  ownSlot(slot:number,coverage:number){
    if(!this.group.visible||slot<0)return;
    this.renderer.setOwnership(slot,quantizeForestCoverage(coverage));
    if(this.seenStamp[slot]!==this.frameStamp){this.seenStamp[slot]=this.frameStamp;this.seen.push(slot);}
  }
  /** Called for nearby canonical candidates, including unresolved near samples.
   * Only this bounded neighbourhood needs the exact rotated-bound check. */
  observeClose(id:string,eye:THREE.Vector3){
    if(!this.group.visible)return;const index=this.slots.get(id);if(index===undefined)return;
    const height=this.renderer.positions.getW(index);if(height<=0||this.body.water>0&&this.heights[index]<=this.water)return;
    this.rotation.fromArray(this.renderer.rotations.array,index*4);
    this.renderer.proxyBounds(index,this.position,this.direction);
    this.position.applyQuaternion(this.rotation);
    this.position.x+=this.bodyPositions[index*3]-eye.x*this.body.radiusM;
    this.position.y+=this.bodyPositions[index*3+1]-eye.y*this.body.radiusM;
    this.position.z+=this.bodyPositions[index*3+2]-eye.z*this.body.radiusM;
    const radius=this.direction.length();
    if(this.position.length()<=radius*1.1)this.closeCandidates.push(id);
  }
  finish(){
    if(!this.streaming)return;
    if(!this.repeatNear){
      // A repeated frame owns exactly `previous` again at unchanged levels.
      const stamp=this.frameStamp,seenStamp=this.seenStamp;
      for(const index of this.previous)if(seenStamp[index]!==stamp)this.renderer.setOwnership(index,0);
      const old=this.previous;this.previous=this.seen;this.seen=old;
      this.repeatCounts[0]=this.nearPresentNotInCensus;this.repeatCounts[1]=this.nearAbsentInCensus;
      this.repeatClose.length=0;for(const id of this.closeCandidates)this.repeatClose.push(id);
    }
    this.repeatNear=false;this.uploadBytes+=this.renderer.commit();
    const edge=quantizeForestCoverage(this.renderer.uniforms.treeAltitudeCoverage.value);
    for(const id of this.closeCandidates){const index=this.slots.get(id);if(index!==undefined&&this.renderer.ownership.array[index]<edge)this.farForcedClose++;}
  }
  diagnostics(){return {enabled:this.group.visible,streaming:this.streaming,ready:this.ready,water:this.water,configuredWater:this.configuredWater,context:this.context,family:this.family,reusedPatches:this.reusedPatches,reusePending:!!this.reuse,generation:this.generation,patches:this.installed.size,trees:this.slots.size,
    selectedPatches:this.order.length,queuedPatches:this.pending.length,jobsInFlight:Number(!!this.request),selectionPending:!!this.selection,
    installedThisFrame:this.installedThisFrame,installMs:this.installMs,selectionMs:this.selectionMs,selectionApplyMs:this.selectionApplyMs,selectionApplySliceMs:this.selectionApplySliceMs,selectionApplyPending:!!this.selectionApply,uploadBytes:this.uploadBytes,
    failures:this.failures,workerRestarts:this.workerRestarts,terminalFailure:this.terminalFailure,timeouts:this.timeouts,capacityMisses:this.capacityMisses,slots:this.allocator.diagnostics(),rebasePending:!!this.rebase,currentPatchRevision:this.currentPatchVersion,
    nearPresentNotInCensus:this.nearPresentNotInCensus,nearAbsentInCensus:this.nearAbsentInCensus,
    farForcedClose:this.farForcedClose,closeCandidateScope:'current near selection',
    presentation:{key:this.presentationKey,version:this.presentationVersion,pending:!!this.presentationRetag,retagged:this.presentationRetagged,sliceMs:this.presentationSliceMs,versionBytes:this.presentationVersions.byteLength},
    patchLookupCache:{hits:this.patchLookupCacheHits,misses:this.patchLookupCacheMisses,keys:this.frameCurrentPatches.size},
    attributeBytes:this.renderer.positions.array.byteLength+this.renderer.rotations.array.byteLength+this.renderer.parameters.array.byteLength+this.renderer.ownership.array.byteLength,
    retainedCoordinateBytes:this.bodyPositions.byteLength+this.heights.byteLength,canonicalHeightBytes:this.canonicalHeights.byteLength,
    rebaseBufferBytes:this.rebase?.positions.byteLength??0};}
  dispose(){this.disposed=true;this.invalidateCurrentPatchAnswers();this.group.visible=false;this.worker?.terminate();this.worker=null;this.renderer.dispose();this.installed.clear();this.slots.clear();this.slotIds.fill(undefined);this.slotVersion++;this.installVersion++;this.pending=[];this.group.removeFromParent();}
}
