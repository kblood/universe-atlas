import {resolve} from 'node:path';
import {verifyClimateReportArtifactManifest} from './climate-report-artifacts.mjs';

const args=process.argv.slice(2);
if(args.length===1&&(args[0]==='--help'||args[0]==='-h')){
  console.log('Usage: node scripts/verify-climate-report-artifacts.mjs <report-directory>\nRead-only verification of artifact-manifest.json, report identity and every listed payload.');
}else if(args.length!==1||!args[0].trim()){
  console.error('Usage: node scripts/verify-climate-report-artifacts.mjs <report-directory>');
  process.exitCode=1;
}else{
  try{
    const directory=resolve(args[0]),result=verifyClimateReportArtifactManifest(directory);
    console.log(JSON.stringify({ok:true,directory,provenanceSha256:result.provenanceSha256,fileCount:result.files.length}));
  }catch(error){
    console.error(`Climate report verification failed: ${error instanceof Error?error.message:String(error)}`);
    process.exitCode=1;
  }
}
