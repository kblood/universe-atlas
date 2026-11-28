const usage='Usage: node scripts/mountain-assembly-cost.mjs <world> [outFile] [mainRoot] [--l0] [--same-version]';

/** Parse CLI arguments without importing or running the cost benchmark.
 * Boolean flags may appear anywhere, and each flag may appear only once. */
export function parseMountainAssemblyCostArgs(args){
  const positionals=[],flags=new Set();
  for(const arg of args){
    if(arg.startsWith('--')){
      if(arg!=='--l0'&&arg!=='--same-version')throw new Error(`Unknown flag: ${arg}\n${usage}`);
      if(flags.has(arg))throw new Error(`Duplicate flag: ${arg}\n${usage}`);
      flags.add(arg);
    }else{
      positionals.push(arg);
      if(positionals.length>3)throw new Error(`Expected <world> and at most two optional paths\n${usage}`);
    }
  }
  const [worldName,out='test-results/mountains/assembly-2/cost.json',mainRoot='C:/LLM/IWSDK/universe-atlas']=positionals;
  if(!worldName?.trim())throw new Error(`Missing required world\n${usage}`);
  return {worldName,out,mainRoot,l0:flags.has('--l0'),sameVersion:flags.has('--same-version')};
}
