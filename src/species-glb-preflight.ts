/** Deliberately narrow, allocation-bounded GLB profile before GLTFLoader sees
 * untrusted bytes. Only inspected embedded PNG/baseline JPEG; no resource URIs,
 * sparse/morph geometry or external decoders. */
import {compositionJson} from './species-composition-bytes.ts';
import {SPECIMEN_IMAGE_LIMITS,SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION,inspectSpecimenImage,type SpecimenEmbeddedImage,type SpecimenEmbeddedTexture,type SpecimenGlbPreviewProfile} from './species-glb-images.ts';
export {SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION} from './species-glb-images.ts';
type Row=Record<string,any>;
export const SPECIMEN_GLB_LIMITS=Object.freeze({bytes:32*1024*1024,json:2*1024*1024,accessorBytes:32*1024*1024,
  runtimePreviewBytes:16*1024*1024,nodes:512,meshes:128,primitives:512,materials:128,accessors:2048,bufferViews:2048,vertices:1000000,drawElements:2000000,joints:128});
const safeExtensions=new Set(['KHR_materials_unlit','KHR_mesh_quantization']);
function fail(message:string):never {throw new TypeError(`Illustrative specimen GLB: ${message}`);}
function row(value:unknown):Row {if(!value||typeof value!=='object'||Array.isArray(value))fail('expected an object');return value as Row;}
function list(value:unknown,max:number):any[] {if(value===undefined)return [];if(!Array.isArray(value)||value.length>max)fail('array exceeds preview profile');return value;}
function integer(value:unknown,min:number,max:number):number {if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)fail('invalid bounded integer');return value;}
function index(value:unknown,items:any[]):number {return integer(value,0,items.length-1);}
function vector(value:unknown,length:number):void {if(!Array.isArray(value)||value.length!==length||value.some(item=>typeof item!=='number'||!Number.isFinite(item)||Math.abs(item)>1e7))fail('invalid or excessive transform/bounds');}
function fields(value:unknown,allowed:readonly string[]):Row {
  const result=row(value);if(Object.keys(result).some(key=>!allowed.includes(key)))fail('unsupported image, texture, sampler or material field');return result;
}
function scalar(value:unknown,min:number,max:number):void {if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail('invalid material factor');}
export function preflightSpecimenGlb(bytes:Uint8Array,requestedSceneIndex?:number):SpecimenGlbPreviewProfile {
  const cap=SPECIMEN_GLB_LIMITS;
  if(bytes.length<28||bytes.length>cap.bytes)fail('preview supports GLBs up to 32 MiB');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u32=(at:number)=>view.getUint32(at,true);
  if(u32(0)!==0x46546c67||u32(4)!==2||u32(8)!==bytes.length||u32(16)!==0x4e4f534a)fail('require GLB v2 with exact length and first JSON chunk');
  const jsonLength=u32(12),binaryAt=20+jsonLength;
  if(!jsonLength||jsonLength>cap.json||jsonLength%4||binaryAt+8>bytes.length||u32(binaryAt+4)!==0x004e4942)fail('require bounded JSON followed by one embedded BIN chunk');
  const binaryLength=u32(binaryAt);if(binaryLength%4||binaryAt+8+binaryLength!==bytes.length)fail('extra, missing or conflicting GLB chunks');
  const json=row(compositionJson(bytes.subarray(20,binaryAt),cap.json,48,150000));
  if(row(json.asset).version!=='2.0'||json.asset.minVersion!==undefined&&json.asset.minVersion!=='2.0')fail('only core glTF 2.0 is supported');
  // The installed loader implements these two extensions without a decoder or
  // resource lookup. Reject unknown optional extensions as well as required ones.
  for(const key of ['extensionsUsed','extensionsRequired'])for(const extension of list(json[key],32))if(!safeExtensions.has(extension))fail(`unsupported ${key} extension: ${String(extension)}`);
  for(const required of json.extensionsRequired??[])if(!(json.extensionsUsed??[]).includes(required))fail('required extension is not declared used');
  const walk=(item:unknown):void=>{
    if(!item||typeof item!=='object')return;
    if(Array.isArray(item)){item.forEach(walk);return;}
    for(const [key,value] of Object.entries(item)){
      if(key==='uri')fail('input URIs are forbidden, including external, data and blob resources');
      if(key==='extensions')for(const [name,payload] of Object.entries(row(value))){
        if(!safeExtensions.has(name)||Object.keys(row(payload)).length)fail(`unsupported extension payload: ${name}`);
        if(!(json.extensionsUsed??[]).includes(name))fail('extension payload is not declared used');
      }
      if(/Texture$/.test(key)&&!['baseColorTexture','metallicRoughnessTexture','normalTexture','occlusionTexture','emissiveTexture'].includes(key))fail('unsupported texture slot');
      if(typeof value==='number'&&(!Number.isFinite(value)||Math.abs(value)>1e12))fail('nonfinite or excessive JSON number');
      walk(value);
    }
  };walk(json);
  if(list(json.cameras,32).length)fail('embedded cameras are outside this specimen preview profile');
  const buffers=list(json.buffers,1);if(buffers.length!==1)fail('exactly one embedded buffer is required');
  const bufferLength=integer(row(buffers[0]).byteLength,1,binaryLength);
  if(binaryLength-bufferLength>3)fail('embedded buffer length differs from BIN chunk');
  const views=list(json.bufferViews,cap.bufferViews),accessors=list(json.accessors,cap.accessors),materials=list(json.materials,cap.materials),meshes=list(json.meshes,cap.meshes),nodes=list(json.nodes,cap.nodes),skins=list(json.skins,32),scenes=list(json.scenes,16);
  if(!scenes.length||!meshes.length||!nodes.length)fail('require bounded scenes with mesh nodes');
  const defaultScene=json.scene===undefined?0:index(json.scene,scenes),sceneIndex=requestedSceneIndex===undefined?defaultScene:integer(requestedSceneIndex,0,scenes.length-1);
  let viewBytes=0;
  for(const item of views){const v=row(item);if(v.buffer!==0)fail('bufferView must reference embedded buffer');const offset=integer(v.byteOffset??0,0,bufferLength),length=integer(v.byteLength,1,bufferLength);viewBytes+=length;if(offset+length>bufferLength||viewBytes>cap.accessorBytes)fail('bufferView bounds or aggregate copied slices exceed 32 MiB');if(v.byteStride!==undefined){integer(v.byteStride,4,252);if(v.byteStride%4)fail('bufferView stride must be a multiple of four');}}
  const imageLimits=SPECIMEN_IMAGE_LIMITS,images:SpecimenEmbeddedImage[]=[],textures:SpecimenEmbeddedTexture[]=[];
  let encodedBytes=0,imagePixels=0,texturePixels=0;
  for(const entry of list(json.images,imageLimits.images)){
    const image=fields(entry,['name','bufferView','mimeType','extras']);
    if(image.mimeType!=='image/png'&&image.mimeType!=='image/jpeg')fail('only embedded PNG or baseline JPEG MIME types are supported');
    const v=views[index(image.bufferView,views)];
    if(v.byteStride!==undefined||v.target!==undefined)fail('embedded image bufferView cannot be strided or a vertex/index target');
    const byteOffset=binaryAt+8+(v.byteOffset??0),byteLength=v.byteLength;
    encodedBytes+=byteLength;if(encodedBytes>imageLimits.encodedBytes)fail('aggregate encoded images exceed 16 MiB');
    const dimensions=inspectSpecimenImage(bytes.subarray(byteOffset,byteOffset+byteLength),image.mimeType);
    imagePixels+=dimensions.width*dimensions.height;if(imagePixels>imageLimits.pixels)fail('aggregate decoded images exceed eight million pixels');
    images.push(Object.freeze({byteOffset,byteLength,mimeType:image.mimeType,...dimensions}));
  }
  const samplers=list(json.samplers,imageLimits.samplers);
  for(const item of samplers){
    const sampler=fields(item,['name','magFilter','minFilter','wrapS','wrapT','extras']);
    if(sampler.magFilter!==undefined&&![9728,9729].includes(sampler.magFilter)||
      sampler.minFilter!==undefined&&![9728,9729,9984,9985,9986,9987].includes(sampler.minFilter)||
      ['wrapS','wrapT'].some(key=>sampler[key]!==undefined&&![33071,33648,10497].includes(sampler[key])))fail('unsupported texture sampler');
  }
  for(const item of list(json.textures,imageLimits.textures)){
    const texture=fields(item,['name','sampler','source','extras']),source=index(texture.source,images);
    const sampler=texture.sampler===undefined?{}:samplers[index(texture.sampler,samplers)];
    texturePixels+=images[source]!.width*images[source]!.height;
    if(texturePixels>imageLimits.pixels)fail('texture uploads exceed eight million pixels counting image reuse');
    textures.push(Object.freeze({source,magFilter:sampler.magFilter??9729,minFilter:sampler.minFilter??9987,wrapS:sampler.wrapS??10497,wrapT:sampler.wrapT??10497}));
  }
  const texturedMaterials=new Set<number>(),textureRoles=new Map<number,'color'|'data'>();
  const textureInfo=(value:unknown,role:'color'|'data',material:number,extra:readonly string[]=[])=>{
    const info=fields(value,['index','texCoord','extras',...extra]),at=index(info.index,textures);
    if(info.texCoord!==undefined&&info.texCoord!==0)fail('only TEXCOORD_0 is supported');
    if(textureRoles.has(at)&&textureRoles.get(at)!==role)fail('one texture cannot be shared between sRGB color and linear data slots');
    textureRoles.set(at,role);texturedMaterials.add(material);
    if(info.scale!==undefined)scalar(info.scale,-100,100);
    if(info.strength!==undefined)scalar(info.strength,0,1);
  };
  for(let at=0;at<materials.length;at++){
    const material=fields(materials[at],['name','extras','extensions','pbrMetallicRoughness','normalTexture','occlusionTexture','emissiveTexture','emissiveFactor','alphaMode','alphaCutoff','doubleSided']);
    const pbr=material.pbrMetallicRoughness===undefined?{}:fields(material.pbrMetallicRoughness,['extras','baseColorFactor','baseColorTexture','metallicFactor','roughnessFactor','metallicRoughnessTexture']);
    if(pbr.baseColorFactor!==undefined){vector(pbr.baseColorFactor,4);pbr.baseColorFactor.forEach((value:unknown)=>scalar(value,0,1));}
    for(const key of ['metallicFactor','roughnessFactor'])if(pbr[key]!==undefined)scalar(pbr[key],0,1);
    if(material.emissiveFactor!==undefined){vector(material.emissiveFactor,3);material.emissiveFactor.forEach((value:unknown)=>scalar(value,0,1));}
    if(material.alphaMode!==undefined&&!['OPAQUE','MASK','BLEND'].includes(material.alphaMode))fail('unsupported material alpha mode');
    if(material.alphaCutoff!==undefined)scalar(material.alphaCutoff,0,1);
    if(material.doubleSided!==undefined&&typeof material.doubleSided!=='boolean')fail('invalid material doubleSided flag');
    if(pbr.baseColorTexture!==undefined)textureInfo(pbr.baseColorTexture,'color',at);
    if(pbr.metallicRoughnessTexture!==undefined)textureInfo(pbr.metallicRoughnessTexture,'data',at);
    if(material.normalTexture!==undefined)textureInfo(material.normalTexture,'data',at,['scale']);
    if(material.occlusionTexture!==undefined)textureInfo(material.occlusionTexture,'data',at,['strength']);
    if(material.emissiveTexture!==undefined)textureInfo(material.emissiveTexture,'color',at);
    if(material.extensions?.KHR_materials_unlit&&[pbr.metallicRoughnessTexture,material.normalTexture,material.occlusionTexture,material.emissiveTexture].some(value=>value!==undefined))fail('unlit materials cannot silently discard declared lighting textures');
  }
  const components:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16},widths:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};let allocated=0;
  for(const item of accessors){
    const a=row(item),count=integer(a.count,1,cap.vertices),component=Object.hasOwn(widths,a.componentType)?widths[a.componentType]:undefined,dimension=Object.hasOwn(components,a.type)?components[a.type]:undefined;
    if(!component||!dimension||a.sparse!==undefined)fail('unsupported accessor type or sparse allocation');
    const element=component*dimension;
    if(a.bufferView===undefined)fail('accessors must use a declared embedded bufferView');
    const v=views[index(a.bufferView,views)],offset=integer(a.byteOffset??0,0,v.byteLength),stride=v.byteStride??element;
    if(stride<element||stride%component||offset%component||(v.byteOffset??0)%component||offset+(count-1)*stride+element>v.byteLength)fail('accessor stride, alignment or bounds invalid');
    allocated+=stride*count;if(allocated>cap.accessorBytes)fail('decoded/interleaved accessor allocation exceeds 32 MiB');
    if(v.byteStride!==undefined&&Math.floor(offset/stride)*stride+count*stride>v.byteLength)fail('interleaved typed-array span exceeds bufferView');
    if(a.min!==undefined)vector(a.min,dimension);if(a.max!==undefined)vector(a.max,dimension);
    if(a.normalized!==undefined&&typeof a.normalized!=='boolean')fail('invalid accessor normalization');
  }
  let primitiveCount=0;
  const meshElements:number[]=[],meshVertices:number[]=[];
  for(const item of meshes){
    const mesh=row(item);if(mesh.weights!==undefined)fail('morph targets are outside this static preview profile');
    let elements=0,vertices=0;const primitives=list(mesh.primitives,cap.primitives);if(!primitives.length)fail('empty mesh');
    for(const entry of primitives){
      if(++primitiveCount>cap.primitives)fail('too many primitives');const p=row(entry);
      if(p.targets!==undefined)fail('morph targets are outside this static preview profile');
      if(p.mode!==undefined&&p.mode!==4)fail('preview supports triangle primitives only');
      const attributes=row(p.attributes),position=accessors[index(attributes.POSITION,accessors)];if(position.type!=='VEC3')fail('POSITION must be VEC3');
      const names=Object.keys(attributes);if(names.length>16)fail('too many vertex attributes');
      if(names.some(name=>/^TEXCOORD_/.test(name)&&name!=='TEXCOORD_0'))fail('extra UV sets are outside the preview profile');
      for(const name of names){const a=accessors[index(attributes[name],accessors)];if(a.count!==position.count)fail('vertex attribute counts differ');}
      if(p.material!==undefined&&texturedMaterials.has(p.material)){
        const uv=accessors[index(attributes.TEXCOORD_0,accessors)];
        if(uv.type!=='VEC2'||!(uv.componentType===5126&&uv.normalized!==true||[5121,5123].includes(uv.componentType)&&uv.normalized===true))fail('textured primitives require float or normalized unsigned TEXCOORD_0 VEC2');
      }
      vertices+=position.count;
      const indices=p.indices===undefined?null:accessors[index(p.indices,accessors)];
      if(indices&&(indices.type!=='SCALAR'||![5121,5123,5125].includes(indices.componentType)))fail('invalid triangle indices');
      const draw=indices?.count??position.count;if(draw%3)fail('triangle element count is not a multiple of three');elements+=draw;
      if(p.material!==undefined)index(p.material,materials);
    }
    meshElements.push(elements);meshVertices.push(vertices);
  }
  let totalElements=0,totalVertices=0;
  const parents=new Set<number>();
  for(const item of nodes){
    const node=row(item);if(node.weights!==undefined||node.camera!==undefined)fail('morphs/cameras are outside preview profile');
    if(node.matrix!==undefined){vector(node.matrix,16);if(['translation','rotation','scale'].some(key=>node[key]!==undefined))fail('matrix and TRS cannot coexist');}
    for(const [key,size] of [['translation',3],['rotation',4],['scale',3]] as const)if(node[key]!==undefined)vector(node[key],size);
    if(node.mesh!==undefined){const m=index(node.mesh,meshes);totalElements+=meshElements[m]!;totalVertices+=meshVertices[m]!;}
    if(totalElements>cap.drawElements||totalVertices>cap.vertices)fail('scene exceeds one million vertices or two million triangle elements including mesh reuse');
    if(node.skin!==undefined)index(node.skin,skins);
    for(const child of list(node.children,cap.nodes)){const n=index(child,nodes);if(parents.has(n))fail('shared/multiply parented nodes are outside preview profile');parents.add(n);}
  }
  const seen=new Set<number>();
  const visit=(at:number,ancestors:Set<number>,depth:number):void=>{
    if(depth>32||ancestors.has(at))fail('node graph cycle or depth exceeds 32');if(seen.has(at))fail('duplicate scene root/node');seen.add(at);
    const next=new Set(ancestors).add(at);for(const child of nodes[at]!.children??[])visit(child,next,depth+1);
  };
  // GLTFLoader creates every scene even when the caller mounts only one. Keep
  // scene graphs disjoint and validate/count every allocation before decode.
  for(const scene of scenes){
    const roots=list(row(scene).nodes,cap.nodes);if(!roots.length)fail('empty scenes are outside the preview profile');
    for(const root of roots){const at=index(root,nodes);if(parents.has(at))fail('scene root also has a parent');visit(at,new Set(),0);}
  }
  // All nodes, including skin/animation targets, must belong to one reviewed
  // scene. Disjoint graphs avoid GLTFLoader node reuse across scene parents.
  for(let at=0;at<nodes.length;at++)if(!seen.has(at))fail('unreachable nodes are outside preview profile');
  for(const item of skins){
    const skin=row(item),joints=list(skin.joints,cap.joints);if(!joints.length||new Set(joints).size!==joints.length)fail('invalid bounded skin joints');joints.forEach(joint=>index(joint,nodes));
    if(skin.skeleton!==undefined)index(skin.skeleton,nodes);
    if(skin.inverseBindMatrices!==undefined){const a=accessors[index(skin.inverseBindMatrices,accessors)];if(a.type!=='MAT4'||a.componentType!==5126||a.count!==joints.length)fail('invalid inverse bind matrices');}
  }
  // Animation data may be present but no AnimationMixer or playback is created.
  let animationBytes=0;
  for(const item of list(json.animations,16)){
    const animation=row(item),samplers=list(animation.samplers,128);if(animation.parameters!==undefined)fail('legacy animation parameter indirection is unsupported');
    for(const item of samplers){const sampler=row(item);index(sampler.input,accessors);index(sampler.output,accessors);if(sampler.interpolation!==undefined&&!['LINEAR','STEP','CUBICSPLINE'].includes(sampler.interpolation))fail('unsupported animation interpolation');}
    for(const item of list(animation.channels,128)){
      const channel=row(item),sampler=samplers[index(channel.sampler,samplers)];index(row(channel.target).node,nodes);if(!['translation','rotation','scale'].includes(channel.target.path))fail('only static TRS animation data is supported');
      const input=accessors[sampler.input],output=accessors[sampler.output],dimension=channel.target.path==='rotation'?4:3;
      if(input.type!=='SCALAR'||input.componentType!==5126||output.type!==`VEC${dimension}`||output.count!==input.count*(sampler.interpolation==='CUBICSPLINE'?3:1)||views[input.bufferView].byteStride!==undefined||views[output.bufferView].byteStride!==undefined)fail('unsupported animation accessor layout/counts');
      animationBytes+=(input.count+output.count*dimension)*4;if(animationBytes>cap.accessorBytes)fail('animation channel copies exceed 32 MiB including reused accessors');
    }
  }
  // Runtime admission covers two retained GLB byte copies, decoded accessor
  // storage plus estimated GPU geometry buffers, animation channel arrays,
  // decoded bitmaps, per-texture RGBA mip chains and bounded Three.js object
  // overhead. Repeated mesh references were already counted in the scene's
  // total vertex/element totals above. This is a conservative estimate, not a
  // driver-reported allocation count. The 16 MiB selected settlement-group
  // budget is enforced separately; this structural preflight has no such gate.
  const objectOverhead=nodes.length*1024+primitiveCount*4096+materials.length*4096+textures.length*4096;
  const base=bytes.length*2+allocated*2+animationBytes+imagePixels*4+texturePixels*Math.ceil(16/3)+objectOverhead;
  const estimatedPreviewBytes=Math.ceil(base*1.2);
  return Object.freeze({version:SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION,sceneIndex,sceneCount:scenes.length,images:Object.freeze(images),textures:Object.freeze(textures),
    accessorBytes:allocated,animationBytes,nodeCount:nodes.length,primitiveCount,vertexCount:totalVertices,drawElementCount:totalElements,
    imagePixels,texturePixels,estimatedPreviewBytes});
}
