import type {TreeCaptureFiltering} from './tree-captured-impostor.ts';

/** Filtering is baked at load time; selection alone never changes an installed capture. */
export function treeCaptureFilteringState(filtering:TreeCaptureFiltering|null,requestedFiltering:TreeCaptureFiltering){
  const reloadRequired=filtering!==null&&filtering!==requestedFiltering;
  const message=filtering===null
    ?'No capture loaded; selected mode will be used on load'
    :`Active filtering: ${filtering}. Selected mode: ${requestedFiltering}. ${reloadRequired?'Reload required.':'Active and selected modes match.'}`;
  return {filtering,requestedFiltering,reloadRequired,message};
}

/** Clarify which source identity remains authoritative when a load is rejected. */
export function treeCaptureLoadFailureMessage(error:string,hasCommittedComparison:boolean){
  const prefix=`Capture load failed: ${error}`;
  return hasCommittedComparison
    ?`${prefix}. The source identity below still describes the last committed comparison; the rejected replacement did not change it.`
    :`${prefix}. No source comparison is committed.`;
}

/** Tell users whether selected inputs are the snapshot used for the committed comparison. */
export function treeCaptureInputSelectionStatus(committedRevision:number|undefined,currentRevision:number){
  if(!Number.isSafeInteger(currentRevision)||currentRevision<0)throw new Error('Invalid current capture input revision');
  if(committedRevision!==undefined&&(!Number.isSafeInteger(committedRevision)||committedRevision<0))throw new Error('Invalid committed capture input revision');
  if(committedRevision===undefined)return 'File selections are drafts. The current comparison changes only after a successful load.';
  return committedRevision===currentRevision
    ?'Selected inputs match the snapshot used for the last successful load.'
    :'Inputs have changed since the last successful load. The preview still shows the committed comparison; reload to verify the current selection.';
}

/** Advance only when a browser-selected source file changes, not when lab settings change. */
export function nextTreeCaptureInputSelectionRevision(revision:number){
  if(!Number.isSafeInteger(revision)||revision<0||revision===Number.MAX_SAFE_INTEGER)throw new Error('Invalid current capture input revision');
  return revision+1;
}

export const TREE_CAPTURE_MANIFEST_MAX_BYTES=8*1024*1024;

/** Validate the browser-selected manifest text before any selected file is read. */
export function validateTreeCaptureManifestFileSize(size:number):void{
  if(!Number.isSafeInteger(size)||size<0)throw new Error('Capture manifest file size must be a nonnegative safe integer.');
  if(size>TREE_CAPTURE_MANIFEST_MAX_BYTES)throw new Error(`Capture manifest exceeds the 8 MiB text file input limit (maximum ${TREE_CAPTURE_MANIFEST_MAX_BYTES} bytes). Choose a smaller manifest and retry loading.`);
}

/** Bind every selected attachment to one unambiguous browser-selected capture root. */
export function indexTreeCaptureFolderFiles<T extends {name:string;webkitRelativePath:string}>(files:readonly T[]){
  const manifests=files.filter(file=>file.name==='capture-manifest.json'&&file.webkitRelativePath.split('/').length===2);
  if(manifests.length!==1)throw new Error('Select exactly one capture directory containing one root capture-manifest.json');
  const manifestFile=manifests[0]!,root=manifestFile.webkitRelativePath.split('/')[0]!;
  if(!root)throw new Error('Capture directory has an invalid root path');
  const fileMap=new Map<string,T>();
  for(const file of files){
    const parts=file.webkitRelativePath.split('/');
    if(parts.length<2||parts[0]!==root)throw new Error('Selected capture files must all come from the same directory as capture-manifest.json');
    const relativePath=parts.slice(1).join('/');
    if(parts.some(part=>!part||part==='.'||part==='..')||fileMap.has(relativePath))throw new Error(`Selected capture directory has an invalid or duplicate relative path: ${relativePath}`);
    fileMap.set(relativePath,file);
  }
  return {manifestFile,fileMap};
}
