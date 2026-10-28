/** Shared browser primitives for the bounded Civ ledger review adaptations. */
import {civilizationCanonicalJson,civilizationCanonicalPin} from '../civilization-observation-canonical.ts';
export const canonicalString=civilizationCanonicalJson;
export const canonicalBytes=(value:unknown)=>new TextEncoder().encode(canonicalString(value));
export const compare=(a:string|number,b:string|number)=>a<b?-1:a>b?1:0;
export const wellFormed=(value:string)=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
export const hash=async(value:unknown)=>(await civilizationCanonicalPin(canonicalString(value),'record')).sha256;
export function freezeCanonical<T>(value:T):T {
  if(value&&typeof value==='object'){Object.values(value).forEach(freezeCanonical);Object.freeze(value);}
  return value;
}
