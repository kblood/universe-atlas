/** Atlas-owned review of supplied regional observations. No simulation replay,
 * settlement resident allocation, species assignment or physical placement. */
import {parseUniqueJson} from './unique-json.ts';
import {decodeCivilizationObservationExport,CIVILIZATION_OBSERVATION_EXPORT_VERSION,type CivilizationObservationImport} from './civilization-observation-import.ts';
import {civilizationCanonicalJson as canonical,civilizationCanonicalPin,type CivilizationCanonicalPin} from './civilization-observation-canonical.ts';

export const CIVILIZATION_SPATIAL_VERSION='civ-lab-annual-spatial-observations-1';
export const CIVILIZATION_SPATIAL_LIMITS=Object.freeze({bytes:32*1024*1024,nodes:1_000_000,depth:64,
  textUnits:32*1024*1024,stringUnits:65536,arrayEntries:50000,observations:10000,cellRows:250000,regionsPerArc:4096});
type ObjectRow=Record<string,any>;
export type SpatialState={era:number;tiers:number[];polityId:string|null;
  outcome:{biological:string;industrialEra:number;regressing:boolean;political:string;terminal:boolean}};
export type SpatialThreshold={boundaryTick:string;historyAvailableFromTick:string;boundaryPopulation:string;threshold:'1000';status:'active'|'inactive';
  episode:null|{leftCensored:boolean;firstObservedActiveTick:string;foundingTick:string|null;townId:string|null}};
export type SpatialCell={id:string;population:string;sampledState:SpatialState;site:{id:string;placementToken:number};thresholdState:SpatialThreshold};
export type SpatialRegion={id:string;localId:string;population:string;sampledState:SpatialState;cells:readonly SpatialCell[]};
export type SpatialArc={id:string;lineageId:string;population:string;era:number|null;eventIds:readonly string[];sampledState:{era:number};regions:readonly SpatialRegion[]};
export type SpatialObservation={year:number;sourceTick:string;annualOffset:number;status:string;population:string|null;era:number|null;arcs:readonly SpatialArc[]};
export type CivilizationSpatialAttachment={schemaVersion:typeof CIVILIZATION_SPATIAL_VERSION;body:string;annualBodyPin:CivilizationCanonicalPin;
  policies:Readonly<Record<string,string>>;observations:readonly SpatialObservation[];sourceBytes:number;canonicalByteLength:number;artifact:Readonly<Record<string,any>>;canonicalPin:CivilizationCanonicalPin};
function fail(message:string):never{throw new TypeError(`Civilization spatial import: ${message}`);}
function closed(value:unknown,keys:readonly string[],label:string):ObjectRow{
  if(!value||typeof value!=='object'||Array.isArray(value))fail(`${label} must be a record`);
  const row=value as ObjectRow;
  if(Object.keys(row).length!==keys.length||keys.some(key=>!Object.hasOwn(row,key)))fail(`${label} has missing/extra fields`);
  return row;
}
function list(value:unknown,max:number,min=0):any[]{if(!Array.isArray(value)||value.length<min||value.length>max)fail('array bound exceeded');return value;}
function text(value:unknown,max=4096):string{if(typeof value!=='string'||!value.trim()||value.length>max)fail('invalid bounded text');return value;}
function integer(value:unknown,min:number,max:number):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||Object.is(value,-0)||value<min||value>max)fail('invalid integer');return value;}
function count(value:unknown):bigint{if(typeof value!=='string'||value.length>4096||!/^(0|[1-9][0-9]*)(?![\s\S])/.test(value))fail('invalid population');return BigInt(value);}
function tick(value:unknown):bigint{if(typeof value!=='string'||!/^(0|-?[1-9][0-9]{0,15})(?![\s\S])/.test(value))fail('invalid tick');return BigInt(value);}
function local(value:unknown):string{const id=text(value,128);if(!/^[A-Za-z0-9_.:-]+(?![\s\S])/.test(id))fail('invalid local ID');return id;}
function sorted(rows:ObjectRow[]):void{for(let i=0;i<rows.length;i++){text(rows[i]?.id);if(i&&rows[i-1]!.id>=rows[i]!.id)fail('IDs must be unique and sorted');}}
function state(value:unknown):ObjectRow{
  const row=closed(value,['era','tiers','polityId','outcome'],'sampled state');integer(row.era,0,7);
  list(row.tiers,7,7).forEach(tier=>integer(tier,0,Number.MAX_SAFE_INTEGER));if(row.polityId!==null)text(row.polityId,1024);
  const out=closed(row.outcome,['biological','industrialEra','regressing','political','terminal'],'categorical outcome');
  integer(out.industrialEra,0,7);
  if(!['extant','extinct'].includes(out.biological)||!['none','continuous','fragmented'].includes(out.political)||typeof out.regressing!=='boolean'||typeof out.terminal!=='boolean')fail('unsupported categorical outcome');
  return row;
}
const SCOPES={populationScope:'annual-interpolated-arc-region-cell-populations; not-settlement-residents',
  sampledStateScope:'exact annual hierarchy categorical state; staircase, not annual lineage simulation',
  thresholdScope:'boundary allocated cell population >= threshold; start boundary at offsets 0..9, endpoint at offset 10; not annual interpolated activity',
  siteScope:'logical site IDs and opaque placement tokens; not physical coordinates or settlements'};
