/** Independent Atlas reader for one exact Building GLB scene binding selected
 * on an annual Settlement instance. Returns bytes/context only; no rendering. */
import {decodeAtlasAnnualSettlementPlan,reviewAtlasAnnualSettlementPlan,type AtlasAnnualPlanContext,type AtlasAnnualPlanReview} from './atlas-settlement-annual-plan.ts';
import {decodeAtlasAnnualPlanSymbols,reviewAtlasAnnualPlanSymbols,type AtlasAnnualPlanSymbolsReview} from './atlas-settlement-annual-plan-symbols.ts';
import {decodeAtlasSettlementBuildingEnvelopeOriginal,decodeAtlasOccupantOriginalJson} from './atlas-settlement-plan-occupant-context.ts';
import {atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {samePlanDeclaration} from './atlas-settlement-plan-declarations.ts';
import type {AtlasSettlementDevelopmentLevelSelectionReview} from './atlas-settlement-development-level-selection.ts';
import type {WorldVersions} from './address.ts';
import type {JsonObject} from './species-composition-sources.ts';

export const ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS=Object.freeze({plan:16777216,annualTransport:33554432,building:4194304,binding:65536,geometry:33554432,glbJson:2097152});
export type AtlasSettlementBuildingVisualInput={planBytes:Uint8Array;annualTransportBytes:Uint8Array;context:AtlasAnnualPlanContext;versions:WorldVersions;
 symbolsBytes:Uint8Array;developmentLevelSelection:AtlasSettlementDevelopmentLevelSelectionReview|null;instanceId:string;
 buildingBytes:Uint8Array;bindingBytes:Uint8Array;geometryBytes:Uint8Array;isCurrent?:()=>boolean};
export type AtlasSettlementBuildingVisualReview={status:'current-supplied-annual-building-visual-declarations-only';plan:AtlasAnnualPlanReview;
 symbols:AtlasAnnualPlanSymbolsReview;binding:JsonObject;bindingSha256:string;buildingBytes:Uint8Array;bindingBytes:Uint8Array;geometryBytes:Uint8Array;
 selectedInstance:{id:string;buildingRef:string;translationM:readonly [number,number,number];yawDegrees:number};
 mapping:{direction:readonly [number,number,number];xAxisBodyFixed:readonly [number,number,number];yAxisBodyFixed:readonly [number,number,number];zAxisBodyFixed:readonly [number,number,number]};
 selectedScene:{index:number;count:number;reachableNodeCount:number;reachableMeshCount:number};
 claims:{originalBuildingBytesCompared:true;originalBindingBytesHashed:true;originalGeometryBytesCompared:true;glbSceneMeshReferencesChecked:true;
 geometryValidated:false;collisionValidated:false;constructionEstablished:false;occupancyEstablished:false;rightsVerified:false;physicalPlacementVerified:false;atlasAdmissionVerified:false}};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas annual Building visual: ${message}`);};
type Row=Record<string,any>;
function snapshot(input:Uint8Array,maximum:number,label:string):Uint8Array{
 need(input instanceof Uint8Array&&input.byteLength>0&&input.byteLength<=maximum,`${label} must be 1 byte–${maximum} bytes`);
 need(!(typeof SharedArrayBuffer!=='undefined'&&input.buffer instanceof SharedArrayBuffer),'shared mutable byte buffers are unsupported');return input.slice();
}
function closed(value:any,keys:readonly string[],label:string):Row{
 need(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)),`${label} fields differ`);return value;
}
function identifier(value:any,label:string):void{need(typeof value==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(value),`${label} is invalid`);}
function integer(value:any,min:number,max:number,label:string):void{need(Number.isSafeInteger(value)&&value>=min&&value<=max,`${label} is outside its safe integer range`);}
function digest(value:any,label:string):void{need(typeof value==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(value),`${label} must be lowercase SHA-256`);}
function finite(value:any,min:number,max:number,label:string,positive=false):void{need(typeof value==='number'&&Number.isFinite(value)&&!Object.is(value,-0)&&value>=min&&value<=max&&(!positive||value>0),`${label} is outside its finite bounds`);}
function vector(value:any,length:number,label:string,min:number,max:number,positive=false):void{need(Array.isArray(value)&&value.length===length,`${label} must contain exactly ${length} values`);value.forEach((item:any,index:number)=>finite(item,min,max,`${label}[${index}]`,positive));}
function verifyBinding(value:any,building:any,buildingPin:any,artifact:any,geometryBytes:Uint8Array,scene:any):void{
 closed(value,['version','id','revision','building','geometryArtifact','sceneIndex','transform','integrationStatus','interpretation','verification'],'binding');
 need(value.version==='building-visual-binding-1'&&value.integrationStatus==='proposal-only','unsupported binding version/status');identifier(value.id,'binding ID');integer(value.revision,1,Number.MAX_SAFE_INTEGER,'binding revision');
 const source=closed(value.building,['id','revision','sha256','byteLength'],'building pin');identifier(source.id,'pinned Building ID');integer(source.revision,1,Number.MAX_SAFE_INTEGER,'pinned Building revision');digest(source.sha256,'Building digest');integer(source.byteLength,1,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.building,'Building byte length');
 need(source.id===building.id&&source.revision===building.revision&&source.sha256===buildingPin.sha256&&source.byteLength===buildingPin.byteLength,'binding Building pin differs from the exact instance and original definition');
 const geometry=closed(value.geometryArtifact,['id','sha256','byteLength','mediaType'],'geometry pin');identifier(geometry.id,'geometry artifact ID');digest(geometry.sha256,'geometry digest');integer(geometry.byteLength,1,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.geometry,'geometry byte length');need(geometry.mediaType==='model/gltf-binary','GLB media type required');
 need(artifact.id===geometry.id&&artifact.role==='geometry'&&artifact.mediaType==='model/gltf-binary'&&artifact.sha256===geometry.sha256&&artifact.byteLength===geometry.byteLength&&geometryBytes.byteLength===geometry.byteLength,'selected GLB differs from the exact geometry artifact declaration');
 integer(value.sceneIndex,0,65535,'scene index');need(value.sceneIndex===scene.index,'selected scene index differs from GLB scene review');
 const transform=closed(value.transform,['translationM','rotationQuaternionXyzw','scale'],'transform');vector(transform.translationM,3,'translation',-1e9,1e9);vector(transform.scale,3,'scale',0,1e9,true);vector(transform.rotationQuaternionXyzw,4,'rotation quaternion',-1,1);
 need(Math.abs(Math.hypot(...transform.rotationQuaternionXyzw)-1)<=1e-9,'rotation quaternion is not normalized');
 need(samePlanDeclaration(value.interpretation,{geometry:'selected-glb-scene-proposal-only',transform:'explicit-scene-root-to-building-local',construction:'not-claimed',collision:'not-claimed',placement:'not-claimed',rights:'unverified'}),'fixed interpretation claims differ');
 need(samePlanDeclaration(value.verification,{buildingDefinitionBytesVerified:false,geometryArtifactBytesVerified:false,glbSceneValidated:false,transformValidated:false,geometryValidated:false,collisionValidated:false,rightsVerified:false,placementVerified:false,atlasAdmissionVerified:false}),'binding verification flags must remain false');
}
function inspectScene(bytes:Uint8Array,sceneIndex:number):{index:number;count:number;reachableNodeCount:number;reachableMeshCount:number}{
 need(bytes.byteLength>=20,'GLB is shorter than its header and JSON chunk');const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u32=(at:number)=>view.getUint32(at,true);
 need(u32(0)===0x46546c67&&u32(4)===2&&u32(8)===bytes.byteLength,'GLB v2 header or total length differs');let at=12,json:Uint8Array|null=null,first=true;
 while(at<bytes.byteLength){need(at+8<=bytes.byteLength,'GLB chunk header is truncated');const length=u32(at),type=u32(at+4),start=at+8,end=start+length;need(length%4===0&&end>=start&&end<=bytes.byteLength,'GLB chunk bounds/alignment differ');if(first)need(type===0x4e4f534a,'GLB JSON must be the first chunk');if(type===0x4e4f534a){need(json===null&&length<=ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.glbJson,'GLB must have one bounded JSON chunk');json=bytes.subarray(start,end);}first=false;at=end;}
  need(at===bytes.byteLength&&json,'GLB chunks do not cover the file');const value=decodeAtlasOccupantOriginalJson(json!,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.glbJson);
 need(value.asset?.version==='2.0'&&Array.isArray(value.scenes)&&value.scenes.length>0&&value.scenes.length<=65536,'bounded glTF 2 scenes required');integer(sceneIndex,0,Math.min(65535,value.scenes.length-1),'scene index');
 const selected=value.scenes[sceneIndex];need(selected&&Array.isArray(selected.nodes)&&selected.nodes.length>0&&Array.isArray(value.nodes)&&Array.isArray(value.meshes),'selected scene must have root nodes and mesh/node tables');
 const state=new Uint8Array(value.nodes.length),meshRefs=new Set<number>();let nodeCount=0;const stack=selected.nodes.slice().reverse().map((index:number)=>({index,exit:false}));
 while(stack.length){const item=stack.pop()!,index=item.index;integer(index,0,value.nodes.length-1,'scene node reference');if(item.exit){state[index]=2;continue;}need(state[index]!==1,'selected scene node graph contains a cycle');if(state[index]===2)continue;const node=value.nodes[index];need(node&&typeof node==='object'&&!Array.isArray(node),'scene node is malformed');state[index]=1;nodeCount++;
  if(node.mesh!==undefined){integer(node.mesh,0,value.meshes.length-1,'scene mesh reference');meshRefs.add(node.mesh);}stack.push({index,exit:true});if(node.children!==undefined){need(Array.isArray(node.children),'node children must be an array');for(let child=node.children.length-1;child>=0;child--)stack.push({index:node.children[child],exit:false});}}
 need(meshRefs.size>0,'selected scene does not reach a mesh');return{index:sceneIndex,count:value.scenes.length,reachableNodeCount:nodeCount,reachableMeshCount:meshRefs.size};
}

/** Freshly reopens the annual plan, current Civ transport, symbol mapping,
 * selected Building definition, binding and exact GLB bytes before returning a
 * detached instance transform ready for a later renderer. */
export async function reviewAtlasAnnualSettlementBuildingVisual(input:AtlasSettlementBuildingVisualInput):Promise<AtlasSettlementBuildingVisualReview>{
 const planBytes=snapshot(input.planBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.plan,'plan'),annualTransportBytes=snapshot(input.annualTransportBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.annualTransport,'annual transport');
 const symbolsBytes=snapshot(input.symbolsBytes,65536,'symbols sidecar'),buildingBytes=snapshot(input.buildingBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.building,'Building definition');
 const bindingBytes=snapshot(input.bindingBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.binding,'binding sidecar'),geometryBytes=snapshot(input.geometryBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.geometry,'GLB');
 const context={...input.context},versions=input.versions,instanceId=input.instanceId,level=input.developmentLevelSelection??null,current=input.isCurrent??(()=>true),guard=()=>need(current(),'review request retired');
 identifier(instanceId,'selected plan instance');guard();
  const [freshPlan,symbolsSidecar]=await Promise.all([reviewAtlasAnnualSettlementPlan(planBytes,annualTransportBytes,context,current),decodeAtlasAnnualPlanSymbols(symbolsBytes)]);guard();
 const symbols=await reviewAtlasAnnualPlanSymbols(symbolsSidecar.proposal,{planBytes,annualTransportBytes,context,versions,developmentLevelSelection:level},current);guard();
  const plan=decodeAtlasAnnualSettlementPlan(freshPlan.originalBytes),instance=plan.instances.find(row=>row.id===instanceId);if(!instance)throw new TypeError('Atlas annual Building visual: selected instance is absent from the exact reviewed annual plan');
 const shownInstance=symbols.instances.find(row=>row.id===instanceId);need(shownInstance,'selected instance is absent from the current authored symbols/development-level selection');
  const declaration=plan.buildings.find((row:any)=>row.id===instance.buildingRef);if(!declaration)throw new TypeError('Atlas annual Building visual: selected instance Building source is absent from plan-2');
 const decoded=await decodeAtlasSettlementBuildingEnvelopeOriginal(buildingBytes);guard();need(decoded.id===declaration.definition.id&&decoded.revision===declaration.definition.revision&&decoded.sha256===declaration.definition.sha256&&decoded.byteLength===declaration.definition.byteLength,'complete Building original differs from the exact instance plan pin');
 const definition=decodeAtlasOccupantOriginalJson(buildingBytes,ATLAS_SETTLEMENT_BUILDING_VISUAL_LIMITS.building);need(definition.version==='building-definition-1'&&definition.id===decoded.id&&definition.revision===decoded.revision&&Array.isArray(definition.artifacts),'validated Building artifact table unavailable');
 const binding=parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bindingBytes)),bindingRow=closed(binding,['version','id','revision','building','geometryArtifact','sceneIndex','transform','integrationStatus','interpretation','verification'],'binding');
 const artifact=definition.artifacts.find((row:Row)=>row.id===bindingRow.geometryArtifact?.id);need(artifact,'selected geometry artifact is not declared by the exact Building original');
 const scene=inspectScene(geometryBytes,bindingRow.sceneIndex);verifyBinding(bindingRow,definition,declaration.definition,artifact,geometryBytes,scene);
 const geometrySha256=await atlasSettlementSha256(geometryBytes);guard();const buildingSha256=await atlasSettlementSha256(buildingBytes);guard();const bindingSha256=await atlasSettlementSha256(bindingBytes);guard();
 need(geometrySha256===bindingRow.geometryArtifact.sha256&&buildingSha256===declaration.definition.sha256,'original Building/GLB byte hashes differ from current source pins');
 const selectedInstance={id:instance.id,buildingRef:instance.buildingRef,translationM:[...instance.transform.translationM] as [number,number,number],yawDegrees:instance.transform.yawDegrees};
 return{status:'current-supplied-annual-building-visual-declarations-only',plan:freshPlan,symbols,binding:bindingRow,bindingSha256,buildingBytes,bindingBytes,geometryBytes,selectedInstance,
  mapping:{direction:[...symbols.proposal.mapping.direction] as [number,number,number],xAxisBodyFixed:[...symbols.proposal.mapping.xAxisBodyFixed] as [number,number,number],yAxisBodyFixed:[...symbols.proposal.mapping.yAxisBodyFixed] as [number,number,number],zAxisBodyFixed:[...symbols.proposal.mapping.zAxisBodyFixed] as [number,number,number]},selectedScene:scene,
  claims:{originalBuildingBytesCompared:true,originalBindingBytesHashed:true,originalGeometryBytesCompared:true,glbSceneMeshReferencesChecked:true,geometryValidated:false,collisionValidated:false,constructionEstablished:false,occupancyEstablished:false,rightsVerified:false,physicalPlacementVerified:false,atlasAdmissionVerified:false}};
}
