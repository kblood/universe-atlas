/** Atlas-owned declaration checks for the pinned Species/Civ source contracts.
 * Referenced model/evidence bytes, physiology and Civ simulation are unresolved. */
import {compositionFailure as fail,sameCompositionJson as equal} from './species-composition-bytes.ts';
export type JsonObject=Record<string,any>;
export function closed(value:unknown,keys:readonly string[],label:string):JsonObject {
  if(!value||typeof value!=='object'||Array.isArray(value))fail(`${label} must be a closed record`);
  const row=value as JsonObject;
  if(Object.keys(row).length!==keys.length||keys.some(key=>!Object.hasOwn(row,key)))fail(`${label} has missing/extra fields`);
  return row;
}
export function list(value:unknown,max:number,min=0):any[] {if(!Array.isArray(value)||value.length<min||value.length>max)fail('array bound exceeded');return value;}
/** Species authoring-bundle v1 bounds text by UTF-16 code units. */
export function text(value:unknown,max=4096):string {if(typeof value!=='string'||!value.trim()||value.length>max)fail('invalid bounded text');return value;}
/** The separately versioned composition/Civ source reviewers use code points. */
export function compositionText(value:unknown,max=4096):string {if(typeof value!=='string'||!value.trim()||[...value].length>max)fail('invalid bounded declaration text');return value;}
export function identifier(value:unknown):string {if(typeof value!=='string'||!/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/.test(value))fail('invalid Species identifier');return value;}
export function labId(value:unknown):string {if(typeof value!=='string'||!/^[A-Za-z0-9_./:-]{1,128}(?![\s\S])/.test(value))fail('invalid Lab identifier');return value;}
export function integer(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number {if(typeof value!=='number'||!Number.isSafeInteger(value)||Object.is(value,-0)||value<min||value>max)fail('invalid bounded integer');return value;}
export function digest(value:unknown):string {if(typeof value!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(value))fail('invalid SHA-256 declaration');return value;}
export function decimal(value:unknown,digits=4096):string {if(typeof value!=='string'||value.length>digits||!/^(0|[1-9][0-9]*)(?![\s\S])/.test(value))fail('invalid canonical unsigned decimal');return value;}
function member(value:unknown,allowed:readonly unknown[]):void {if(!allowed.includes(value))fail('unsupported declaration discriminator');}
function unique(value:string,used:Set<string>):void {if(used.has(value))fail('duplicate declaration identity');used.add(value);}
export const refKey=(value:JsonObject):string=>JSON.stringify([value.id,value.revision]);
function ref(value:unknown):JsonObject {const row=closed(value,['id','revision'],'exact revision');identifier(row.id);integer(row.revision,1);return row;}
function version(value:unknown):void {const row=closed(value,['id','version'],'version reference');identifier(row.id);text(row.version,128);}
function temporal(value:unknown):JsonObject {const row=closed(value,['axis','validFromNs','validUntilNs'],'biological applicability');if(row.axis!=='big-bang-nanoseconds')fail('unsupported time axis');decimal(row.validFromNs,128);if(row.validUntilNs!==null&&(BigInt(decimal(row.validUntilNs,128))<=BigInt(row.validFromNs)))fail('empty biological applicability');return row;}
function artifact(value:unknown):JsonObject {
  const row=closed(value,['id','path','sha256','byteLength','mediaType'],'artifact');identifier(row.id);digest(row.sha256);integer(row.byteLength,1);text(row.mediaType,128);
  if(typeof row.path!=='string'||row.path.length>240||!/^[A-Za-z0-9_-][A-Za-z0-9_./-]*(?![\s\S])/.test(row.path)||row.path.split('/').some((part:string)=>!part||part==='.'||part==='..'||part.endsWith('.')))fail('invalid declared artifact path');return row;
}
function evidence(value:unknown):Set<string> {
  const ids=new Set<string>(),artifacts=new Set<string>();for(const entry of list(value,1024)){const row=closed(entry,['id','description','artifact'],'biological evidence');unique(identifier(row.id),ids);text(row.description);if(row.artifact!==null)unique(artifact(row.artifact).id,artifacts);}return ids;
}
function provenance(value:unknown,ids:Set<string>):void {
  const row=closed(value,['basis','rationale','evidenceIds'],'biological provenance');member(row.basis,['authored','inferred']);text(row.rationale);const used=new Set<string>();
  for(const id of list(row.evidenceIds,128,row.basis==='inferred'?1:0)){identifier(id);if(!ids.has(id))fail('missing biological evidence');unique(id,used);}
}
function biology(value:unknown,ids:Set<string>):void {
  const row=closed(value,['facts'],'biology'),facts=new Set<string>();for(const item of list(row.facts,1024)){
    const fact=closed(item,['id','vocabulary','property','value','unit','provenance'],'biological fact');unique(identifier(fact.id),facts);version(fact.vocabulary);identifier(fact.property);
    if(fact.value!==null&&!['string','boolean','number'].includes(typeof fact.value)||typeof fact.value==='number'&&!Number.isFinite(fact.value))fail('non-scalar biological fact');
    if(typeof fact.value==='string')text(fact.value);if(fact.unit!==null){text(fact.unit,128);if(typeof fact.value!=='number')fail('units require numeric facts');}provenance(fact.provenance,ids);
  }
}
function identity(row:JsonObject,expected:string):void {if(row.version!==expected)fail('unsupported Species record version');identifier(row.id);integer(row.revision,1);text(row.name,256);}
function derivation(value:unknown):void {const row=closed(value,['algorithm','seed'],'derivation');version(row.algorithm);text(row.seed,256);}
function artifactSource(value:unknown,ids:Set<string>,glb:string):string {
  const entry=value as JsonObject;if(!entry||!['artifact','embedded-glb'].includes(entry.kind))fail('invalid artifact evidence source');
  const row=closed(value,entry.kind==='artifact'?['kind','artifactId']:['kind','artifactId','jsonPointer'],'artifact source');identifier(row.artifactId);if(!ids.has(row.artifactId))fail('unknown artifact evidence reference');
  if(row.kind==='embedded-glb'){const pointer=text(row.jsonPointer,1024);if(row.artifactId!==glb||!pointer.startsWith('/')||/~(?![01])/.test(pointer))fail('invalid embedded GLB source');}
  else if(row.artifactId===glb)fail('GLB evidence needs an explicit embedded pointer');return JSON.stringify([row.kind,row.artifactId,row.jsonPointer??null]);
}
function representation(item:unknown):JsonObject {
  const input=item as JsonObject;member(input?.kind,['charactercreator-glb','imported-glb','recipe-reference']);const recipe=input.kind==='recipe-reference';
  const row=closed(item,['version','id','revision','name','subject','coordinates','kind',...(recipe?['backend','recipe']:['exporter','artifacts','credits','assetInventory','assets'])],'representation');identity(row,'species-representation-1');
  const subject=closed(row.subject,['kind','ref'],'representation subject');member(subject.kind,['species','individual']);ref(subject.ref);
  const frame=closed(row.coordinates,['metersPerUnit','handedness','up','forward'],'coordinate frame'),axes=['+X','-X','+Y','-Y','+Z','-Z'];
  if(typeof frame.metersPerUnit!=='number'||!Number.isFinite(frame.metersPerUnit)||frame.metersPerUnit<=0)fail('invalid metersPerUnit');member(frame.handedness,['left','right']);member(frame.up,axes);member(frame.forward,axes);if(frame.up.slice(1)===frame.forward.slice(1))fail('coordinate axes overlap');
  if(row.kind==='charactercreator-glb'&&(frame.metersPerUnit!==1||frame.handedness!=='right'||frame.up!=='+Y'||frame.forward!=='+Z'))fail('invalid CharacterCreator coordinates');
  if(recipe){version(row.backend);const value=closed(row.recipe,['format','artifact','derivation'],'recipe');version(value.format);artifact(value.artifact);derivation(value.derivation);return row;}
  version(row.exporter);if(row.kind==='charactercreator-glb'&&row.exporter.id!=='charactercreator')fail('invalid CharacterCreator exporter');
  const files=closed(row.artifacts,['glb','sidecar','supplementary'],'representation artifacts'),glb=artifact(files.glb),ids=new Set<string>(),paths=new Set<string>();
  if(!glb.path.endsWith('.glb')||glb.mediaType!=='model/gltf-binary')fail('invalid GLB descriptor');
  for(const file of [glb,...(files.sidecar===null?[]:[artifact(files.sidecar)]),...list(files.supplementary,1024).map(artifact)]){unique(file.id,ids);unique(file.path,paths);}
  artifactSource(row.credits,ids,glb.id);if(row.assetInventory!=='declared-complete')fail('unsupported asset inventory declaration');
  const assetIds=new Set<string>();let whole=0;for(const entry of list(row.assets,4096,1)){
    const asset=closed(entry,['id','selector','source','license'],'asset inventory');unique(identifier(asset.id),assetIds);
    const selector=closed(asset.selector,['kind','value'],'asset selector');member(selector.kind,['whole-export','node','material','texture']);text(selector.value,256);if(selector.kind==='whole-export'){whole++;if(selector.value!=='*')fail('invalid whole-export selector');}
    const source=closed(asset.source,['uri','assetId','creator','modifications'],'asset provenance');text(source.uri);text(source.assetId,256);if(source.creator!==null)text(source.creator,256);for(const change of list(source.modifications,128))text(change);
    const license=closed(asset.license,['status','expression','attribution','evidenceSources','notes'],'license');member(license.status,['declared','unresolved']);if(typeof license.attribution!=='string'||license.attribution.length>4096)fail('invalid attribution');text(license.notes);
    if(license.status==='declared')text(license.expression,256);else if(license.expression!==null)fail('unresolved license must have null expression');
    const used=new Set<string>();for(const evidence of list(license.evidenceSources,128,license.status==='declared'?1:0))unique(artifactSource(evidence,ids,glb.id),used);
  }if(whole!==1)fail('require exactly one whole-export inventory declaration');return row;
}
export function reviewCompositionSpeciesBundle(value:unknown):JsonObject {
  const bundle=closed(value,['version','species','individuals','representations'],'Species bundle');if(bundle.version!=='species-authoring-bundle-1')fail('unsupported Species bundle');
  const definitions=new Map<string,JsonObject>(),individuals=new Map<string,JsonObject>(),representations=new Set<string>();
  for(const item of list(bundle.species,1024,1)){
    const row=closed(item,['version','id','revision','name','temporal','lineage','biology','evidence'],'Species definition');identity(row,'species-definition-1');temporal(row.temporal);const ids=evidence(row.evidence);
    const lineage=closed(row.lineage,['id','parents','provenance'],'lineage');identifier(lineage.id);provenance(lineage.provenance,ids);const parents=new Set<string>();for(const parent of list(lineage.parents,32)){ref(parent);if(parent.id===row.id)fail('same species ID cannot be biological parent');unique(refKey(parent),parents);}biology(row.biology,ids);
    if(definitions.has(refKey(row)))fail('duplicate Species revision');definitions.set(refKey(row),row);
  }
  const visited=new Set<string>(),visiting=new Set<string>();const visit=(row:JsonObject):void=>{
    const key=refKey(row);if(visiting.has(key))fail('biological lineage cycle');if(visited.has(key))return;visiting.add(key);
    for(const parent of row.lineage.parents){const source=definitions.get(refKey(parent));if(!source)fail('missing biological parent revision');const origin=BigInt(row.temporal.validFromNs);if(origin<BigInt(source.temporal.validFromNs)||source.temporal.validUntilNs!==null&&origin>=BigInt(source.temporal.validUntilNs))fail('parent inactive at origin');visit(source);}
    visiting.delete(key);visited.add(key);
  };for(const row of definitions.values())visit(row);
  for(const item of list(bundle.individuals,4096)){
    const row=closed(item,['version','id','revision','name','species','temporal','identity','biology','evidence'],'individual');identity(row,'individual-definition-1');ref(row.species);temporal(row.temporal);const owner=definitions.get(refKey(row.species));if(!owner||individuals.has(refKey(row)))fail('missing owner or duplicate individual revision');
    const sample=closed(row.identity,row.identity?.kind==='individual'?['kind']:['kind','sampleKey','derivation'],'individual identity');member(sample.kind,['individual','representative']);
    if(sample.kind==='representative'){if(typeof sample.sampleKey!=='string'||!/^[A-Za-z0-9_-]{1,64}(?![\s\S])/.test(sample.sampleKey)||row.id!==`rep:${row.species.id.length}:${row.species.id}:${row.species.revision}:${sample.sampleKey}`)fail('invalid representative identity');derivation(sample.derivation);}
    if(BigInt(row.temporal.validFromNs)<BigInt(owner.temporal.validFromNs)||owner.temporal.validUntilNs!==null&&(row.temporal.validUntilNs===null||BigInt(row.temporal.validUntilNs)>BigInt(owner.temporal.validUntilNs)))fail('individual interval outside species');biology(row.biology,evidence(row.evidence));individuals.set(refKey(row),row);
  }
  for(const item of list(bundle.representations,4096)){const row=representation(item);unique(refKey(row),representations);if(!(row.subject.kind==='species'?definitions:individuals).has(refKey(row.subject.ref)))fail('missing representation subject');}
  return bundle;
}

export function reviewCompositionCivSource(value:unknown,body:string):JsonObject {
  const text=compositionText;
  const raw=value as JsonObject,multi=raw?.schemaVersion==='civ-lab-annual-body-observation-bundle-1';
  const scopes={observationScope:'stepped-civilisation-arcs-in-supplied-inspections',eventScope:'domain-wide-compiled-events-through-last-requested-year',arcEventScope:'compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year',civilisationEventScope:'compiled event IDs associated with observed civilisation arcs for this body in supplied inspections, filtered through the observation year; null when the source decade is not inspected'};
  const source=closed(value,['schemaVersion','scope','provenance','interval',...Object.keys(scopes),'events',...(multi?['bodyObservations']:['body','observations'])],'Civ source');
  member(source.schemaVersion,['civ-lab-annual-body-observation-bundle-1','civ-lab-annual-body-observations-2']);if(source.scope!=='authored-scenario')fail('unsupported Civ scope');for(const [key,value] of Object.entries(scopes))if(source[key]!==value)fail('unsupported Civ observation/event scope');
  const provenance=closed(source.provenance,['domainId','seed','modelVersion','inputBundleDigest','manifestDigest','recipeDigest','resultDigest','eventsDigest','validation'],'Civ provenance');labId(provenance.domainId);text(provenance.seed,1024);text(provenance.modelVersion,256);for(const key of ['inputBundleDigest','manifestDigest','recipeDigest','resultDigest','eventsDigest'])digest(provenance[key]);if(provenance.validation!=='source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed')fail('unsupported Civ validation declaration');
  const interval=closed(source.interval,['fromYear','compiledUntilYear','configuredUntilYear'],'Civ interval');for(const key of Object.keys(interval))if(integer(interval[key],0,2000000)%10)fail('Civ interval is not decade aligned');if(interval.fromYear>interval.compiledUntilYear||interval.compiledUntilYear>interval.configuredUntilYear||interval.fromYear>=interval.configuredUntilYear)fail('invalid Civ interval');
  const events=new Map<string,JsonObject>();let priorEvent=-1;for(const event of list(source.events,20000)){text(event.id,1024);integer(event.dateYear,0,2000000);if(events.has(event.id)||event.dateYear<interval.fromYear||event.dateYear>=interval.compiledUntilYear||event.dateYear<priorEvent||event.modelVersion!==provenance.modelVersion)fail('invalid Civ event identity/date/model');priorEvent=event.dateYear;events.set(event.id,event);}
  let selected:JsonObject|null=null,priorBody='',sharedYears:number[]|null=null;
  const era=(value:unknown)=>{if(value!==null)integer(value,0,7);};
  for(const entry of multi?list(source.bodyObservations,256,2):[{body:source.body,observations:source.observations}]){
    closed(entry,['body','observations'],'Civ body member');labId(entry.body);if(entry.body<=priorBody)fail('Civ body members not sorted/unique');priorBody=entry.body;
    const rows=list(entry.observations,10000,1),years:number[]=[],ticks=new Map<string,string>();let previousYear=-1,prefix=0;
    for(const row of rows){
      closed(row,['year','sourceTick','annualOutcome','civilisationEventIds','eventIds','status','population','era','arcs'],'Civ row');integer(row.year,0,2000000);if(row.year<=previousYear||row.year<interval.fromYear||row.year>interval.compiledUntilYear)fail('invalid supplied sample years');previousYear=row.year;years.push(row.year);
      if(row.sourceTick!==String(row.year===interval.compiledUntilYear?BigInt(interval.compiledUntilYear)/10n-1n:BigInt(row.year)/10n))fail('sourceTick differs from supplied sample policy');
      closed(row.annualOutcome,['status','reason'],'annual outcome');if(row.annualOutcome.status!=='not-modelled')fail('annual outcome must remain unresolved');text(row.annualOutcome.reason);
      list(row.eventIds,20000);while(prefix<source.events.length&&source.events[prefix].dateYear<=row.year)prefix++;if(!equal(row.eventIds,source.events.slice(0,prefix).map((event:JsonObject)=>event.id)))fail('Civ event prefix mismatch');
      let total=0n,highest:number|null=null,previousArc='';const associated=new Set<string>(),arcIds:string[]=[];
      for(const arc of list(row.arcs,4096)){
        closed(arc,['id','lineageId','population','era','eventIds'],'Civ arc');labId(arc.id);labId(arc.lineageId);if(!arc.lineageId.startsWith('lin:'))fail('invalid Civ lineage');labId(arc.lineageId.slice(4));const stem=`arc:${entry.body}:${arc.lineageId}:`;if(!arc.id.startsWith(stem)||!/^(0|[1-9][0-9]*)(?![\s\S])/.test(arc.id.slice(stem.length))||arc.id<=previousArc)fail('Civ arc identity/order mismatch');previousArc=arc.id;arcIds.push(arc.id);
        const population=BigInt(decimal(arc.population));era(arc.era);if((population===0n)!==(arc.era===null))fail('Civ population/era mismatch');total+=population;if(arc.era!==null&&(highest===null||arc.era>highest))highest=arc.era;
        let previous='';for(const eventId of list(arc.eventIds,20000)){text(eventId,1024);if(eventId<=previous)fail('arc events not sorted/unique');previous=eventId;const event=events.get(eventId);if(!event||event.dateYear>row.year||String(BigInt(event.dateYear)/10n)!==row.sourceTick||!row.eventIds.includes(eventId))fail('Civ arc event outside row');associated.add(eventId);}
      }
      era(row.era);if(row.status==='not-inspected'){if(row.population!==null||row.era!==null||row.arcs.length||row.civilisationEventIds!==null)fail('not-inspected state changed');}
      else if(!['observed','no-active-arc-observed'].includes(row.status)||(row.status==='observed')!==(row.arcs.length>0)||BigInt(decimal(row.population))!==total||row.era!==highest||!equal(row.civilisationEventIds,[...associated].sort()))fail('Civ body population/status/event mismatch');
      const state=JSON.stringify([row.status,arcIds]);if(ticks.has(row.sourceTick)&&ticks.get(row.sourceTick)!==state)fail('same-tick status/arc mismatch');ticks.set(row.sourceTick,state);
    }
    if(sharedYears&&!equal(years,sharedYears))fail('multi-body sample years differ');sharedYears=years;if(entry.body===body)selected=entry;
  }
  if(!selected)fail('bound Civ body absent');return {sourceFormat:source.schemaVersion,body:selected.body,provenance,interval,observations:selected.observations};
}
