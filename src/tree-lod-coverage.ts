/** Silhouette-matched card scale for the reduced foliage LOD.
 *
 * Scaling LOD1 cards until their summed leaf area equals LOD0 over-inflates
 * the crown: fewer, larger cards overlap less than the dense LOD0 set, so the
 * projected opaque area grows by 35-50% at the 110 m handoff. This module
 * rasterizes both actual LOD meshes on the CPU (orthographic, rest wind,
 * authored member, 16 m reference, foliage atlas MASK) and picks the card
 * scale whose projected opaque area matches LOD0 over a fixed view set. */
export const TREE_LOD_COVERAGE_VERSION='tree-lod-coverage-1';

export type TreeCoveragePart={position:ArrayLike<number>;uv:ArrayLike<number>|null;pivot:ArrayLike<number>|null;
  level:ArrayLike<number>|null;index:ArrayLike<number>|null};
export type TreeCoverageMesh={bark:TreeCoveragePart;foliage:TreeCoveragePart};
export type TreeCoverageAlpha={width:number;height:number;rgba:ArrayLike<number>;cutoffByte:number};
export type TreeLodCoverageCalibration={version:string;cardScale:number;lod0AreaM2:number;lod1AreaM2:number;
  areaRatio:number;evaluations:number;setupMs:number};

/** Directions to the eye: two lateral azimuths and two raised views. */
export const TREE_LOD_COVERAGE_VIEWS:readonly (readonly [number,number,number])[]=Object.freeze([
  [1,0,0],[0,0,1],[Math.cos(Math.PI/6),Math.sin(Math.PI/6),0],[0,Math.sin(Math.PI/3),Math.cos(Math.PI/3)]].map(v=>Object.freeze(v as [number,number,number])));

function basis(direction:readonly [number,number,number]){
  if(!Array.isArray(direction)||direction.length!==3||!Number.isFinite(direction[0])||!Number.isFinite(direction[1])||!Number.isFinite(direction[2]))throw new Error('Invalid tree coverage view direction');
  const l=Math.hypot(...direction);if(!Number.isFinite(l)||!(l>0))throw new Error('Invalid tree coverage view direction');
  const fx=direction[0]/l,fy=direction[1]/l,fz=direction[2]/l;
  const right=[fz,0,-fx],rl=Math.hypot(right[0]!,right[1]!,right[2]!);if(rl>1e-6){right[0]=right[0]!/rl;right[1]=right[1]!/rl;right[2]=right[2]!/rl;}else{right[0]=1;right[1]=0;right[2]=0;}
  const up=[fy*right[2]!-fz*right[1]!,fz*right[0]!-fx*right[2]!,fx*right[1]!-fy*right[0]!];
  return {right,up};
}
/** Projected opaque area (m²) of one mesh from one direction. Depth is not
 * needed: coverage is the union of bark and alpha-tested foliage samples. */
