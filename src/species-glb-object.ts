/** Atlas-local bounded, serial Species GLB loading. Keeps the authored origin;
 * scene placement and inspector centering belong to the owning caller. */
import {Box3,Group,LoadingManager,Matrix4,Skeleton,Vector3,Texture,
  LinearFilter,LinearMipmapLinearFilter,LinearMipmapNearestFilter,NearestFilter,NearestMipmapLinearFilter,NearestMipmapNearestFilter,
  RepeatWrapping,ClampToEdgeWrapping,MirroredRepeatWrapping,
  type BufferGeometry,type Material,type Object3D,type MagnificationTextureFilter,type MinificationTextureFilter,type Wrapping} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {preflightSpecimenGlb,SPECIMEN_GLB_LIMITS} from './species-glb-preflight.ts';
import type {SpecimenCandidate} from './species-biological-package.ts';
import type {SpecimenGlbPreviewProfile} from './species-glb-images.ts';

export type SpeciesGlbObject={
  /** Axis-converted and metres-scaled, without translation of authored origin. */
  group:Group;
  /** Bounds measured in the converted group frame before caller placement. */
  bounds:Box3;size:Vector3;center:Vector3;extent:number;
  profile:SpecimenGlbPreviewProfile;
  /** Idempotently detaches the group and releases all owned GLB resources. */
  dispose:()=>void;
};

const magFilters:Record<number,MagnificationTextureFilter>={9728:NearestFilter,9729:LinearFilter};
const minFilters:Record<number,MinificationTextureFilter>={9728:NearestFilter,9729:LinearFilter,9984:NearestMipmapNearestFilter,
  9985:LinearMipmapNearestFilter,9986:NearestMipmapLinearFilter,9987:LinearMipmapLinearFilter};
const wrapping:Record<number,Wrapping>={33071:ClampToEdgeWrapping,33648:MirroredRepeatWrapping,10497:RepeatWrapping};

/** Captures successful dependencies even if another dependency rejects. Late
 * resources from stale/failed parses are disposed as soon as they arrive. */
class SpeciesGlbResources {
  private retired=false;
  private values=new Set<BufferGeometry|Material|Skeleton|Texture>();
  private bitmaps=new Set<ImageBitmap>();
  private disposed=new WeakSet<object>();
  private geometryPromises=new WeakSet<Promise<BufferGeometry>>();
  private disposeValue(value:BufferGeometry|Material|Skeleton|Texture):void {
    if(this.disposed.has(value))return;this.disposed.add(value);
    if('isMaterial' in value)for(const field of Object.values(value))if(field&&typeof field==='object'&&'isTexture' in field)this.capture(field);
    if('isTexture' in value){const image=value.source?.data as ImageBitmap|undefined;if(image&&typeof image.close==='function')this.closeBitmap(image);}
    value.dispose();
  }
  private closeBitmap(value:ImageBitmap):void {if(!this.disposed.has(value)){this.disposed.add(value);value.close();}}
  captureBitmap(value:ImageBitmap):void {if(this.retired)this.closeBitmap(value);else this.bitmaps.add(value);}
  capture(value:any):void {
    if(!value)return;
    if(Array.isArray(value)){value.forEach(item=>this.capture(item));return;}
    if(value.isObject3D){(value as Object3D).traverse((object:any)=>{this.capture(object.geometry);this.capture(object.material);if(object.skeleton)this.capture(object.skeleton);});return;}
    if(value.isBufferGeometry||value.isMaterial||value.isTexture||value instanceof Skeleton){if(this.retired)this.disposeValue(value);else this.values.add(value);}
  }
  install(loader:GLTFLoader):void {
    loader.register(parser=>{
      const dependency=parser.getDependency.bind(parser);
      parser.getDependency=(type,index)=>{
        const promise=dependency(type,index);void promise.then(value=>this.capture(value),()=>{});return promise;
      };
      const geometries=parser.loadGeometries.bind(parser);
      parser.loadGeometries=primitives=>{
        const promise=geometries(primitives);
        // Installed GLTFLoader caches each geometry promise before returning
        // Promise.all. Observe each separately so partial success is retained.
        const cache=(parser as unknown as {primitiveCache:Record<string,{promise:Promise<BufferGeometry>}>}).primitiveCache;
        for(const entry of Object.values(cache))if(!this.geometryPromises.has(entry.promise)){this.geometryPromises.add(entry.promise);void entry.promise.then(value=>this.capture(value),()=>{});}
        void promise.then(value=>this.capture(value),()=>{});return promise;
      };
      const material=parser.assignFinalMaterial.bind(parser);
      parser.assignFinalMaterial=mesh=>{this.capture(mesh.material);material(mesh);this.capture(mesh);};
      return {name:'ATLAS_specimen_resource_cleanup'};
    });
  }
  dispose():void {
    this.retired=true;for(const value of this.values)this.disposeValue(value);this.values.clear();
    for(const bitmap of this.bitmaps)this.closeBitmap(bitmap);this.bitmaps.clear();
  }
}

