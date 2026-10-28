/** Association wrapper preserving its packet and current-context checks. */
import {associationSha256,sameAssociationJson as equal} from './species-association-bytes.ts';
import {assertSpeciesAssociationContext,type SpeciesAssociationPacket,type SpeciesAssociationContext} from './species-association-import.ts';
import type {SpeciesEvolutionPacket,EvolutionRow} from './species-evolution-import.ts';
import {BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage} from './species-biological-package.ts';
import type {JsonObject} from './species-composition-sources.ts';
import {reviewAtlasEvolutionVisualOriginals,EVOLUTION_VISUAL_SIDECAR_LIMIT} from './species-evolution-visual-originals.ts';
export {EVOLUTION_VISUAL_SIDECAR_LIMIT,evolutionVisualCandidate} from './species-evolution-visual-originals.ts';
export type AtlasEvolutionVisualComparison={proposal:JsonObject;originalSidecar:Uint8Array;sidecarSha256:string;biological:BiologicalPackage;eventPath:string};
const fail=(message:string):never=>{throw new TypeError(`Evolution visual comparison: ${message}`);};
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
export async function readAtlasEvolutionVisualComparison(sidecar:Blob|Uint8Array,biologicalFile:Blob,packet:SpeciesEvolutionPacket,row:EvolutionRow,association:SpeciesAssociationPacket,context:SpeciesAssociationContext):Promise<AtlasEvolutionVisualComparison>{
 assertSpeciesAssociationContext(association.proposal,context);const index=packet.events.indexOf(row);if(index<0)fail('event is not the currently retained packet entry');
 const eventPath=`events/event-${String(index+1).padStart(3,'0')}.json`,eventEntry=packet.originalEntries.get(eventPath)??fail('retained original event bytes are unavailable'),bundleEntry=packet.originalEntries.get('sources/species-bundle.json')??fail('retained original bundle bytes are unavailable');
 const eventBytes=eventEntry.slice(),bundleBytes=bundleEntry.slice(),eventPin={...row.source},bundlePin={...packet.overlay.sources.speciesBundle};
 for(const [path,bytes]of association.sourceBytes){const retained=packet.originalEntries.get(path);if(!retained||!bytesEqual(retained,bytes))fail('packet differs from this reviewed association');}
 const size=sidecar instanceof Uint8Array?sidecar.length:sidecar.size;if(!size||size>EVOLUTION_VISUAL_SIDECAR_LIMIT)fail('choose one nonempty sidecar of at most 1 MiB');
 if(biologicalFile.size<22||biologicalFile.size>BIOLOGICAL_PACKAGE_LIMITS.archive)fail('choose one ZIP of at most 128 MiB');
 const originalSidecar=sidecar instanceof Uint8Array?sidecar.slice():new Uint8Array(await sidecar.arrayBuffer());if(originalSidecar.length!==size)fail('sidecar size changed');
 const biologicalBytes=new Uint8Array(await biologicalFile.arrayBuffer());if(biologicalBytes.length!==biologicalFile.size)fail('biological ZIP size changed');
 const reviewed=await reviewAtlasEvolutionVisualOriginals({event:eventBytes,bundle:bundleBytes,sidecar:originalSidecar,biologicalZip:biologicalBytes});
 const [eventSha256,bundleSha256]=await Promise.all([associationSha256(eventBytes),associationSha256(bundleBytes)]);
 if(!equal({sha256:eventSha256,byteLength:eventBytes.length},eventPin)||!equal({sha256:bundleSha256,byteLength:bundleBytes.length},bundlePin)||bundleSha256!==association.sourceDigests.species)fail('original event/bundle hash or length differs from the reviewed owners');
 if(!equal(reviewed.event,row.proposal)||!equal(reviewed.biological.bundle,packet.bundle))fail('fresh original declarations differ from the retained event/bundle');
 assertSpeciesAssociationContext(association.proposal,context);
 if(packet.events[index]!==row||!bytesEqual(eventEntry,eventBytes)||!bytesEqual(bundleEntry,bundleBytes)||!equal(row.source,eventPin)||!equal(packet.overlay.sources.speciesBundle,bundlePin)||!equal(row.proposal,reviewed.event))fail('retained owner changed during review');
 return{proposal:reviewed.proposal,originalSidecar:reviewed.originalSidecar,sidecarSha256:reviewed.sidecarSha256,biological:reviewed.biological,eventPath};
}
