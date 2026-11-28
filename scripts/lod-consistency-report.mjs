// LOD ladder consistency report (docs/lod-ladder-contract-v1.md). Reproducible, not part of npm test;
// tests/lod-consistency.test.mjs imports the metric helpers below.
//
//   node scripts/lod-consistency-report.mjs [--before <checkout root>] [--k 16] [--bench 1] [--json out.json]
//
// Columns: PLAN = plan.measuredBasis.lodShipped (shipped main as measured by the relief plan),
// BEFORE = the same metrics measured now on --before (a checkout without this package, e.g. main),
// AFTER = this checkout. Heights are buildTile's stored lattice heights (surfaceHeight, relief 1) at both
// levels of a pair, so a coarse level is judged exactly as streamed. Colour and class follow the plan's
// cross-level method (terrain colour on a grid at the texture's resolution; snow by bilinear snow weight
// > .5; biome name re-classified at the interpolated height; ocean by the sign of the interpolated height).
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {unlinkSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

export const PLAN_LOD_SHIPPED={
  build:{L4_L12:[22.3,24.4],L14_L18:[9.2,10.1],bytesCoarse:180820,bytesFine:130644},
  cross:{
    Maithea:{6:{p50:97,p99:761,max:1564,rgbP50:6.7,rgbP99:33.8,snow:.41,name:.42,ocean:.05},8:{p50:18,p99:168,max:477,rgbP50:.7,rgbP99:5.2,snow:.02,name:0,ocean:.03},
      10:{p50:3,p99:33,max:101,rgbP50:0,rgbP99:.4,snow:0,name:0,ocean:0},12:{p50:0,p99:5,max:21},14:{p50:0,p99:1,max:3}},
    Lethuris:{6:{p50:139,p99:980,max:1669,rgbP99:43.4}},
  },
  retention:{Maithea:{6:{snowKept:98.4,snowFalse:3.9,forestKept:97.6,peakKept:70,summitP50:205,summitMax:661},8:{peakKept:91,summitP50:68,summitMax:196},10:{peakKept:97,summitP50:8,summitMax:60}},
    Lethuris:{6:{peakKept:54},8:{peakKept:78}}},
};

export const fib=(i,n)=>{const y=1-2*(i+.5)/n,p=i*2.399963229728653,r=Math.sqrt(1-y*y);return [Math.cos(p)*r,y,Math.sin(p)*r];};
const quantile=(a,q)=>{if(!a.length)return NaN;const s=Float64Array.from(a).sort();return s[Math.floor(q*(s.length-1))];};
export const SNOW='Alpine / polar snow';
/** The relief plan's median convention for tile summit loss (sorted[length >> 1]). */
const upperMedian=a=>{if(!a.length)return NaN;const s=Float64Array.from(a).sort();return s[s.length>>1];};

/** Loads the modules a measurement needs from a checkout root (file URL or path). */
export async function loadCheckout(root){
  const text=root instanceof URL?root.href:String(root);
  const base=text.startsWith('file:')?(text.endsWith('/')?text:text+'/'):pathToFileURL(resolve(text)+'/').href;
  const [tiles,terrain,biomes,fixtures]=await Promise.all(['src/planet-tiles.ts','src/terrain.ts','src/surface-biomes.ts','tests/terrain-climate-fixtures.mjs'].map(p=>import(base+p)));
  return {root:base,...tiles,terrainSampler:terrain.terrainSampler,biomeClassifier:biomes.biomeClassifier,waterWorlds:fixtures.waterWorlds};
}

/** Plan cross-level selection: the first k directions of fib(i*53 % 4000) with ground above -300 m. */
export function crossDirections(ts,k){const dirs=[];for(let i=0;dirs.length<k&&i<4000;i++){const d=fib(i*53%4000,4000);if(ts(d).groundHeightM>-300)dirs.push(d);}return dirs;}
/** Plan edge-tile selection: land directions on a snowline (snow .2-.95) or with forest potential. */
export function edgeDirections(ts,cls,k){const dirs=[];for(let i=0;i<4000;i+=7){const d=fib(i,4000);const s=ts(d);if(s.groundHeightM>0){const c=cls(d,s.groundHeightM,1);if((c.snowFraction>.2&&c.snowFraction<.95)||c.forestPotential)dirs.push(d);}if(dirs.length>=k)break;}return dirs;}

/** 12 stratified edge directions (3 each): snowline (land, snow fraction .3-.9), treeline (forest
 * potential with treeline01 < .7), coast (|ground| < 150 m) and range (land at or above the land p90 of
 * the 4000-direction Fibonacci set). Deterministic: scans fib(i*97 % 4000) in order. */
export function stratifiedEdgeDirections(ts,cls,perClass=3){
  const all=[];for(let i=0;i<4000;i++){const d=fib(i*97%4000,4000),s=ts(d);all.push({d,h:s.groundHeightM});}
  const land=all.filter(e=>e.h>0).map(e=>e.h).sort((a,b)=>a-b),p90=land[Math.floor(.9*(land.length-1))];
  const picks={snowline:[],treeline:[],coast:[],range:[]};
  for(const e of all){
    const c=e.h>0?cls(e.d,e.h,1):null;
    const kind=c&&c.snowFraction>.3&&c.snowFraction<.9?'snowline':c&&c.forestPotential&&c.treeline01<.7?'treeline':Math.abs(e.h)<150?'coast':e.h>=p90?'range':null;
    if(kind&&picks[kind].length<perClass)picks[kind].push(e.d);
    if(Object.values(picks).every(v=>v.length>=perClass))break;
  }
  return picks;
}

/** SHA-256 over every buffer buildTile returns (incl. meta) for `entries` = [[bodyName, direction,
 * levels[]], ...], built in `order` ('forward' | 'reverse') and hashed in canonical order. */
export function tileDigest(m,entries,order='forward'){
  const bodies=Object.fromEntries(m.waterWorlds().map(b=>[b.name,b])),list=[];
  for(const [name,d,levels] of entries)for(const L of levels)list.push([name,m.directionTile(d,L)]);
  const built=new Map();for(const [name,t] of order==='reverse'?[...list].reverse():list)built.set(name+m.tileKey(t),m.buildTile(bodies[name],t));
  const h=createHash('sha256');
  for(const [name,t] of list){const r=built.get(name+m.tileKey(t));h.update(name+m.tileKey(t)+JSON.stringify([r.anchor,r.width,r.skirtDepthM]));
    for(const v of [r.positions,r.parents,r.surfaceHeight,r.parentHeight,r.normals,r.materials,r.surfaceRoughness,r.uvs,r.indices,r.color,r.meta,r.oceanPositions,r.oceanParents])if(v)h.update(Buffer.from(v.buffer,v.byteOffset,v.byteLength));}
  return h.digest('hex');
}

/** Bilinear interpolation of a (m+1)^2 row-major grid at tile-local (u, v). */
function bilinear(g,m,u,v,f){const gx=Math.min(m-1e-9,u*m),gy=Math.min(m-1e-9,v*m),ix=Math.floor(gx),iy=Math.floor(gy),a=gx-ix,b=gy-iy,s=m+1;
  const p=(i,j)=>f(g[j*s+i]);return p(ix,iy)*(1-a)*(1-b)+p(ix+1,iy)*a*(1-b)+p(ix,iy+1)*(1-a)*b+p(ix+1,iy+1)*a*b;}

/** The class a coarse lattice carries at (u, v): the label with the largest bilinear weight among the
 * four corner vertices (ties: the earlier corner). Classes are reduced as classes (coverage), never
 * re-derived from the coarse height. */
function carriedName(g,m,u,v){const gx=Math.min(m-1e-9,u*m),gy=Math.min(m-1e-9,v*m),ix=Math.floor(gx),iy=Math.floor(gy),a=gx-ix,b=gy-iy,s=m+1;
  const w=new Map();for(const [i,j,k] of [[ix,iy,(1-a)*(1-b)],[ix+1,iy,a*(1-b)],[ix,iy+1,(1-a)*b],[ix+1,iy+1,a*b]]){const name=g[j*s+i].name;w.set(name,(w.get(name)||0)+k);}
  let best=null,bw=-1;for(const [name,k] of w)if(k>bw){best=name;bw=k;}return best;}

/** Cross-level pair metrics: coarse tile `P` (level L) bilinear at its child's lattice vs the child
 * (level L+1, the child containing direction d). Returns raw arrays/counters for pooling. */
export function crossPair(m,body,ts,cls,d,L,acc,{tileCache}={}){
  const n=m.PATCH_SEGMENTS,P=m.directionTile(d,L),C=m.directionTile(d,L+1);
  const build=t=>{const key=m.tileKey(t);let r=tileCache?.get(key);if(!r){r=m.buildTile(body,t);tileCache?.set(key,r);}return r;};
  const pt=build(P),ct=build(C);
  const lattice=(t,data)=>{const g=[];for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const dd=m.tileDirection(t,x/n,y/n),s=ts(dd),c=cls(dd,s.groundHeightM,1);g.push({h:data.surfaceHeight[y*(n+1)+x],raw:s.groundHeightM,snowW:c.weights[3],name:c.name,forest:c.forestPotential?1:0});}return g;};
  const pg=lattice(P,pt),cg=lattice(C,ct);
  const colourGrid=(t,res)=>{const g=[];for(let y=0;y<=res;y++)for(let x=0;x<=res;x++)g.push(ts(m.tileDirection(t,x/res,y/res)).color);return g;};
  const tp=L>=14?64:128,tc=L+1>=20?32:L+1>=14?64:128;
  const ox=C.x-P.x*2,oy=C.y-P.y*2;
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
    const u=(ox+x/n)/2,v=(oy+y/n)/2,c=cg[y*(n+1)+x];
    if(x%2===0&&y%2===0){ // shared vertex: exact ocean-flag identity (coastline invariance)
      const p=pg[(oy*n/2+y/2)*(n+1)+(ox*n/2+x/2)];acc.shared++;if((p.h<0)!==(c.h<0))acc.sharedOcean++;continue;
    }
    acc.n++;const hp=bilinear(pg,n,u,v,o=>o.h);acc.dh.push(Math.abs(hp-c.h));
    if((hp<0)!==(c.h<0))acc.ocean++;
    if(c.raw>=0){acc.land++;
      if((bilinear(pg,n,u,v,o=>o.snowW)>.5)!==(c.snowW>.5))acc.snow++;
      if((bilinear(pg,n,u,v,o=>o.forest)>.5)!==(c.forest>.5))acc.forest++;
      if(cls(m.tileDirection(C,x/n,y/n),hp,1).name!==c.name)acc.name++;
      if(carriedName(pg,n,u,v)!==c.name)acc.carried++;}
  }
  if(acc.colour){const pc=colourGrid(P,tp),cc=colourGrid(C,tc);
    for(let y=1;y<=tc;y+=2)for(let x=1;x<=tc;x+=2){const u=(ox+x/tc)/2,v=(oy+y/tc)/2,c=cc[y*(tc+1)+x];
      const rgb=[0,1,2].map(i=>bilinear(pc,tp,u,v,o=>o[i]));acc.rgb.push(Math.hypot(rgb[0]-c[0],rgb[1]-c[1],rgb[2]-c[2]));}}
  return {parent:pt,child:ct};
}
export const newCrossAcc=(colour=true)=>({colour,dh:[],rgb:[],n:0,land:0,ocean:0,snow:0,forest:0,name:0,carried:0,shared:0,sharedOcean:0});
export function summariseCross(a){const pct=(x,y)=>y===0?NaN:100*x/y;return {p50:quantile(a.dh,.5),p99:quantile(a.dh,.99),max:quantile(a.dh,1),rgbP50:quantile(a.rgb,.5),rgbP99:quantile(a.rgb,.99),
  snow:pct(a.snow,a.land),forest:pct(a.forest,a.land),name:pct(a.name,a.land),carriedName:pct(a.carried,a.land),ocean:pct(a.ocean,a.n),sharedOceanMismatch:a.sharedOcean,shared:a.shared,samples:a.n,landSamples:a.land};}

