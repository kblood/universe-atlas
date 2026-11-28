import {inflateSync} from 'node:zlib';

const pngSignature=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const crcTable=new Uint32Array(256);
for(let n=0;n<crcTable.length;n++){
  let value=n;
  for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;
  crcTable[n]=value>>>0;
}
function crc32(bytes){
  let value=0xffffffff;
  for(const byte of bytes)value=crcTable[(value^byte)&255]^(value>>>8);
  return(value^0xffffffff)>>>0;
}

/** Minimal non-interlaced 8-bit PNG decoder for asset tests: RGB inputs are opaque; RGBA uses explicit alpha. */
export function decodePngRgba(bytes){
  const buffer=Buffer.from(bytes.buffer??bytes,bytes.byteOffset??0,bytes.byteLength??bytes.length);
  if(buffer.length<pngSignature.length||!buffer.subarray(0,pngSignature.length).equals(pngSignature))throw new Error('Not a PNG');
  let offset=pngSignature.length,width=0,height=0,type=0,seenHeader=false,seenPalette=false,seenData=false,dataEnded=false,seenEnd=false,dataLength=0;const idat=[];
  while(offset<buffer.length){
    if(buffer.length-offset<12)throw new Error('Truncated PNG chunk');
    const length=buffer.readUInt32BE(offset),name=buffer.toString('ascii',offset+4,offset+8);
    if(!/^[A-Za-z]{4}$/.test(name)||name[2]!==name[2].toUpperCase())throw new Error('Invalid PNG chunk name');
    if(length>buffer.length-offset-12)throw new Error('Truncated PNG chunk');
    const dataStart=offset+8,dataEnd=dataStart+length,data=buffer.subarray(dataStart,dataEnd);
    if(crc32(buffer.subarray(offset+4,dataEnd))!==buffer.readUInt32BE(dataEnd))throw new Error(`Invalid PNG ${name} chunk checksum`);
    if(!seenHeader&&name!=='IHDR')throw new Error('PNG IHDR must be first');
    if(name==='IHDR'){
      if(seenHeader||length!==13)throw new Error('Invalid PNG header');
      seenHeader=true;
      width=data.readUInt32BE(0);height=data.readUInt32BE(4);type=data[9];
      if(!width||!height||data[8]!==8||![2,6].includes(type)||data[10]!==0||data[11]!==0||data[12]!==0)throw new Error('Unsupported PNG layout');
    }else if(name==='tRNS'){
      throw new Error('Unsupported PNG transparency chunk (tRNS)');
    }else if(name==='PLTE'){
      if(seenPalette||seenData||!length||length>768||length%3!==0)throw new Error('Invalid PNG palette chunk');
      seenPalette=true;
    }else if(name==='IDAT'){
      if(dataEnded)throw new Error('PNG IDAT chunks must be consecutive');
      seenData=true;dataLength+=length;idat.push(data);
    }else if(name==='IEND'){
      if(length!==0||!seenData||dataLength===0)throw new Error('Invalid PNG end chunk');
      offset+=12;
      if(offset!==buffer.length)throw new Error('Unexpected data after PNG end');
      seenEnd=true;break;
    }else{
      if(seenData)dataEnded=true;
      if(name[0]===name[0].toUpperCase())throw new Error('Unsupported PNG critical chunk');
    }
    offset+=12+length;
  }
  if(!seenHeader||!seenData||!seenEnd)throw new Error('Incomplete PNG image');
  const channels=type===6?4:3,stride=width*channels,decodedSize=height*(1+stride);
  if(!Number.isSafeInteger(decodedSize))throw new Error('Invalid PNG decoded data size');
  const raw=inflateSync(Buffer.concat(idat));
  if(raw.length!==decodedSize)throw new Error('Invalid PNG decoded data size');
  const out=new Uint8ClampedArray(width*height*4);
  let previous=new Uint8Array(stride),row=new Uint8Array(stride);
  for(let y=0;y<height;y++){
    const filter=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1));
    if(filter>4)throw new Error('Invalid PNG scanline filter');
    for(let i=0;i<stride;i++){
      const a=i>=channels?row[i-channels]:0,b=previous[i],c=i>=channels?previous[i-channels]:0;
      let predictor=0;
      if(filter===1)predictor=a;else if(filter===2)predictor=b;else if(filter===3)predictor=(a+b)>>1;
      else if(filter===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);predictor=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
      row[i]=(line[i]+predictor)&255;
    }
    for(let x=0;x<width;x++){
      const o=(y*width+x)*4;out[o]=row[x*channels];out[o+1]=row[x*channels+1];out[o+2]=row[x*channels+2];out[o+3]=channels===4?row[x*channels+3]:255;
    }
    [previous,row]=[row,previous];
  }
  return {width,height,data:out};
}