/** Decode every declared image before GLTFLoader can make a material. This
 * bypasses its URL image path and its catch-and-return-null texture fallback. */
async function embeddedTextures(bytes:Uint8Array,profile:SpecimenGlbPreviewProfile,resources:SpeciesGlbResources,active:()=>boolean):Promise<Texture[]> {
  const bitmaps:ImageBitmap[]=[],textures:Texture[]=[];
  for(const image of profile.images){
    if(!active())throw new Error('Specimen preview request retired');
    if(typeof createImageBitmap!=='function')throw new TypeError('Embedded texture preview requires createImageBitmap support');
    const blob=new Blob([bytes.slice(image.byteOffset,image.byteOffset+image.byteLength).buffer],{type:image.mimeType});
    const bitmap=await createImageBitmap(blob,{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});
    resources.captureBitmap(bitmap);
    if(!active())throw new Error('Specimen preview request retired');
    if(bitmap.width!==image.width||bitmap.height!==image.height)throw new TypeError('Decoded image dimensions differ from the inspected embedded image');
    bitmaps.push(bitmap);
  }
  for(const definition of profile.textures){
    const texture=new Texture(bitmaps[definition.source]);resources.capture(texture);
    texture.flipY=false;texture.magFilter=magFilters[definition.magFilter]!;texture.minFilter=minFilters[definition.minFilter]!;
    texture.wrapS=wrapping[definition.wrapS]!;texture.wrapT=wrapping[definition.wrapT]!;
    texture.generateMipmaps=texture.minFilter!==NearestFilter&&texture.minFilter!==LinearFilter;texture.needsUpdate=true;
    textures.push(texture);
  }
  return textures;
}
/** One serial loader owns at most one current object. load() retires the
 * previous object, including pending decode/parse work; stale work returns null.
 * Call dispose() on owner invalidation. The optional active predicate is also
 * checked before and after each asynchronous decode/parse boundary. */
