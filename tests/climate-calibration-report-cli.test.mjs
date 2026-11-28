import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,renameSync,rmSync,symlinkSync,unlinkSync,writeFileSync,writeSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {commitClimateReportFiles} from '../scripts/climate-report-output.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const script=fileURLToPath(new URL('../scripts/climate-calibration-report.mjs',import.meta.url));

test('help and rejected options leave a caller-provided output directory untouched',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-cli-'));
  const output=path.join(temp,'existing-output');
  const report=path.join(output,'report.json'),summary=path.join(output,'report.txt');
  const originalReport='keep this report';
  const originalSummary='keep this summary';
  try{
    mkdirSync(output);
    writeFileSync(report,originalReport);
    writeFileSync(summary,originalSummary);

    const help=spawnSync(process.execPath,[script,'--help',output],{cwd:root,encoding:'utf8'});
    assert.equal(help.status,0,help.stderr);
    assert.match(help.stdout,/Usage: node scripts\/climate-calibration-report\.mjs/);
    assert.equal(readFileSync(report,'utf8'),originalReport);
    assert.equal(readFileSync(summary,'utf8'),originalSummary);

    const invalid=spawnSync(process.execPath,[script,'--unknown',output],{cwd:root,encoding:'utf8'});
    assert.equal(invalid.status,1);
    assert.match(invalid.stderr,/Unknown option: --unknown/);
    assert.equal(readFileSync(report,'utf8'),originalReport);
    assert.equal(readFileSync(summary,'utf8'),originalSummary);
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report generator rejects a linked output directory before creating its stage',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-output-link-'));
  const outside=path.join(temp,'outside'),linkedOutput=path.join(temp,'linked-output');
  try{
    mkdirSync(outside);
    writeFileSync(path.join(outside,'keep.txt'),'external user file');
    symlinkSync(outside,linkedOutput,process.platform==='win32'?'junction':'dir');

    const result=spawnSync(process.execPath,[script,linkedOutput],{cwd:root,encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/output path must be a real directory/);
    assert.equal(readFileSync(path.join(outside,'keep.txt'),'utf8'),'external user file');
    assert.deepEqual(readdirSync(outside),['keep.txt'],
      'generation stops before creating a stage or report inside the linked target');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report output commits complete staged files and preserves old output on incomplete generation',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-commit-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'previous report');
    writeFileSync(path.join(output,'report.txt'),'previous summary');
    writeFileSync(path.join(output,'keep.txt'),'unrelated user file');
    writeFileSync(path.join(stage,'report.json'),'new report');

    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json','report.txt']),/Missing staged climate report output/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'previous report');
    assert.equal(readFileSync(path.join(output,'report.txt'),'utf8'),'previous summary');

    writeFileSync(path.join(stage,'report.txt'),'new summary');
    writeFileSync(path.join(stage,'contact-sheet.png'),Buffer.from([1,2,3]));
    assert.deepEqual(commitClimateReportFiles(stage,output,['report.json','report.txt','contact-sheet.png']),
      ['report.json','report.txt','contact-sheet.png']);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'new report');
    assert.equal(readFileSync(path.join(output,'report.txt'),'utf8'),'new summary');
    assert.deepEqual([...readFileSync(path.join(output,'contact-sheet.png'))],[1,2,3]);
    assert.equal(readFileSync(path.join(output,'keep.txt'),'utf8'),'unrelated user file');

    writeFileSync(path.join(stage,'report.json'),'replacement report');
    writeFileSync(path.join(stage,'report.txt'),'replacement summary');
    let failedPromotion=false;
    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json','report.txt'],(source,target)=>{
      if(!failedPromotion&&source===path.join(stage,'report.txt')){failedPromotion=true;throw new Error('controlled promotion failure');}
      renameSync(source,target);
    }),/controlled promotion failure/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'new report','rollback restores a previously promoted report');
    assert.equal(readFileSync(path.join(output,'report.txt'),'utf8'),'new summary','rollback restores the backup for the failed promotion');

    writeFileSync(path.join(stage,'report.json'),'last replacement');
    writeFileSync(path.join(stage,'report.txt'),'last summary');
    let failedPromotionAgain=false;
    let incompleteRollback;
    try{
      commitClimateReportFiles(stage,output,['report.json','report.txt'],(source,target)=>{
        if(!failedPromotionAgain&&source===path.join(stage,'report.txt')){failedPromotionAgain=true;throw new Error('controlled second promotion failure');}
        if(source===path.join(stage,'.previous','report.json'))throw new Error('controlled backup restore failure');
        renameSync(source,target);
      });
    }catch(error){incompleteRollback=error;}
    assert.equal(incompleteRollback?.code,'ERR_CLIMATE_REPORT_ROLLBACK_INCOMPLETE');
    assert.match(incompleteRollback.message,/Backups remain at/);
    assert.equal(readFileSync(path.join(stage,'.previous','report.json'),'utf8'),'new report',
      'an unrecoverable output rename keeps the only prior copy in the staging backup');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report commit rejects case-only output aliases before touching files',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-case-alias-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(stage,'report.json'),'replacement report');

    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json','REPORT.JSON']),
      /output names must be unique without regard to case/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'prior report',
      'case aliases are rejected before the current output is moved');
    assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'replacement report',
      'the candidate remains complete and available for retry');
    assert.equal(existsSync(path.join(output,'.climate-report-commit.lock')),false,
      'validation rejects ambiguous destinations before acquiring the commit lock');
    assert.equal(existsSync(path.join(stage,'.previous')),false,
      'validation does not create transaction recovery state for invalid names');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report commit refuses a linked backup directory before moving prior output',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-backup-link-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage'),outside=path.join(temp,'outside');
  const backup=path.join(stage,'.previous');
  try{
    mkdirSync(stage,{recursive:true});mkdirSync(outside);
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(stage,'report.json'),'replacement report');
    writeFileSync(path.join(outside,'keep.txt'),'external user file');
    symlinkSync(outside,backup,process.platform==='win32'?'junction':'dir');

    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json']),
      /backup path must be a real directory/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'prior report',
      'the current report remains in place when the backup path is linked');
    assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'replacement report',
      'the complete candidate remains available for retry');
    assert.equal(readFileSync(path.join(outside,'keep.txt'),'utf8'),'external user file');
    assert.equal(existsSync(path.join(outside,'report.json')),false,
      'promotion never redirects the prior report into the linked directory');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report lock-release failure preserves incomplete-rollback recovery identity',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-lock-release-rollback-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  const lock=path.join(output,'.climate-report-commit.lock');
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(output,'report.txt'),'prior summary');
    writeFileSync(path.join(stage,'report.json'),'replacement report');
    writeFileSync(path.join(stage,'report.txt'),'replacement summary');
    let failedPromotion=false,failedRestore=false,failedLockRelease=false,commitError;
    try{
      commitClimateReportFiles(stage,output,['report.json','report.txt'],(source,target)=>{
        if(!failedPromotion&&source===path.join(stage,'report.txt')){
          failedPromotion=true;throw new Error('controlled promotion failure');
        }
        if(!failedRestore&&source===path.join(stage,'.previous','report.json')){
          failedRestore=true;throw new Error('controlled backup restore failure');
        }
        renameSync(source,target);
      },filename=>{
        if(filename===lock){failedLockRelease=true;throw new Error('controlled lock release failure');}
        unlinkSync(filename);
      });
    }catch(error){commitError=error;}
    assert.equal(failedPromotion,true);
    assert.equal(failedRestore,true);
    assert.equal(failedLockRelease,true);
    assert.equal(commitError?.code,'ERR_CLIMATE_REPORT_ROLLBACK_INCOMPLETE',
      'a lock-release error does not hide the incomplete-rollback signal used by CLI recovery');
    assert.equal(commitError.errors?.[0]?.code,'ERR_CLIMATE_REPORT_ROLLBACK_INCOMPLETE',
      'the combined error retains the original recovery failure');
    assert.match(commitError.errors?.[1]?.message??'',/controlled lock release failure/,
      'the combined error also reports why the commit lock could not be released');
    assert.equal(readFileSync(path.join(stage,'.previous','report.json'),'utf8'),'prior report',
      'the only remaining prior report copy stays available for recovery');
    assert.ok(existsSync(lock),'the unreleased lock remains for explicit recovery review');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report output restores every prior file when backing up a later output fails',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-backup-failure-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(output,'report.txt'),'prior summary');
    writeFileSync(path.join(stage,'report.json'),'replacement report');
    writeFileSync(path.join(stage,'report.txt'),'replacement summary');

    let failedBackup=false;
    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json','report.txt'],(source,target)=>{
      if(!failedBackup&&source===path.join(output,'report.txt')&&target===path.join(stage,'.previous','report.txt')){
        failedBackup=true;
        throw new Error('controlled backup failure');
      }
      renameSync(source,target);
    }),/controlled backup failure/);
    assert.equal(failedBackup,true,'the controlled failure occurs after the first prior file has moved');
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'prior report',
      'rollback restores the earlier file that was already moved into backup');
    assert.equal(readFileSync(path.join(output,'report.txt'),'utf8'),'prior summary',
      'the file whose backup failed remains untouched');
    assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'replacement report',
      'the staged replacement remains available for a retry');
    assert.equal(readFileSync(path.join(stage,'report.txt'),'utf8'),'replacement summary',
      'every staged replacement remains available for a retry');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report process interruption retains recovery files during backup and promotion',async()=>{
  const helperUrl=pathToFileURL(fileURLToPath(new URL('../scripts/climate-report-output.mjs',import.meta.url))).href;
  const workerSource=`import {existsSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {commitClimateReportFiles} from ${JSON.stringify(helperUrl)};
const [phase,stage,output,entered]=process.argv.slice(2);
process.on('exit',()=>{try{rmSync(stage,{recursive:true,force:true});}catch{}});
commitClimateReportFiles(stage,output,['report.json','report.txt'],(source,target)=>{
  renameSync(source,target);
  const interrupted=phase==='backup'
    ?source===path.join(output,'report.json')&&target===path.join(stage,'.previous','report.json')
    :source===path.join(stage,'report.json')&&target===path.join(output,'report.json');
  if(interrupted){
    writeFileSync(entered,'ready');
    const waitCell=new Int32Array(new SharedArrayBuffer(4));
    while(true)Atomics.wait(waitCell,0,0,1000);
  }
});`;
  for(const phase of ['backup','promotion']){
    const temp=mkdtempSync(path.join(os.tmpdir(),`atlas-climate-report-crash-${phase}-`));
    const output=path.join(temp,'output'),stage=path.join(output,'.climate-calibration-stage-test');
    const workerFile=path.join(temp,'commit-worker.mjs'),entered=path.join(temp,'entered');
    const lock=path.join(output,'.climate-report-commit.lock');
    mkdirSync(stage,{recursive:true});
    for(const name of ['report.json','report.txt']){
      writeFileSync(path.join(output,name),`prior ${name}`);
      writeFileSync(path.join(stage,name),`replacement ${name}`);
    }
    writeFileSync(workerFile,workerSource);
    const worker=spawn(process.execPath,[workerFile,phase,stage,output,entered],{cwd:root,stdio:'ignore'});
    const done=new Promise(resolve=>worker.once('close',(code,signal)=>resolve({code,signal})));
    try{
      const deadline=Date.now()+5000;
      while(!existsSync(entered)&&worker.exitCode===null&&Date.now()<deadline)
        await new Promise(resolve=>setTimeout(resolve,10));
      assert.equal(existsSync(entered),true,`the child reaches the ${phase} interruption point`);
      assert.equal(worker.kill('SIGKILL'),true,`the ${phase} worker is force-terminated`);
      await done;
      assert.ok(existsSync(lock),`the owner lock remains after ${phase} interruption`);
      if(phase==='backup'){
        assert.equal(readFileSync(path.join(stage,'.previous','report.json'),'utf8'),'prior report.json');
        assert.equal(readFileSync(path.join(output,'report.txt'),'utf8'),'prior report.txt');
        assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'replacement report.json');
        assert.equal(readFileSync(path.join(stage,'report.txt'),'utf8'),'replacement report.txt');
        assert.equal(existsSync(path.join(output,'report.json')),false,
          'the first old file is recoverable from backup while its replacement remains staged');
      }else{
        for(const name of ['report.json','report.txt'])
          assert.equal(readFileSync(path.join(stage,'.previous',name),'utf8'),`prior ${name}`,
            'the complete prior generation remains in backup after promotion begins');
        assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'replacement report.json');
        assert.equal(existsSync(path.join(output,'report.txt')),false,
          'the output visibly records a partially promoted generation for manual recovery');
        assert.equal(readFileSync(path.join(stage,'report.txt'),'utf8'),'replacement report.txt');
      }
    }finally{
      if(worker.exitCode===null&&worker.signalCode===null){worker.kill('SIGKILL');await done;}
      rmSync(temp,{recursive:true,force:true});
    }
  }
});

