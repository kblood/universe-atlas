import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,relative,resolve,isAbsolute} from 'node:path';
import {validateContractValue} from './contract.mjs';
import {workspaceRoot} from './path-policy.mjs';

function canonical(p) {
  if(existsSync(p)) return realpathSync(p);
  const parent=dirname(p);
  return parent===p?p:resolve(canonical(parent),relative(parent,p));
}
export async function prepareSmallCraftV2Authoring(args) {
  const values={};
  for(let i=0;i<args.length;i+=2) {
    const key=args[i];
    if(!['--input','--output'].includes(key)||values[key]||!args[i+1]||args[i+1].startsWith('--')) throw new Error('small-craft-kit-v2 accepts exactly --input brief.json --output fresh-directory');
    values[key]=args[i+1];
  }
  if(!values['--input']||!values['--output']) throw new Error('small-craft-kit-v2 requires input and output');
  const reviewRoot=canonical(resolve(workspaceRoot,'Assets/_assetctl'));
  const paths={};
  for(const key of ['--input','--output']) {
    const p=canonical(resolve(values[key]));
    const rel=relative(reviewRoot,p);
    if(!rel||rel.startsWith('..')||isAbsolute(rel)) throw new Error('small-craft-kit-v2 paths must stay under Assets/_assetctl');
    paths[key]=p;
  }
  if(existsSync(paths['--output'])) throw new Error('small-craft-kit-v2 requires a fresh directory');
  const bytes=readFileSync(paths['--input']);
  const brief=JSON.parse(bytes.toString('utf8'));
  const report=await validateContractValue('asset-brief',brief,paths['--input']);
  if(!report.valid) throw new Error(`invalid small craft brief: ${JSON.stringify(report.errors)}`);
  if(brief.id!=='ship-lab-small-craft-v2'||brief.kind!=='environment-kit'||brief.provenance.generator?.version!=='ship-lab-small-craft-author-2'||brief.provenance.generator?.provider!=='blender-authored'||brief.provenance.seed!==25102026) throw new Error('small-craft-kit-v2 requires the fixed version-2 brief');
  return {args:['--input',paths['--input'],'--output',paths['--output'],'--brief-sha256',createHash('sha256').update(bytes).digest('hex')]};
}
