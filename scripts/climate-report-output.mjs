import {mkdirSync, lstatSync, openSync, closeSync, writeSync, readFileSync, unlinkSync, renameSync, rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';

const outputName=value=>{
  if(typeof value!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)||value==='.'||value==='..')
    throw new TypeError(`Invalid climate report output name: ${String(value)}`);
  return value;
};
function fileOrMissing(filename,label){
  try{
    const stat=lstatSync(filename);
    if(!stat.isFile()||stat.isSymbolicLink())throw new TypeError(`${label} must be a regular file: ${filename}`);
    return true;
  }catch(error){
    if(error?.code==='ENOENT')return false;
    throw error;
  }
}
function ensureBackupDirectory(directory){
  let stat;
  try{stat=lstatSync(directory);}
  catch(error){
    if(error?.code!=='ENOENT')throw error;
    mkdirSync(directory);
    stat=lstatSync(directory);
  }
  if(!stat.isDirectory()||stat.isSymbolicLink())
    throw new TypeError(`Climate report backup path must be a real directory: ${directory}`);
}

/** Create or validate the report directory without following a linked leaf path. */
export function prepareClimateReportOutputDirectory(directory){
  let stat;
  try{stat=lstatSync(directory);}
  catch(error){
    if(error?.code!=='ENOENT')throw error;
    mkdirSync(directory,{recursive:true});
    stat=lstatSync(directory);
  }
  if(!stat.isDirectory()||stat.isSymbolicLink())
    throw new TypeError(`Climate report output path must be a real directory: ${directory}`);
}

/** Serialize cross-process report commits; a crash leaves an owner-tagged lock for manual review. */
function writeLockContent(descriptor,content,write){
  const bytes=Buffer.from(content,'utf8');
  let offset=0;
  while(offset<bytes.length){
    const remaining=bytes.length-offset;
    const written=write(descriptor,bytes,offset,remaining,null);
    if(!Number.isSafeInteger(written)||written<=0||written>remaining)
      throw new Error('Climate report commit lock write did not make valid progress.');
    offset+=written;
  }
}

function acquireOutputCommitLock(outputDirectory,unlink=unlinkSync,write=writeSync){
  const filename=path.join(outputDirectory,'.climate-report-commit.lock');
  let descriptor,created=false;
  try{
    descriptor=openSync(filename,'wx',0o600);
    created=true;
    const lockContent=`${process.pid}:${randomUUID()}\n`;
    writeLockContent(descriptor,lockContent,write);
    closeSync(descriptor);descriptor=undefined;
    let released=false;
    return ()=>{
      if(released)return;
      released=true;
      // Do not remove a lock that an external cleanup/recovery action replaced.
      try{if(readFileSync(filename,'utf8')===lockContent)unlink(filename);}
      catch(error){if(error?.code!=='ENOENT')throw error;}
    };
  }catch(error){
    if(descriptor!==undefined){try{closeSync(descriptor);}catch{/* Keep the lock-creation error. */}}
    if(created)try{unlink(filename);}catch{/* Keep the lock-creation error. */}
    if(error?.code==='EEXIST'){
      let owner='';try{owner=readFileSync(filename,'utf8').trim();}catch{/* The owner may be creating or removing the lock. */}
      throw new Error(`Another climate report commit is active, or a stale commit lock needs review${owner?` (owner ${owner})`:''}: ${filename}. See docs/climate-report-recovery.md before removing it.`);
    }
    throw error;
  }
}

/** Replace only the completed report files, restoring prior files if commit fails. */
export function commitClimateReportFiles(stageDirectory,outputDirectory,names,rename=renameSync,unlink=unlinkSync,write=writeSync){
  if(!Array.isArray(names)||!names.length)throw new TypeError('Climate report commit requires output files.');
  if(typeof rename!=='function')throw new TypeError('Climate report commit requires a rename operation.');
  if(typeof unlink!=='function')throw new TypeError('Climate report commit requires an unlink operation.');
  const unique=names.map(outputName),portableNames=new Set();
  for(const name of unique){
    const portableName=name.toLowerCase();
    if(portableNames.has(portableName))throw new TypeError('Climate report output names must be unique without regard to case.');
    portableNames.add(portableName);
  }
  const releaseLock=acquireOutputCommitLock(outputDirectory,unlink,write);
  let commitError;
  try{
    const staged=unique.map(name=>({name,source:path.join(stageDirectory,name),target:path.join(outputDirectory,name),hadPrevious:false,backedUp:false,installed:false}));
    // Validate every source and destination while holding the cross-process lock.
    for(const file of staged){
      if(!fileOrMissing(file.source,`Staged report output ${file.name}`))throw new Error(`Missing staged climate report output: ${file.name}`);
      file.hadPrevious=fileOrMissing(file.target,`Existing report output ${file.name}`);
    }
    const backupDirectory=path.join(stageDirectory,'.previous');
    ensureBackupDirectory(backupDirectory);
    try{
      for(const file of staged)if(file.hadPrevious){
        rename(file.target,path.join(backupDirectory,file.name));
        file.backedUp=true;
      }
      for(const file of staged){rename(file.source,file.target);file.installed=true;}
    }catch(error){
      const rollbackErrors=[];
      for(const file of [...staged].reverse()){
        try{if(file.installed)rmSync(file.target,{force:true});}catch(rollbackError){rollbackErrors.push(rollbackError);}
      }
      for(const file of [...staged].reverse()){
        if(!file.backedUp)continue;
        try{
          const backup=path.join(backupDirectory,file.name);
          if(fileOrMissing(backup,`Backup report output ${file.name}`))rename(backup,file.target);
        }catch(rollbackError){rollbackErrors.push(rollbackError);}
      }
      if(rollbackErrors.length){
        const incomplete=new AggregateError([error,...rollbackErrors],`Climate report commit failed and rollback was incomplete. Backups remain at ${backupDirectory}.`);
        incomplete.code='ERR_CLIMATE_REPORT_ROLLBACK_INCOMPLETE';
        throw incomplete;
      }
      throw error;
    }
    return unique;
  }catch(error){commitError=error;throw error;}
  finally{
    try{releaseLock();}
    catch(releaseError){
      if(commitError){
        const combined=new AggregateError([commitError,releaseError],
          `Climate report commit failed and its lock could not be released. ${String(commitError?.message??commitError)}`,{cause:commitError});
        if(commitError?.code)combined.code=commitError.code;
        throw combined;
      }
      throw releaseError;
    }
  }
}
