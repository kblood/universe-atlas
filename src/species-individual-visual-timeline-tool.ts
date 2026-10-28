import {reviewAtlasIndividualVisualTimeline} from './species-individual-visual-timeline-import.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';

const MAX_TIMELINE=1024*1024,MAX_ZIP=32*1024*1024;
const form=document.querySelector<HTMLFormElement>('#timeline-form');
const status=document.querySelector<HTMLElement>('#timeline-status');
const result=document.querySelector<HTMLElement>('#timeline-result');
const previewStatus=document.querySelector<HTMLElement>('#timeline-preview-status');
const previewHost=document.querySelector<HTMLElement>('#timeline-preview');
if(!form||!status||!result||!previewStatus||!previewHost)throw new Error('Species timeline inspector is missing required controls.');
const renderer=new SpeciesSpecimenPreview();let request=0;
const retire=(message:string)=>{request++;renderer.dispose();result.textContent='';previewHost.replaceChildren();previewStatus.textContent='No representation reviewed.';status.textContent=message;};
const file=(name:string)=>form.elements.namedItem(name) as HTMLInputElement;
const value=(name:string)=>(form.elements.namedItem(name) as HTMLInputElement).value;
const canonicalRevision=(raw:string,label:string)=>{
  if(!/^[1-9][0-9]{0,15}$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw new TypeError(`${label} must be a positive safe integer.`);
  return Number(raw);
};
for(const input of form.querySelectorAll<HTMLInputElement>('input'))input.addEventListener('input',()=>{
  retire('Inputs changed. Review the exact sources and sample again.');
});
form.addEventListener('reset',()=>queueMicrotask(()=>retire('Cleared. Choose original files and enter the exact subject and sample.')));
form.addEventListener('submit',event=>{
  event.preventDefault();retire('Reopening original timeline and biological ZIP…');
  const active=++request,live=()=>active===request&&form.isConnected;
  void(async()=>{
    try{
      const timelineFile=file('timeline').files?.[0],biologicalFile=file('biological').files?.[0];
      if(!timelineFile||!biologicalFile)throw new TypeError('Choose both original source files.');
      if(!timelineFile.size||timelineFile.size>MAX_TIMELINE)throw new TypeError('Timeline JSON must be 1 byte–1 MiB.');
      if(biologicalFile.size<22||biologicalFile.size>MAX_ZIP)throw new TypeError('Biological ZIP must be 22 bytes–32 MiB.');
      const timelineBytes=new Uint8Array(await timelineFile.arrayBuffer());if(!live())return;
      if(timelineBytes.length!==timelineFile.size)throw new TypeError('Timeline file length changed during reading.');
      const biologicalZipBytes=new Uint8Array(await biologicalFile.arrayBuffer());if(!live())return;
      if(biologicalZipBytes.length!==biologicalFile.size)throw new TypeError('Biological ZIP length changed during reading.');
      const reviewed=await reviewAtlasIndividualVisualTimeline({timelineBytes,biologicalZipBytes,
        expectedSpeciesBundleSha256:value('bundleSha256'),species:{id:value('speciesId'),revision:canonicalRevision(value('speciesRevision'),'Species revision')},
        individual:{id:value('individualId'),revision:canonicalRevision(value('individualRevision'),'Individual revision')},sampleNs:value('sampleNs'),current:live});
      if(!live())return;
      result.textContent=JSON.stringify({status:reviewed.status,outcome:reviewed.outcome,sampleNs:reviewed.sampleNs,
        timeline:{id:reviewed.timeline.id,revision:reviewed.timeline.revision,individual:reviewed.timeline.individual},
        segment:reviewed.segment&&{id:reviewed.segment.id,label:reviewed.segment.label,interval:reviewed.segment.interval,representation:reviewed.segment.representation},
        representation:reviewed.representation&&{id:reviewed.representation.id,revision:reviewed.representation.revision,name:reviewed.representation.name,kind:reviewed.representation.kind},
        pins:reviewed.pins,checks:reviewed.checks},null,2);
      status.textContent=reviewed.outcome==='selected-glb'?'Exact sample resolved to one GLB; source bytes and declared artifact closure were reviewed.':
        reviewed.outcome==='selected-recipe-reference'?'Exact sample resolved to a recipe reference. Atlas does not execute recipe data.':
        reviewed.outcome==='unassigned-gap'?'No authored representation covers this exact sample; no nearby value was substituted.':'Sample is outside the named individual interval.';
      if(reviewed.candidate){previewStatus.textContent='Loading the exact selected GLB in an isolated static inspector.';
        renderer.show(previewHost,reviewed.candidate,live);
      }else previewStatus.textContent=reviewed.outcome==='selected-recipe-reference'?'Recipe reference is inspect-only; no GLB is previewed.':'No representation is selected at this sample.';
    }catch(error){if(live()){status.textContent=`Review rejected: ${error instanceof Error?error.message:String(error)}`;previewStatus.textContent='No representation reviewed.';}}
  })();
});
window.addEventListener('pagehide',()=>{request++;renderer.dispose();});
