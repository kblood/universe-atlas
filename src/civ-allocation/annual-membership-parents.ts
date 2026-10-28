/** Complete annual parent-history replay only. No original freshness authority. */
import {readCivAdoptionLedger} from '../civ-species-adoption-import.ts';
import {reviewSettlementResidentAllocationLedger} from './resident-review.mjs';
import {json,replay,historyOnlyCurrentness} from './annual-cohort-review.mjs';
import {canonicalBytes,freezeCanonical} from './support.ts';
import {closed,type JsonObject} from '../species-composition-sources.ts';
export async function reviewAnnualSettlementSpeciesAllocationHistory(value:JsonObject){
 const roles=['speciesCompositionLedger','residentAllocationLedger','ledger'];closed(value,roles,'complete annual parent histories');const v:JsonObject={};for(const role of roles){const d=Object.getOwnPropertyDescriptor(value,role);if(!d||!('value'in d)||!d.enumerable)throw new TypeError('Own annual parent history data required');v[role]=json(d.value);}
 if(!Array.isArray(v.speciesCompositionLedger?.records)||v.speciesCompositionLedger.records.length>1024)throw new TypeError('Annual membership parent composition history exceeds bounds');
 const species=await readCivAdoptionLedger(canonicalBytes(v.speciesCompositionLedger)),residents=await reviewSettlementResidentAllocationLedger(v.residentAllocationLedger);
 if(residents.ledger.records.length>1024)throw new TypeError('Annual membership resident history exceeds bounds');
 const reviewed={species:{active:species.active},speciesHistory:new Map(species.records.map(row=>[row.recordSha256,row])),residentHistory:new Map(residents.ledger.records.map((row:JsonObject)=>[row.recordSha256,row])),speciesActive:new Map(species.active.map(row=>[row.observationKey,row])),residentActive:new Map(residents.active.map((row:JsonObject)=>[row.observationKey,row]))};
 const active=historyOnlyCurrentness(await replay(v.ledger,reviewed),reviewed);
 return freezeCanonical({status:'parsed-annual-scenario-cohort-history-only',ledger:v.ledger,active,sourceFreshnessReviewed:false,sourceBytesVerified:false,simulationStateChanged:false,continuityEstablished:false});
}
