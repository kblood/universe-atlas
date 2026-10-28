/** Atlas-owned report wrapper. Profile rules remain in preflightSpecimenGlb. */
import {preflightSpecimenGlb, SPECIMEN_GLB_LIMITS, SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION} from './species-glb-preflight.ts';
import type {SpecimenGlbPreviewProfile} from './species-glb-images.ts';

export type SpeciesGlbPreflightMetrics=Pick<SpecimenGlbPreviewProfile,
  'accessorBytes'|'animationBytes'|'nodeCount'|'primitiveCount'|'vertexCount'|'drawElementCount'|'imagePixels'|'texturePixels'|'estimatedPreviewBytes'>;
type ProfileResult=
  | {version:typeof SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION;result:'passed';rejection:null;metrics:SpeciesGlbPreflightMetrics}
  | {version:typeof SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION;result:'rejected';rejection:string;metrics:null};
export type SpeciesGlbPreflightReport={
  format:'atlas.species-glb-preflight-report';version:1;
  glb:{byteLength:number;sha256:string};
  profile:ProfileResult;
  claims:{packageAdmission:'not-evaluated';standaloneImageDecoding:'not-evaluated';individualPreviewRuntime:'not-evaluated';
    settlementGroupBudget:'not-evaluated';coordinates:'not-evaluated';provenanceAndLicenses:'not-authenticated'};
};

/** Copy immediately so the asynchronous digest and preflight see identical,
 * privately owned bytes even if the caller later mutates its input. No oversized
 * input is copied or hashed. Rejected bounded inputs still receive a digest. */
export async function createSpeciesGlbPreflightReport(input:Uint8Array):Promise<SpeciesGlbPreflightReport> {
  if(input.byteLength>SPECIMEN_GLB_LIMITS.bytes)throw new RangeError('GLB exceeds 32 MiB; no report was created.');
  const bytes=new Uint8Array(input);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  let profile:ProfileResult;
  try {
    const value=preflightSpecimenGlb(bytes);
    const {accessorBytes,animationBytes,nodeCount,primitiveCount,vertexCount,drawElementCount,imagePixels,texturePixels,estimatedPreviewBytes}=value;
    profile={version:SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION,result:'passed',rejection:null,
      metrics:{accessorBytes,animationBytes,nodeCount,primitiveCount,vertexCount,drawElementCount,imagePixels,texturePixels,estimatedPreviewBytes}};
  } catch(error) {
    const reason=error instanceof Error?error.message:'GLB structural preflight rejected the input.';
    profile={version:SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION,result:'rejected',
      rejection:reason.length>4096?reason.slice(0,4095)+'…':reason,metrics:null};
  }
  return {format:'atlas.species-glb-preflight-report',version:1,glb:{byteLength:bytes.byteLength,sha256},profile,
    claims:{packageAdmission:'not-evaluated',standaloneImageDecoding:'not-evaluated',individualPreviewRuntime:'not-evaluated',
      settlementGroupBudget:'not-evaluated',coordinates:'not-evaluated',provenanceAndLicenses:'not-authenticated'}};
}