type SpeciesGlbFrame={metersPerUnit:number;handedness:string;up:string;forward:string};
export class SpeciesGlbObjectLoader {
  private request=0;
  private release:(()=>void)|null=null;
  private queue:Promise<void>=Promise.resolve();
  private pending:{request:number;bytes:Uint8Array;frame:SpeciesGlbFrame}|null=null;
  dispose():void {this.request++;this.pending=null;this.release?.();this.release=null;}
  async load(candidate:Pick<SpecimenCandidate,'representation'|'bytes'>,active:()=>boolean=()=>true,sceneIndex?:number):Promise<SpeciesGlbObject|null> {
    this.dispose();const request=this.request;
    // Capture the caller's exact bytes/frame before returning or entering the
    // serial queue. Only the newest queued snapshot is retained, so repeated
    // replacement cannot accumulate copies behind an in-flight parse.
    if(candidate.bytes.length>SPECIMEN_GLB_LIMITS.bytes)throw new TypeError('Specimen preview supports GLBs up to 32 MiB');
    const coordinates=candidate.representation.coordinates;
    this.pending={request,bytes:candidate.bytes.slice(),frame:{metersPerUnit:coordinates.metersPerUnit,
      handedness:coordinates.handedness,up:coordinates.up,forward:coordinates.forward}};
    const current=()=>request===this.request&&active();
    const result=this.queue.catch(()=>{}).then(async():Promise<SpeciesGlbObject|null>=>{
      if(!current()){if(this.pending?.request===request)this.pending=null;return null;}
      const snapshot=this.pending;
      if(!snapshot||snapshot.request!==request)return null;
      this.pending=null;
      const {bytes,frame}=snapshot;
      const resources=new SpeciesGlbResources();let model:Group|null=null,retired=false;
      const cleanup=()=>{if(retired)return;retired=true;model?.removeFromParent();resources.dispose();if(this.release===cleanup)this.release=null;};
      this.release=cleanup;
      const live=()=>{if(retired)return false;if(!current()){cleanup();return false;}return true;};
      try{
        // Inspection, image decode and GLTFLoader consume the same immutable
        // snapshot. No URL or caller-owned slice reaches resource resolution.
        const profile=preflightSpecimenGlb(bytes,sceneIndex),textures=await embeddedTextures(bytes,profile,resources,live);
        if(!live())return null;
        const manager=new LoadingManager();manager.setURLModifier(()=>{throw new TypeError('Specimen preview blocked a resource URL; only the exact embedded GLB bytes are allowed');});
        const loader=new GLTFLoader(manager);resources.install(loader);
        loader.register(parser=>({name:'ATLAS_specimen_embedded_textures',loadTexture:index=>{
          const texture=textures[index];
          if(!live()||!texture)return Promise.reject(new TypeError('Uninspected or retired specimen texture dependency'));
          parser.associations.set(texture,{textures:index});return Promise.resolve(texture);
        }}));
        // No native image/texture fallback is available even if a future loader
        // dispatch change misses the bounded embedded texture plugin.
        loader.register(parser=>{
          parser.loadImageSource=()=>Promise.reject(new TypeError('Specimen preview denied the native image resource path'));
          parser.loadTextureImage=()=>Promise.reject(new TypeError('Specimen preview denied the native texture resource path'));
          return {name:'ATLAS_specimen_deny_image_fallback'};
        });
        const gltf=await loader.parseAsync(bytes.slice().buffer as ArrayBuffer,'');resources.capture(gltf.scenes);
        if(!live())return null;
        if(!Number.isFinite(frame.metersPerUnit)||frame.metersPerUnit<1e-6||frame.metersPerUnit>1e6)throw new TypeError('Declared coordinate scale is outside the bounded specimen preview range');
        const axis=(name:unknown)=>{if(typeof name!=='string'||!/^[-+][XYZ]$/.test(name))throw new TypeError('Declared specimen coordinate axis is invalid');const vector=new Vector3();vector.setComponent('XYZ'.indexOf(name[1]!),name[0]==='-'?-1:1);return vector;};
        const up=axis(frame.up),forward=axis(frame.forward);
        if(up.dot(forward)!==0||!['right','left'].includes(frame.handedness))throw new TypeError('Declared specimen coordinate frame is invalid');
        const right=new Vector3().crossVectors(up,forward).multiplyScalar(frame.handedness==='right'?1:-1);
        const selectedScene=gltf.scenes[profile.sceneIndex];if(!selectedScene||gltf.scenes.length!==profile.sceneCount)throw new TypeError('Parsed GLTF scene list differs from the complete preflight.');
        model=new Group();model.add(selectedScene);model.applyMatrix4(new Matrix4().set(right.x,right.y,right.z,0,up.x,up.y,up.z,0,forward.x,forward.y,forward.z,0,0,0,0,1).scale(new Vector3().setScalar(frame.metersPerUnit)));model.updateMatrixWorld(true);
        const bounds=new Box3().setFromObject(model),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3()),extent=Math.max(size.x,size.y,size.z);
        if(![...size.toArray(),...center.toArray(),extent].every(Number.isFinite)||extent<=1e-8||extent>1e12)throw new TypeError('The selected GLB has empty, nonfinite or excessive specimen bounds');
        return {group:model,bounds,size,center,extent,profile,dispose:cleanup};
      }catch(error){cleanup();if(!current())return null;throw error;}
    });
    this.queue=result.then(()=>{},()=>{});return result;
  }
}