test('climate report commit refuses an existing lock without changing its owner or output',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-lock-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  const lock=path.join(output,'.climate-report-commit.lock'),owner='12345:kept-owner-token\n';
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(stage,'report.json'),'new report');
    writeFileSync(lock,owner);
    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json']),error=>{
      assert.match(error.message,/docs\/climate-report-recovery\.md/);
      return true;
    });
    assert.equal(readFileSync(lock,'utf8'),owner);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'prior report');
    assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'new report');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report lock release preserves a replacement recovery owner',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-replaced-lock-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  const lock=path.join(output,'.climate-report-commit.lock'),replacement='recovery:replacement-owner-token\n';
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(stage,'report.json'),'replacement report');
    let replaced=false;
    assert.deepEqual(commitClimateReportFiles(stage,output,['report.json'],(source,target)=>{
      if(!replaced){
        replaced=true;
        unlinkSync(lock);
        writeFileSync(lock,replacement);
      }
      renameSync(source,target);
    }),['report.json']);
    assert.equal(replaced,true,'the lock owner is replaced while report promotion is in progress');
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'replacement report');
    assert.equal(readFileSync(lock,'utf8'),replacement,
      'the completing writer removes only its own lock and leaves a replacement recovery owner intact');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report commit lock completes short writes and rejects zero-progress writes',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-lock-short-write-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  const lock=path.join(output,'.climate-report-commit.lock');
  try{
    mkdirSync(stage,{recursive:true});
    writeFileSync(path.join(output,'report.json'),'prior report');
    writeFileSync(path.join(stage,'report.json'),'replacement report');
    let shortWriteCalls=0,observedLock='';
    const result=commitClimateReportFiles(stage,output,['report.json'],(source,target)=>{
      observedLock=readFileSync(lock,'utf8');
      renameSync(source,target);
    },unlinkSync,(descriptor,buffer,offset,length,position)=>{
      shortWriteCalls++;
      return writeSync(descriptor,buffer,offset,Math.min(5,length),position);
    });
    assert.deepEqual(result,['report.json']);
    assert.ok(shortWriteCalls>1,'the lock writer retries until the entire ownership record is written');
    assert.match(observedLock,new RegExp(`^${process.pid}:[0-9a-f-]{36}\\n$`),
      'the lock is complete before any report file is moved');
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'replacement report');
    assert.equal(existsSync(lock),false,'a successful commit releases its complete lock');

    writeFileSync(path.join(stage,'report.json'),'retry report');
    assert.throws(()=>commitClimateReportFiles(stage,output,['report.json'],renameSync,unlinkSync,
      ()=>0),/lock write did not make valid progress/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'replacement report',
      'a zero-progress lock write fails before moving current output');
    assert.equal(readFileSync(path.join(stage,'report.json'),'utf8'),'retry report',
      'the staged report stays available for retry after lock creation fails');
    assert.equal(existsSync(lock),false,'a failed lock write removes only its own incomplete lock');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report lock rejects a competing process without changing either generation',async()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-competing-processes-'));
  const output=path.join(temp,'output'),stageA=path.join(temp,'stage-a'),stageB=path.join(temp,'stage-b');
  const worker=path.join(temp,'commit-worker.mjs'),entered=path.join(temp,'entered'),release=path.join(temp,'release');
  const helperUrl=pathToFileURL(fileURLToPath(new URL('../scripts/climate-report-output.mjs',import.meta.url))).href;
  const workerSource=`import {existsSync,renameSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {commitClimateReportFiles} from ${JSON.stringify(helperUrl)};
const [mode,stage,output,signals]=process.argv.slice(2);
const entered=path.join(signals,'entered'),release=path.join(signals,'release');
if(mode==='owner'){
  let blocked=false;
  commitClimateReportFiles(stage,output,['report.json'],(source,target)=>{
    if(!blocked){
      blocked=true;
      writeFileSync(entered,'owner holds the report lock');
      const waitCell=new Int32Array(new SharedArrayBuffer(4)),deadline=Date.now()+15000;
      while(!existsSync(release)&&Date.now()<deadline)Atomics.wait(waitCell,0,0,10);
      if(!existsSync(release))throw new Error('Timed out waiting for the competing-commit check.');
    }
    renameSync(source,target);
  });
  console.log('owner committed');
}else{
  try{commitClimateReportFiles(stage,output,['report.json']);console.log('competitor committed');}
  catch(error){console.log(error instanceof Error?error.message:String(error));}
}`;
  mkdirSync(output,{recursive:true});mkdirSync(stageA);mkdirSync(stageB);
  writeFileSync(path.join(output,'report.json'),'generation prior');
  writeFileSync(path.join(stageA,'report.json'),'generation owner');
  writeFileSync(path.join(stageB,'report.json'),'generation competitor');
  writeFileSync(worker,workerSource);
  const owner=spawn(process.execPath,[worker,'owner',stageA,output,temp],{cwd:root,stdio:['ignore','pipe','pipe']});
  let ownerStdout='',ownerStderr='';
  owner.stdout.setEncoding('utf8').on('data',chunk=>ownerStdout+=chunk);
  owner.stderr.setEncoding('utf8').on('data',chunk=>ownerStderr+=chunk);
  const ownerDone=new Promise(resolve=>owner.once('close',(code,signal)=>resolve({code,signal})));
  try{
    try{
      const deadline=Date.now()+5000;
      while(!existsSync(entered)&&owner.exitCode===null&&Date.now()<deadline)
        await new Promise(resolve=>setTimeout(resolve,10));
      assert.equal(existsSync(entered),true,`the first process should reach its locked commit: ${ownerStderr}`);
      assert.equal(owner.exitCode,null,'the first process must still hold the commit open');

      const competitor=spawnSync(process.execPath,[worker,'competitor',stageB,output,temp],{cwd:root,encoding:'utf8'});
      assert.equal(competitor.status,0,competitor.stderr);
      assert.match(competitor.stdout,/Another climate report commit is active/);
      assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'generation prior',
        'the rejected writer cannot observe or replace a partly promoted report');
      assert.equal(readFileSync(path.join(stageB,'report.json'),'utf8'),'generation competitor',
        'the rejected writer retains its complete staged report for retry');
    }finally{
      writeFileSync(release,'continue owner commit');
      const result=await ownerDone;
      assert.equal(result.code,0,`the lock owner should finish after release: ${ownerStderr}`);
    }
    assert.match(ownerStdout,/owner committed/);
    assert.equal(readFileSync(path.join(output,'report.json'),'utf8'),'generation owner');
    assert.equal(readFileSync(path.join(stageB,'report.json'),'utf8'),'generation competitor');
    assert.equal(existsSync(path.join(output,'.climate-report-commit.lock')),false,
      'the successful owner releases only its own lock after the staged output is promoted');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('climate report rollback ignores stale backups when a reused stage fails to back up current output',()=>{
  const temp=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-report-reused-stage-'));
  const output=path.join(temp,'output'),stage=path.join(output,'.stage');
  const names=['report.json','report.txt'];
  try{
    mkdirSync(stage,{recursive:true});
    for(const name of names){
      writeFileSync(path.join(output,name),`generation A ${name}`);
      writeFileSync(path.join(stage,name),`generation B ${name}`);
    }
    commitClimateReportFiles(stage,output,names);
    for(const name of names){
      assert.equal(readFileSync(path.join(stage,'.previous',name),'utf8'),`generation A ${name}`);
      writeFileSync(path.join(stage,name),`generation C ${name}`);
    }

    let failedBackup=false;
    assert.throws(()=>commitClimateReportFiles(stage,output,names,(source,target)=>{
      if(!failedBackup&&source===path.join(output,'report.txt')&&target===path.join(stage,'.previous','report.txt')){
        failedBackup=true;
        throw new Error('controlled reused-stage backup failure');
      }
      renameSync(source,target);
    }),/controlled reused-stage backup failure/);
    assert.equal(failedBackup,true);
    for(const name of names){
      assert.equal(readFileSync(path.join(output,name),'utf8'),`generation B ${name}`,
        'rollback retains current output rather than restoring a stale backup');
      assert.equal(readFileSync(path.join(stage,name),'utf8'),`generation C ${name}`,
        'the staged next generation remains available for a retry');
    }
    assert.equal(readFileSync(path.join(stage,'.previous','report.txt'),'utf8'),'generation A report.txt',
      'a backup not created by this attempt is left untouched');

    assert.deepEqual(commitClimateReportFiles(stage,output,names),names);
    for(const name of names){
      assert.equal(readFileSync(path.join(output,name),'utf8'),`generation C ${name}`);
      assert.equal(readFileSync(path.join(stage,'.previous',name),'utf8'),`generation B ${name}`);
    }
  }finally{rmSync(temp,{recursive:true,force:true});}
});
