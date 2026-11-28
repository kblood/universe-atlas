import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {withGpuLock} from './helpers/gpu-lock.mjs';
import {createServer} from 'vite';
const root=fileURLToPath(new URL('../',import.meta.url)),out=resolve(root,'test-results','animal-palette-upload',new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(out,{recursive:true});let server;let report={ok:false};
const errorText=error=>{try{return String(error?.stack??error);}catch{return 'Unable to format error';}};
let failureRecorded=false,firstFailure;
const recordFailure=error=>{process.exitCode=1;if(!failureRecorded){failureRecorded=true;firstFailure=errorText(error);}if(!report||typeof report!=='object')report={ok:false};try{report.ok=false;report.failure=firstFailure;}catch{report={ok:false,failure:firstFailure};}};
try{server=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:false},logLevel:'warn'});await server.listen();const base=server.resolvedUrls.local[0];await withGpuLock({owner:'animal-palette-upload-native',timeoutMs:600000,retryMs:10000},async()=>{
 const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu']});
 let operationFailed=false;
 try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto(new URL('tests/animal-palette-upload.html',base).href);await page.waitForFunction(()=>window.__paletteUpload?.ready,{},{timeout:90000});report=await page.evaluate(()=>window.__paletteUpload);report.errors=errors;if(!report.ok||errors.length)throw new Error(JSON.stringify(report));await page.screenshot({path:resolve(out,'native.png')});}catch(error){operationFailed=true;throw error;}finally{try{await browser.close();}catch(error){if(!operationFailed)throw error;}}
});}catch(error){recordFailure(error);}finally{
 try{await server?.close();}catch(error){recordFailure(error);}
 try{await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}catch(error){recordFailure(error);}
 try{console.log(JSON.stringify({out,...report}));}catch(error){recordFailure(error);try{console.log(JSON.stringify({out,ok:false,failure:report.failure}));}catch{}}
}