function freeze<T>(value:T):T{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}

export async function reviewCivilizationSpatialAttachment(bytes:Uint8Array,parent:CivilizationObservationImport,
  parentPin:CivilizationCanonicalPin,isCurrent:()=>boolean=()=>true):Promise<CivilizationSpatialAttachment>{
  const limits=CIVILIZATION_SPATIAL_LIMITS;
  if(!bytes.length||bytes.length>limits.bytes)fail('source must be 1 byte..32 MiB');
  const raw=parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes),limits.depth);
  let nodes=0,units=0;
  const checkString=(value:string)=>{
    units+=value.length;
    // Reject unpaired UTF-16 surrogates without relying on ES2024 APIs.
    if(value.length>limits.stringUnits||units>limits.textUnits||/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value))fail('text budget or Unicode violation');
  };
  const visit=(value:unknown):void=>{
    if(++nodes>limits.nodes)fail('node budget exceeded');
    if(typeof value==='string')checkString(value);
    else if(typeof value==='number')integer(value,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
    else if(value&&typeof value==='object'){
      if(Array.isArray(value)&&value.length>limits.arrayEntries)fail('array budget exceeded');
      for(const [key,child] of Object.entries(value)){checkString(key);visit(child);}
    }
  };visit(raw);
  const root=closed(raw,['schemaVersion','scope','body','provenance','interval','annualBodyPin','policies',...Object.keys(SCOPES),
    'observationScope','eventScope','arcEventScope','civilisationEventScope','events','observations'],'spatial artifact');
  if(root.schemaVersion!==CIVILIZATION_SPATIAL_VERSION||root.scope!=='authored-scenario')fail('unsupported version/scope');
  for(const [key,value] of Object.entries(SCOPES))if(root[key]!==value)fail(`unsupported ${key}`);
  const policy=closed(root.policies,['regionPartitionVersion','cellPartitionVersion','annualPopulation','thresholdEpisodes'],'policies');
  text(policy.regionPartitionVersion,128);
  if(policy.cellPartitionVersion!=='civ-cell-binary-1'||policy.annualPopulation!=='annualHierarchy-child-samples-with-hierarchical-rounding-1'||policy.thresholdEpisodes!=='contiguous-boundaries-left-censored-1')fail('unsupported policies');
  const pin=closed(root.annualBodyPin,['schemaVersion','encoding','sha256','byteLength'],'annual body pin');
  if(parent.artifact.schemaVersion!==CIVILIZATION_OBSERVATION_EXPORT_VERSION||canonical(pin)!==canonical(parentPin))fail('pin does not match loaded complete canonical body-v2 identity');
  const rows=list(root.observations,limits.observations,1);
  const projection={schemaVersion:CIVILIZATION_OBSERVATION_EXPORT_VERSION,scope:root.scope,body:root.body,provenance:root.provenance,interval:root.interval,
    observationScope:root.observationScope,eventScope:root.eventScope,arcEventScope:root.arcEventScope,civilisationEventScope:root.civilisationEventScope,events:root.events,
    observations:rows.map(value=>{
      const row=closed(value,['year','sourceTick','annualOffset','annualOutcome','civilisationEventIds','eventIds','status','population','era','arcs'],'observation');
      const {annualOffset,arcs,...rest}=row;
      return {...rest,arcs:list(arcs,4096).map(value=>{
        const arc=closed(value,['id','lineageId','population','era','eventIds','sampledState','regions'],'arc');
        const {sampledState,regions,...summary}=arc;return summary;
      })};
    })};
  const projectedJson=canonical(projection);
  if(projectedJson!==parent.canonicalBodyJson)fail('complete annual-body projection differs from loaded parent');
  // Reuse the existing annual body checks for every year, arc, outcome and event.
  decodeCivilizationObservationExport(projectedJson);
  const projectedPin=await civilizationCanonicalPin(projectedJson,CIVILIZATION_OBSERVATION_EXPORT_VERSION);
  if(!isCurrent())fail('attachment request retired');
  if(canonical(projectedPin)!==canonical(pin))fail('annual body digest or byte length mismatch');
  const p=closed(root.provenance,['domainId','seed','modelVersion','inputBundleDigest','manifestDigest','recipeDigest','resultDigest','eventsDigest','validation'],'spatial provenance');
  if(p.validation!=='source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed')fail('unsupported provenance validation');
  let cellRows=0;
  const hashes=new Map<string,string>();
  for(const row of rows){
    integer(row.annualOffset,0,10);
    if(BigInt(row.year)-tick(row.sourceTick)*10n!==BigInt(row.annualOffset))fail('annual offset mismatch');
    if(row.annualOutcome.reason!=='Annual lineage outcome is not derived by the annual population refinement.')fail('annual outcome declaration mismatch');
    for(const arc of row.arcs){
      const arcState=closed(arc.sampledState,['era'],'arc sampled state');integer(arcState.era,0,7);
      if(count(arc.population)>0n&&arcState.era!==arc.era)fail('arc sampled/summary era mismatch');
      const regions=list(arc.regions,limits.regionsPerArc);sorted(regions);let regionTotal=0n;
      for(const value of regions){
        const region=closed(value,['id','localId','population','sampledState','cells'],'region');
        if(region.id!==arc.id+'#'+local(region.localId))fail('region must qualify exact arc/local ID');
        state(region.sampledState);
        const cells=list(region.cells,16,16);sorted(cells);
        if((cellRows+=16)>limits.cellRows)fail('250,000 total cell-row budget exceeded');
        let cellTotal=0n;
        for(const value of cells){
          const cell=closed(value,['id','population','sampledState','site','thresholdState'],'cell');
          if(!cell.id.startsWith(region.id+'/'))fail('cell must qualify exact region');local(cell.id.slice(region.id.length+1));
          state(cell.sampledState);if(canonical(cell.sampledState)!==canonical(region.sampledState))fail('cell state differs from inherited regional state');
          const site=closed(cell.site,['id','placementToken'],'logical site');
          if(site.id!==cell.id+'/site')fail('site must qualify exact cell');integer(site.placementToken,0,1023);
          const threshold=closed(cell.thresholdState,['boundaryTick','historyAvailableFromTick','boundaryPopulation','threshold','status','episode'],'threshold state');
          const boundary=tick(threshold.boundaryTick),first=tick(threshold.historyAvailableFromTick);
          if(boundary!==tick(row.sourceTick)+(row.annualOffset===10?1n:0n)||first>boundary||first<BigInt(root.interval.fromYear)/10n||threshold.threshold!=='1000')fail('threshold boundary/history mismatch');
          const active=count(threshold.boundaryPopulation)>=1000n;
          if(threshold.status!==(active?'active':'inactive'))fail('threshold status disagrees with boundary population');
          if(!active){if(threshold.episode!==null)fail('inactive threshold episode must be null');}
          else{
            const episode=closed(threshold.episode,['leftCensored','firstObservedActiveTick','foundingTick','townId'],'episode');
            const onset=tick(episode.firstObservedActiveTick);
            if(onset<first||onset>boundary||typeof episode.leftCensored!=='boolean')fail('episode outside available history');
            if(episode.leftCensored){if(onset!==first||episode.foundingTick!==null||episode.townId!==null)fail('left-censored episode requires unknown onset and null founding/town');}
            else{
              if(onset<=first||episode.foundingTick!==episode.firstObservedActiveTick||typeof episode.townId!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(episode.townId))fail('invalid witnessed crossing');
              const key=canonical([site.id,episode.foundingTick]);
              if(hashes.has(key)&&hashes.get(key)!==episode.townId)fail('inconsistent episode identity');hashes.set(key,episode.townId);
            }
          }
          cellTotal+=count(cell.population);
        }
        if(cellTotal!==count(region.population))fail('cell/region conservation failure');regionTotal+=cellTotal;
      }
      if(regionTotal!==count(arc.population))fail('region/arc conservation failure');
    }
  }
  // Bounded batches avoid an unbounded queue of WebCrypto jobs.
  const entries=[...hashes];
  for(let start=0;start<entries.length;start+=128){
    await Promise.all(entries.slice(start,start+128).map(async([json,hash])=>{
      if((await civilizationCanonicalPin(json,'threshold-episode')).sha256!==hash)fail('threshold crossing hash mismatch');
    }));if(!isCurrent())fail('attachment request retired');
  }
  const canonicalJson=canonical(root),canonicalByteLength=new TextEncoder().encode(canonicalJson).length;
  if(canonicalByteLength>limits.bytes)fail('canonical spatial JSON exceeds 32 MiB');
  const canonicalPin=await civilizationCanonicalPin(canonicalJson,CIVILIZATION_SPATIAL_VERSION);
  if(!isCurrent())fail('attachment request retired');
  return freeze({schemaVersion:CIVILIZATION_SPATIAL_VERSION,body:root.body,annualBodyPin:pin as CivilizationCanonicalPin,artifact:root,canonicalPin,
    policies:policy as Record<string,string>,observations:rows as SpatialObservation[],sourceBytes:bytes.length,canonicalByteLength});
}
