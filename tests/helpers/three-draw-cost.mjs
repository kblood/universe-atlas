/** Mirror actual WebGLRenderer submission counts; one invocation means one draw. */
export function threeDrawCost(x){
 const wireframe=x.wireframe&&!x.points&&!x.lineSegments&&!x.line&&!x.lineLoop,rangeFactor=wireframe?2:1,available=wireframe?(x.indexCount!=null?Math.ceil(x.indexCount/3)*6:Math.max(0,Math.ceil(((x.positionCount??0)-1)/3))*6):x.indexCount??x.positionCount??0;
 const start=Math.max((x.drawStart??0)*rangeFactor,(x.groupStart??0)*rangeFactor,0),end=Math.min(((x.drawStart??0)+(x.drawCount??Infinity))*rangeFactor,((x.groupStart??0)+(x.groupCount??Infinity))*rangeFactor,available),count=Math.max(0,end-start);
 const instances=x.instancedMesh?x.objectCount:x.instancedGeometry?Math.min(x.geometryInstanceCount,x.maxInstanceCount??Infinity):1;
 const mode=x.points?'POINTS':x.lineSegments?'LINES':x.lineLoop?'LINE_LOOP':x.line?'LINE_STRIP':x.wireframe?'LINES_WIREFRAME':'TRIANGLES';
 return {start,count,instances,mode,triangles:mode==='TRIANGLES'?Math.floor(count/3)*instances:0,submittedVertices:count*instances};
}
