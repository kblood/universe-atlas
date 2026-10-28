/** Pure, bounded inspection before handing embedded image bytes to a browser
 * decoder. No URI handling, image decoding, filesystem or renderer dependency. */
export const SPECIMEN_IMAGE_LIMITS=Object.freeze({images:16,textures:16,samplers:16,dimension:2048,
  pixels:8_000_000,encodedBytes:16*1024*1024,chunks:4096});
export const SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION='atlas-species-static-textured-preview-1';
export type SpecimenEmbeddedImage=Readonly<{byteOffset:number;byteLength:number;mimeType:'image/png'|'image/jpeg';width:number;height:number}>;
export type SpecimenEmbeddedTexture=Readonly<{source:number;magFilter:number;minFilter:number;wrapS:number;wrapT:number}>;
export type SpecimenGlbPreviewProfile=Readonly<{version:typeof SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION;
  sceneIndex:number;sceneCount:number;
  images:readonly SpecimenEmbeddedImage[];textures:readonly SpecimenEmbeddedTexture[];
  accessorBytes:number;animationBytes:number;nodeCount:number;primitiveCount:number;vertexCount:number;drawElementCount:number;
  imagePixels:number;texturePixels:number;estimatedPreviewBytes:number}>;
const fail=(message:string):never=>{throw new TypeError(`Illustrative specimen image: ${message}`);};
const crcTable=Uint32Array.from({length:256},(_,index)=>{
  let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;
});
function dimensions(width:number,height:number):{width:number;height:number} {
  if(!width||!height||width>SPECIMEN_IMAGE_LIMITS.dimension||height>SPECIMEN_IMAGE_LIMITS.dimension)fail('dimensions must be 1..2048 pixels');
  return {width,height};
}
function png(bytes:Uint8Array):{width:number;height:number} {
  const signature=[137,80,78,71,13,10,26,10];
  if(bytes.length<57||signature.some((byte,index)=>bytes[index]!==byte))fail('PNG signature or length invalid');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),seen=new Set<string>();
  let offset=8,count=0,width=0,height=0,data=false,dataEnded=false;
  while(offset<bytes.length){
    if(++count>SPECIMEN_IMAGE_LIMITS.chunks||offset+12>bytes.length)fail('PNG chunk count or header bounds exceeded');
    const length=view.getUint32(offset),end=offset+12+length;
    if(end>bytes.length)fail('PNG chunk exceeds embedded image');
    const name=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    let crc=0xffffffff;
    for(let at=offset+4;at<end-4;at++)crc=crcTable[(crc^bytes[at]!)&255]!^(crc>>>8);
    if(((crc^0xffffffff)>>>0)!==view.getUint32(end-4))fail('PNG chunk CRC mismatch');
    if(!seen.size&&name!=='IHDR')fail('PNG must start with IHDR');
    if(name==='IHDR'){
      if(seen.size||length!==13)fail('PNG requires one 13-byte IHDR');
      width=view.getUint32(offset+8);height=view.getUint32(offset+12);dimensions(width,height);
      if(bytes[offset+16]!==8||![2,6].includes(bytes[offset+17]!)||bytes[offset+18]!==0||bytes[offset+19]!==0||bytes[offset+20]!==0)fail('only noninterlaced 8-bit RGB/RGBA PNG is supported');
    }else if(name==='IDAT'){
      if(dataEnded)fail('PNG image data chunks must be contiguous');data=true;
    }else if(name==='IEND'){
      if(!data||length!==0||end!==bytes.length)fail('PNG requires terminal IEND after image data, without trailing bytes');
      return {width,height};
    }else{
      // Restrict metadata to fixed-size declarations. Compressed text, ICC,
      // Exif, APNG, palettes and unknown chunks never reach the native decoder.
      const sizes:Record<string,number>={sRGB:1,gAMA:4,cHRM:32,pHYs:9};
      if(!Object.hasOwn(sizes,name)||length!==sizes[name]||seen.has(name)||data)fail('unsupported, repeated or misplaced PNG metadata chunk');
      if(name==='sRGB'&&bytes[offset+8]!>3||name==='gAMA'&&view.getUint32(offset+8)===0||name==='pHYs'&&bytes[offset+16]!>1)fail('invalid PNG metadata declaration');
    }
    if(data&&name!=='IDAT')dataEnded=true;
    seen.add(name);offset=end;
  }
  return fail('PNG is missing IEND');
}
function jpeg(bytes:Uint8Array):{width:number;height:number} {
  if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8)fail('JPEG must start with SOI');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let offset=2,count=0,width=0,height=0;const components=new Set<number>();
  const quantization=new Set<number>(),frameTables=new Set<number>(),huffman=new Set<number>();let restart=false;
  while(offset<bytes.length){
    if(++count>SPECIMEN_IMAGE_LIMITS.chunks||bytes[offset++]!==0xff)fail('JPEG marker count or prefix invalid');
    while(bytes[offset]===0xff)offset++;
    const marker=bytes[offset++];
    if(marker===undefined||offset+2>bytes.length)fail('truncated JPEG marker');
    const length=view.getUint16(offset),start=offset+2,end=offset+length;
    if(length<2||end>bytes.length)fail('JPEG segment bounds invalid');
    if(marker===0xc0){
      if(width||length<11||bytes[start]!==8)fail('require one 8-bit baseline JPEG frame');
      height=view.getUint16(start+1);width=view.getUint16(start+3);dimensions(width,height);
      const size=bytes[start+5]!;
      if(![1,3].includes(size)||length!==8+3*size)fail('JPEG supports one or three frame components');
      let samplingUnits=0;
      for(let at=start+6;at<end;at+=3){
        const id=bytes[at]!,sampling=bytes[at+1]!;
        if(components.has(id)||(sampling>>>4)<1||(sampling>>>4)>4||(sampling&15)<1||(sampling&15)>4||bytes[at+2]!>3)fail('invalid JPEG frame component');
        components.add(id);frameTables.add(bytes[at+2]!);samplingUnits+=(sampling>>>4)*(sampling&15);
      }
      if(samplingUnits>10)fail('baseline JPEG sampling units per MCU exceed ten');
    }else if(marker===0xdb){
      let at=start;
      while(at<end){const table=bytes[at++]!;if(table>3||at+64>end||quantization.has(table))fail('unsupported JPEG quantization table');quantization.add(table);at+=64;}
      if(at!==end||start===end)fail('invalid JPEG quantization segment');
    }else if(marker===0xc4){
      let at=start;
      while(at<end){
        const table=bytes[at++]!;
        if(![0,1].includes(table>>>4)||(table&15)>3||at+16>end||huffman.has(table))fail('unsupported JPEG Huffman table');
        let symbols=0;for(let index=0;index<16;index++)symbols+=bytes[at++]!;
        if(!symbols||symbols>256||at+symbols>end)fail('invalid JPEG Huffman symbols');
        huffman.add(table);at+=symbols;
      }
      if(at!==end||start===end)fail('invalid JPEG Huffman segment');
    }else if(marker===0xdd){
      if(length!==4||restart)fail('invalid or repeated JPEG restart interval');restart=true;
    }else if(marker===0xe0){
      if(length<16||String.fromCharCode(...bytes.subarray(start,start+5))!=='JFIF\0'||length!==16+3*bytes[start+12]!*bytes[start+13]!)fail('only bounded JFIF JPEG application metadata is supported');
    }else if(marker===0xda){
      const size=bytes[start]!;
      if(!width||size!==components.size||length!==6+2*size||[...frameTables].some(table=>!quantization.has(table))||!huffman.size)fail('require one complete baseline JPEG scan');
      const selected=new Set<number>();
      for(let at=start+1;at<end-3;at+=2){
        const id=bytes[at]!,tables=bytes[at+1]!;
        if(!components.has(id)||selected.has(id)||!huffman.has(tables>>>4)||!huffman.has(0x10+(tables&15)))fail('invalid JPEG scan component/table reference');selected.add(id);
      }
      if(bytes[end-3]!==0||bytes[end-2]!==63||bytes[end-1]!==0)fail('only a single sequential baseline JPEG scan is supported');
      // Walk the bounded entropy stream; stuffed bytes and restart markers are
      // allowed, while another scan/frame or trailing image is rejected.
      let at=end;
      while(at<bytes.length){
        if(bytes[at++]!==0xff)continue;
        while(bytes[at]===0xff)at++;
        const next=bytes[at++];if(next===0)continue;
        if(next!==undefined&&next>=0xd0&&next<=0xd7&&restart)continue;
        if(next===0xd9&&at===bytes.length)return {width,height};
        fail('unsupported JPEG entropy marker, additional scan or trailing data');
      }
      fail('JPEG is missing terminal EOI');
    }else fail('only static single-scan baseline JPEG with JFIF metadata is supported');
    offset=end;
  }
  return fail('JPEG is missing its image scan');
}
export function inspectSpecimenImage(bytes:Uint8Array,mimeType:'image/png'|'image/jpeg'):{width:number;height:number} {
  if(!bytes.length||bytes.length>SPECIMEN_IMAGE_LIMITS.encodedBytes)fail('encoded image exceeds 16 MiB');
  if(mimeType!=='image/png'&&mimeType!=='image/jpeg')fail('unsupported embedded image MIME type');
  return mimeType==='image/png'?png(bytes):jpeg(bytes);
}
