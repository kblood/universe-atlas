/** Independent Atlas consumer of the Species-owned five-entry composition
 * packet. A consistent authored partition is never accepted population state. */
import {reviewCivilizationAuthoringEnvelope,type CivilizationAuthoringEnvelope} from './civilization-authoring-envelope.ts';
import {formatAddress,parseAddress} from './address.ts';
import {YEAR_NS,UNIVERSE_END_NS,type Ns} from './world-time.ts';
import {readSpeciesCompositionArchive,compositionJson,compositionSha256,sameCompositionJson as equal,
  compositionFailure as fail,SPECIES_COMPOSITION_LIMITS as LIMITS} from './species-composition-bytes.ts';
import {closed,list,compositionText as text,identifier,integer,labId,digest,decimal,refKey,
  reviewCompositionSpeciesBundle,reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';

export type SpeciesCompositionContext={universeSeed:string;bodyAddress:string;dateNs:Ns};
export type CompositionAssignment={species:{id:string;revision:number};count:string;rationale:string};
export type CompositionProposal={version:'species-civilization-composition-proposal-1';id:string;revision:number;
  simulationAdmission:'not-integrated';closure:'listed-json-documents-only';speciesBundle:{sha256:string};
  atlas:{envelopeSha256:string;binding:CivilizationAuthoringEnvelope['binding']};
  civilization:{observationsSha256:string;sourceFormat:string;body:string;provenance:JsonObject;lineageId:string;arcId:string};
  temporal:{axis:'big-bang-nanoseconds';effectiveNs:string;sampleYear:number;sourceTick:string;clockPolicy:string;coverage:string};
  population:{budget:string;budgetBasis:string;assignments:CompositionAssignment[];unassigned:string};
  policy:{id:string;version:string;rationale:string;assignmentBasis:string;revisionBehavior:string;continuity:string;individualCounts:string}};
export type SpeciesCompositionPacket={proposal:CompositionProposal;review:JsonObject;receipt:JsonObject;
  originalZip:Uint8Array;originalProposal:Uint8Array;sourceBytes:ReadonlyMap<string,Uint8Array>;
  names:ReadonlyMap<string,string>;sourceDigests:Readonly<Record<string,string>>;effectiveNs:Ns;byteLength:number};
export function assertSpeciesCompositionContext(proposal:CompositionProposal,context:SpeciesCompositionContext):void {
  const parsed=parseAddress(context.bodyAddress),binding=proposal.atlas.binding;
  if(!parsed||!('slot' in parsed)||formatAddress(parsed)!==context.bodyAddress||
    !/^planet\/(0|[1-9][0-9]*)(?:\/moon\/(0|[1-9][0-9]*))?$/.test(parsed.slot)||
    binding.universeSeed!==context.universeSeed||binding.bodyAddress!==context.bodyAddress)fail('packet seed/canonical planet or moon address differs from the current selection');
  const declared=parseAddress(binding.bodyAddress);if(!declared||formatAddress(declared)!==binding.bodyAddress)fail('noncanonical packet address');
}
function reviewProposal(value:unknown,bundle:JsonObject,envelope:CivilizationAuthoringEnvelope,civ:JsonObject):{proposal:CompositionProposal;review:JsonObject} {
  const proposal=closed(value,['version','id','revision','simulationAdmission','closure','speciesBundle','atlas','civilization','temporal','population','policy'],'composition proposal');
  if(proposal.version!=='species-civilization-composition-proposal-1'||proposal.simulationAdmission!=='not-integrated'||proposal.closure!=='listed-json-documents-only')fail('unsupported composition version/admission/closure');identifier(proposal.id);integer(proposal.revision,1);
  closed(proposal.speciesBundle,['sha256'],'Species bundle pin');digest(proposal.speciesBundle.sha256);
  closed(proposal.atlas,['envelopeSha256','binding'],'Atlas pin');digest(proposal.atlas.envelopeSha256);if(!equal(proposal.atlas.binding,envelope.binding))fail('composition binding differs from original envelope');
  const civilization=closed(proposal.civilization,['observationsSha256','sourceFormat','body','provenance','lineageId','arcId'],'composition Civ pin');digest(civilization.observationsSha256);labId(civilization.body);labId(civilization.lineageId);labId(civilization.arcId);
  if(!civilization.lineageId.startsWith('lin:')||civilization.sourceFormat!==civ.sourceFormat||civilization.body!==civ.body||!equal(civilization.provenance,civ.provenance))fail('composition exact Civ source identity mismatch');
  const binding=envelope.binding;if(civ.provenance.domainId!==binding.domainId||civ.interval.fromYear!==binding.fromYear||civ.interval.configuredUntilYear!==binding.untilYear)fail('Civ source domain/configured window differs from Atlas binding');
  const temporal=closed(proposal.temporal,['axis','effectiveNs','sampleYear','sourceTick','clockPolicy','coverage'],'composition instant');
  if(temporal.axis!=='big-bang-nanoseconds'||temporal.clockPolicy!=='civ-year-31557600000000000-ns-1'||temporal.coverage!=='single-supplied-observation'||YEAR_NS!==31557600000000000n)fail('unsupported composition clock/coverage');
  decimal(temporal.effectiveNs,128);integer(temporal.sampleYear,0,2000000);
  if(typeof temporal.sourceTick!=='string'||!/^(?:-1|0|[1-9][0-9]{0,5})(?![\s\S])/.test(temporal.sourceTick)||BigInt(temporal.sourceTick)>200000n)fail('invalid exact source tick');
  const row=civ.observations.find((row:JsonObject)=>row.year===temporal.sampleYear);
  if(!row||row.status!=='observed'||row.sourceTick!==temporal.sourceTick)fail('composition requires one exact supplied observed row/year/tick');
  const effective=BigInt(binding.originNs)+BigInt(row.year)*YEAR_NS;
  if(String(effective)!==temporal.effectiveNs||effective>UNIVERSE_END_NS||row.year<binding.fromYear||row.year>binding.untilYear)fail('composition instant disagrees with source/local year or universe bounds');
  const arc=row.arcs.find((arc:JsonObject)=>arc.id===civilization.arcId&&arc.lineageId===civilization.lineageId);if(!arc)fail('exact supplied lineage/arc absent at this observation');
  const population=closed(proposal.population,['budget','budgetBasis','assignments','unassigned'],'composition population');
  if(population.budgetBasis!=='supplied-civilization-arc-total'||decimal(population.budget)!==arc.population)fail('budget differs from exact supplied arc population');
  let sum=0n,previous='';const speciesIds=new Set<string>(),definitions=new Map<string,JsonObject>(bundle.species.map((definition:JsonObject)=>[refKey(definition),definition]));
  for(const assignment of list(population.assignments,1024)){
    closed(assignment,['species','count','rationale'],'composition assignment');closed(assignment.species,['id','revision'],'assignment exact revision');identifier(assignment.species.id);integer(assignment.species.revision,1);text(assignment.rationale);
    if(assignment.species.id<=previous||speciesIds.has(assignment.species.id))fail('assignments must be sorted and unique by biological species ID, not revision');previous=assignment.species.id;speciesIds.add(previous);sum+=BigInt(decimal(assignment.count));
    const definition=definitions.get(refKey(assignment.species));if(!definition||effective<BigInt(definition.temporal.validFromNs)||definition.temporal.validUntilNs!==null&&effective>=BigInt(definition.temporal.validUntilNs))fail('assignment exact revision missing/inapplicable under its half-open biological interval');
  }
  if(sum+BigInt(decimal(population.unassigned))!==BigInt(population.budget))fail('authored assignments plus explicit residual do not conserve the exact budget');
  const policy=closed(proposal.policy,['id','version','rationale','assignmentBasis','revisionBehavior','continuity','individualCounts'],'composition policy');identifier(policy.id);text(policy.version,128);text(policy.rationale);
  if(policy.assignmentBasis!=='authored'||policy.revisionBehavior!=='exact-references-no-automatic-retargeting'||policy.continuity!=='not-claimed'||policy.individualCounts!=='not-used')fail('unsupported authored composition/revision policy');
  // Reproduce the Species contract's declaration review exactly; Atlas's local
  // canonical binding check does not rewrite its serialized false flags.
  const review={status:'declarations-valid',simulationAdmission:'not-integrated',closure:'listed-json-documents-only',sourceReview:'declarations-valid',
    budgetConservationChecked:true,authoredCompositionVerified:false,sourceBytesVerified:false,atlasCanonicalAddressVerified:false,
    providerVerified:false,simulationReplayed:false,externalArtifactClosureVerified:false,populationStateChanged:false,continuityEstablished:false,
    value:proposal,reviewVersion:'species-civilization-composition-review-1',observedBudget:{year:row.year,sourceTick:row.sourceTick,effectiveNs:temporal.effectiveNs,
      status:row.status,annualOutcome:{...row.annualOutcome},arc:JSON.parse(JSON.stringify(arc)),meaning:'supplied-arc-total-partitioned-only-by-this-authored-proposal'}};
  return {proposal:proposal as CompositionProposal,review};
}
/** Original receipt is compared wholesale with fresh hashes and contextual
 * declarations. Matching hashes prove listed-byte consistency, not authorship. */
export async function readSpeciesCompositionPacket(file:Blob|Uint8Array,context:SpeciesCompositionContext):Promise<SpeciesCompositionPacket> {
  const archive=await readSpeciesCompositionArchive(file),entries=archive.entries;
  const paths={species:'sources/species-bundle.json',atlas:'sources/atlas-envelope.json',civilization:'sources/civilization-observations.json'};
  const species=compositionJson(entries.get(paths.species)!,LIMITS.species,64,200000),atlas=compositionJson(entries.get(paths.atlas)!,LIMITS.atlas,64,200000),civilization=compositionJson(entries.get(paths.civilization)!,LIMITS.civilization,32,500000);
  const proposalBytes=entries.get('composition-proposal.json')!,originalProposal=compositionJson(proposalBytes,LIMITS.proposal,64,200000),originalReceipt=compositionJson(entries.get('composition-review.json')!,LIMITS.receipt,64,500000);
  const bundle=reviewCompositionSpeciesBundle(species),envelope=reviewCivilizationAuthoringEnvelope(atlas).envelope,civ=reviewCompositionCivSource(civilization,envelope.binding.labBody);
  const {proposal,review}=reviewProposal(originalProposal,bundle,envelope,civ);assertSpeciesCompositionContext(proposal,context);
  const sourceDigests:Record<string,string>={};for(const [role,path] of Object.entries(paths))sourceDigests[role]=await compositionSha256(entries.get(path)!);
  if(sourceDigests.species!==proposal.speciesBundle.sha256||sourceDigests.atlas!==proposal.atlas.envelopeSha256||sourceDigests.civilization!==proposal.civilization.observationsSha256)fail('source hash pins disagree with complete original JSON bytes');
  const receipt={version:'species-civilization-composition-packet-review-1',closure:'listed-json-documents-only',listedJsonBytesVerified:true,byteVerificationPolicy:'sha256-original-listed-json-bytes-1',
    sources:Object.entries(paths).map(([role,path])=>({role,path,sha256:sourceDigests[role],byteLength:entries.get(path)!.length})),
    proposalSha256:await compositionSha256(proposalBytes),proposalByteLength:proposalBytes.length,review};
  if(!equal(originalReceipt,receipt))fail('entire imported receipt differs from independent exact-byte/context recomputation');assertSpeciesCompositionContext(proposal,context);
  const names=new Map<string,string>(bundle.species.map((definition:JsonObject)=>[refKey(definition),definition.name]));
  return {proposal,review,receipt,originalZip:archive.bytes,originalProposal:proposalBytes.slice(),sourceBytes:new Map(Object.values(paths).map(path=>[path,entries.get(path)!.slice()])),
    names,sourceDigests,effectiveNs:BigInt(proposal.temporal.effectiveNs),byteLength:archive.bytes.length};
}
