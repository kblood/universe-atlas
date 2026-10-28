/** Atlas-owned read boundary for Species' association packet. No sibling runtime,
 * population provider, separate-Civ join, external IO or accepted membership. */
import {reviewCivilizationAuthoringEnvelope,type CivilizationAuthoringEnvelope} from './civilization-authoring-envelope.ts';
import {formatAddress,parseAddress} from './address.ts';
import {YEAR_NS,type Ns} from './world-time.ts';
import {readSpeciesAssociationArchive,associationJson,associationJsonBudget,associationSha256,sameAssociationJson as equal,
  associationFailure as fail,SPECIES_ASSOCIATION_LIMITS as LIMITS} from './species-association-bytes.ts';
import {closed,list,compositionText as text,identifier,integer,labId,digest,decimal,refKey,
  reviewCompositionSpeciesBundle,reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';

export type SpeciesAssociationContext={universeSeed:string;bodyAddress:string;dateNs:Ns};
export type AssociationProposal={version:'species-civilization-association-proposal-1';id:string;revision:number;
  integration:'not-integrated';allocation:'unknown';closure:'listed-json-documents-only';
  species:{id:string;revision:number;bundleSha256:string};
  atlas:{envelopeSha256:string;binding:CivilizationAuthoringEnvelope['binding']};
  civilization:{observationsSha256:string;sourceFormat:string;body:string;provenance:JsonObject;lineageId:string;arcIds:string[]};
  temporal:{axis:'big-bang-nanoseconds';fromNs:string;untilNs:string};
  relationship:{kind:'authored-association';rationale:string;continuity:'not-claimed';populationMeaning:'civilization-arc-total-only'}};
export type AssociationPoint={year:number;sampleNs:string;status:string;annualOutcome:{status:string;reason:string};
  selectedArcs:JsonObject[];populationMeaning:string;allocation:string;selectionStatus:string};
export type AssociationProjection={version:string;association:AssociationProposal;
  species:{name:string;biologicalApplicability:{axis:string;validFromNs:string;validUntilNs:string|null}};
  interpretation:JsonObject;verification:JsonObject;points:AssociationPoint[];gaps:JsonObject[]};
export type SpeciesAssociationPacket={proposal:AssociationProposal;review:JsonObject;receipt:JsonObject;projection:AssociationProjection;
  originalZip:Uint8Array;originalProposal:Uint8Array;originalReceipt:Uint8Array;
  sourceBytes:ReadonlyMap<string,Uint8Array>;sourceDigests:Readonly<Record<string,string>>;byteLength:number};

export function assertSpeciesAssociationContext(proposal:AssociationProposal,context:SpeciesAssociationContext):void {
  const parsed=parseAddress(context.bodyAddress),binding=proposal.atlas.binding;
  if(!parsed||!('slot' in parsed)||formatAddress(parsed)!==context.bodyAddress||
    !/^planet\/(0|[1-9][0-9]*)(?:\/moon\/(0|[1-9][0-9]*))?$/.test(parsed.slot)||
    binding.universeSeed!==context.universeSeed||binding.bodyAddress!==context.bodyAddress)fail('packet seed/canonical planet or moon differs from the current selection');
}
/** Species' contextual source reader has extra bounded declaration text rules;
 * apply them as well as Atlas's stronger canonical envelope/mapping reviewer. */
function reviewEnvelope(value:unknown):CivilizationAuthoringEnvelope {
  const envelope=reviewCivilizationAuthoringEnvelope(value).envelope,b=envelope.binding;
  text(b.universeSeed,1024);text(b.bodyAddress,1024);decimal(b.originNs,128);
  for(const value of Object.values(envelope.policy))text(value);
  const fixture=(value:string)=>text(value,1024);
  fixture(b.sourceFixture);
  for(const evidence of envelope.evidence){text(evidence.id);fixture(evidence.artifactPath);}
  for(const artifact of [envelope.labInputs.domain,...envelope.labInputs.systems]){
    fixture(artifact.fixture);
    for(const field of artifact.fields){text(field.pointer,1024);text(field.rationale);for(const id of field.evidenceIds)text(id);}
  }
  return envelope;
}
function reviewProposal(value:unknown,bundle:JsonObject,envelope:CivilizationAuthoringEnvelope,civ:JsonObject):{proposal:AssociationProposal;review:JsonObject} {
  const p=closed(value,['version','id','revision','integration','allocation','closure','species','atlas','civilization','temporal','relationship'],'association proposal');
  if(p.version!=='species-civilization-association-proposal-1'||p.integration!=='not-integrated'||p.allocation!=='unknown'||p.closure!=='listed-json-documents-only')fail('unsupported association version/integration/allocation/closure');
  identifier(p.id);integer(p.revision,1);
  const ref=closed(p.species,['id','revision','bundleSha256'],'exact species revision');identifier(ref.id);integer(ref.revision,1);digest(ref.bundleSha256);
  closed(p.atlas,['envelopeSha256','binding'],'Atlas source pin');digest(p.atlas.envelopeSha256);
  if(!equal(p.atlas.binding,envelope.binding))fail('association binding differs from original envelope');
  const c=closed(p.civilization,['observationsSha256','sourceFormat','body','provenance','lineageId','arcIds'],'Civ source pin');
  digest(c.observationsSha256);labId(c.body);labId(c.lineageId);
  if(!c.lineageId.startsWith('lin:')||c.sourceFormat!==civ.sourceFormat||c.body!==civ.body||!equal(c.provenance,civ.provenance))fail('exact Civ source/body/lineage identity mismatch');
  let prior='';for(const arc of list(c.arcIds,4096,1)){labId(arc);if(arc<=prior)fail('selected arcs must be unique and sorted');prior=arc;}
  const binding=envelope.binding;
  if(civ.body!==binding.labBody||civ.provenance.domainId!==binding.domainId||civ.interval.fromYear!==binding.fromYear||civ.interval.configuredUntilYear!==binding.untilYear)fail('Civ domain/body/configured window differs from envelope binding');
  const t=closed(p.temporal,['axis','fromNs','untilNs'],'association interval');
  if(t.axis!=='big-bang-nanoseconds'||YEAR_NS!==31557600000000000n)fail('unsupported association clock');
  const from=BigInt(decimal(t.fromNs,128)),until=BigInt(decimal(t.untilNs,128));
  if(from>=until||from<BigInt(binding.originNs)+BigInt(binding.fromYear)*YEAR_NS||until>BigInt(binding.originNs)+BigInt(binding.untilYear)*YEAR_NS)fail('finite half-open association interval exceeds authoring window');
  const species=bundle.species.find((s:JsonObject)=>refKey(s)===refKey(ref));
  if(!species||from<BigInt(species.temporal.validFromNs)||species.temporal.validUntilNs!==null&&until>BigInt(species.temporal.validUntilNs))fail('exact species revision missing or interval outside biological applicability');
  const relationship=closed(p.relationship,['kind','rationale','continuity','populationMeaning'],'authored relationship');text(relationship.rationale);
  if(relationship.kind!=='authored-association'||relationship.continuity!=='not-claimed'||relationship.populationMeaning!=='civilization-arc-total-only')fail('unsupported association/continuity/population meaning');
  const selected=new Set(c.arcIds),witnessed=new Set<string>(),observations:JsonObject[]=[];
  for(const row of civ.observations){
    const sample=BigInt(binding.originNs)+BigInt(row.year)*YEAR_NS;
    if(sample<from||sample>=until)continue;
    const arcs=row.arcs.filter((arc:JsonObject)=>selected.has(arc.id)&&arc.lineageId===c.lineageId);
    if(row.status==='observed')for(const arc of arcs)witnessed.add(arc.id);
    observations.push({year:row.year,sampleNs:String(sample),status:row.status,annualOutcome:{...row.annualOutcome},
      selectedArcs:arcs.map((arc:JsonObject)=>({...arc,eventIds:[...arc.eventIds]})),populationMeaning:'civilization-arc-total-only',allocation:'unknown'});
  }
  if(!observations.length||c.arcIds.some((arc:string)=>!witnessed.has(arc)))fail('every selected exact lineage/arc needs an observed in-interval supplied sample');
  const review={status:'declarations-valid',integration:'not-integrated',allocation:'unknown',closure:'listed-json-documents-only',
    sourceBytesVerified:false,atlasCanonicalAddressVerified:false,providerVerified:false,simulationReplayed:false,authoredAssociationVerified:false,
    externalArtifactClosureVerified:false,populationAllocated:false,continuityEstablished:false,value:p,contextReview:'declarations-valid',
    reviewVersion:'species-civilization-association-review-1',clockPolicy:'civ-year-31557600000000000-ns-1',sourceIdentityDeclarationsChecked:true,
    speciesApplicabilityChecked:true,observationPolicy:'discrete-supplied-points-only',observations};
  return {proposal:p as AssociationProposal,review};
}
const selectionStatus=(p:JsonObject)=>p.status==='observed'?(p.selectedArcs.length?'selected-arc-observed':'selected-arc-not-observed'):p.status;
function project(proposal:AssociationProposal,bundle:JsonObject,review:JsonObject):AssociationProjection {
  const species=bundle.species.find((s:JsonObject)=>refKey(s)===refKey(proposal.species));
  const points:AssociationPoint[]=review.observations.map((point:JsonObject)=>({...point,selectionStatus:selectionStatus(point)}));
  return {version:'species-planet-timeline-projection-1',association:proposal,species:{name:species.name,biologicalApplicability:{...species.temporal}},
    interpretation:{association:'authored-association-only',biologicalApplicability:'definition-applicability-not-planet-presence',
      observations:'exact-sample-instants-only',betweenSamples:'unknown-no-holding-or-interpolation',populationMeaning:'civilization-arc-total-only',
      populationLabel:'Civ arc total; species allocation unknown',allocation:'unknown',continuity:'not-claimed',provider:'unavailable',integration:'not-integrated',
      sourceDigests:'declarations-only',omittedSourcePoints:'retained-only-in-source-documents'},
    verification:{sourceBytesVerified:false,sourceDocumentsIncluded:false,atlasCanonicalAddressVerified:false,providerVerified:false,simulationReplayed:false,
      authoredAssociationVerified:false,externalArtifactClosureVerified:false,populationAllocated:false,continuityEstablished:false},points,
    gaps:points.slice(1).map((point,index)=>({afterSampleNs:points[index].sampleNs,beforeSampleNs:point.sampleNs,endpoints:'excluded',state:'unknown-between-supplied-samples'}))};
}
/** Every projected field is compared against fresh contextual source derivation;
 * the packet contains no trusted projection entry or embedded verification. */
export function reviewSpeciesAssociationProjection(value:AssociationProjection,bundle:JsonObject,envelope:CivilizationAuthoringEnvelope,civ:JsonObject):void {
  const fresh=reviewProposal(value.association,bundle,envelope,civ);
  if(!equal(value,project(fresh.proposal,bundle,fresh.review)))fail('projection differs from complete independently reviewed source derivation');
}
export function selectSpeciesAssociationInstant(projection:AssociationProjection,dateNs:Ns){
  const biological=projection.species.biologicalApplicability,t=projection.association.temporal;
  const inside=dateNs>=BigInt(t.fromNs)&&dateNs<BigInt(t.untilNs);
  const point=inside?projection.points.find(p=>BigInt(p.sampleNs)===dateNs)??null:null;
  let previous:AssociationPoint|null=null,next:AssociationPoint|null=null;
  for(const p of projection.points){if(BigInt(p.sampleNs)<dateNs)previous=p;else if(BigInt(p.sampleNs)>dateNs){next=p;break;}}
  return {biologicalApplicability:dateNs>=BigInt(biological.validFromNs)&&(biological.validUntilNs===null||dateNs<BigInt(biological.validUntilNs))?'inside-declared-interval':'outside-declared-interval',
    planetaryAssociation:inside?'inside-authored-interval':'outside-authored-interval',point,
    previous:previous?{year:previous.year,sampleNs:previous.sampleNs}:null,next:next?{year:next.year,sampleNs:next.sampleNs}:null,
    state:!inside?'outside-authored-association':point?'supplied-point':previous&&next?'between-supplied-samples':previous?'after-last-supplied-sample':'before-first-supplied-sample'};
}
export async function readSpeciesAssociationPacket(file:Blob|Uint8Array,context:SpeciesAssociationContext):Promise<SpeciesAssociationPacket> {
  const archive=await readSpeciesAssociationArchive(file),entries=archive.entries;
  const paths={species:'sources/species-bundle.json',atlas:'sources/atlas-envelope.json',civilization:'sources/civilization-observations.json'};
  const species=associationJson(entries.get(paths.species)!,LIMITS.species,64,200000),atlas=associationJson(entries.get(paths.atlas)!,LIMITS.atlas,64,200000),civilization=associationJson(entries.get(paths.civilization)!,LIMITS.civilization,32,500000);
  associationJsonBudget({speciesBundle:species,envelope:atlas,observations:civilization},500000);
  const proposalBytes=entries.get('association-proposal.json')!,receiptBytes=entries.get('association-review.json')!;
  const originalProposal=associationJson(proposalBytes,LIMITS.proposal,64,200000),originalReceipt=associationJson(receiptBytes,LIMITS.receipt,64,1000000);
  const bundle=reviewCompositionSpeciesBundle(species),envelope=reviewEnvelope(atlas),civ=reviewCompositionCivSource(civilization,envelope.binding.labBody);
  const {proposal,review}=reviewProposal(originalProposal,bundle,envelope,civ);assertSpeciesAssociationContext(proposal,context);
  const sourceDigests:Record<string,string>={};for(const [role,path] of Object.entries(paths))sourceDigests[role]=await associationSha256(entries.get(path)!);
  if(sourceDigests.species!==proposal.species.bundleSha256||sourceDigests.atlas!==proposal.atlas.envelopeSha256||sourceDigests.civilization!==proposal.civilization.observationsSha256)fail('source hash pins disagree with complete original JSON bytes');
  const receipt={version:'species-civilization-association-packet-review-1',closure:'listed-json-documents-only',listedJsonBytesVerified:true,
    byteVerificationPolicy:'sha256-original-listed-json-bytes-1',sources:Object.entries(paths).map(([role,path])=>({role,path,sha256:sourceDigests[role],byteLength:entries.get(path)!.length})),
    proposalSha256:await associationSha256(proposalBytes),review};
  if(!equal(originalReceipt,receipt))fail('entire receipt differs from original-byte/context recomputation');
  const projection=project(proposal,bundle,review);reviewSpeciesAssociationProjection(projection,bundle,envelope,civ);
  associationJsonBudget(projection,500000);
  if(new TextEncoder().encode(`${JSON.stringify(projection,null,2)}\n`).length>LIMITS.receipt)fail('recomputed projection exceeds 32 MiB');
  assertSpeciesAssociationContext(proposal,context);
  return {proposal,review,receipt,projection,originalZip:archive.bytes,originalProposal:proposalBytes.slice(),originalReceipt:receiptBytes.slice(),
    sourceBytes:new Map(Object.values(paths).map(path=>[path,entries.get(path)!.slice()])),sourceDigests,byteLength:archive.bytes.length};
}