/** Coarse-retention metrics on one tile (plan coarse-retention-edges method): the coarse surface is the
 * stored lattice bilinear; the reference is a dense 97^2 sample inside the tile. */
export function retentionTile(m,body,ts,cls,d,L,acc,M=96){
  const n=m.PATCH_SEGMENTS,t=m.directionTile(d,L),data=m.buildTile(body,t),g=[];
  for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const dd=m.tileDirection(t,x/n,y/n),s=ts(dd),c=cls(dd,s.groundHeightM,1);g.push({h:data.surfaceHeight[y*(n+1)+x],sw:c.weights[3],f:c.forestPotential?1:0});}
  const pts=[];let tmax=-1e9;
  for(let y=0;y<=M;y++)for(let x=0;x<=M;x++){const u=(x+.5)/(M+1),v=(y+.5)/(M+1),dd=m.tileDirection(t,u,v),s=ts(dd);if(s.groundHeightM<0)continue;const c=cls(dd,s.groundHeightM,1);pts.push({u,v,h:s.groundHeightM,snow:c.name===SNOW,f:c.forestPotential});tmax=Math.max(tmax,s.groundHeightM);}
  if(!pts.length)return;
  const sorted=pts.map(p=>p.h).sort((a,b)=>a-b),p90=sorted[Math.floor(.9*(sorted.length-1))];
  let cmax=-1e9;for(const q of g)cmax=Math.max(cmax,q.h);acc.summitLoss.push(tmax-cmax);
  if(data.meta&&m.readTileMetadata){const meta=m.readTileMetadata(t,data.meta);acc.metaSummitLoss.push(tmax-meta.maxH);}
  for(const p of pts){acc.land++;const cs=bilinear(g,n,p.u,p.v,o=>o.sw)>.5,cf=bilinear(g,n,p.u,p.v,o=>o.f)>.5,ch=bilinear(g,n,p.u,p.v,o=>o.h);
    acc.bias.push(ch-p.h);
    if(p.snow){acc.snowTrue++;if(cs)acc.snowKept++;}else if(cs)acc.snowFalse++;
    if(p.f){acc.forestTrue++;if(cf)acc.forestKept++;}else if(cf)acc.forestFalse++;
    if(p.h>=p90){acc.peak++;if(ch>=p90)acc.peakKept++;}else if(ch>=p90)acc.peakFalse++;}
}
export const newRetentionAcc=()=>({land:0,snowTrue:0,snowKept:0,snowFalse:0,forestTrue:0,forestKept:0,forestFalse:0,peak:0,peakKept:0,peakFalse:0,summitLoss:[],metaSummitLoss:[],bias:[]});
export function summariseRetention(a){const pct=(x,y)=>y===0?NaN:100*x/Math.max(1,y);return {snowKept:pct(a.snowKept,a.snowTrue),snowFalse:pct(a.snowFalse,a.land),forestKept:pct(a.forestKept,a.forestTrue),forestFalse:pct(a.forestFalse,a.land),
  peakKept:pct(a.peakKept,a.peak),peakFalseOfPeakArea:pct(a.peakFalse,a.peak),summitP50:upperMedian(a.summitLoss),summitMax:quantile(a.summitLoss,1),
  metaSummitP50:upperMedian(a.metaSummitLoss),metaSummitMax:quantile(a.metaSummitLoss,1),meanBiasM:a.bias.length?a.bias.reduce((s,x)=>s+x,0)/a.bias.length:NaN,tiles:a.summitLoss.length,
  samples:{land:a.land,referenceSnow:a.snowTrue,referenceForest:a.forestTrue,referencePeak:a.peak,bias:a.bias.length,metadataTiles:a.metaSummitLoss.length}};}

