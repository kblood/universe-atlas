import {SPECIMEN_GLB_LIMITS} from './species-glb-preflight.ts';
import {createSpeciesGlbPreflightReport, type SpeciesGlbPreflightReport} from './species-glb-preflight-report.ts';
import './species-glb-preflight-page.css';

function element<T extends HTMLElement>(id:string):T {
  const value=document.getElementById(id);
  if(!value)throw new Error(`Missing preflight element: ${id}`);
  return value as T;
}
const form=element<HTMLFormElement>('preflight-form'),input=element<HTMLInputElement>('glb-file');
const inspect=element<HTMLButtonElement>('inspect-glb'),clear=element<HTMLButtonElement>('clear-glb');
const status=element<HTMLParagraphElement>('preflight-status'),result=element<HTMLElement>('preflight-result');
const heading=element<HTMLHeadingElement>('preflight-heading'),summary=element<HTMLDListElement>('preflight-summary');
const download=element<HTMLButtonElement>('download-report'),json=element<HTMLPreElement>('report-json');
let generation=0,active=true,busy=false;
// Keep physical reads, snapshots, hashes and preflight serialized even when a
// selection change retires an operation whose asynchronous work is still live.
let readQueue:Promise<void>=Promise.resolve();
let retained:{report:SpeciesGlbPreflightReport;json:string}|null=null;
let downloadUrl:string|null=null,downloadTimer:ReturnType<typeof setTimeout>|null=null;

function revokeDownload():void {
  if(downloadTimer!==null){clearTimeout(downloadTimer);downloadTimer=null;}
  if(downloadUrl!==null){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}
}
function retire():void {
  generation++;busy=false;retained=null;result.hidden=true;summary.replaceChildren();json.textContent='';
  download.disabled=true;revokeDownload();inspect.disabled=!active||!input.files?.length;
}
function addRow(label:string,value:string):void {
  const key=document.createElement('dt'),detail=document.createElement('dd');
  key.textContent=label;detail.textContent=value;summary.append(key,detail);
}
input.addEventListener('change',()=>{
  retire();status.textContent=input.files?.length?'Ready to inspect the selected GLB.':'Choose a local GLB.';
});
clear.addEventListener('click',()=>{
  input.value='';retire();status.textContent='Choose a local GLB.';
});
form.addEventListener('submit',(event)=>{
  event.preventDefault();
  if(!active||busy)return;
  const file=input.files?.[0];retire();
  if(!file)return;
  // Check File metadata before arrayBuffer() can allocate an oversized read.
  if(file.size>SPECIMEN_GLB_LIMITS.bytes){
    status.textContent='GLB exceeds 32 MiB. It was not read or hashed; no report was created.';return;
  }
  const request=generation;busy=true;inspect.disabled=true;status.textContent='Queued for local GLB inspection…';
  const run=async():Promise<void>=>{
    // Retired queued requests must not allocate/read bytes. A retired in-flight
    // operation may finish, but this queue waits for its complete task first.
    if(!active||request!==generation)return;
    status.textContent='Reading exact bytes and checking the Atlas structure profile…';
    try {
      const buffer=await file.arrayBuffer();
      if(!active||request!==generation)return;
      if(buffer.byteLength!==file.size||buffer.byteLength>SPECIMEN_GLB_LIMITS.bytes)throw new Error('File byte length changed or exceeds 32 MiB; no report was created.');
      const report=await createSpeciesGlbPreflightReport(new Uint8Array(buffer));
      if(!active||request!==generation)return;
      const reportJson=JSON.stringify(report,null,2)+'\n';
      retained={report,json:reportJson};
      heading.textContent=report.profile.result==='passed'?'Structural preflight passed':'Structural preflight rejected';
      addRow('Selected file',file.name);addRow('Exact byte length',String(report.glb.byteLength));addRow('SHA-256',report.glb.sha256);
      addRow('Profile',report.profile.version);
      if(report.profile.result==='rejected')addRow('Rejection',report.profile.rejection);
      else for(const [label,value] of Object.entries(report.profile.metrics))addRow(label,String(value));
      json.textContent=reportJson;result.hidden=false;download.disabled=false;
      status.textContent=report.profile.result==='passed'
        ?'The structural profile passed. Runtime acceptance and the other report claims remain unevaluated.'
        :'The structural profile rejected this GLB. The unsigned report still identifies its exact inspected bytes.';
    } catch(error) {
      if(active&&request===generation)status.textContent=error instanceof Error?error.message:'Could not inspect this GLB; no report was created.';
    } finally {
      if(active&&request===generation){busy=false;inspect.disabled=!input.files?.length;}
    }
  };
  readQueue=readQueue.then(run,run);
});
download.addEventListener('click',()=>{
  if(!active||!retained)return;
  revokeDownload();
  try {
    downloadUrl=URL.createObjectURL(new Blob([retained.json],{type:'application/json'}));
    const anchor=document.createElement('a');anchor.href=downloadUrl;
    anchor.download=`atlas-species-glb-preflight-${retained.report.glb.sha256}.json`;
    document.body.append(anchor);try{anchor.click();}finally{anchor.remove();}
    downloadTimer=setTimeout(revokeDownload,1000);
  } catch(error) {
    revokeDownload();status.textContent=error instanceof Error?`Could not download report: ${error.message}`:'Could not download report. Try again.';
  }
});
window.addEventListener('pagehide',()=>{active=false;input.value='';retire();status.textContent='Choose a local GLB.';});
window.addEventListener('pageshow',()=>{active=true;inspect.disabled=!input.files?.length;});
