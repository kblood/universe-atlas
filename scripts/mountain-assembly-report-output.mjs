import {lstatSync,renameSync,writeFileSync} from 'node:fs';
import {basename,dirname,extname,join} from 'node:path';

function existingStat(path){
  try{return lstatSync(path);}
  catch(error){if(error?.code==='ENOENT')return undefined;throw error;}
}

export function startMountainSummitsReport(reportPath,initialReport,now=new Date()){
  if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw new TypeError('report archive timestamp must be a valid Date');
  const serialized=JSON.stringify(initialReport,null,1);
  if(serialized===undefined)throw new TypeError('initial report must be JSON serializable');
  const current=existingStat(reportPath);
  if(current){
    if(!current.isFile())throw new Error(`existing report path is not a regular file: ${reportPath}`);
    const extension=extname(reportPath),stem=basename(reportPath,extension),stamp=now.toISOString().replace(/[-:.]/g,'');
    let archivedPath,suffix=0;
    do{
      archivedPath=join(dirname(reportPath),`${stem}.previous-${stamp}${suffix?`-${suffix}`:''}${extension}`);
      suffix++;
    }while(existingStat(archivedPath));
    renameSync(reportPath,archivedPath);
  }
  writeFileSync(reportPath,`${serialized}\n`);
}
