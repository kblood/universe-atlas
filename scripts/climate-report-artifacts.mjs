import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import path from 'node:path';

const outputName=value=>{
  if(typeof value!=='string'||! /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)||value==='.'||value==='..')
    throw new TypeError(`Invalid climate report artifact name: ${String(value)}`);
  return value;
};
function requirePortableUniqueNames(names){
  const keys=new Set();
  for(const name of names){
    const key=name.toLowerCase();
    if(keys.has(key))throw new TypeError('Climate report artifact names must be unique without regard to case.');
    keys.add(key);
  }
}

/** Reject duplicate JSON members before parsers collapse provenance identity to the last value. */
function parseUniqueJson(source){
  let index=0;
  const invalid=(message='invalid JSON')=>{throw new TypeError(message);};
  const whitespace=()=>{while(source[index]===' '||source[index]==='\t'||source[index]==='\r'||source[index]==='\n')index++;};
  const string=()=>{
    if(source[index]!=='"')invalid();
    const start=index++;
    while(index<source.length){
      const character=source[index++];
      if(character==='\\'){index++;continue;}
      if(character==='"'){
        try{return JSON.parse(source.slice(start,index));}catch{invalid();}
      }
    }
    invalid();
  };
  const value=depth=>{
    if(depth>32)invalid('JSON metadata nesting exceeds 32 levels');
    whitespace();
    if(source[index]==='{'){
      index++;whitespace();const keys=new Set();
      if(source[index]==='}'){index++;return;}
      while(true){
        const key=string();
        if(keys.has(key))invalid('duplicate JSON object key');
        keys.add(key);whitespace();
        if(source[index]!==':')invalid();
        index++;value(depth+1);whitespace();
        if(source[index]===','){index++;whitespace();continue;}
        if(source[index]==='}'){index++;return;}
        invalid();
      }
    }
    if(source[index]==='['){
      index++;whitespace();
      if(source[index]===']'){index++;return;}
      while(true){
        value(depth+1);whitespace();
        if(source[index]===','){index++;whitespace();continue;}
        if(source[index]===']'){index++;return;}
        invalid();
      }
    }
    if(source[index]==='"'){string();return;}
    const start=index;
    while(index<source.length&&!/[\s,}\]]/.test(source[index]))index++;
    if(index===start)invalid();
  };
  value(0);whitespace();
  if(index!==source.length)invalid();
  return JSON.parse(source);
}

/** Bind staged report payloads to their source fingerprint without self-hashing the manifest. */
export function climateReportArtifactManifest(directory,names,provenanceSha256){
  if(!Array.isArray(names)||!names.length)throw new TypeError('Climate report artifact manifest requires files.');
  if(typeof provenanceSha256!=='string'||! /^[0-9a-f]{64}$/.test(provenanceSha256))
    throw new TypeError('Climate report artifact manifest requires a SHA-256 provenance fingerprint.');
  const unique=names.map(outputName);
  requirePortableUniqueNames(unique);
  const files=unique.sort().map(name=>{
    const filename=path.join(directory,name),stat=lstatSync(filename);
    if(!stat.isFile()||stat.isSymbolicLink())throw new TypeError(`Climate report artifact must be a regular file: ${filename}`);
    const bytes=readFileSync(filename);
    return {name,bytes:bytes.byteLength,sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  return {schema:'universe-atlas.climate-report-artifacts',version:1,provenanceSha256,files};
}

/** Verify that a promoted report directory is one complete, manifest-bound generation. */
export function verifyClimateReportArtifactManifest(directory){
  const manifestPath=path.join(directory,'artifact-manifest.json'),manifestStat=lstatSync(manifestPath);
  if(!manifestStat.isFile()||manifestStat.isSymbolicLink())throw new TypeError(`Climate report artifact manifest must be a regular file: ${manifestPath}`);
  let manifest;
  try{manifest=parseUniqueJson(readFileSync(manifestPath,'utf8'));}
  catch(error){throw new TypeError(`Climate report artifact manifest is not valid JSON: ${error instanceof Error?error.message:String(error)}`);}
  if(!manifest||manifest.schema!=='universe-atlas.climate-report-artifacts'||manifest.version!==1||
    typeof manifest.provenanceSha256!=='string'||! /^[0-9a-f]{64}$/.test(manifest.provenanceSha256)||
    !Array.isArray(manifest.files)||!manifest.files.length)
    throw new TypeError('Climate report artifact manifest has an unsupported or invalid structure.');
  const rows=manifest.files.map(row=>{
    if(!row||typeof row!=='object'||Array.isArray(row))throw new TypeError('Climate report artifact manifest contains an invalid file row.');
    const name=outputName(row.name);
    if(!Number.isSafeInteger(row.bytes)||row.bytes<0||typeof row.sha256!=='string'||! /^[0-9a-f]{64}$/.test(row.sha256))
      throw new TypeError(`Climate report artifact manifest contains invalid identity for ${name}.`);
    return {name,bytes:row.bytes,sha256:row.sha256};
  });
  requirePortableUniqueNames(rows.map(row=>row.name));
  if(rows.some((row,index)=>index>0&&rows[index-1].name>=row.name))
    throw new TypeError('Climate report artifact manifest names must be unique and sorted.');
  const byName=new Map(rows.map(row=>[row.name,row]));
  if(!byName.has('report.json')||!byName.has('report.txt')||!byName.has('contact-sheet.png'))
    throw new TypeError('Climate report artifact manifest is missing a required report file.');
  const reportPath=path.join(directory,'report.json');
  let report;
  try{report=parseUniqueJson(readFileSync(reportPath,'utf8'));}
  catch(error){throw new TypeError(`Climate report JSON is not valid: ${error instanceof Error?error.message:String(error)}`);}
  if(report?.provenance?.sha256!==manifest.provenanceSha256||report?.artifactManifest!=='artifact-manifest.json'||
    !Array.isArray(report.pngs)||!report.contactSheet||report.contactSheet.file!=='contact-sheet.png')
    throw new TypeError('Climate report identity does not match its artifact manifest.');
  if(report.pngs.length===0||report.pngs.some(row=>!row||typeof row!=='object'||Array.isArray(row)||
    !Array.isArray(row.files)||row.files.length===0))
    throw new TypeError('Climate report JSON contains an invalid PNG inventory.');
  const referenced=['report.json','report.txt','contact-sheet.png',...report.pngs.flatMap(row=>Array.isArray(row?.files)?row.files:[])].map(outputName).sort();
  if(referenced.length!==byName.size||referenced.some((name,index)=>name!==rows[index]?.name))
    throw new TypeError('Climate report payload list does not match its artifact manifest.');
  for(const row of rows){
    const filename=path.join(directory,row.name),stat=lstatSync(filename);
    if(!stat.isFile()||stat.isSymbolicLink())throw new TypeError(`Climate report artifact must be a regular file: ${filename}`);
    const bytes=readFileSync(filename);
    const sha256=createHash('sha256').update(bytes).digest('hex');
    if(bytes.byteLength!==row.bytes||sha256!==row.sha256)
      throw new Error(`Climate report artifact identity mismatch: ${row.name}`);
  }
  return {provenanceSha256:manifest.provenanceSha256,files:rows};
}
