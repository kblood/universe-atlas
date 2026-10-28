/** Civ canonical parsed-value identity, separate from original file bytes.
 * Call only on already bounded, detached and validated JSON data. */
export function civilizationCanonicalJson(value:unknown):string {
  if(value===null)return 'null';
  if(typeof value==='bigint')return JSON.stringify(String(value));
  if(typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
  if(typeof value==='number'){
    if(!Number.isSafeInteger(value))throw new TypeError('Canonical value requires safe integers');
    return String(value);
  }
  if(Array.isArray(value))return '['+value.map(civilizationCanonicalJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+civilizationCanonicalJson((value as Record<string,unknown>)[key])).join(',')+'}';
  throw new TypeError('Unsupported canonical value');
}
export type CivilizationCanonicalPin={schemaVersion:string;encoding:'civ-canonical-json-utf8-no-newline';sha256:string;byteLength:number};
export async function civilizationCanonicalPin(json:string,schemaVersion:string):Promise<CivilizationCanonicalPin>{
  const bytes=new TextEncoder().encode(json);
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.buffer));
  return {schemaVersion,encoding:'civ-canonical-json-utf8-no-newline',sha256:[...hash].map(value=>value.toString(16).padStart(2,'0')).join(''),byteLength:bytes.length};
}
