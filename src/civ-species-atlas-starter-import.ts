/** Atlas-owned transport intake. Civ manifest claims never replace consumer review. */
import {parseUniqueJson} from './unique-json.ts';
import {compositionSha256,sameCompositionJson} from './species-composition-bytes.ts';
import type {AnnualSpeciesFiles,AnnualSpeciesAttachment} from './annual-species-population-import.ts';

const MIB=1024*1024;
const roles={
  'request.json':'original-starter-request',
  'species-composition-proposal.json':'original-species-composition-proposal',
  'input-species-composition-ledger.json':'original-complete-pre-adoption-ledger',
  'species-bundle.json':'original-exact-species-bundle-optional-atlas-biology-companion',
  'species-composition-ledger.json':'speciesCompositionLedger',
  'composition-source.json':'compositionSource','annual-body.json':'annualBody','refinement.json':'refinement',
  'atlas-envelope.json':'original-pinned-atlas-authoring-envelope',
  'species-civilization-composition-review.zip':'original-species-civilization-composition-review-packet',
} as const;
const selectedNames=['manifest.json','atlas-envelope.json','annual-body.json','refinement.json','species-composition-ledger.json','composition-source.json'] as const;
// Accept Atlas' descriptive alias and Species Lab's actual download name.
const biologicalNames=['species-biological-package.zip','biological-species-package.zip','first-species-package.zip'] as const;
const annualNames=['species-composition-ledger.json','composition-source.json','annual-body.json','refinement.json'] as const;
type Json=Record<string,any>;
const fail=(message:string):never=>{throw new TypeError(`Civ Species → Atlas starter: ${message}`);};
function object(value:unknown,label:string):Json {
  if(!value||typeof value!=='object'||Array.isArray(value))fail(`${label} must be an object`);
  return value as Json;
}
function closed(value:unknown,keys:readonly string[],label:string):Json {
  const result=object(value,label);
  if(Object.keys(result).length!==keys.length||keys.some(key=>!Object.hasOwn(result,key)))fail(`${label} has missing or unknown fields`);
  return result;
}
export type CivSpeciesAtlasStarterInput={manifest:Json;manifestBytes:Uint8Array;envelopeBytes:Uint8Array;
  annualBytes:Uint8Array;annualFiles:AnnualSpeciesFiles;biologicalFile:File|null};

