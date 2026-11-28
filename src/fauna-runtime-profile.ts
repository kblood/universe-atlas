/** Opt-in attribution only. Ground timing adds timer overhead to each sample;
 * whole-frame comparisons must use a separate uninstrumented capture. */
export type FaunaRuntimePhase='controller'|'ground'|'pose'|'palette'|'submit'|'stream'|'ownership'|'workerDispatch';
export class FaunaRuntimeProfile {
  private totals:Record<FaunaRuntimePhase,{calls:number;ms:number}>=Object.fromEntries(
    ['controller','ground','pose','palette','submit','stream','ownership','workerDispatch'].map(key=>[key,{calls:0,ms:0}])) as Record<FaunaRuntimePhase,{calls:number;ms:number}>;
  private frames=0;
  readonly enabled:boolean;private clock:()=>number;
  constructor(enabled=false,clock=()=>performance.now()){this.enabled=enabled;this.clock=clock;}
  start(){
    if(!this.enabled)return 0;
    const start=this.clock();
    if(!Number.isFinite(start)||start<0)throw new RangeError('Fauna runtime profile start time must be finite and non-negative');
    return start;
  }
  end(phase:FaunaRuntimePhase,start:number){
    if(!this.enabled)return;
    if(!Object.hasOwn(this.totals,phase))throw new Error('Unknown fauna runtime profile phase');
    if(!Number.isFinite(start)||start<0)throw new RangeError('Fauna runtime profile start time must be finite and non-negative');
    const end=this.clock();
    if(!Number.isFinite(end)||end<0)throw new RangeError('Fauna runtime profile end time must be finite and non-negative');
    const duration=end-start;
    if(!Number.isFinite(duration)||duration<0)throw new RangeError('Fauna runtime profile duration must be finite and non-negative');
    const row=this.totals[phase],nextMs=row.ms+duration;
    if(!Number.isFinite(nextMs))throw new RangeError('Fauna runtime profile accumulated time must remain finite');
    row.calls++;row.ms=nextMs;
  }
  frame(){if(this.enabled)this.frames++;}
  snapshot(){return {enabled:this.enabled,frames:this.frames,phases:Object.fromEntries(Object.entries(this.totals).map(([key,row])=>[key,{...row}]))};}
}