/** Interleaved A/B build-time benchmark (same process, alternating, so machine load hits both). */
export function benchBuild(mods,body,dirs,levels,rounds=3){
  const out={};
  for(const m of mods)m.buildTile(body,m.directionTile(dirs[0],6));
  for(const L of levels){const ms=mods.map(()=>[]),bytes=mods.map(()=>0);
    for(let r=0;r<rounds;r++)for(const d of dirs)for(let i=0;i<mods.length;i++){const k=(i+r)%mods.length,m=mods[k],t=m.directionTile(d,L);
      const t0=performance.now(),res=m.buildTile(body,t);ms[k].push(performance.now()-t0);
      if(r===0){let b=0;for(const v of Object.values(res))if(v&&v.buffer instanceof ArrayBuffer)b+=v.byteLength;bytes[k]+=b;}}
    out[L]=mods.map((_,i)=>({meanMs:ms[i].reduce((a,c)=>a+c,0)/ms[i].length,p50Ms:quantile(ms[i],.5),bytesPerTile:bytes[i]/dirs.length}));}
  return out;
}

const fmt=(v,d=0)=>v===undefined||v===null||Number.isNaN(v)?'-':typeof v==='number'?v.toFixed(d):String(v);

function parseArgs(argv){
  const values=new Set(['--before','--k','--bench','--benchK','--rounds','--json']),args={};
  for(let i=0;i<argv.length;i++){
    const flag=argv[i];
    if(!values.has(flag))throw new Error(`unknown or positional argument ${flag}`);
    const name=flag.slice(2);
    if(Object.hasOwn(args,name))throw new Error(`duplicate ${flag}`);
    const value=argv[++i];
    if(!value||value.startsWith('-'))throw new Error(`${flag} needs a value`);
    if(flag==='--bench'){
      if(value!=='1')throw new Error('--bench only accepts the documented value 1');
      args.bench=true;
    }else args[name]=value;
  }
  return args;
}

