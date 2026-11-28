// Internal massif-launcher adapter: vote only on images named by the current capture report.
import {spawnSync} from 'node:child_process';
import {appendFileSync,readFileSync,statSync} from 'node:fs';
import {resolve} from 'node:path';

const [reportFile,tag,windowFile,exitsFile,captureRoot,voteScript,...voteArgs]=process.argv.slice(2);
const skip=reason=>appendFileSync(exitsFile,`vote ${tag} skipped: no current successful report/images (${reason})\n`);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exclude=(body,view,reason)=>appendFileSync(exitsFile,`vote ${tag} excluded body=${JSON.stringify(body)} view=${JSON.stringify(view)}: ${reason}\n`);
let images;
try{
  const windowStart=Date.parse(readFileSync(windowFile,'utf8').split(/\r?\n/,1)[0]);
  const report=JSON.parse(readFileSync(reportFile,'utf8'));
  const started=typeof report.started==='string'?Date.parse(report.started):NaN;
  if(report.tag!==tag)throw new Error('capture report tag does not match');
  if(!Number.isFinite(windowStart)||!Number.isFinite(started)||started<=windowStart)
    throw new Error('capture report predates this window or has no valid start time');
  images=[];
  const seen=new Set();
  if(!record(report.bodies))throw new Error('report bodies must be an object');
  for(const [bodyName,body] of Object.entries(report.bodies)){
    if(!record(body)){exclude(bodyName,null,'body must be a non-null non-array object');continue;}
    if(!record(body.shots)){exclude(bodyName,null,'shots must be a non-null non-array object');continue;}
    for(const [view,shot] of Object.entries(body.shots)){
      if(!record(shot)){exclude(bodyName,view,'shot must be a non-null non-array object');continue;}
      if(!Object.hasOwn(shot,'setPoseError')||shot.setPoseError!==null){exclude(bodyName,view,'pose failed or status missing: setPoseError must be explicitly null');continue;}
      if(!Number.isFinite(shot.settledMs)||shot.settledMs<0){exclude(bodyName,view,'settledMs must be a finite nonnegative number');continue;}
      for(const file of [shot.file,shot.noClouds]){
      if(typeof file!=='string'||!file)continue;
      // Capture paths are written relative to its checkout cwd, not the report directory.
      const path=resolve(captureRoot,file),key=process.platform==='win32'?path.toLowerCase():path;
      if(seen.has(key))continue;
      try{if(!statSync(path).isFile())continue;}catch{continue;}
      seen.add(key);images.push(path);
      }
    }
  }
  if(!images.length)throw new Error('report has no eligible existing shot files after pose/settle checks');
}catch(error){
  skip(error instanceof Error?error.message:String(error));
  process.exit(0);
}

// Invoke the same Node CLI with argv, without importing its main or interpolating paths into a shell.
const result=spawnSync(process.execPath,[voteScript,...voteArgs,...images],{stdio:'inherit'});
if(result.error)console.error(result.error.message);
const code=result.status??1;
appendFileSync(exitsFile,`vote ${tag} exit=${code} (VISUAL-ADVISORY; citable only if stamped CALIBRATED)\n`);
process.exitCode=code;