export function treeProjectedAreaM2(mesh:TreeCoverageMesh,alpha:TreeCoverageAlpha,cardScale:number,
  direction:readonly [number,number,number],size=96,halfSizeM=12,centreHeightM=9){
  if(!Number.isInteger(size)||size<8||size>1024||!Number.isFinite(halfSizeM)||!(halfSizeM>0)||!Number.isFinite(cardScale)||!(cardScale>0)||!Number.isFinite(centreHeightM))throw new Error('Invalid tree coverage raster');
  if(!alpha||typeof alpha!=='object'||!Number.isSafeInteger(alpha.width)||alpha.width<=0||
    !Number.isSafeInteger(alpha.height)||alpha.height<=0)throw new Error('Invalid tree coverage alpha atlas dimensions');
  if(!Number.isFinite(alpha.cutoffByte))throw new Error('Invalid tree coverage alpha cutoff');
  const expectedAlphaLength=alpha.width*alpha.height*4;
  if(!Number.isSafeInteger(expectedAlphaLength)||alpha.rgba==null||alpha.rgba.length!==expectedAlphaLength)
    throw new Error('Invalid tree coverage alpha atlas RGBA length');
  const alphaMaxX=alpha.width-1,alphaMaxY=alpha.height-1;
  const {right,up}=basis(direction),covered=new Uint8Array(size*size),scale=size/(2*halfSizeM),halfRasterSize=size/2,lastPixel=size-1;let coveredCount=0;
  for(const [leafPart,part] of [[false,mesh.bark],[true,mesh.foliage]] as const){
    const n=part.position.length/3,sx=new Float32Array(n),sy=new Float32Array(n);
    for(let i=0;i<n;i++){
      const offset=i*3;let x=part.position[offset]!,y=part.position[offset+1]!,z=part.position[offset+2]!;
      if(leafPart&&part.pivot&&part.level&&part.level[i]!>3.5){
        const px=part.pivot[offset]!,py=part.pivot[offset+1]!,pz=part.pivot[offset+2]!;
        x=px+(x-px)*cardScale;y=py+(y-py)*cardScale;z=pz+(z-pz)*cardScale;
      }
      y-=centreHeightM;
      sx[i]=(x*right[0]!+y*right[1]!+z*right[2]!)*scale+halfRasterSize;sy[i]=halfRasterSize-(x*up[0]!+y*up[1]!+z*up[2]!)*scale;
    }
    const index=part.index,count=index?index.length:n,uv=part.uv;
    for(let t=0;t+2<count;t+=3){
      const a=index?index[t]!:t,b=index?index[t+1]!:t+1,c=index?index[t+2]!:t+2;
      const ax=sx[a]!,ay=sy[a]!,bx=sx[b]!,by=sy[b]!,cx=sx[c]!,cy=sy[c]!;
      const area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(Math.abs(area)<1e-9)continue;
      const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(lastPixel,Math.ceil(Math.max(ax,bx,cx)));
      const y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(lastPixel,Math.ceil(Math.max(ay,by,cy)));
      if(x0>x1||y0>y1)continue;
      let au=0,bu=0,cu=0,av=0,bv=0,cv=0;if(leafPart&&uv){const aUv=a*2,bUv=b*2,cUv=c*2;au=uv[aUv]!;bu=uv[bUv]!;cu=uv[cUv]!;av=uv[aUv+1]!;bv=uv[bUv+1]!;cv=uv[cUv+1]!;if(![au,bu,cu,av,bv,cv].every(Number.isFinite))throw new Error('Invalid tree coverage foliage UV');}
      for(let y=y0;y<=y1;y++){const rowOffset=y*size,qy=y+.5,ayQy=ay-qy,byQy=by-qy,cyQy=cy-qy;for(let x=x0;x<=x1;x++){
        const o=rowOffset+x;if(covered[o])continue;
        const qx=x+.5,cxQx=cx-qx;
        const w0=((bx-qx)*cyQy-cxQx*byQy)/area;if(w0<0)continue;
        const w1=(cxQx*ayQy-(ax-qx)*cyQy)/area;if(w1<0)continue;
        const w2=1-w0-w1;if(w2<0)continue;
        if(leafPart&&uv){
          const u=w0*au+w1*bu+w2*cu,v=w0*av+w1*bv+w2*cv;
          const tx=Math.min(alphaMaxX,Math.max(0,Math.floor((u-Math.floor(u))*alpha.width)));
          const ty=Math.min(alphaMaxY,Math.max(0,Math.floor((v-Math.floor(v))*alpha.height)));
          if(alpha.rgba[(ty*alpha.width+tx)*4+3]!<alpha.cutoffByte)continue;
        }
        covered[o]=1;coveredCount++;
      }}
    }
  }
  return coveredCount/(scale*scale);
}
function totalArea(mesh:TreeCoverageMesh,alpha:TreeCoverageAlpha,cardScale:number){
  let sum=0;
  for(let i=0;i<TREE_LOD_COVERAGE_VIEWS.length;i++)sum+=treeProjectedAreaM2(mesh,alpha,cardScale,TREE_LOD_COVERAGE_VIEWS[i]!);
  return sum;
}

/** Card scale in [1,maxScale] whose mean projected area matches LOD0. Area is
 * monotone in card scale; a bracketed secant/bisection settles in <=6 rasters. */
export function calibrateTreeLodCardScale(lod0:TreeCoverageMesh,lod1:TreeCoverageMesh,alpha:TreeCoverageAlpha,maxScale:number):TreeLodCoverageCalibration{
  if(!Number.isFinite(maxScale)||maxScale<1||maxScale>3)throw new Error('Invalid LOD card scale limit');
  const started=typeof performance!=='undefined'?performance.now():Date.now();
  const target=totalArea(lod0,alpha,1);let evaluations=0;
  const measured=new Map<number,number>();
  const evaluate=(s:number)=>{let f=measured.get(s);if(f===undefined){evaluations++;f=totalArea(lod1,alpha,s)-target;measured.set(s,f);}return f;};
  let lo=1,flo=evaluate(1),hi=maxScale,fhi=maxScale>1?evaluate(maxScale):flo,scale:number;
  if(!(target>0))scale=1;
  else if(flo>=0)scale=1;
  else if(fhi<=0)scale=maxScale;
  else{
    scale=lo;
    for(let step=0;step<4;step++){
      // Secant inside the bracket, pulled toward the midpoint for robustness.
      const secant=lo-flo*(hi-lo)/(fhi-flo);scale=.8*secant+.2*(lo+hi)/2;
      const f=evaluate(scale);
      if(Math.abs(f)<=.01*target)break;
      if(f<0){lo=scale;flo=f;}else{hi=scale;fhi=f;}
    }
  }
  const lod1Area=evaluate(scale)+target,views=TREE_LOD_COVERAGE_VIEWS.length;
  const finished=typeof performance!=='undefined'?performance.now():Date.now();
  return {version:TREE_LOD_COVERAGE_VERSION,cardScale:scale,lod0AreaM2:target/views,lod1AreaM2:lod1Area/views,
    areaRatio:target>0?lod1Area/target:1,evaluations,setupMs:finished-started};
}