async function main(){
  const args=parseArgs(process.argv.slice(2));
  const count=(name,fallback,max)=>{
    if(!Object.hasOwn(args,name))return fallback;
    const raw=args[name];
    if(typeof raw!=='string'||!/^[0-9]+$/.test(raw))throw new Error(`--${name} must be a positive decimal safe integer at most ${max}`);
    const value=Number(raw);
    if(!Number.isSafeInteger(value)||value<1||value>max)throw new Error(`--${name} must be a positive safe integer at most ${max}`);
    return value;
  };
  const K=count('k',16,4000),benchK=count('benchK',12,4000),rounds=count('rounds',3,100);
  if(args.json){
    try{unlinkSync(args.json);}catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const after=await loadCheckout(new URL('../',import.meta.url)),before=args.before?await loadCheckout(args.before):null;
  const columns=before?[['BEFORE',before],['AFTER',after]]:[['AFTER',after]];
  const selection=before??after;
  const report={plan:PLAN_LOD_SHIPPED,k:K,directionSelection:{checkout:before?'BEFORE':'AFTER',bodies:{}},cross:{},retention:{},build:null,buildContext:null,started:new Date().toISOString()};
  const bodies=after.waterWorlds().filter(b=>b.name==='Maithea'||b.name==='Lethuris');
  console.log(`LOD consistency report (K=${K}); PLAN = plan.measuredBasis.lodShipped`);
  for(const body of bodies){
    const selectionTs=selection.terrainSampler(body),selectionCls=selection.biomeClassifier(body);
    const crossDirs=crossDirections(selectionTs,K),retentionDirs=edgeDirections(selectionTs,selectionCls,K);
    report.directionSelection.bodies[body.name]={cross:crossDirs,retention:retentionDirs};
    report.cross[body.name]={};report.retention[body.name]={};
    console.log(`\n== ${body.name}: cross-level, coarse lattice bilinear at the child lattice vs child (heights m, RGB, disagreement %)`);
    console.log('pair     col    |dh| p50/p99/max      RGB p50/p99   snow%  name%(reclassified at coarse h) carried-name%  forest% ocean%  sharedOceanMismatch  tol p99/max(m) tol RGB  land/x-samples');
    for(const L of [6,8,10,12,14]){
      for(const [label,m] of columns){
        const ts=m.terrainSampler(body),cls=m.biomeClassifier(body),acc=newCrossAcc();
        for(const d of crossDirs)crossPair(m,body,ts,cls,d,L,acc);
        const s=summariseCross(acc);(report.cross[body.name][L]??={})[label]=s;
        const edge=after.tileEdgeM?after.tileEdgeM(body.radiusM,L):Math.PI/2*body.radiusM/2**L;
        console.log(`L${L}->${L+1} ${label.padEnd(6)} ${fmt(s.p50)}/${fmt(s.p99)}/${fmt(s.max)}`.padEnd(40)+` ${fmt(s.rgbP50,1)}/${fmt(s.rgbP99,1)}`.padEnd(14)+` ${fmt(s.snow,2).padStart(5)}  ${fmt(s.name,2).padStart(5)}  ${fmt(s.carriedName,2).padStart(5)}  ${fmt(s.forest,2).padStart(6)}  ${fmt(s.ocean,2).padStart(5)}  ${String(s.sharedOceanMismatch).padStart(6)}/${s.shared}`.padEnd(40)+` ${fmt(Math.max(5,.03*edge))}/${fmt(.08*edge)}  ${L<=6?12:L<=9?4:1}  ${s.landSamples}/${s.samples}`);
      }
      const p=PLAN_LOD_SHIPPED.cross[body.name]?.[L];if(p)console.log(`L${L}->${L+1} PLAN   ${fmt(p.p50)}/${fmt(p.p99)}/${fmt(p.max)}`.padEnd(40)+` ${fmt(p.rgbP50,1)}/${fmt(p.rgbP99,1)}`.padEnd(14)+` ${fmt(p.snow,2).padStart(5)}  ${fmt(p.name,2).padStart(5)}          ${fmt(p.ocean,2).padStart(5)}`);
    }
    console.log(`\n== ${body.name}: coarse retention on edge tiles (dense 97^2 reference inside each tile)`);
    console.log('level col    snow kept/false+  forest kept/false+  peak kept (false+ of peak area)  summit loss p50/max  metadata maxH loss p50/max  mean bias  samples land/snow/forest/peak/bias/metaTiles');
    for(const L of [6,8,10]){
      for(const [label,m] of columns){
        const ts=m.terrainSampler(body),cls=m.biomeClassifier(body),acc=newRetentionAcc();
        for(const d of retentionDirs)retentionTile(m,body,ts,cls,d,L,acc);
        const s=summariseRetention(acc);(report.retention[body.name][L]??={})[label]=s;
        console.log(`L${L}    ${label.padEnd(6)} ${fmt(s.snowKept,1)}/${fmt(s.snowFalse,1)}`.padEnd(30)+`${fmt(s.forestKept,1)}/${fmt(s.forestFalse,1)}`.padEnd(20)+`${fmt(s.peakKept,1)}% (${fmt(s.peakFalseOfPeakArea,1)}%)`.padEnd(33)+`${fmt(s.summitP50)}/${fmt(s.summitMax)}`.padEnd(21)+`${fmt(s.metaSummitP50)}/${fmt(s.metaSummitMax)}`.padEnd(28)+fmt(s.meanBiasM)+`  ${s.samples.land}/${s.samples.referenceSnow}/${s.samples.referenceForest}/${s.samples.referencePeak}/${s.samples.bias}/${s.samples.metadataTiles}`);
      }
      const p=PLAN_LOD_SHIPPED.retention[body.name]?.[L];if(p)console.log(`L${L}    PLAN   ${fmt(p.snowKept,1)}/${fmt(p.snowFalse,1)}`.padEnd(30)+`${fmt(p.forestKept,1)}`.padEnd(20)+`${fmt(p.peakKept,1)}%`.padEnd(33)+`${fmt(p.summitP50)}/${fmt(p.summitMax)}`);
    }
  }
  if(args.bench&&before){
    const body=bodies[0],ts=after.terrainSampler(body),dirs=[];for(let i=0;dirs.length<benchK&&i<4000;i++){const d=fib(i*37%4000,4000);if(ts(d).groundHeightM>0)dirs.push(d);}
    const levels=[4,6,8,9,10,12,14,16,18];report.build=benchBuild([before,after],body,dirs,levels,rounds);
    report.buildContext={body:{id:body.id,name:body.name},checkout:'AFTER',requestedBenchK:benchK,directionCount:dirs.length,directions:dirs,levels,rounds,columns:['BEFORE','AFTER']};
    console.log(`\n== build time, ${body.name}, interleaved A/B in one process (${dirs.length} tiles x ${rounds} rounds); plan shipped L4-L12 22.3-24.4 ms, L14-L18 9.2-10.1 ms`);
    console.log('level  BEFORE mean/p50 ms  AFTER mean/p50 ms  growth(mean)  bytes BEFORE/AFTER');
    for(const L of levels){const [b,a]=report.build[L];console.log(`L${L}`.padEnd(7)+`${fmt(b.meanMs,1)}/${fmt(b.p50Ms,1)}`.padEnd(20)+`${fmt(a.meanMs,1)}/${fmt(a.p50Ms,1)}`.padEnd(19)+`${fmt(100*(a.meanMs/b.meanMs-1),1)}%`.padEnd(14)+`${fmt(b.bytesPerTile)}/${fmt(a.bytesPerTile)}`);}
  }
  report.finished=new Date().toISOString();
  if(args.json)writeFileSync(args.json,JSON.stringify(report,null,1));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
