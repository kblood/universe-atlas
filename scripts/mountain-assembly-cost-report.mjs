import {randomUUID} from 'node:crypto';
import {rmSync, renameSync, writeFileSync} from 'node:fs';
import path from 'node:path';

export function stageMountainAssemblyCostRow(report,key,identity){
  if(!report||typeof report!=='object'||Array.isArray(report)||typeof key!=='string'||!key||!identity||typeof identity!=='object'||Array.isArray(identity))
    throw new Error('Invalid Mountain Assembly Cost report row');
  return {...report,[key]:{...identity,complete:false}};
}

export function completeMountainAssemblyCostRow(report,key,result){
  const staged=report?.[key];
  if(!staged||staged.complete!==false||!result||typeof result!=='object'||Array.isArray(result))
    throw new Error('Mountain Assembly Cost row is not staged');
  const conflicts=Object.keys(staged).filter(field=>field!=='complete'&&Object.hasOwn(result,field)&&!Object.is(result[field],staged[field]));
  if(conflicts.length)throw new Error(`Mountain Assembly Cost result identity mismatch: ${conflicts.join(', ')}`);
  return {...report,[key]:{...result,...staged,complete:true}};
}

/** Write a cost report through a same-directory temporary file so an interrupted
 * serialization or rename cannot truncate the previous completed measurements. */
export function writeMountainAssemblyCostReport(filename,report,io={}){
  if(typeof filename!=='string'||!filename.trim()||!report||typeof report!=='object'||Array.isArray(report))
    throw new Error('Invalid Mountain Assembly Cost report destination or data');
  const rename=io.rename??renameSync,writeFile=io.writeFile??writeFileSync,remove=io.remove??rmSync;
  if(typeof rename!=='function'||typeof writeFile!=='function'||typeof remove!=='function')
    throw new Error('Invalid Mountain Assembly Cost report file operations');
  const serialized=JSON.stringify(report,null,1);
  if(typeof serialized!=='string')throw new Error('Mountain Assembly Cost report is not serializable');
  const target=path.resolve(filename),temporary=path.join(path.dirname(target),`.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`);
  try{
    writeFile(temporary,serialized+'\n',{flag:'wx'});
    rename(temporary,target);
  }catch(error){
    try{remove(temporary,{force:true});}
    catch(cleanupError){
      const incomplete=new AggregateError([error,cleanupError],`Mountain Assembly Cost report replacement failed; temporary report remains at ${temporary}.`);
      incomplete.code='ERR_MOUNTAIN_REPORT_TEMP_CLEANUP';
      throw incomplete;
    }
    throw error;
  }
  return target;
}