/** Pin the five selected originals; retain the exact manifest separately. */
export async function readCivSpeciesAtlasStarter(files:readonly File[],maxSourceBytes:number,current:()=>boolean):Promise<CivSpeciesAtlasStarterInput>{
  const biologicalFiles=files.filter(file=>biologicalNames.some(name=>name===file.name));
  if((files.length!==selectedNames.length&&files.length!==selectedNames.length+1)||biologicalFiles.length>1||new Set(files.map(file=>file.name)).size!==files.length||
    selectedNames.some(name=>!files.some(file=>file.name===name))||files.some(file=>!biologicalNames.some(name=>name===file.name)&&!selectedNames.some(name=>name===file.name)))fail('select manifest.json, atlas-envelope.json, annual-body.json, refinement.json, species-composition-ledger.json and composition-source.json, optionally with biological-species-package.zip, species-biological-package.zip, or legacy first-species-package.zip from Species Lab');
  if(!Number.isSafeInteger(maxSourceBytes)||maxSourceBytes<0||maxSourceBytes>32*MIB)fail('invalid retained source allowance');
  const byName=new Map(files.map(file=>[file.name,file]));
  const limits:Record<string,number>={'manifest.json':MIB,'atlas-envelope.json':MIB,'annual-body.json':16*MIB,
    'refinement.json':32*MIB,'species-composition-ledger.json':32*MIB,'composition-source.json':16*MIB};
  for(const name of biologicalNames)limits[name]=32*MIB;
  for(const file of files)if(!file.size||file.size>limits[file.name]!)fail(`${file.name} is empty or exceeds its byte cap`);
  const biologicalFile=biologicalFiles[0]??null;
  if(biologicalFile&&biologicalFile.size<22)fail(`${biologicalFile.name} is shorter than a ZIP end record`);
  // Composition source may share the annual original, but all other retained
  // sources are charged separately even when they happen to contain equal bytes.
  const annual=byName.get('annual-body.json')!,composition=byName.get('composition-source.json')!;
  const minimum=files.reduce((sum,file)=>sum+(file===composition&&composition.size===annual.size?0:file.size),0);
  if(minimum>maxSourceBytes)fail('shared 32 MiB registry source budget exceeded');
  const read=async(name:string)=>{
    if(!current())fail('import retired');
    const file=byName.get(name)!,bytes=new Uint8Array(await file.arrayBuffer());
    if(!current())fail('import retired');
    if(bytes.length!==file.size||bytes.length>limits[name]!)fail(`${name} size changed`);
    return bytes;
  };
  const manifestBytes=await read('manifest.json');
  if(manifestBytes[0]===0xef&&manifestBytes[1]===0xbb&&manifestBytes[2]===0xbf)fail('manifest UTF-8 BOM is unsupported');
  const manifest=closed(parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(manifestBytes),64,{remaining:100000}),
    ['version','status','compositionRecordSha256','compositionDecisionId','refinementSha256','target','anchor','inputOriginalBytes','outputArtifacts','atlasImportFiles','atlasPrerequisites','verification','effects','completion'],'manifest');
  if(!['civ-species-atlas-starter-manifest-2','civ-species-atlas-starter-manifest-3'].includes(manifest.version)||manifest.status!=='complete-local-export')fail('complete manifest v2 or v3 required');
  if(!sameCompositionJson(manifest.atlasPrerequisites,{originalAuthoringEnvelope:'atlas-envelope.json',baseAnnualSource:'annual-body.json',selectedTarget:'must-match-original-envelope-and-annual-import'}))fail('unsupported Atlas prerequisites');
  const outputNames=Object.keys(roles).filter(name=>manifest.version==='civ-species-atlas-starter-manifest-3'||name!=='species-civilization-composition-review.zip');
  const artifacts=closed(manifest.outputArtifacts,outputNames,'outputArtifacts');
  for(const name of outputNames){
    const pin=closed(artifacts[name],['role','byteLength','sha256'],`outputArtifacts.${name}`);
    if(pin.role!==roles[name as keyof typeof roles]||!Number.isSafeInteger(pin.byteLength)||pin.byteLength<1||pin.byteLength>55*MIB||
      typeof pin.sha256!=='string'||pin.sha256.length!==64||!/^[a-f0-9]{64}$/.test(pin.sha256))fail(`invalid output pin for ${name}`);
  }
  if(!Array.isArray(manifest.atlasImportFiles)||manifest.atlasImportFiles.length!==4||annualNames.some((name,index)=>
    !sameCompositionJson(manifest.atlasImportFiles[index],{file:name,...artifacts[name]})))fail('atlasImportFiles must be the exact four ordered annual descriptors');
  let envelopeBytes:Uint8Array|null=null,annualBytes:Uint8Array|null=null;
  for(const name of selectedNames.slice(1)){
    const bytes=await read(name),pin=artifacts[name];
    if(bytes.length!==pin.byteLength||await compositionSha256(bytes)!==pin.sha256)fail(`original bytes do not match manifest pin: ${name}`);
    if(!current())fail('import retired');
    if(name==='atlas-envelope.json')envelopeBytes=bytes;
    if(name==='annual-body.json')annualBytes=bytes;
  }
  // This optional Species-owned ZIP is not a Civ output artifact. The caller
  // must independently review it against the freshly reviewed refinement pin.
  return {manifest,manifestBytes,envelopeBytes:envelopeBytes!,annualBytes:annualBytes!,biologicalFile,annualFiles:{
    refinement:byName.get('refinement.json')!,speciesCompositionLedger:byName.get('species-composition-ledger.json')!,
    compositionSource:byName.get('composition-source.json')!,annualBody:byName.get('annual-body.json')!}};
}

/** Compare declarations only after Atlas independently reconstructs the result. */
export function reviewCivSpeciesAtlasStarterResult(manifest:Json,attachment:AnnualSpeciesAttachment):void {
  const result=attachment.refinement;
  if(!sameCompositionJson(manifest.target,result.target)||!sameCompositionJson(manifest.anchor,result.anchor)||
    manifest.compositionRecordSha256!==result.parents.compositionRecordSha256||
    manifest.compositionDecisionId!==result.parents.compositionDecisionId||manifest.refinementSha256!==result.refinementSha256)
    fail('manifest target, anchor or decision/refinement identity differs from independent annual review');
}
