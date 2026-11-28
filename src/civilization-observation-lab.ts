import {decodeCivilizationObservationExport,CIVILIZATION_OBSERVATION_IMPORT_LIMITS,
  type CivilizationObservationImport,type CivilizationObservationRow} from './civilization-observation-import.ts';
import {civilizationArcTimelineSvg} from './civilization-observation-timeline.ts';
import {civilizationObservationArcTimeline} from './civilization-observation-level-timeline.ts';
import {CIVILIZATION_ERAS} from './civilization-query.ts';

const get=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=get<HTMLInputElement>('observation-file'),importStatus=get('import-status');
const reviewPanel=get('review'),slider=get<HTMLInputElement>('sample-index');
const sampleYearInput=get<HTMLInputElement>('sample-year-input'),goToSampleYear=get<HTMLButtonElement>('go-to-sample-year');
const previous=get<HTMLButtonElement>('previous-sample'),next=get<HTMLButtonElement>('next-sample');
const previousInspected=get<HTMLButtonElement>('previous-inspected-sample'),nextInspected=get<HTMLButtonElement>('next-inspected-sample');
const previousArcs=get<HTMLButtonElement>('previous-arcs'),nextArcs=get<HTMLButtonElement>('next-arcs');
const arcLevelFilter=get<HTMLSelectElement>('arc-level-filter');
const arcIdFilter=get<HTMLInputElement>('arc-id-filter');
const arcOrder=get<HTMLSelectElement>('arc-order');
const clearArcFiltersButton=get<HTMLButtonElement>('clear-arc-filters');
const clearArcComparison=get<HTMLButtonElement>('clear-arc-comparison');
const goToPinnedYearButton=get<HTMLButtonElement>('go-to-pinned-year');
const inspectPinnedArcHistoryButton=get<HTMLButtonElement>('inspect-pinned-arc-history');
const exportArcComparison=get<HTMLButtonElement>('export-arc-comparison');
const comparisonDownloads=new Map<string,number>();
const downloadEventKindCountsButton=get<HTMLButtonElement>('download-event-kind-counts');
const downloadEventKindResolutionsButton=get<HTMLButtonElement>('download-event-kind-resolutions');
const eventKindDownloads=new Map<string,number>();
const downloadLevelSummaryButton=get<HTMLButtonElement>('download-level-summary');
const levelSummaryDownloads=new Map<string,number>();
const previousEvents=get<HTMLButtonElement>('previous-events'),nextEvents=get<HTMLButtonElement>('next-events');
const previousEventKinds=get<HTMLButtonElement>('previous-event-kinds'),nextEventKinds=get<HTMLButtonElement>('next-event-kinds');
const eventKindOrder=get<HTMLSelectElement>('event-kind-order');
const eventKindFilter=get<HTMLInputElement>('event-kind-filter');
const clearExactEventKindButton=get<HTMLButtonElement>('clear-exact-event-kind'),exactEventKindStatus=get('exact-event-kind-status');
let exactEventKind:string|null=null;
const eventOwnerFilter=get<HTMLInputElement>('event-owner-filter');
const eventIdFilter=get<HTMLInputElement>('event-id-filter');
const eventResolutionFilter=get<HTMLSelectElement>('event-resolution-filter');
const clearEventFiltersButton=get<HTMLButtonElement>('clear-event-filters');
const eventYearScope=get<HTMLSelectElement>('event-year-scope');
const arcSelector=get<HTMLSelectElement>('history-arc');
const historyIdFilter=get<HTMLInputElement>('history-id-filter');
const revealCurrentHistoryChoiceButton=get<HTMLButtonElement>('reveal-current-history-choice');
const previousHistoryChoices=get<HTMLButtonElement>('previous-history-choices'),nextHistoryChoices=get<HTMLButtonElement>('next-history-choices');
const previousHistory=get<HTMLButtonElement>('previous-history'),nextHistory=get<HTMLButtonElement>('next-history');
const previousLevelDifferences=get<HTMLButtonElement>('previous-level-differences'),nextLevelDifferences=get<HTMLButtonElement>('next-level-differences');
const previousBodyCivilisationEvents=get<HTMLButtonElement>('previous-body-civilisation-events'),nextBodyCivilisationEvents=get<HTMLButtonElement>('next-body-civilisation-events');
const ARC_PAGE_SIZE=50,EVENT_PAGE_SIZE=50,BODY_CIVILISATION_EVENT_PAGE_SIZE=50,HISTORY_PAGE_SIZE=50,HISTORY_CHOICE_PAGE_SIZE=100,LEVEL_DIFFERENCE_PAGE_SIZE=50;
const EVENT_KIND_PAGE_SIZE=20;
let current:{review:CivilizationObservationImport;filename:string;index:number}|null=null;
let pinnedArcSample:{artifact:CivilizationObservationImport['artifact'];arcId:string;lineageId:string;year:number;population:bigint;era:number|null}|null=null;
let requestId=0,arcPage=0,eventPage=0,bodyCivilisationEventPage=0,historyPage=0,historyChoicePage=0,selectedHistoryKey:string|null=null,historyChoiceKeys:string[]=[];
let eventKindPage=0;
let eventRevealId:string|null=null;
let historyLineageByArc=new Map<string,string>();
type RecordedLevelDifference={fromIndex:number;toIndex:number;fromEra:number|null;toEra:number|null;missingStates:number};
let recordedLevelDifferences:RecordedLevelDifference[]=[],recordedLevelStateCount=0,levelDifferencePage=0;
// Each observation owns at least one entry: its matching arcs, or one unknown
// row. Prefix counts bound the index to observation count, without flattening
// every lineage arc into a second collection of records.
let historyEntryStarts=new Uint32Array(0);
const json=(value:unknown)=>JSON.stringify(value,(_key,value)=>typeof value==='bigint'?value.toString():value,2);
const level=(era:number|null)=>era===null?'None · null era':`E${era} · ${CIVILIZATION_ERAS[era]}`;
function status(message:string,error=false){importStatus.textContent=message;importStatus.dataset.error=String(error);}
function clearContextualExportStatuses(){
  for(const id of ['export-arc-comparison-status','event-kind-download-status','event-kind-resolutions-download-status','level-summary-download-status'])get(id).textContent='';
}
function retained(){return current?` Still displaying ${current.filename}.`:' No artifact is loaded.';}
function cell(text:string,className?:string){const node=document.createElement('td');node.textContent=text;if(className)node.className=className;return node;}
function currentRow():CivilizationObservationRow|null {return current?.review.artifact.observations[current.index]??null;}
function clearReview(){
  // Retire the request before releasing its artifact and DOM state. A browser
  // file read cannot be aborted here; its later result must stay inactive.
  requestId++;input.value='';current=null;pinnedArcSample=null;
  eventKindOrder.value='kind';
  arcOrder.value='id';
  exactEventKind=null;syncExactEventKind();
  arcPage=0;eventPage=0;bodyCivilisationEventPage=0;eventKindPage=0;historyPage=0;historyChoicePage=0;selectedHistoryKey=null;historyChoiceKeys=[];
  historyLineageByArc.clear();historyEntryStarts=new Uint32Array(0);
  recordedLevelDifferences=[];recordedLevelStateCount=0;levelDifferencePage=0;
  arcLevelFilter.value='all';arcIdFilter.value='';eventKindFilter.value='';eventOwnerFilter.value='';eventIdFilter.value='';eventResolutionFilter.value='all';eventYearScope.value='through-year';historyIdFilter.value='';
  slider.value='0';slider.max='0';slider.removeAttribute('aria-valuetext');
  sampleYearInput.value='';sampleYearInput.removeAttribute('aria-invalid');arcSelector.replaceChildren();
  for(const id of ['arc-rows','history-rows','history-level-timeline','level-differences-rows','event-list','event-kind-rows','body-civilisation-event-list'])get(id).replaceChildren();
  for(const id of ['loaded-file','body-id','compiled-interval','configured-until','first-supplied-year','last-supplied-year','observation-total','observed-count','not-inspected-count','no-active-arc-observed-count','artifact-arc-id-count','artifact-lineage-id-count','sample-position','sample-year','sample-status',
    'sample-time-context','status-explanation','population','era','source-tick','outcome-reason','arc-count','arc-level-summary','level-summary-download-status','arc-position','no-arcs','comparison-arc',
    'comparison-lineage','comparison-pinned-year','comparison-pinned-population','comparison-pinned-level','comparison-current-year',
    'comparison-current-population','comparison-current-level','comparison-population-difference','comparison-year-difference','arc-comparison-status','export-arc-comparison-status',
    'history-position','event-scope','event-resolution-summary','event-kind-position','event-kind-download-status','event-kind-resolutions-download-status','event-position','body-civilisation-event-status','body-civilisation-event-position','provenance'])get(id).textContent='';
  delete get('sample-status').dataset.status;
  get('sample-year-status').textContent='Load an observation artifact to navigate by year.';
  get('history-choice-position').textContent='0 of 0 matching arc and lineage choices · 0 total choices';
  get('history-selection-position').textContent='No arc or lineage selected.';
  get('level-differences-position').textContent='No separate arc selected.';
  get('level-differences-empty').textContent='Select a separate arc to compare its recorded levels. Lineage histories are not combined.';
  get('events-heading').textContent='Domain-wide events through this year';
  for(const id of ['arcs-region','arc-comparison-content','history-content','level-differences-content'])get(id).hidden=true;
  for(const id of ['no-arcs','arc-comparison-empty','history-empty','level-differences-empty'])get(id).hidden=false;
  for(const control of reviewPanel.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select'))control.disabled=true;
  for(const details of reviewPanel.querySelectorAll<HTMLDetailsElement>('details'))details.open=false;
  reviewPanel.hidden=true;
  status('Review cleared. Any pending import result was cancelled; its browser file read may still finish. No artifact is loaded. Select a local annual body export.');
}
function renderArcComparison(){
  const row=currentRow(),pin=pinnedArcSample;
  const active=pin!==null&&current?.review.artifact===pin.artifact;
  exportArcComparison.disabled=!active||!row;
  goToPinnedYearButton.disabled=pinnedYearIndex()<0;
  inspectPinnedArcHistoryButton.disabled=!active||!pin||!historyChoiceKeys.includes(`arc:${pin.arcId}`);
  clearArcComparison.disabled=!active;get('arc-comparison-content').hidden=!active;get('arc-comparison-empty').hidden=active;
  if(!active||!pin||!row){
    const comparisonStatus=get('arc-comparison-status');
    if(comparisonStatus.textContent!=='Arc sample comparison cleared.')comparisonStatus.textContent='No arc sample pinned.';
    return;
  }
  const arc=row.status==='observed'?row.arcs.find(arc=>arc.id===pin.arcId&&arc.lineageId===pin.lineageId):undefined;
  const unknown=row.status==='not-inspected'?'Unknown · not inspected':'Unknown · no matching arc state supplied';
  get('comparison-arc').textContent=pin.arcId;get('comparison-lineage').textContent=pin.lineageId;
  get('comparison-pinned-year').textContent=String(pin.year);get('comparison-current-year').textContent=String(row.year);
  get('comparison-pinned-population').textContent=pin.population.toString();get('comparison-current-population').textContent=arc?arc.population.toString():unknown;
  get('comparison-pinned-level').textContent=level(pin.era);get('comparison-current-level').textContent=arc?level(arc.era):unknown;
  const difference=arc?arc.population-pin.population:null;
  const differenceLabel=difference===null?unknown:`${difference>0n?'+':''}${difference.toString()}`;
  get('comparison-population-difference').textContent=differenceLabel;
  const yearDifference=row.year-pin.year;
  const yearDifferenceLabel=`${yearDifference>0?'+':''}${yearDifference}`;
  get('comparison-year-difference').textContent=yearDifferenceLabel;
  const currentSummary=arc?`Population ${arc.population.toString()}; level ${level(arc.era)}; population difference, current minus pinned, ${differenceLabel}.`:`Population, level and population difference are ${unknown.toLowerCase()}. No population or population difference is inferred.`;
  get('arc-comparison-status').textContent=`Pinned arc ${pin.arcId} at scenario year ${pin.year}. Current scenario year ${row.year}: ${currentSummary} Scenario-year difference, current minus pinned, ${yearDifferenceLabel}.`;
}
function releaseComparisonDownload(url:string){
  const timer=comparisonDownloads.get(url);if(timer!==undefined)window.clearTimeout(timer);
  comparisonDownloads.delete(url);URL.revokeObjectURL(url);
}
function downloadArcComparison(){
  // Read all selection identities and serialize before creating a download:
  // subsequent navigation or file replacement cannot change these endpoints.
  const loaded=current,pin=pinnedArcSample,row=loaded?.review.artifact.observations[loaded.index];
  if(!loaded||!pin||loaded.review.artifact!==pin.artifact||!row){renderArcComparison();return;}
  const artifact=loaded.review.artifact,pinnedRow=artifact.observations[suppliedYearIndex(artifact.observations,pin.year)];
  if(!pinnedRow){renderArcComparison();return;}
  const arc=row.status==='observed'?row.arcs.find(arc=>arc.id===pin.arcId&&arc.lineageId===pin.lineageId):undefined;
  const state=arc?'supplied':row.status==='not-inspected'?'unknown-not-inspected':'unknown-no-matching-arc-state-supplied';
  let url:string|undefined;
  const anchor=document.createElement('a');
  try{
    const payload=json({
      format:'civ-observation-arc-comparison-review',version:1,status:'local-review-unverified',
      providerReady:false,coverageVerified:false,provenanceVerified:false,labValidation:'not-performed',
      interpretation:'Exact supplied endpoints only; no inferred origin, extinction, transition date or cause. Not a source observation import or provider event.',
      populationEncoding:'base-10-integer-string',populationDifferenceDirection:'current-minus-pinned',
      declaredSource:{filename:loaded.filename,schemaVersion:artifact.schemaVersion,scope:artifact.scope,body:artifact.body,
        provenance:artifact.provenance,interval:artifact.interval,observationScope:artifact.observationScope,eventScope:artifact.eventScope},
      identity:{arcId:pin.arcId,lineageId:pin.lineageId},
      pinned:{year:pin.year,observationStatus:pinnedRow.status,sourceTick:pinnedRow.sourceTick,annualOutcome:pinnedRow.annualOutcome,
        arcState:'supplied',population:pin.population.toString(),era:pin.era},
      current:{year:row.year,observationStatus:row.status,sourceTick:row.sourceTick,annualOutcome:row.annualOutcome,
        arcState:state,population:arc?arc.population.toString():null,era:arc?arc.era:null},
      populationDifference:{state:arc?'exact-supplied-endpoints':state,value:arc?(arc.population-pin.population).toString():null},
    });
    url=URL.createObjectURL(new Blob([payload+'\n'],{type:'application/json'}));
    const downloadUrl=url;
    comparisonDownloads.set(downloadUrl,window.setTimeout(()=>releaseComparisonDownload(downloadUrl),1000));
    anchor.href=url;anchor.download=`civilization-arc-comparison-${pin.year}-${row.year}.json`;anchor.hidden=true;document.body.append(anchor);
    anchor.click();
    get('export-arc-comparison-status').textContent=`Comparison download requested for pinned year ${pin.year} and current year ${row.year}. Local, unverified review only.`;
  }catch(error){
    if(url)releaseComparisonDownload(url);
    get('export-arc-comparison-status').textContent=`Could not download comparison: ${error instanceof Error?error.message:String(error)}`;
  }finally{anchor.remove();}
}
function releaseEventKindDownload(url:string){
  const timer=eventKindDownloads.get(url);if(timer!==undefined)window.clearTimeout(timer);
  eventKindDownloads.delete(url);URL.revokeObjectURL(url);
}
function eventKindResolutionCounts(scopedEvents:readonly CivilizationObservationImport['artifact']['events'][number][]){
  const counts=new Map<string,{kind:string;total:number;accepted:number;preEmpted:number}>();
  for(const event of scopedEvents){const row=counts.get(event.kind)??{kind:event.kind,total:0,accepted:0,preEmpted:0};row.total++;if(event.resolution==='accepted')row.accepted++;else if(event.resolution==='pre-empted')row.preEmpted++;counts.set(event.kind,row);}
  return [...counts.values()].sort((a,b)=>a.kind<b.kind?-1:a.kind>b.kind?1:0);
}
function downloadEventKindCounts(resolutions=false){
  const loaded=current,row=loaded?.review.artifact.observations[loaded.index];
  if(!loaded||!row)return;
  const artifact=loaded.review.artifact,yearScope=eventYearScope.value==='recorded-year'?'recorded-year':'through-year';
  const scopedEvents=artifact.events.filter(event=>yearScope==='recorded-year'?event.dateYear===row.year:event.dateYear<=row.year);
  const rows=eventKindResolutionCounts(scopedEvents),kinds=resolutions?rows:rows.map(({kind,total})=>({kind,count:total}));
  const exportName=resolutions?'resolutions':'counts',statusId=resolutions?'event-kind-resolutions-download-status':'event-kind-download-status';
  let url:string|undefined;const anchor=document.createElement('a');
  try{
    const payload=json({format:resolutions?'civ-observation-event-kind-resolutions-review':'civ-observation-event-kind-counts-review',version:1,status:'derived-local-review-unverified',
      providerReady:false,coverageVerified:false,provenanceVerified:false,labValidation:'not-performed',
      interpretation:resolutions?'Derived local review of supplied domain-wide event-kind resolution counts. Accepted is a supplied resolution, not a success or body-relevance claim. Not an observation import, provider event or timeline event.':'Derived local review of supplied domain-wide event-kind labels and counts; no inferred body relevance or outcome. Not an observation import, provider event or timeline event.',
      declaredSource:{filename:loaded.filename,schemaVersion:artifact.schemaVersion,scope:artifact.scope,body:artifact.body,
        provenance:artifact.provenance,interval:artifact.interval,observationScope:artifact.observationScope,eventScope:artifact.eventScope},
      selectedYear:row.year,yearScope,totalScopedEvents:scopedEvents.length,distinctKinds:kinds.length,kinds});
    url=URL.createObjectURL(new Blob([payload+'\n'],{type:'application/json'}));
    const downloadUrl=url;eventKindDownloads.set(downloadUrl,window.setTimeout(()=>releaseEventKindDownload(downloadUrl),1000));
    anchor.href=url;anchor.download=`civilization-event-kind-${exportName}-${yearScope}-${row.year}.json`;anchor.hidden=true;document.body.append(anchor);anchor.click();
    get(statusId).textContent=`Event-kind ${exportName} download requested for ${yearScope==='recorded-year'?'recorded year':'through year'} ${row.year}. Derived local, unverified review only.`;
  }catch(error){
    if(url)releaseEventKindDownload(url);
    get(statusId).textContent=`Could not download event-kind ${exportName}: ${error instanceof Error?error.message:String(error)}`;
  }finally{anchor.remove();}
}
function suppliedYearIndex(rows:readonly CivilizationObservationRow[],year:number):number {
  let low=0,high=rows.length;
  while(low<high){const middle=Math.floor((low+high)/2);if(rows[middle]!.year<year)low=middle+1;else high=middle;}
  return low<rows.length&&rows[low]!.year===year?low:-1;
}
function pinnedYearIndex():number {
  const pin=pinnedArcSample;
  if(!pin||current?.review.artifact!==pin.artifact)return -1;
  return suppliedYearIndex(pin.artifact.observations,pin.year);
}
function goToPinnedYear(){
  const pin=pinnedArcSample,index=pinnedYearIndex();
  if(!pin||index<0){renderArcComparison();return;}
  selectSample(index);sampleYearInput.focus();
  get('sample-year-status').textContent=`Opened the supplied observation at pinned year ${pin.year}. The arc pin, filters and selected history are retained.`;
}
function inspectPinnedArcHistory(){
  const pin=pinnedArcSample;
  if(!pin||current?.review.artifact!==pin.artifact){renderArcComparison();return;}
  const key=`arc:${pin.arcId}`;
  if(!historyChoiceKeys.includes(key)){renderArcComparison();return;}
  if(!filteredHistoryChoiceKeys().includes(key))historyIdFilter.value='';
  if(selectHistory(key))arcSelector.focus();
}
function historyMatches(arc:CivilizationObservationRow['arcs'][number]):boolean {
  return selectedHistoryKey?.startsWith('lineage:')?arc.lineageId===selectedHistoryKey.slice(8):arc.id===selectedHistoryKey?.slice(4);
}
function indexHistory(){
  const rows=current?.review.artifact.observations;
  historyEntryStarts=new Uint32Array(rows?rows.length+1:0);
  if(!rows||selectedHistoryKey===null)return;
  for(let index=0;index<rows.length;index++){
    let matches=0;for(const arc of rows[index]!.arcs)if(historyMatches(arc))matches++;
    historyEntryStarts[index+1]=historyEntryStarts[index]!+Math.max(1,matches);
  }
}
function historySampleAt(entry:number):number {
  let low=0,high=historyEntryStarts.length-1;
  while(low+1<high){const middle=Math.floor((low+high)/2);if(historyEntryStarts[middle]!<=entry)low=middle;else high=middle;}
  return low;
}
function indexRecordedLevelDifferences(){
  recordedLevelDifferences=[];recordedLevelStateCount=0;
  if(!current||!selectedHistoryKey?.startsWith('arc:'))return;
  const arcId=selectedHistoryKey.slice(4),lineageId=historyLineageByArc.get(arcId);
  let previousState:{index:number;era:number|null}|null=null;
  for(let index=0;index<current.review.artifact.observations.length;index++){
    const arc=current.review.artifact.observations[index]!.arcs.find(arc=>arc.id===arcId&&arc.lineageId===lineageId);
    if(!arc)continue;
    recordedLevelStateCount++;
    if(previousState&&previousState.era!==arc.era)recordedLevelDifferences.push({fromIndex:previousState.index,toIndex:index,fromEra:previousState.era,toEra:arc.era,missingStates:index-previousState.index-1});
    previousState={index,era:arc.era};
  }
}
function renderRecordedLevelDifferences(){
  if(!current)return;
  const artifact=current.review.artifact,key=selectedHistoryKey,arcMode=key?.startsWith('arc:')??false;
  const differences=recordedLevelDifferences,total=differences.length,pages=Math.max(1,Math.ceil(total/LEVEL_DIFFERENCE_PAGE_SIZE));
  levelDifferencePage=Math.max(0,Math.min(pages-1,levelDifferencePage));
  previousLevelDifferences.disabled=!arcMode||levelDifferencePage===0;nextLevelDifferences.disabled=!arcMode||levelDifferencePage>=pages-1;
  get('level-differences-content').hidden=!arcMode||total===0;
  get('level-differences-empty').hidden=arcMode&&total>0;
  get('level-differences-empty').textContent=!arcMode?'Select a separate arc to compare its recorded levels. Lineage histories are not combined.':recordedLevelStateCount<2?'Fewer than two states are supplied for this arc and lineage; there are no two recorded levels to compare.':'No different recorded levels were found in successive supplied states for this arc and lineage.';
  const start=levelDifferencePage*LEVEL_DIFFERENCE_PAGE_SIZE,end=Math.min(total,start+LEVEL_DIFFERENCE_PAGE_SIZE);
  get('level-differences-position').textContent=arcMode?`${total?`${start+1}–${end}`:'0'} of ${total} recorded level differences · arc ${key!.slice(4)} · lineage ${historyLineageByArc.get(key!.slice(4))}`:'No separate arc selected.';
  const fragment=document.createDocumentFragment();
  for(let pairIndex=start;pairIndex<end;pairIndex++){
    const pair=differences[pairIndex]!,tr=document.createElement('tr');
    const endpoint=(index:number,side:'from'|'to')=>{
      const row=artifact.observations[index]!,td=cell(''),button=document.createElement('button');
      const endpointKey=`${pairIndex}-${side}`;button.type='button';button.textContent=String(row.year);button.dataset.levelDifferenceEndpoint=endpointKey;
      button.setAttribute('aria-label',`Open ${side==='from'?'first':'second'} recorded state at scenario year ${row.year}`);
      if(index===current!.index)button.setAttribute('aria-current','true');
      button.addEventListener('click',()=>{
        if(current?.review.artifact!==artifact||selectedHistoryKey!==key||artifact.observations[index]!==row)return;
        selectSample(index);
        get('level-differences-rows').querySelector<HTMLButtonElement>(`button[data-level-difference-endpoint="${endpointKey}"]`)?.focus({preventScroll:true});
        get('sample-year-status').textContent=`Selected the supplied observation for year ${row.year}. Recorded level differences do not establish when or why a change occurred.`;
      });
      td.append(button);return td;
    };
    const fromYear=artifact.observations[pair.fromIndex]!.year,toYear=artifact.observations[pair.toIndex]!.year;
    const unlistedIntermediateYears=toYear-fromYear-(pair.toIndex-pair.fromIndex);
    tr.append(endpoint(pair.fromIndex,'from'),cell(level(pair.fromEra)),endpoint(pair.toIndex,'to'),cell(level(pair.toEra)),cell(String(pair.missingStates)),cell(String(unlistedIntermediateYears)));fragment.append(tr);
  }
  get('level-differences-rows').replaceChildren(fragment);
}
function renderHistory(){
  const loaded=current;if(!loaded)return;
  const rows=loaded.review.artifact.observations,hasSelection=selectedHistoryKey!==null;
  get('history-content').hidden=!hasSelection;get('history-empty').hidden=hasSelection;
  if(!hasSelection){get('history-rows').replaceChildren();get('history-level-timeline').replaceChildren();return;}
  const lineageMode=selectedHistoryKey!.startsWith('lineage:'),selectedId=selectedHistoryKey!.slice(lineageMode?8:4);
  const timeline=get<HTMLDivElement>('history-level-timeline');
  if(lineageMode){
    timeline.innerHTML='<p class="hint">This lineage can contain several separate arcs. Select one arc to view its individual sampled levels without combining histories.</p>';
  }else{
    const lineageId=historyLineageByArc.get(selectedId);
    timeline.innerHTML=lineageId?civilizationArcTimelineSvg(
      civilizationObservationArcTimeline(rows,selectedId,lineageId),selectedId,lineageId,rows[loaded.index]?.year,
    ):'<p class="hint">No lineage identity is supplied for this arc, so its level timeline is unavailable.</p>';
  }
  const entries=historyEntryStarts[rows.length]!,pages=Math.ceil(entries/HISTORY_PAGE_SIZE);historyPage=Math.max(0,Math.min(pages-1,historyPage));
  previousHistory.disabled=historyPage===0;nextHistory.disabled=historyPage>=pages-1;
  const start=historyPage*HISTORY_PAGE_SIZE,end=Math.min(entries,start+HISTORY_PAGE_SIZE),fragment=document.createDocumentFragment();
  get('history-position').textContent=`${start+1}–${end} of ${entries} history entries from ${rows.length} supplied observations`;
  for(let index=historySampleAt(start);index<rows.length&&historyEntryStarts[index]!<end;index++){
    const row=rows[index]!,matches=row.arcs.filter(historyMatches),entryStart=historyEntryStarts[index]!;
    const addRow=(arc:CivilizationObservationRow['arcs'][number]|null,entry:number)=>{
      const tr=document.createElement('tr'),year=cell(''),button=document.createElement('button');button.type='button';button.textContent=String(row.year);button.dataset.historyEntry=String(entry);
      button.setAttribute('aria-label',`Review scenario year ${row.year}`);
      if(index===loaded.index)button.setAttribute('aria-current','true');
      button.addEventListener('click',()=>{selectSample(index,entry);get('history-rows').querySelector<HTMLButtonElement>(`button[data-history-entry="${entry}"]`)?.focus({preventScroll:true});});year.append(button);
      const supplied=arc!==null,unknown=row.status==='not-inspected'?'Unknown · not inspected':'Unknown · no matching arc state supplied';
      const observation=supplied?'Arc state supplied':row.status==='not-inspected'?'Not inspected':'No matching arc state supplied';
      const arcId=lineageMode?(arc?.id??'Unknown · no matching arc'):selectedId,lineageId=arc?.lineageId??(lineageMode?selectedId:historyLineageByArc.get(selectedId)??'Unknown · no lineage supplied');
      tr.append(year,cell(observation),cell(arcId),cell(lineageId),cell(arc?arc.population.toString():unknown,'population'),cell(arc?level(arc.era):unknown));fragment.append(tr);
    };
    if(matches.length){
      for(let offset=Math.max(0,start-entryStart);offset<Math.min(matches.length,end-entryStart);offset++)addRow(matches[offset]!,entryStart+offset);
    }else addRow(null,entryStart);
  }
  get('history-rows').replaceChildren(fragment);
}
function filteredHistoryChoiceKeys():string[]{
  const query=historyIdFilter.value.trim().toLowerCase();
  return query?historyChoiceKeys.filter(key=>key.slice(key.indexOf(':')+1).toLowerCase().includes(query)):historyChoiceKeys;
}
function canRevealCurrentHistoryChoice(matchingKeys:string[]):boolean {
  if(!current||!selectedHistoryKey||!historyChoiceKeys.includes(selectedHistoryKey))return false;
  const choiceIndex=matchingKeys.indexOf(selectedHistoryKey);
  return choiceIndex<0||Math.floor(choiceIndex/HISTORY_CHOICE_PAGE_SIZE)!==historyChoicePage;
}
function revealCurrentHistoryChoice(){
  const matchingKeys=filteredHistoryChoiceKeys();
  if(!canRevealCurrentHistoryChoice(matchingKeys))return;
  const key=selectedHistoryKey!;
  let choiceIndex=matchingKeys.indexOf(key);
  if(choiceIndex<0){historyIdFilter.value='';choiceIndex=historyChoiceKeys.indexOf(key);}
  historyChoicePage=Math.floor(choiceIndex/HISTORY_CHOICE_PAGE_SIZE);
  renderHistoryChoices();arcSelector.focus();
}
function renderHistoryChoices(){
  const matchingKeys=filteredHistoryChoiceKeys(),total=matchingKeys.length,pages=Math.ceil(total/HISTORY_CHOICE_PAGE_SIZE);
  historyChoicePage=Math.max(0,Math.min(Math.max(0,pages-1),historyChoicePage));
  const start=historyChoicePage*HISTORY_CHOICE_PAGE_SIZE,end=Math.min(total,start+HISTORY_CHOICE_PAGE_SIZE),pageKeys=matchingKeys.slice(start,end);
  previousHistoryChoices.disabled=historyChoicePage===0;nextHistoryChoices.disabled=historyChoicePage>=pages-1;
  revealCurrentHistoryChoiceButton.disabled=!canRevealCurrentHistoryChoice(matchingKeys);
  get('history-choice-position').textContent=`${total?`${start+1}–${end}`:'0'} of ${total} matching arc and lineage choices · ${historyChoiceKeys.length} total choices`;
  const options=document.createDocumentFragment(),arcOptions=document.createElement('optgroup'),lineageOptions=document.createElement('optgroup');
  arcOptions.label='Separate arcs';lineageOptions.label='Shared lineages · arcs stay separate';
  if(!pageKeys.includes(selectedHistoryKey??'')){
    const placeholder=document.createElement('option');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;
    placeholder.textContent=selectedHistoryKey?(matchingKeys.includes(selectedHistoryKey)?`Viewing ${selectedHistoryKey.startsWith('lineage:')?'lineage':'arc'} ${selectedHistoryKey.slice(selectedHistoryKey.indexOf(':')+1)} · on another choices page`:'Current history is outside this filter'):'Choose an arc or lineage';options.append(placeholder);
  }
  for(const key of pageKeys){const option=document.createElement('option');option.value=key;option.textContent=key.slice(key.indexOf(':')+1);(key.startsWith('lineage:')?lineageOptions:arcOptions).append(option);}
  if(arcOptions.children.length)options.append(arcOptions);if(lineageOptions.children.length)options.append(lineageOptions);
  arcSelector.replaceChildren(options);arcSelector.disabled=total===0;
  if(selectedHistoryKey&&pageKeys.includes(selectedHistoryKey))arcSelector.value=selectedHistoryKey;
  get('history-selection-position').textContent=selectedHistoryKey?`Current history: ${selectedHistoryKey.startsWith('lineage:')?'lineage':'arc'} ${selectedHistoryKey.slice(selectedHistoryKey.indexOf(':')+1)}. Browsing choice pages does not change this history.`:'No arc or lineage selected.';
}
function selectHistory(key:string):boolean{
  if(!current)return false;
  const choiceIndex=filteredHistoryChoiceKeys().indexOf(key);
  if(choiceIndex<0)return false;
  selectedHistoryKey=key;historyChoicePage=Math.floor(choiceIndex/HISTORY_CHOICE_PAGE_SIZE);indexHistory();indexRecordedLevelDifferences();levelDifferencePage=0;
  historyPage=Math.floor((historyEntryStarts[current.index]??0)/HISTORY_PAGE_SIZE);
  renderHistoryChoices();renderHistory();renderRecordedLevelDifferences();return true;
}
function syncExactEventKind(){
  clearExactEventKindButton.disabled=!current||!currentRow()||exactEventKind===null;
  const text=exactEventKind===null?'No exact kind selected. Event-kind search uses case-insensitive substrings.':`Inspecting exact supplied event kind: ${JSON.stringify(exactEventKind)}. Case, whitespace, line breaks and full label length are matched exactly.`;
  if(exactEventKindStatus.textContent!==text)exactEventKindStatus.textContent=text;
}
function hasEventFilters():boolean {
  return exactEventKind!==null||eventKindFilter.value!==''||eventOwnerFilter.value!==''||eventIdFilter.value!==''||eventResolutionFilter.value!=='all';
}
function clearEventFilters(){
  if(!current||!currentRow()||!hasEventFilters())return;
  eventKindFilter.value='';eventOwnerFilter.value='';eventIdFilter.value='';eventResolutionFilter.value='all';
  exactEventKind=null;
  eventPage=0;renderEvents();
}
function renderEvents(){
  const row=currentRow();
  syncExactEventKind();
  downloadEventKindCountsButton.disabled=!current||!row;
  downloadEventKindResolutionsButton.disabled=!current||!row;
  clearEventFiltersButton.disabled=!current||!row||!hasEventFilters();
  if(!current||!row)return;
  const artifact=current.review.artifact;
  const recordedYear=eventYearScope.value==='recorded-year';
  const scopedEvents=artifact.events.filter(event=>recordedYear?event.dateYear===row.year:event.dateYear<=row.year);
  const yearDescription=recordedYear?`recorded at year ${row.year}`:`through year ${row.year}`;
  let acceptedCount=0,preEmptedCount=0;
  for(const event of scopedEvents){
    if(event.resolution==='accepted')acceptedCount++;
    else if(event.resolution==='pre-empted')preEmptedCount++;
  }
  const highestFirst=eventKindOrder.value==='total';
  const kinds=eventKindResolutionCounts(scopedEvents).sort((a,b)=>(highestFirst?b.total-a.total:0)||(a.kind<b.kind?-1:a.kind>b.kind?1:0)),suppliedEventKindCount=kinds.length;
  get('event-resolution-summary').textContent=`Supplied domain-wide event resolutions ${yearDescription}: Accepted ${acceptedCount} · Pre-empted ${preEmptedCount} · Total ${scopedEvents.length} · Distinct supplied event kinds: ${suppliedEventKindCount}.`;
  const kindPages=Math.max(1,Math.ceil(kinds.length/EVENT_KIND_PAGE_SIZE));eventKindPage=Math.max(0,Math.min(kindPages-1,eventKindPage));
  previousEventKinds.disabled=eventKindPage===0;nextEventKinds.disabled=eventKindPage>=kindPages-1;
  const kindStart=eventKindPage*EVENT_KIND_PAGE_SIZE,kindEnd=Math.min(kinds.length,kindStart+EVENT_KIND_PAGE_SIZE),kindFragment=document.createDocumentFragment();
  const kindOrderDescription=highestFirst?'Total events highest first':'Exact kind A–Z';
  get('event-kind-position').textContent=(kinds.length?`${kindStart+1}–${kindEnd} of ${kinds.length} supplied event kinds ${yearDescription}.`:`0 supplied event kinds ${yearDescription}.`)+` Order: ${kindOrderDescription}.`;
  for(const counts of kinds.slice(kindStart,kindEnd)){
    const tr=document.createElement('tr'),inspect=document.createElement('button');inspect.type='button';inspect.textContent='Inspect exact kind';
    inspect.addEventListener('click',()=>{
      if(current?.review.artifact!==artifact||!inspect.isConnected||!get('event-kind-rows').contains(inspect))return;
      exactEventKind=counts.kind;eventKindFilter.value='';eventPage=0;renderEvents();clearExactEventKindButton.focus();
    });
    const action=cell('');action.append(inspect);tr.append(cell(counts.kind),cell(String(counts.total)),cell(String(counts.accepted)),cell(String(counts.preEmpted)),action);kindFragment.append(tr);
  }
  get('event-kind-rows').replaceChildren(kindFragment);
  const kindQuery=eventKindFilter.value.trim().toLowerCase(),ownerQuery=eventOwnerFilter.value.trim().toLowerCase(),idQuery=eventIdFilter.value.trim().toLowerCase();
  const resolution=eventResolutionFilter.value;
  const events=scopedEvents.filter(event=>(exactEventKind!==null?event.kind===exactEventKind:!kindQuery||String(event.kind).toLowerCase().includes(kindQuery))&&(!ownerQuery||event.ownerId.toLowerCase().includes(ownerQuery))&&(!idQuery||event.id.toLowerCase().includes(idQuery))&&(resolution==='all'||event.resolution===resolution));
  const revealId=eventRevealId;eventRevealId=null;
  if(revealId!==null){const revealIndex=events.findIndex(event=>event.id===revealId);if(revealIndex>=0)eventPage=Math.floor(revealIndex/EVENT_PAGE_SIZE);}
  const activeFilters=[...(exactEventKind!==null?[`exact event kind ${JSON.stringify(exactEventKind)}`]:kindQuery?[`event kind containing “${eventKindFilter.value.trim()}”`]:[]),...(ownerQuery?[`supplied owner ID containing “${eventOwnerFilter.value.trim()}”`]:[]),...(idQuery?[`supplied event ID containing “${eventIdFilter.value.trim()}”`]:[]),...(resolution!=='all'?[`resolution “${resolution}”`]:[])];
  get('events-heading').textContent=recordedYear?'Domain-wide events recorded at this year':'Domain-wide events through this year';
  const pages=Math.max(1,Math.ceil(events.length/EVENT_PAGE_SIZE));eventPage=Math.max(0,Math.min(pages-1,eventPage));
  previousEvents.disabled=eventPage===0;nextEvents.disabled=eventPage>=pages-1;
  const start=eventPage*EVENT_PAGE_SIZE,end=Math.min(events.length,start+EVENT_PAGE_SIZE),fragment=document.createDocumentFragment();
  get('event-position').textContent=events.length?`Showing ${start+1}–${end} of ${events.length} matching supplied events · ${scopedEvents.length} total ${yearDescription}.`:activeFilters.length?`No supplied events match ${activeFilters.join(' and ')} ${yearDescription} · ${scopedEvents.length} events checked.`:recordedYear?`No supplied domain events recorded at year ${row.year}.`:'No supplied domain events through this year.';
  for(const event of events.slice(start,end)){
    const details=document.createElement('details');details.className='event-record';
    const summary=document.createElement('summary');summary.textContent=`Year ${event.dateYear} · ${String(event.kind)} · ${String(event.resolution)} · ${event.ownerId}`;
    const identity=document.createElement('p');identity.textContent=`ID: ${event.id} · precision: ${String(event.precision)}`;
    const sampleIndex=suppliedYearIndex(artifact.observations,event.dateYear),inspect=document.createElement('button');
    const sample=artifact.observations[sampleIndex],notInspected=sample?.status==='not-inspected';
    inspect.type='button';inspect.textContent=sampleIndex<0?`No supplied observation for year ${event.dateYear}`:notInspected?`Open listed not-inspected year ${event.dateYear}`:`Inspect supplied observation at recorded year ${event.dateYear}`;inspect.disabled=sampleIndex<0;
    inspect.addEventListener('click',()=>{
      if(current?.review.artifact!==artifact||sampleIndex<0)return;
      eventRevealId=event.id;
      selectSample(sampleIndex);sampleYearInput.focus();
      const selected=notInspected?`Opened listed year ${event.dateYear}, which was not inspected. Population and development level remain unknown.`:sample?.status==='no-active-arc-observed'?`Selected the supplied inspection at recorded year ${event.dateYear}. No stepped body arcs were supplied; this does not establish an uninhabited body.`:`Selected the supplied observation at recorded year ${event.dateYear}.`;
      get('sample-year-status').textContent=`${selected} Event precision remains ${String(event.precision)}; this domain-wide event may concern other bodies.`;
    });
    const navigationHelp=document.createElement('p');navigationHelp.className='hint';
    navigationHelp.textContent=sampleIndex<0?`No observation was supplied for recorded year ${event.dateYear}. Missing samples are not interpolated.`:notInspected?`Opens the listed year ${event.dateYear}, which was not inspected. Population and development level remain unknown; event precision remains ${String(event.precision)} and the event may concern other bodies.`:`Opens this body's supplied inspection at the recorded year; event precision remains ${String(event.precision)} and the event may concern other bodies.`;
    const raw=document.createElement('pre');raw.tabIndex=0;raw.setAttribute('role','region');raw.setAttribute('aria-label',`Raw JSON for domain event ${event.id}`);raw.textContent=json(event);
    details.dataset.eventId=event.id;details.append(summary,identity,inspect,navigationHelp,raw);fragment.append(details);
  }
  get('event-list').replaceChildren(fragment);
  if(revealId!==null){
    const revealed=Array.from(get('event-list').querySelectorAll<HTMLDetailsElement>('.event-record')).find(details=>details.dataset.eventId===revealId);
    if(revealed){revealed.open=true;revealed.querySelector('button')?.focus();}
  }
}
function renderBodyCivilisationEvents(artifact:CivilizationObservationImport['artifact'],row:CivilizationObservationRow){
  const status=get('body-civilisation-event-status'),position=get('body-civilisation-event-position'),listNode=get('body-civilisation-event-list');
  listNode.replaceChildren();
  const unavailable=(message:string)=>{
    status.textContent=message;position.textContent='No body-associated event page.';
    previousBodyCivilisationEvents.disabled=true;nextBodyCivilisationEvents.disabled=true;
  };
  if(!artifact.civilisationEventScope){
    unavailable('This export does not include a body-scoped civilisation event list.');
    return;
  }
  if(row.civilisationEventIds===null){
    unavailable('This source decade was not inspected; body-scoped civilisation event associations are unknown.');
    return;
  }
  const ids=row.civilisationEventIds;
  if(!ids){unavailable('This export has no body-scoped civilisation event list for this observation.');return;}
  if(ids.length===0){unavailable('This decade was inspected; no event IDs were associated with the observed civilisation arcs.');return;}
  const associatedIds=new Set(ids);
  const events=artifact.events.filter(event=>associatedIds.has(event.id));
  const pages=Math.max(1,Math.ceil(events.length/BODY_CIVILISATION_EVENT_PAGE_SIZE));
  bodyCivilisationEventPage=Math.max(0,Math.min(pages-1,bodyCivilisationEventPage));
  previousBodyCivilisationEvents.disabled=bodyCivilisationEventPage===0;
  nextBodyCivilisationEvents.disabled=bodyCivilisationEventPage>=pages-1;
  const start=bodyCivilisationEventPage*BODY_CIVILISATION_EVENT_PAGE_SIZE,end=Math.min(events.length,start+BODY_CIVILISATION_EVENT_PAGE_SIZE);
  position.textContent=events.length?`Showing ${start+1}–${end} of ${events.length} body-associated events · page ${bodyCivilisationEventPage+1} of ${pages}.`:'No matching body-associated event records.';
  const fragment=document.createDocumentFragment();
  // The validated ID union is lexical; filter the chronologically ordered
  // catalogue before paging so every page follows source event chronology.
  for(const event of events.slice(start,end)){
    const details=document.createElement('details');details.className='event-record';
    const summary=document.createElement('summary');summary.textContent=`Year ${event.dateYear} · ${event.kind} · ${event.resolution} · ${event.ownerId}`;
    const identity=document.createElement('p');identity.textContent=`Associated event ID: ${event.id} · precision: ${event.precision}`;
    const raw=document.createElement('pre');raw.tabIndex=0;raw.setAttribute('role','region');raw.setAttribute('aria-label',`Raw JSON for body-associated civilisation event ${event.id}`);raw.textContent=json(event);
    details.append(summary,identity,raw);fragment.append(details);
  }
  listNode.append(fragment);
  status.textContent=`${ids.length} supplied event ID${ids.length===1?'':'s'} associated with observed civilisation arcs for body ${artifact.body} at scenario year ${row.year}. Associations do not establish causality or complete body-event coverage.`;
}
function renderCurrentBodyCivilisationEvents(){
  const row=currentRow();if(current&&row)renderBodyCivilisationEvents(current.review.artifact,row);
}
function canClearArcFilters():boolean {
  return !!current?.review.artifact&&currentRow()!==null&&(arcLevelFilter.value!=='all'||arcIdFilter.value!=='');
}
function clearArcFilters(){
  if(!canClearArcFilters())return;
  arcLevelFilter.value='all';arcIdFilter.value='';arcPage=0;renderArcs();
}
function suppliedLevelSummary(row:CivilizationObservationRow){
  const counts=new Map<number|null,{count:number;population:bigint}>();
  for(const arc of row.arcs){const group=counts.get(arc.era)??{count:0,population:0n};group.count++;group.population+=arc.population;counts.set(arc.era,group);}
  const groups=[...CIVILIZATION_ERAS.keys(),null].filter(era=>counts.has(era)).map(era=>{const group=counts.get(era)!;return{era,recordCount:group.count,populationSum:group.population.toString()};});
  return{totalSuppliedArcRecords:row.arcs.length,distinctLineageIdCount:new Set(row.arcs.map(arc=>arc.lineageId)).size,groups};
}
function releaseLevelSummaryDownload(url:string){
  const timer=levelSummaryDownloads.get(url);if(timer!==undefined)window.clearTimeout(timer);
  levelSummaryDownloads.delete(url);URL.revokeObjectURL(url);
}
function downloadLevelSummary(){
  const loaded=current,row=loaded?.review.artifact.observations[loaded.index];
  if(!loaded||!row||row.status!=='observed')return;
  const artifact=loaded.review.artifact;
  let url:string|undefined;const anchor=document.createElement('a');
  try{
    const payload=json({format:'civ-observation-level-summary-review',version:1,status:'derived-local-review-unverified',
      providerReady:false,coverageVerified:false,provenanceVerified:false,labValidation:'not-performed',
      interpretation:'Derived local summary of supplied arc records only; no complete body population, transition date or timeline event is inferred. Not an observation import or provider event.',
      populationEncoding:'base-10-integer-string',
      declaredSource:{filename:loaded.filename,schemaVersion:artifact.schemaVersion,scope:artifact.scope,body:artifact.body,
        provenance:artifact.provenance,interval:artifact.interval,observationScope:artifact.observationScope,eventScope:artifact.eventScope},
      selectedYear:row.year,...suppliedLevelSummary(row)});
    url=URL.createObjectURL(new Blob([payload+'\n'],{type:'application/json'}));
    const downloadUrl=url;levelSummaryDownloads.set(downloadUrl,window.setTimeout(()=>releaseLevelSummaryDownload(downloadUrl),1000));
    anchor.href=url;anchor.download=`civilization-level-summary-${row.year}.json`;anchor.hidden=true;document.body.append(anchor);anchor.click();
    get('level-summary-download-status').textContent=`Supplied level summary download requested for year ${row.year}. Derived local, unverified review only.`;
  }catch(error){
    if(url)releaseLevelSummaryDownload(url);
    get('level-summary-download-status').textContent=`Could not download supplied level summary: ${error instanceof Error?error.message:String(error)}`;
  }finally{anchor.remove();}
}
function renderArcs(){
  const row=currentRow(),artifact=current?.review.artifact;
  downloadLevelSummaryButton.disabled=!row||row.status!=='observed';
  clearArcFiltersButton.disabled=!canClearArcFilters();
  if(!row||!artifact)return;
  const levelSummary=get('arc-level-summary');
  if(row.status==='observed'){
    const summary=suppliedLevelSummary(row),groups=summary.groups.map(group=>`${level(group.era)}: ${group.recordCount} arc records · supplied population sum: ${group.populationSum}`);
    levelSummary.textContent=`Scenario year ${row.year} · Distinct supplied lineage IDs: ${summary.distinctLineageIdCount} · ${summary.totalSuppliedArcRecords} supplied arc records by level: ${groups.join('; ')}.`;
  }else{
    levelSummary.textContent=row.status==='not-inspected'?`Scenario year ${row.year} · Supplied arc levels unknown: this year was not inspected.`:`Scenario year ${row.year} · No stepped arc records supplied in this inspection; no level distribution is available.`;
  }
  const filter=arcLevelFilter.value,idQuery=arcIdFilter.value.trim().toLowerCase();
  const arcs=row.arcs.filter(arc=>(filter==='all'||(filter==='null'?arc.era===null:arc.era===Number(filter)))&&(!idQuery||arc.id.toLowerCase().includes(idQuery)));
  const highestPopulationFirst=arcOrder.value==='population';
  arcs.sort((a,b)=>highestPopulationFirst&&a.population!==b.population?(a.population>b.population?-1:1):(a.id<b.id?-1:a.id>b.id?1:0));
  const orderLabel=highestPopulationFirst?'Highest supplied population first (Arc ID ties)':'Arc ID';
  const activeFilters=[...(filter!=='all'?[`level “${filter==='null'?'None · null era':`E${filter}`}”`]:[]),...(idQuery?[`Arc ID containing “${arcIdFilter.value.trim()}”`]:[])];
  const pages=Math.max(1,Math.ceil(arcs.length/ARC_PAGE_SIZE));arcPage=Math.max(0,Math.min(pages-1,arcPage));
  previousArcs.disabled=arcs.length===0||arcPage===0;nextArcs.disabled=arcs.length===0||arcPage>=pages-1;
  const start=arcPage*ARC_PAGE_SIZE,end=Math.min(arcs.length,start+ARC_PAGE_SIZE),fragment=document.createDocumentFragment();
  get('arc-position').textContent=(arcs.length?`${start+1}–${end} of ${arcs.length} matching arcs · ${row.arcs.length} total supplied`:`0 matching arcs · ${row.arcs.length} total supplied`)+` · Order: ${orderLabel}`;
  for(const arc of arcs.slice(start,end)){
    const tr=document.createElement('tr'),inspect=document.createElement('button');inspect.type='button';inspect.textContent='Inspect history';inspect.setAttribute('aria-label',`Inspect sampled history for arc ${arc.id}`);
    inspect.addEventListener('click',()=>{
      if(current?.review.artifact!==artifact||currentRow()!==row)return;
      const key=`arc:${arc.id}`;
      if(!filteredHistoryChoiceKeys().includes(key))historyIdFilter.value='';
      selectHistory(key);
    });
    const inspectLineage=document.createElement('button');inspectLineage.type='button';inspectLineage.textContent='Inspect lineage';inspectLineage.setAttribute('aria-label',`Inspect sampled history for lineage ${arc.lineageId}`);
    inspectLineage.addEventListener('click',()=>{
      if(!inspectLineage.isConnected||current?.review.artifact!==artifact||currentRow()!==row)return;
      const key=`lineage:${arc.lineageId}`;
      if(!filteredHistoryChoiceKeys().includes(key))historyIdFilter.value='';
      selectHistory(key);
    });
    const pin=document.createElement('button');pin.type='button';pin.textContent='Pin arc sample';pin.setAttribute('aria-label',`Pin arc ${arc.id} at scenario year ${row.year}`);pin.setAttribute('aria-controls','arc-comparison');
    pin.addEventListener('click',()=>{
      if(current?.review.artifact!==artifact||currentRow()!==row)return;
      pinnedArcSample={artifact,arcId:arc.id,lineageId:arc.lineageId,year:row.year,population:arc.population,era:arc.era};get('export-arc-comparison-status').textContent='';
      renderArcComparison();
    });
    const eventReferences=cell('');
    if(arc.eventIds===undefined)eventReferences.textContent='Not included in v1 export';
    else if(arc.eventIds.length===0)eventReferences.textContent='No event IDs listed by this inspection';
    else{
      const details=document.createElement('details');details.className='arc-event-references';
      const summary=document.createElement('summary');summary.textContent=`${arc.eventIds.length} source-decade event ID${arc.eventIds.length===1?'':'s'}`;
      const ids=document.createElement('pre');ids.textContent=arc.eventIds.join('\n');
      details.append(summary,ids);eventReferences.append(details);
    }
    const action=cell('');action.append(inspect,document.createTextNode(' '),inspectLineage,document.createTextNode(' '),pin);tr.append(cell(arc.id),cell(arc.lineageId),cell(arc.population.toString(),'population'),cell(level(arc.era)),eventReferences,action);fragment.append(tr);
  }
  get('arc-rows').replaceChildren(fragment);get('arc-count').textContent=`${arcs.length} matching arcs · ${row.arcs.length} total supplied`;
  get('arcs-region').hidden=arcs.length===0;
  get('no-arcs').hidden=arcs.length>0;
  const emptyObservation=row.status==='not-inspected'?'No arc states supplied for this uninspected decade.':'No stepped body arcs supplied in this inspection.';
  get('no-arcs').textContent=arcs.length>0?'':row.arcs.length===0?`${emptyObservation}${activeFilters.length?` Active filters: ${activeFilters.join(' and ')}.`:''}`:`No supplied arcs match ${activeFilters.join(' and ')} in this observation · ${row.arcs.length} total supplied.`;
}
function inspectedSampleIndex(direction:-1|1){
  if(!current||!currentRow())return -1;
  const rows=current.review.artifact.observations;
  for(let index=current.index+direction;index>=0&&index<rows.length;index+=direction){
    if(rows[index].status!=='not-inspected')return index;
  }
  return -1;
}
function selectInspectedSample(direction:-1|1){
  const index=inspectedSampleIndex(direction);if(index>=0)selectSample(index);
}
function renderSample(){
  previousInspected.disabled=inspectedSampleIndex(-1)<0;nextInspected.disabled=inspectedSampleIndex(1)<0;
  const row=currentRow();if(!current||!row)return;
  const rows=current.review.artifact.observations;sampleYearInput.value=String(row.year);
  sampleYearInput.removeAttribute('aria-invalid');get('sample-year-status').textContent='Enter an exact supplied scenario year.';
  slider.value=String(current.index);slider.setAttribute('aria-valuetext',`Scenario year ${row.year}, observation ${current.index+1} of ${rows.length}`);
  previous.disabled=current.index===0;next.disabled=current.index===rows.length-1;
  get('sample-position').textContent=`${current.index+1} of ${rows.length}`;
  get('sample-year').textContent=String(row.year);get('source-tick').textContent=row.sourceTick;
  get('sample-time-context').textContent=row.year===current.review.artifact.interval.compiledUntilYear
    ?`Compiled-end boundary sample at scenario year ${row.year}. This supplied observation describes that endpoint and does not establish a following year's development level. Missing years are not interpolated.`
    :`Supplied observation at scenario year ${row.year}. It describes only this supplied year; missing years are not interpolated.`;
  const label=get('sample-status');label.textContent=row.status;label.dataset.status=row.status;
  const descriptions={observed:'The supplied inspection contains the following body arcs at this year. This does not establish complete body coverage.',
    'not-inspected':'This decade was not inspected. Population and development level are unknown; no zero population is inferred.',
    'no-active-arc-observed':'This inspection has no stepped arc on this body. Its observed sum is zero; this does not establish an uninhabited body, pre-origin state or extinction.'};
  get('status-explanation').textContent=descriptions[row.status];
  get('population').textContent=row.population===null?'Unknown · not inspected':row.population.toString();
  get('era').textContent=row.status==='not-inspected'?'Unknown · not inspected':level(row.era);
  get('outcome-reason').textContent=row.annualOutcome.reason;
  renderArcs();renderArcComparison();renderHistory();renderRecordedLevelDifferences();
  renderBodyCivilisationEvents(current.review.artifact,row);renderEvents();
}
function selectSample(index:number,historyEntry?:number){
  if(!current||!Number.isInteger(index)||index<0||index>=current.review.artifact.observations.length)return;
  clearContextualExportStatuses();
  current.index=index;arcPage=0;eventPage=0;bodyCivilisationEventPage=0;eventKindPage=0;historyPage=Math.floor((historyEntry??historyEntryStarts[index]??0)/HISTORY_PAGE_SIZE);renderSample();
}
function goToSuppliedYear(){
  if(!current)return;
  const raw=sampleYearInput.value.trim(),year=Number(raw),rows=current.review.artifact.observations;
  if(!raw||!Number.isSafeInteger(year)||year<0||year>2_000_000){sampleYearInput.setAttribute('aria-invalid','true');get('sample-year-status').textContent='Enter a whole scenario year from 0 to 2,000,000.';return;}
  const index=suppliedYearIndex(rows,year);
  if(index<0){sampleYearInput.setAttribute('aria-invalid','true');get('sample-year-status').textContent=`No observation was supplied for year ${year}. Choose an exact listed year; missing years are not interpolated.`;return;}
  sampleYearInput.removeAttribute('aria-invalid');selectSample(index);get('sample-year-status').textContent=`Selected the supplied observation for year ${year}.`;
}
function showArtifact(){
  if(!current)return;
  eventKindOrder.value='kind';eventKindOrder.disabled=false;
  exactEventKind=null;
  arcOrder.value='id';arcOrder.disabled=false;
  get('event-kind-download-status').textContent='';
  get('event-kind-resolutions-download-status').textContent='';
  get('level-summary-download-status').textContent='';
  const artifact=current.review.artifact;
  get('first-supplied-year').textContent=String(artifact.observations[0].year);
  get('last-supplied-year').textContent=String(artifact.observations[artifact.observations.length-1].year);
  const statusCounts:Record<CivilizationObservationRow['status'],number>={observed:0,'not-inspected':0,'no-active-arc-observed':0};
  for(const row of artifact.observations)statusCounts[row.status]++;
  get('observation-total').textContent=String(artifact.observations.length);
  get('observed-count').textContent=String(statusCounts.observed);
  get('not-inspected-count').textContent=String(statusCounts['not-inspected']);
  get('no-active-arc-observed-count').textContent=String(statusCounts['no-active-arc-observed']);
  get('loaded-file').textContent=`Displaying: ${current.filename}`;get('body-id').textContent=artifact.body;
  get('compiled-interval').textContent=`[${artifact.interval.fromYear}, ${artifact.interval.compiledUntilYear}) scenario years`;
  get('configured-until').textContent=`Year ${artifact.interval.configuredUntilYear}`;
  get('event-scope').textContent=artifact.eventScope;
  get('provenance').textContent=json({schemaVersion:artifact.schemaVersion,scope:artifact.scope,body:artifact.body,
    observationScope:artifact.observationScope,eventScope:artifact.eventScope,interval:artifact.interval,provenance:artifact.provenance});
  slider.max=String(artifact.observations.length-1);slider.disabled=artifact.observations.length<2;sampleYearInput.disabled=false;goToSampleYear.disabled=false;sampleYearInput.removeAttribute('aria-invalid');get('sample-year-status').textContent='Enter an exact supplied scenario year.';
  arcLevelFilter.disabled=false;arcIdFilter.disabled=false;eventKindFilter.disabled=false;eventOwnerFilter.disabled=false;eventIdFilter.disabled=false;eventResolutionFilter.disabled=false;eventYearScope.disabled=false;historyIdFilter.disabled=false;
  const arcIds=new Set<string>(),lineageIds=new Set<string>();
  historyLineageByArc=new Map();for(const row of artifact.observations)for(const arc of row.arcs){arcIds.add(arc.id);lineageIds.add(arc.lineageId);historyLineageByArc.set(arc.id,arc.lineageId);}
  get('artifact-arc-id-count').textContent=String(arcIds.size);
  get('artifact-lineage-id-count').textContent=String(lineageIds.size);
  historyChoiceKeys=[...[...arcIds].sort().map(id=>`arc:${id}`),...[...lineageIds].sort().map(id=>`lineage:${id}`)];
  historyIdFilter.value='';selectedHistoryKey=historyChoiceKeys[0]??null;historyChoicePage=0;renderHistoryChoices();indexHistory();historyPage=0;indexRecordedLevelDifferences();levelDifferencePage=0;
  renderSample();reviewPanel.hidden=false;
}
input.addEventListener('change',async()=>{
  const request=++requestId,file=input.files?.[0];
  if(!file){status(`No file selected.${retained()}`);return;}
  const filename=file.name;
  status(`Reading ${filename}…${retained()}`);
  try{
    const limit=CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes;
    if(file.size>limit)throw new Error(`File exceeds the ${limit}-byte (16 MiB) import limit`);
    const bytes=await file.arrayBuffer();
    if(request!==requestId)return;
    if(bytes.byteLength>limit)throw new Error('File exceeds the import byte limit');
    const review=decodeCivilizationObservationExport(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(request!==requestId)return;
    current={review,filename,index:0};pinnedArcSample=null;get('arc-comparison-status').textContent='';get('export-arc-comparison-status').textContent='';eventKindFilter.value='';eventOwnerFilter.value='';eventIdFilter.value='';eventResolutionFilter.value='all';eventYearScope.value='through-year';arcLevelFilter.value='all';arcIdFilter.value='';arcPage=0;eventPage=0;bodyCivilisationEventPage=0;eventKindPage=0;showArtifact();
    status(`Loaded ${filename} · ${review.artifact.observations.length} supplied observations. Local review only.`);
  }catch(error){if(request===requestId)status(`Could not import ${filename}: ${error instanceof Error?error.message:String(error)}.${retained()}`,true);}
  finally{if(request===requestId)input.value='';}
});
get('clear-review').addEventListener('click',clearReview);
previous.addEventListener('click',()=>{if(current)selectSample(current.index-1);});
next.addEventListener('click',()=>{if(current)selectSample(current.index+1);});
previousInspected.addEventListener('click',()=>selectInspectedSample(-1));
nextInspected.addEventListener('click',()=>selectInspectedSample(1));
slider.addEventListener('input',()=>selectSample(Number(slider.value)));
goToSampleYear.addEventListener('click',goToSuppliedYear);
sampleYearInput.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing&&!event.repeat){event.preventDefault();goToSuppliedYear();}});
previousArcs.addEventListener('click',()=>{arcPage--;renderArcs();});
nextArcs.addEventListener('click',()=>{arcPage++;renderArcs();});
arcLevelFilter.addEventListener('change',()=>{arcPage=0;renderArcs();});
arcIdFilter.addEventListener('input',()=>{arcPage=0;renderArcs();});
arcOrder.addEventListener('change',()=>{if(arcOrder.disabled)return;arcPage=0;renderArcs();});
clearArcFiltersButton.addEventListener('click',clearArcFilters);
clearArcComparison.addEventListener('click',()=>{pinnedArcSample=null;get('export-arc-comparison-status').textContent='';renderArcComparison();get('arc-comparison-status').textContent='Arc sample comparison cleared.';});
goToPinnedYearButton.addEventListener('click',goToPinnedYear);
inspectPinnedArcHistoryButton.addEventListener('click',inspectPinnedArcHistory);
exportArcComparison.addEventListener('click',downloadArcComparison);
downloadEventKindCountsButton.addEventListener('click',()=>downloadEventKindCounts());
downloadEventKindResolutionsButton.addEventListener('click',()=>downloadEventKindCounts(true));
downloadLevelSummaryButton.addEventListener('click',downloadLevelSummary);
previousEvents.addEventListener('click',()=>{eventPage--;renderEvents();});
nextEvents.addEventListener('click',()=>{eventPage++;renderEvents();});
previousBodyCivilisationEvents.addEventListener('click',()=>{bodyCivilisationEventPage--;renderCurrentBodyCivilisationEvents();});
nextBodyCivilisationEvents.addEventListener('click',()=>{bodyCivilisationEventPage++;renderCurrentBodyCivilisationEvents();});
previousEventKinds.addEventListener('click',()=>{eventKindPage--;renderEvents();});
nextEventKinds.addEventListener('click',()=>{eventKindPage++;renderEvents();});
eventKindOrder.addEventListener('change',()=>{eventKindPage=0;renderEvents();});
eventKindFilter.addEventListener('input',()=>{const wasExact=exactEventKind!==null;exactEventKind=null;eventPage=0;renderEvents();if(wasExact)exactEventKindStatus.textContent='Exact kind inspection cleared. Event-kind substring search now applies.';});
clearExactEventKindButton.addEventListener('click',()=>{if(clearExactEventKindButton.disabled)return;exactEventKind=null;eventPage=0;renderEvents();exactEventKindStatus.focus();});
eventOwnerFilter.addEventListener('input',()=>{eventPage=0;renderEvents();});
eventIdFilter.addEventListener('input',()=>{eventPage=0;renderEvents();});
eventResolutionFilter.addEventListener('change',()=>{eventPage=0;renderEvents();});
clearEventFiltersButton.addEventListener('click',()=>{clearEventFilters();get('event-position').focus({preventScroll:true});});
eventYearScope.addEventListener('change',()=>{get('event-kind-download-status').textContent='';get('event-kind-resolutions-download-status').textContent='';eventPage=0;eventKindPage=0;renderEvents();});
historyIdFilter.addEventListener('input',()=>{historyChoicePage=0;renderHistoryChoices();});
revealCurrentHistoryChoiceButton.addEventListener('click',revealCurrentHistoryChoice);
previousHistoryChoices.addEventListener('click',()=>{historyChoicePage--;renderHistoryChoices();});
nextHistoryChoices.addEventListener('click',()=>{historyChoicePage++;renderHistoryChoices();});
arcSelector.addEventListener('change',()=>{if(arcSelector.value)selectHistory(arcSelector.value);});
previousHistory.addEventListener('click',()=>{historyPage--;renderHistory();});
nextHistory.addEventListener('click',()=>{historyPage++;renderHistory();});
previousLevelDifferences.addEventListener('click',()=>{levelDifferencePage--;renderRecordedLevelDifferences();});
nextLevelDifferences.addEventListener('click',()=>{levelDifferencePage++;renderRecordedLevelDifferences();});
window.addEventListener('pagehide',()=>{requestId++;for(const url of comparisonDownloads.keys())releaseComparisonDownload(url);for(const url of eventKindDownloads.keys())releaseEventKindDownload(url);for(const url of levelSummaryDownloads.keys())releaseLevelSummaryDownload(url);});
window.addEventListener('pageshow',()=>{input.value='';status(current?`Displaying ${current.filename}. Select a file to replace it.`:'No artifact loaded. Select a local annual body export.');});
