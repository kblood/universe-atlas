import type {TreeCaptureAttachmentIdentifier} from './tree-captured-impostor.ts';

/** Canonical bytes for fingerprinting exactly the required capture attachments
 * consumed by the renderer. Array rows are [path, byte length, SHA-256], sorted
 * by path with JavaScript's stable code-unit ordering. */
export function canonicalTreeCaptureAttachmentIdentity(
  attachments:readonly TreeCaptureAttachmentIdentifier[],
):string {
  if(!Array.isArray(attachments)||attachments.length===0)throw new Error('Tree capture attachment identity requires at least one verified attachment');
  const sorted=[...attachments].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),seen=new Set<string>();
  for(const attachment of sorted){
    if(!attachment||typeof attachment.path!=='string'||!/^view-\d{3}\/mip-\d+\.(?:colour|data|classification|diffuse-transfer)\.f32$/.test(attachment.path)||
      !Number.isSafeInteger(attachment.bytes)||attachment.bytes<=0||typeof attachment.sha256!=='string'||!/^[a-f0-9]{64}$/.test(attachment.sha256)||seen.has(attachment.path)){
      throw new Error('Invalid or duplicate tree capture attachment identity');
    }
    seen.add(attachment.path);
  }
  return JSON.stringify(sorted.map(({path,bytes,sha256})=>[path,bytes,sha256]));
}
