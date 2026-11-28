/** Stable cycle coordinates for one phase-slider interaction. */
export interface ComposerPhaseCycle{readonly start:number;readonly period:number}
const clampTime=(time:number)=>Math.max(0,Math.min(120,time));

/** Snapshot once at interaction start, not after seeking to the cycle's endpoint. */
export function composerPhaseCycle(time:number,period:number):ComposerPhaseCycle{
 const span=Number.isFinite(period)&&period>0?period:1;
 const bounded=Number.isFinite(time)?clampTime(time):0;
 const cycleStart=Math.floor(bounded/span)*span;
 // A finite subnormal span can make bounded/span overflow to Infinity. It is
 // below representable clock resolution, so keep the finite current time.
 return Object.freeze({start:Number.isFinite(cycleStart)?cycleStart:bounded,period:span});
}

/** Map against the snapshot; invalid phases do not seek. */
export function composerPhaseTime(cycle:ComposerPhaseCycle,phase:number):number|null{
 if(!Number.isFinite(phase)||!Number.isFinite(cycle.start)||!Number.isFinite(cycle.period)||cycle.period<=0)return null;
 const time=cycle.start+Math.max(0,Math.min(1,phase))*cycle.period;
 return Number.isFinite(time)?clampTime(time):null;
}

/** Own the snapshot across inputs even when seeking changes the host clock. */
export function createComposerPhaseScrubber(host:{getTime():number;getPeriod():number;seek(time:number):void}){
 let cycle:ComposerPhaseCycle|null=null;
 const begin=()=>cycle??=composerPhaseCycle(host.getTime(),host.getPeriod());
 return {
  begin,
  input(phase:number){const time=composerPhaseTime(begin(),phase);if(time!==null)host.seek(time);},
  end(){cycle=null;},
 };
}
