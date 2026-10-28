/** Association context join for the shared exact direct-source byte reviewer. */
import type {EvolutionRow,SpeciesEvolutionPacket} from './species-evolution-import.ts';
import {EVOLUTION_SOURCE_PATHS as paths,evolutionSourceFailure as fail} from './species-evolution-source-bytes.ts';
import {reviewAtlasEvolutionSourceOriginals,type AtlasEvolutionSourceOriginals} from './species-evolution-source-originals.ts';
export type AtlasEvolutionSourceAttachment=AtlasEvolutionSourceOriginals&{eventPath:string};
/** Require the retained row and its canonical original entry before review. */
export async function readAtlasEvolutionSourceAttachment(file:Blob|Uint8Array,packet:SpeciesEvolutionPacket,row:EvolutionRow):Promise<AtlasEvolutionSourceAttachment>{
  const index=packet.events.indexOf(row);if(index<0)fail('inspected event is not retained in this packet');
  const eventPath=`events/event-${String(index+1).padStart(3,'0')}.json`;
  const bundle=packet.originalEntries.get(paths.bundle),event=packet.originalEntries.get(eventPath);
  if(!bundle||!event)fail('retained original event/bundle is unavailable');
  const result=await reviewAtlasEvolutionSourceOriginals(file,{bundle,event,bundlePin:{...packet.overlay.sources.speciesBundle},eventPin:{...row.source},proposal:row.proposal});
  return{...result,eventPath};
}
