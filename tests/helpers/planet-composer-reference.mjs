/** Independently pinned PUBLIC Kit modules, evaluated by the same Chromium.
 * Static loopback allowlist only: no app worker, renderer, source adapter or
 * caller-selected filesystem paths. This page creates no WebGL renderer. */
import assert from 'node:assert/strict';
import {evaluateJson} from './planet-json-transport.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {browserContentDigest} from './planet-browser-digest.mjs';
import {CANONICAL_ATLAS_PIN,prepareCanonicalShim} from './planet-canonical-shim.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function startPinnedKitReference(context,{kitRoot,receiptPath}){
 const receipt=JSON.parse(await readFile(receiptPath,'utf8')),commit=execFileSync('git',['rev-parse','HEAD'],{cwd:kitRoot,encoding:'utf8'}).trim();assert.equal(commit,receipt.kit.commit,'independent checked-out Kit matches public package pin');
 const routes=new Map(),manifest=[];for(const file of receipt.files.filter(x=>x.path.startsWith('dist/')&&x.path.endsWith('.js'))){const rawBytes=await readFile(resolve(kitRoot,file.path)),bytes=Buffer.from(rawBytes.toString('utf8').replace(/\r\n/g,'\n'));assert.equal(sha(bytes),file.sha256,'independent built public file '+file.path);routes.set('/kit/'+file.path.slice(5),bytes);manifest.push({path:'/kit/'+file.path.slice(5),sha256:file.sha256,rawCheckoutSha256:sha(rawBytes),bytes:bytes.length,normalization:'LF per creature-kit-built-package-1 contract'});}
 for(const name of ['three.module.js','three.core.js']){const bytes=await readFile(resolve(kitRoot,'node_modules/three/build',name));routes.set('/peer/'+name,bytes);manifest.push({path:'/peer/'+name,sha256:sha(bytes),bytes:bytes.length});}
 const baselineRoot=fileURLToPath(new URL('../../',import.meta.url)),shim=await prepareCanonicalShim(baselineRoot);routes.set('/canonical-f56.js',shim.module);manifest.push({path:'/canonical-f56.js',sha256:shim.metadata.moduleSha256,bytes:shim.module.length});for(const file of shim.baselineKit.files.filter(x=>x.path.startsWith('dist/')&&x.path.endsWith('.js'))){const rawBytes=execFileSync('git',['show',CANONICAL_ATLAS_PIN+':vendor/creature-kit/package/'+file.path],{cwd:baselineRoot}),bytes=Buffer.from(rawBytes.toString('utf8').replace(/\r\n/g,'\n'));assert.equal(sha(bytes),file.sha256,'baseline public package file '+file.path);routes.set('/baseline-kit/'+file.path.slice(5),bytes);manifest.push({path:'/baseline-kit/'+file.path.slice(5),sha256:file.sha256,bytes:bytes.length});}
 const metadata={schema:'independent-public-kit-browser-reference-1',kit:receipt.kit,entrypoint:'/kit/planet-v1/index.js',canonicalShim:shim.metadata,files:manifest,served:[]};
 const html=Buffer.from('<!doctype html><meta charset="utf-8"><title>Independent pinned Kit reference</title><script type="importmap">{"imports":{"three":"/peer/three.module.js","baseline-creature-kit/planet":"/baseline-kit/planet-v1/index.js"}}</script><script type="module">window.__qaDigest='+browserContentDigest.toString()+';window.__qaKit=await import("/kit/planet-v1/index.js");window.__qaCanonical=await import("/canonical-f56.js");window.__qaKitReady=true;</script>');
 const server=createServer((req,res)=>{const path=new URL(req.url,'http://127.0.0.1').pathname;if(req.method!=='GET'){res.writeHead(405);res.end();return;}const bytes=path==='/'?html:routes.get(path);if(!bytes){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',path==='/'?'text/html;charset=utf-8':'text/javascript;charset=utf-8');res.setHeader('Cache-Control','no-store');if(path!=='/')metadata.served.push({path,sha256:sha(bytes)});res.end(bytes);});
 await new Promise((done,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',done);});
 let page;const errors=[];
 const cleanup=async()=>{
  let failed=false,firstError;
  try{await page?.close();}catch(error){failed=true;firstError=error;}
  try{await new Promise((done,reject)=>server.close(error=>error?reject(error):done()));}catch(error){if(!failed){failed=true;firstError=error;}}
  if(failed)throw firstError;
 };
 try{page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.waitForFunction(()=>window.__qaKitReady);assert.deepEqual(errors,[]);const control=new Float32Array([1,2,3]),expected=await browserContentDigest(control),actual=await page.evaluate(()=>window.__qaDigest(new Float32Array([1,2,3])));assert.equal(actual,expected,'typed descriptor canonical ordering startup self-check');metadata.digestSelfCheck=actual;}catch(error){try{await cleanup();}catch{/* Preserve the startup error. */}throw error;}
 return {metadata,page,async canonical(raw){return evaluateJson(page,raw=>{const old=window.__qaCanonical,members=[];for(const record of raw.residents){const herd=old.faunaHerdAt(raw.body.seed,raw.body.id,record.cell.direction,record.biome,raw.gate,old.toSeconds(0),record.cell.id.split('/').slice(2).join('/'));if(herd.present)for(const member of herd.members){const activity=old.faunaMemberActivityAtWorldNs(member,BigInt(raw.worldNs));members.push({id:member.id,member,position:activity.pose,activity});}}return {bodyId:raw.body.id,worldNs:raw.worldNs,members};},{body:{id:raw.body.id,seed:raw.body.seed},worldNs:raw.worldNs,gate:raw.gate,residents:raw.residents.map(x=>({cell:x.cell,biome:x.biome}))});},async build(definition,id){return evaluateJson(page,async({definition,id})=>{const core=window.__qaKit,source=core.buildPlanetComposerSource(definition),digest=window.__qaDigest,copy=v=>ArrayBuffer.isView(v)?Array.from(v):Array.isArray(v)?v.map(copy):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,copy(x)])):v;
 return {id,generator:'composer',layout:definition.recipe.layout,definition,recipeText:JSON.stringify(definition.recipe),individual:definition.phenotype.identity,versions:{source:source.sourceVersion,graph:source.graph.version,skin:source.skin.version},sourceBufferDigests:{skin:await digest(source.skin),graph:await digest(source.graph)},boundBoneNames:source.graph.bones.map(x=>x.name),source:copy(source)};},{definition,id});},async close(){await cleanup();}};
}
