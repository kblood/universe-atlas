// Portable arm and coordinator identity: no Git metadata, mtimes, or absolute paths enter the manifest.
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Normalize CRLF bytes without decoding/re-encoding non-text files.
function lfBytes(bytes){
  const out=Buffer.allocUnsafe(bytes.length);let length=0;
  for(let i=0;i<bytes.length;i++){
    if(bytes[i]===13&&bytes[i+1]===10)continue;
    out[length++]=bytes[i];
  }
  return out.subarray(0,length);
}

async function fingerprintFiles(root,directories,required=[],optional=[]){
  const files=[...required,...optional];
  async function visit(relative){
    for(const entry of await readdir(join(root,relative),{withFileTypes:true})){
      const path=`${relative}/${entry.name}`;
      if(entry.isDirectory())await visit(path);
      else if(entry.isFile())files.push(path);
      else throw new Error(`Unsupported source entry: ${join(root,path)}`);
    }
  }
  for(const directory of directories)await visit(directory);
  const result=[];
  for(const path of files.sort()){
    let bytes;
    try{bytes=await readFile(join(root,path));}catch(error){
      if(error.code!=='ENOENT'||!optional.includes(path))throw error;
      result.push({path,absent:true});continue;
    }
    result.push({path,sha256:createHash('sha256').update(lfBytes(bytes)).digest('hex')});
  }
  return result;
}

export async function fingerprintArm(root){
  return fingerprintFiles(root,['src','tests'],[],['package.json','package-lock.json']);
}

export async function fingerprintCoordinator(root=fileURLToPath(new URL('../../',import.meta.url))){
  return fingerprintFiles(root,['scripts/cost-fair'],['tests/helpers/perf-host.mjs','tests/helpers/test-slot.mjs']);
}

export async function sourceManifest({REF,REF2,CAND}){
  const arms={};
  for(const [name,root] of Object.entries({REF,REF2,CAND}))arms[name]=await fingerprintArm(root);
  return {schema:'cost-fair-source-manifest-1',arms,coordinator:await fingerprintCoordinator()};
}

export async function requireSourceManifest(out,arms){
  const path=join(out,'source-manifest.json');
  let saved;
  try{saved=await readFile(path,'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}
  if(saved===undefined){
    let entries=[];
    try{entries=await readdir(out);}catch(error){if(error.code!=='ENOENT')throw error;}
    if(entries.length)throw new Error(`${out} is populated but has no source manifest; refusing to adopt a legacy run`);
  }
  const current=JSON.stringify(await sourceManifest(arms),null,2)+'\n';
  if(saved!==undefined){
    if(saved!==current)throw new Error(`${out} source manifest differs from current arms or coordinator; refusing to resume`);
  }else{
    await mkdir(out,{recursive:true});
    await writeFile(path,current,{flag:'wx'});
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [out,REF,REF2,CAND]=process.argv.slice(2);
  try{
    if(!out||!REF||!REF2||!CAND)throw new Error('Usage: source-manifest.mjs OUT REF REF2 CAND');
    await requireSourceManifest(out,{REF,REF2,CAND});
  }catch(error){console.error(`cost-fair source manifest: ${error.message}`);process.exitCode=5;}
}
