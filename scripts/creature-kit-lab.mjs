// Standalone Kit Lab delivery, built from the same committed source as its
// library. Every input is checked before the combined update writes Atlas.
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync} from 'node:fs';
import {join,resolve,relative,dirname,basename,sep,isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {parseUniqueJson} from './unique-json.mjs';
export const KIT_LAB_ROOT='public/animal-lab';
export const KIT_LAB_RECEIPT='vendor/creature-kit/LAB.json';
// Vite's HTML injection can leave CRCRLF when the source uses CRLF. Normalize
// runs before hashing/writing so the deployed receipt is idempotent on Windows.
const normalize=text=>text.replace(/\r+\n/g,'\n');
const lf=path=>normalize(readFileSync(path,'utf8'));
const digest=text=>createHash('sha256').update(text).digest('hex');
const git=(kit,...args)=>execFileSync('git',['-C',kit,...args],{encoding:'utf8'}).trim();
function files(root){
  if(!lstatSync(root).isDirectory())throw new Error(`Kit Lab artifact root must be a real directory: ${root}`);
  const paths=[];
  for(const entry of readdirSync(root,{recursive:true,withFileTypes:true})){
    const path=relative(root,join(entry.parentPath,entry.name)).replace(/\\/g,'/');
    if(entry.isDirectory())continue;
    if(!entry.isFile())throw new Error(`Unsupported Kit Lab artifact entry: ${path}`);
    paths.push(path);
  }
  return paths.sort();
}
export function safePath(root,path){
  if(typeof path!=='string'||!path||path.includes('\\')||path.includes(':')||path.split('/').some(p=>!p||p==='.'||p==='..'))throw new Error(`invalid Kit Lab path ${path}`);
  const rootPath=resolve(root),target=resolve(rootPath,path);
  const canonical=input=>{
    const suffix=[];let cursor=input;
    while(!existsSync(cursor)){
      if(lstatSync(cursor,{throwIfNoEntry:false}))throw new Error(`dangling Kit Lab path: ${cursor}`);
      const parent=dirname(cursor);if(parent===cursor)break;
      suffix.unshift(basename(cursor));cursor=parent;
    }
    return resolve(realpathSync.native(cursor),...suffix);
  };
  const rel=relative(canonical(rootPath),canonical(target));
  if(!rel||rel==='..'||rel.startsWith(`..${sep}`)||isAbsolute(rel))throw new Error(`Kit Lab path resolves outside root: ${path}`);
  return target;
}
function kitLabEntryReferenceErrors(html,artifactPaths){
  const errors=[];
  for(const match of html.matchAll(/(?:src|href)="([^"]+)"/g)){
    const target=match[1].split(/[?#]/)[0];if(!target)continue;
    if(/^(?:https?:|\/\/)/.test(target)){errors.push('Kit Lab entry must be self-contained');continue;}
    const path=target==='./'?'index.html':target.replace(/^\.\//,'');
    if(!artifactPaths.has(path))errors.push(`Kit Lab entry references missing artifact ${target}`);
  }
  return errors;
}
function kitLabEntries(version){
  const [major,minor]=version.split('.').map(Number);
  if(major===0&&minor<3)return [];
  const entries=['planet-skin.html','creature-lab.html'];
  if(major>0||minor>=7)entries.push('index.html');
  if(major>0||minor>=9)entries.push('benchmark.html');
  return entries;
}
const kitLabRequiredSources=entries=>['apps/creature-lab/vite.config.mjs','apps/creature-lab/src/planet-main.ts',...entries.map(entry=>`apps/creature-lab/${entry}`)];
export function prepareKitLab(repo,kit,packageManifest){
  // Earlier releases did not contain the standalone canonical page.
  const entries=kitLabEntries(packageManifest.kit.version);if(!entries.length){
    if(existsSync(join(repo,KIT_LAB_RECEIPT)))throw new Error('Kit release predates installed standalone Lab; restore the prior Atlas version commit instead');
    return {writes:[],removes:[]};
  }
  const app='apps/creature-lab';
  if(git(kit,'status','--porcelain','--untracked-files=all','--',app))throw new Error('Kit Lab sources must be committed before updating');
  const paths=git(kit,'ls-files','--',app).split('\n').filter(Boolean).sort();
  for(const p of kitLabRequiredSources(entries))if(!paths.includes(p))throw new Error(`missing committed Kit Lab source ${p}`);
  const sources=paths.map(path=>{
    const text=lf(safePath(kit,path)),committed=normalize(execFileSync('git',['-C',kit,'show',`HEAD:${path}`],{encoding:'utf8'}));
    if(text!==committed)throw new Error(`Kit Lab source differs from pinned commit: ${path}`);
    return {path,sha256:digest(text)};
  });
  const pkg=JSON.parse(lf(join(kit,'package.json'))),vitePkg=JSON.parse(lf(join(kit,'node_modules/vite/package.json')));
  if(pkg.devDependencies?.vite!==vitePkg.version)throw new Error('Kit Lab Vite version differs from its committed build contract');
  const stage=resolve(mkdtempSync(join(tmpdir(),'creature-kit-lab-')));
  let preparationFailed=false;
  try{
    execFileSync(process.execPath,[join(kit,'node_modules/vite/bin/vite.js'),'build','--config',join(kit,app,'vite.config.mjs'),'--outDir',stage,'--emptyOutDir'],{cwd:kit,stdio:'inherit'});
    if(git(kit,'status','--porcelain','--untracked-files=all','--',app))throw new Error('Kit Lab sources changed during build; retry from committed source');
    if(git(kit,'rev-parse','HEAD')!==packageManifest.kit.commit||[...sources,...packageManifest.sources].some(row=>digest(lf(safePath(kit,row.path)))!==row.sha256))throw new Error('Kit source changed during Lab build; retry from committed source');
    const artifacts=files(stage);for(const entry of entries)if(!artifacts.includes(entry))throw new Error(`missing fresh Kit Lab entry ${entry}`);
    if(!artifacts.some(p=>p.endsWith('.js')))throw new Error('missing fresh Kit Lab JavaScript');
    const ts=createRequire(join(kit,'package.json'))(join(kit,'node_modules/typescript/lib/typescript.js'));
    for(const path of artifacts.filter(p=>p.endsWith('.js')))if(ts.createSourceFile(path,lf(join(stage,path)),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS).parseDiagnostics.length)throw new Error(`malformed Kit Lab JavaScript ${path}`);
    const writes=artifacts.map(path=>{safePath(stage,path);if(!/\.(?:html|js|css)$/.test(path))throw new Error(`unsupported Kit Lab artifact ${path}`);return {path:`${KIT_LAB_ROOT}/${path}`,text:lf(join(stage,path))};});
    const artifactPaths=new Set(artifacts);
    for(const entry of entries){
      const errors=kitLabEntryReferenceErrors(lf(join(stage,entry)),artifactPaths);
      if(errors.length)throw new Error(errors[0]);
    }
    const receiptPath=join(repo,KIT_LAB_RECEIPT),previous=existsSync(receiptPath)?JSON.parse(lf(receiptPath)):null;
    for(const row of previous?.files??[])safePath(join(repo,KIT_LAB_ROOT),row.path);
    const receipt={schema:'creature-kit-lab-1',kit:packageManifest.kit,vite:vitePkg.version,entry:entries.includes('index.html')?'index.html':'planet-skin.html',sources,files:writes.map(row=>({path:row.path.slice(KIT_LAB_ROOT.length+1),sha256:digest(row.text)}))};
    writes.push({path:KIT_LAB_RECEIPT,text:JSON.stringify(receipt,null,2)+'\n'});
    return {writes,removes:(previous?.files??[]).filter(row=>!artifacts.includes(row.path)).map(row=>`${KIT_LAB_ROOT}/${row.path}`)};
  }catch(error){
    preparationFailed=true;
    throw error;
  }finally{
    try{
      if(dirname(stage)!==resolve(tmpdir())||!basename(stage).startsWith('creature-kit-lab-'))throw new Error('refusing cleanup outside Kit Lab staging');
      rmSync(stage,{recursive:true,force:true});
    }catch(cleanupError){
      if(!preparationFailed)throw cleanupError;
      try{console.error('Kit Lab staging cleanup failed:',cleanupError);}catch{}
    }
  }
}
export function kitLabDrift(repo,kit=null){
  const receiptFile=join(repo,KIT_LAB_RECEIPT);
  if(!existsSync(receiptFile)){
    const pkg=JSON.parse(lf(join(repo,'vendor/creature-kit/package/package.json')));
    return kitLabEntries(pkg.version).length?['standalone Kit Lab receipt missing']:[];
  }
  let receipt;
  try{receipt=parseUniqueJson(lf(receiptFile));}
  catch(error){return [error instanceof SyntaxError&&error.message==='duplicate JSON object key'
    ? 'Kit Lab receipt contains duplicate JSON object keys' : 'Kit Lab receipt is invalid JSON'];}
  if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))return ['Kit Lab receipt is malformed'];
  const rows=[],root=join(repo,KIT_LAB_ROOT),pkg=JSON.parse(lf(join(repo,'vendor/creature-kit/PACKAGE.json')));
  if(receipt.schema!=='creature-kit-lab-1'||['name','version','commit','license'].some(key=>receipt.kit?.[key]!==pkg.kit?.[key]))rows.push('Kit Lab identity differs from runtime package');
  const requiredEntries=kitLabEntries(pkg.kit.version),expectedEntry=requiredEntries.includes('index.html')?'index.html':requiredEntries[0];
  if(expectedEntry&&receipt.entry!==expectedEntry)rows.push(`Kit Lab primary entry differs from runtime package (expected ${expectedEntry}; got ${receipt.entry??'missing'})`);
  // Offline checks validate the source ledger's structure, not unavailable source bytes.
  const sources=[],sourcePaths=new Set();
  if(!Array.isArray(receipt.sources)||receipt.sources.length===0)rows.push('Kit Lab source provenance missing');
  else for(const row of receipt.sources){
    if(!row||typeof row.path!=='string'||!row.path.startsWith('apps/creature-lab/')||/[\\:\0]/.test(row.path)||row.path.split('/').some(part=>!part||part==='.'||part==='..')||typeof row.sha256!=='string'||row.sha256.length!==64||!/^[a-f0-9]{64}$/.test(row.sha256)){
      rows.push('Kit Lab source provenance row malformed');continue;
    }
    if(sourcePaths.has(row.path)){rows.push(`Kit Lab source provenance duplicate path ${row.path}`);continue;}
    sourcePaths.add(row.path);sources.push(row);
  }
  for(const requiredPath of kitLabRequiredSources(requiredEntries))if(!sourcePaths.has(requiredPath))rows.push(`Kit Lab source provenance missing required path ${requiredPath}`);

  // Keep malformed artifact rows out of all path/hash/reference comparisons.
  const artifacts=[],artifactPaths=new Set(),artifactPathKeys=new Set();
  if(!Array.isArray(receipt.files)||receipt.files.length===0)rows.push('Kit Lab artifact provenance missing or malformed');
  else for(const row of receipt.files){
    if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.path!=='string'||!row.path||row.path.includes('\\')||/[\x00-\x1f?#:]/.test(row.path)||row.path.split('/').some(part=>!part||part==='.'||part==='..'||/[ .]$/.test(part))||typeof row.sha256!=='string'||!/^[a-f\d]{64}$/i.test(row.sha256)){
      rows.push('Kit Lab artifact receipt row malformed');continue;
    }
    const pathKey=row.path.toLocaleLowerCase('en-US');
    if(artifactPathKeys.has(pathKey)){rows.push(`Kit Lab artifact receipt duplicate or case-colliding path ${row.path}`);continue;}
    let target;
    try{target=safePath(root,row.path);}
    catch{rows.push(`Kit Lab artifact receipt path unsafe: ${row.path}`);continue;}
    artifacts.push({path:row.path,sha256:row.sha256.toLowerCase(),target});
    artifactPaths.add(row.path);artifactPathKeys.add(pathKey);
  }
  for(const entry of requiredEntries){
    if(!artifactPaths.has(entry))rows.push(`animal-lab/${entry}: required entry missing from receipt`);
    if(!existsSync(safePath(root,entry)))rows.push(`animal-lab/${entry}: required entry missing on disk`);
  }
  for(const artifact of artifacts){
    if(!existsSync(artifact.target)||digest(lf(artifact.target))!==artifact.sha256)rows.push(`animal-lab/${artifact.path}: artifact hash drift`);
  }
  for(const artifact of artifacts.filter(row=>row.path.endsWith('.html'))){
    if(!existsSync(artifact.target))continue;
    for(const error of kitLabEntryReferenceErrors(lf(artifact.target),artifactPaths))rows.push(`animal-lab/${artifact.path}: ${error}`);
  }
  for(const path of existsSync(root)?files(root):[])if(!artifactPaths.has(path))rows.push(`animal-lab/${path}: unmanifested artifact`);
  if(kit){
    if(git(kit,'status','--porcelain','--untracked-files=all','--','apps/creature-lab'))rows.push('kit/apps/creature-lab: uncommitted Lab source changes; commit before update');
    const committedSources=git(kit,'ls-files','--','apps/creature-lab').split('\n').filter(Boolean).sort();
    const receiptedSources=sources.map(row=>row.path).sort();
    if(JSON.stringify(committedSources)!==JSON.stringify(receiptedSources))rows.push('kit/apps/creature-lab: committed Lab source set differs from receipt; run update');
    for(const row of sources){
      const target=safePath(kit,row.path);
      if(!existsSync(target)||digest(lf(target))!==row.sha256)rows.push(`kit/${row.path}: Lab source changed; run update`);
    }
  }
  return rows;
}
