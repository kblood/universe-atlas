/** Atlas-owned structural parent replay. Source currentness is checked by the
 * outer exact-link reader; this helper never accepts a saved review status. */
import {readCivAdoptionLedger} from '../civ-species-adoption-import.ts';
import {reviewSettlementResidentAllocationLedger} from './resident-review.mjs';
import {replay,currentness} from './cohort-review.mjs';
import {canonicalBytes} from './support.ts';
import type {JsonObject} from '../species-composition-sources.ts';

export async function reviewSettlementSpeciesAllocationHistory(value:JsonObject) {
  if(!value.speciesCompositionLedger?.records||value.speciesCompositionLedger.records.length>1024)throw new TypeError('Membership parent history exceeds bounds');
  const [species,residents]=await Promise.all([readCivAdoptionLedger(canonicalBytes(value.speciesCompositionLedger)),
    reviewSettlementResidentAllocationLedger(value.residentAllocationLedger)]);
  const reviewed={speciesHistory:new Map(species.records.map(row=>[row.recordSha256,row])),
    residentHistory:new Map(residents.ledger.records.map((row:JsonObject)=>[row.recordSha256,row])),
    speciesActive:new Map(species.active.map(row=>[row.observationKey,row])),
    residentActive:new Map(residents.active.map((row:JsonObject)=>[row.observationKey,row]))};
  const active=await replay(value.ledger,reviewed);
  // Every record is assessed at its own observation. The empty source set
  // deliberately supplies no source-current authority to this structural pass.
  return {ledger:value.ledger,active:active.map(row=>currentness([row],reviewed,{key:row.observationKey,sources:{}})[0]!)};
}
