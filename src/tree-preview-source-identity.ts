type SourceByteIdentity={hashStatus:'available'|'unavailable';sha256:string|null};
type TreePairSourceIdentity={lod0:SourceByteIdentity;lod1:SourceByteIdentity};

function sourceDigest(identity:SourceByteIdentity|undefined){
  return identity?.hashStatus==='available'&&typeof identity.sha256==='string'&&/^[0-9a-f]{64}$/.test(identity.sha256)
    ?`sha256-${identity.sha256}`
    :'unavailable';
}

/** Add exact source-byte identity to a preview filename without implying license provenance. */
export function treePreviewSourceIdentity(pair:TreePairSourceIdentity|null|undefined){
  return `source-lod0-${sourceDigest(pair?.lod0)}-lod1-${sourceDigest(pair?.lod1)}`;
}

export function treePreviewFilename(pair:TreePairSourceIdentity|null|undefined,capture:{lod:number;population:number;date:string;width:number;height:number}){
  return `tree-preview-${treePreviewSourceIdentity(pair)}-lod${capture.lod}-${capture.population}trees-${capture.date}ns-${capture.width}x${capture.height}.png`;
}
