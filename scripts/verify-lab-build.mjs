// Verify that the local Lab Center destinations exist in an already built Vite output.
// This never builds, deletes, publishes, or contacts the output directory.
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { creatureKitReceiptIdentity } from './creature-kit-receipt-identity.mjs';

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const requireValue=(condition,message)=>{if(!condition)throw new Error(message);};
const spaceshipFiles=[
  {name:'Spacecraft runtime GLB',sourcePath:'Assets/spaceship/v1/spacecraft-kit.glb',publicPath:'public/assets/spaceship/spacecraft-kit.glb',builtPath:'assets/spaceship/spacecraft-kit.glb'},
  {name:'Spacecraft asset manifest',sourcePath:'public/assets/spaceship/spacecraft-kit.glb.asset.json',publicPath:'public/assets/spaceship/spacecraft-kit.glb.asset.json',builtPath:'assets/spaceship/spacecraft-kit.glb.asset.json'},
  {name:'Spacecraft module sidecar',sourcePath:'Assets/spaceship/v1/spacecraft-kit.modules.json',publicPath:'public/assets/spaceship/spacecraft-kit.modules.json',builtPath:'assets/spaceship/spacecraft-kit.modules.json'},
];
const animalLabReceiptPath='vendor/creature-kit/LAB.json';
const animalLabRoot='public/animal-lab';
function repositoryPath(value){
  requireValue(typeof value==='string'&&value.length>0&&!value.includes('\\')&&!/[\x00-\x1f?#:]/.test(value),`Invalid repository path: ${value}`);
  requireValue(!path.posix.isAbsolute(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..'),`Unsafe repository path: ${value}`);
  return value;
}
function outputFile(directory,relative){
  const filename=path.join(directory,repositoryPath(relative));
  const resolved=realpathSync(filename),inside=path.relative(directory,resolved);
  requireValue(inside!== '..'&&!inside.startsWith(`..${path.sep}`)&&!path.isAbsolute(inside),`Built path escapes output directory: ${relative}`);
  requireValue(statSync(resolved).isFile(),`Built destination is not a file: ${relative}`);
  return filename;
}
function repositoryFile(relative){
  const filename=path.join(root,repositoryPath(relative)),resolved=realpathSync(filename),inside=path.relative(root,resolved);
  requireValue(inside!=='..'&&!inside.startsWith(`..${path.sep}`)&&!path.isAbsolute(inside),`Repository source escapes root: ${relative}`);
  requireValue(statSync(resolved).isFile(),`Repository source is not a file: ${relative}`);
  return filename;
}
function checkoutFile(checkoutRoot,relative,label){
  const filename=path.join(checkoutRoot,repositoryPath(relative)),resolved=realpathSync(filename),inside=path.relative(checkoutRoot,resolved);
  requireValue(inside!=='..'&&!inside.startsWith(`..${path.sep}`)&&!path.isAbsolute(inside),`${label} source escapes checkout: ${relative}`);
  requireValue(statSync(resolved).isFile(),`${label} source is not a file: ${relative}`);
  return filename;
}
function standaloneShipLabRoot(){
  const candidate=realpathSync(path.resolve(root,'..','ship-lab'));
  requireValue(statSync(candidate).isDirectory(),'Configured Ship Lab sibling is not a directory');
  const gitRoot=spawnSync('git',['-C',candidate,'rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'});
  if(gitRoot.error)throw gitRoot.error;
  requireValue(gitRoot.status===0,gitRoot.stderr||'Configured Ship Lab sibling is not a Git repository');
  requireValue(realpathSync(gitRoot.stdout.trim())===candidate,'Configured Ship Lab sibling is not an independent Git root');
  return candidate;
}
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
function htmlAttributes(source){
  const result=Object.create(null);
  let rest=source.trim().replace(/\/$/,'').trim();
  while(rest){
    const match=/^([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?\s*/.exec(rest);
    requireValue(match,`Unsupported built HTML attributes: ${rest.slice(0,80)}`);
    const name=match[1].toLowerCase();
    requireValue(!Object.hasOwn(result,name),`Duplicate built HTML attribute: ${name}`);
    result[name]=match[2]??match[3]??match[4]??'';
    rest=rest.slice(match[0].length);
  }
  return result;
}
function htmlReference(value){
  return value.replace(/&([^;\s]+);/g,(_match,entity)=>{
    const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'};
    if(Object.hasOwn(named,entity))return named[entity];
    const numeric=/^#(\d+)$/.exec(entity)??/^#x([\da-f]+)$/i.exec(entity);
    requireValue(numeric,`Unsupported HTML character reference: &${entity};`);
    const code=Number.parseInt(numeric[1],entity[1]?.toLowerCase()==='x'?16:10);
    requireValue(code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff),'Invalid HTML character reference');
    return String.fromCodePoint(code);
  });
}
/** Reject duplicate metadata keys before JSON.parse chooses a reader-specific winner. */
function parseUniqueJson(source){
  let index=0;
  const invalid=(message='invalid JSON')=>{throw new Error(message);};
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
function htmlDependencies(html){
  const references=[];
  // Read generated script/link tags, skipping comments and raw script/style contents.
  const tags=/<!--[\s\S]*?-->|<(script|style)\b((?:"[^"]*"|'[^']*'|[^'">])*)>[\s\S]*?<\/\1\s*>|<link\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  for(const tag of html.matchAll(tags)){
    if(tag[0].startsWith('<!--')||tag[1]?.toLowerCase()==='style')continue;
    const attrs=htmlAttributes(tag[2]??tag[3]);
    if(tag[1]){
      if(attrs.type?.toLowerCase()==='module'&&Object.hasOwn(attrs,'src'))references.push({kind:'module',url:htmlReference(attrs.src)});
    }else{
      const rel=(attrs.rel??'').toLowerCase().split(/\s+/);
      if(Object.hasOwn(attrs,'href'))for(const kind of ['modulepreload','stylesheet']){
        if(rel.includes(kind))references.push({kind,url:htmlReference(attrs.href)});
      }
    }
  }
  return references;
}
function emittedModuleImports(source,builtPath){
  const parsed=ts.createSourceFile(builtPath,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),references=[];
  const visit=node=>{
    if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)){
      if(node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))references.push(node.moduleSpecifier.text);
    }else if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword
      &&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0]))references.push(node.arguments[0].text);
    ts.forEachChild(node,visit);
  };
  visit(parsed);
  return references;
}
function verifyHtmlDependencies(directory,builtPath,html,requireModule,errors){
  const dependencies=[],origin='https://build-output.invalid';
  const visitedModules=new Set();
  const verifyModuleClosure=modulePath=>{
    if(visitedModules.has(modulePath))return;
    visitedModules.add(modulePath);
    let source;
    try{source=readFileSync(outputFile(directory,modulePath),'utf8');}
    catch(error){errors.push(`${modulePath}: ${error instanceof Error?error.message:String(error)}`);return;}
    for(const specifier of emittedModuleImports(source,modulePath)){
      const reference={kind:'module-import',url:specifier};
      try{
        requireValue(specifier.trim()===specifier&&specifier.length>0&&!/[\\\x00-\x20\x7f]/.test(specifier),'Invalid emitted module import');
        // Bare specifiers need an import map/runtime resolver, while explicit URL imports are outside this local verifier.
        if(!specifier.startsWith('.')&&!specifier.startsWith('/')){
          dependencies.push({...reference,status:'external-not-checked'});continue;
        }
        const url=new URL(specifier,new URL(modulePath,`${origin}/`));
        if(url.origin!==origin){dependencies.push({...reference,status:'external-not-checked'});continue;}
        const relative=decodeURIComponent(url.pathname.slice(1));
        outputFile(directory,relative);
        dependencies.push({...reference,builtPath:relative,status:'present'});
        if(/\.m?js$/i.test(relative))verifyModuleClosure(relative);
      }catch(error){
        dependencies.push({...reference,status:'missing-or-invalid'});
        errors.push(`${modulePath} import ${JSON.stringify(specifier)}: ${error instanceof Error?error.message:String(error)}`);
      }
    }
  };
  let moduleEntries=0;
  for(const reference of htmlDependencies(html)){
    try{
      requireValue(reference.url.trim()===reference.url&&reference.url.length>0&&!/[\\\x00-\x20\x7f]/.test(reference.url),'Invalid dependency URL');
      const url=new URL(reference.url,new URL(builtPath,`${origin}/`));
      if(url.origin!==origin){
        dependencies.push({...reference,status:'external-not-checked'});
        continue;
      }
      const relative=decodeURIComponent(url.pathname.slice(1));
      outputFile(directory,relative);
      if(reference.kind==='module'&&/\.m?js$/i.test(relative)){moduleEntries++;verifyModuleClosure(relative);}
      dependencies.push({...reference,builtPath:relative,status:'present'});
    }catch(error){
      dependencies.push({...reference,status:'missing-or-invalid'});
      errors.push(`${builtPath} reference ${JSON.stringify(reference.url)}: ${error instanceof Error?error.message:String(error)}`);
    }
  }
  if(requireModule&&moduleEntries===0)errors.push(`${builtPath}: Missing emitted local module entry (.js or .mjs)`);
  return dependencies;
}
function verifyStandaloneShipLab(directory){
  const pages=['ship-lab.html','spaceship-lab.html'],rows=[],assets=[],errors=[];
  let sourceRoot;
  try{sourceRoot=standaloneShipLabRoot();}
  catch(error){errors.push(`Standalone Ship Lab source checkout: ${error instanceof Error?error.message:String(error)}`);}
  for(const builtPath of pages){
    try{
      const html=readFileSync(outputFile(directory,builtPath),'utf8'),errorCount=errors.length;
      const dependencies=verifyHtmlDependencies(directory,builtPath,html,true,errors);
      rows.push({title:builtPath==='ship-lab.html'?'Ship Lab':'SpaceshipLab',sourcePath:builtPath,builtPath,
        status:errors.length===errorCount?'present':'invalid-dependencies',dependencies});
    }catch(error){
      rows.push({title:builtPath==='ship-lab.html'?'Ship Lab':'SpaceshipLab',sourcePath:builtPath,builtPath,status:'missing'});
      errors.push(`${builtPath}: ${error instanceof Error?error.message:String(error)}`);
    }
  }
  for(const asset of spaceshipFiles){
    try{
      const sourceBytes=readFileSync(repositoryFile(asset.sourcePath)),publicBytes=readFileSync(repositoryFile(asset.publicPath));
      requireValue(sha256(sourceBytes)===sha256(publicBytes),`${asset.name}: authoring source and public copy differ`);
      requireValue(sourceRoot,`Configured Ship Lab sibling is unavailable`);
      const standaloneBytes=readFileSync(checkoutFile(sourceRoot,asset.publicPath,'Standalone Ship Lab'));
      requireValue(sha256(publicBytes)===sha256(standaloneBytes),`${asset.name}: standalone source asset differs from the validated Atlas copy`);
      const builtBytes=readFileSync(outputFile(directory,asset.builtPath));
      requireValue(sha256(standaloneBytes)===sha256(builtBytes),`${asset.name}: build output differs from the standalone source`);
      assets.push({...asset,bytes:sourceBytes.byteLength,sha256:sha256(sourceBytes),status:'identical'});
    }catch(error){
      assets.push({...asset,status:'missing-or-mismatched'});
      errors.push(`${asset.name}: ${error instanceof Error?error.message:String(error)}`);
    }
  }
  const sourceFreshness={status:'missing-or-mismatched',files:0,sha256:null};
  try{
    requireValue(sourceRoot,'Configured Ship Lab sibling is unavailable');
    const manifestPath='ship-lab-build-source.json',manifestBytes=readFileSync(outputFile(directory,manifestPath));
    requireValue(manifestBytes.byteLength<=256*1024,'Ship Lab source manifest exceeds 256 KiB');
    const manifest=parseUniqueJson(manifestBytes.toString('utf8'));
    requireValue(manifest?.format==='universe-atlas-ship-lab-build-source'&&manifest.schemaVersion===1
      &&Array.isArray(manifest.files)&&manifest.files.length>=5&&manifest.files.length<=512,
      'Invalid Ship Lab source freshness manifest');
    const seen=new Set(),required=['ship-lab.html','spaceship-lab.html','vite.ship-lab.config.ts','src/ship-lab.ts','src/spaceship-lab.ts'];
    for(const entry of manifest.files){
      requireValue(entry&&typeof entry==='object'&&!Array.isArray(entry),'Invalid Ship Lab source manifest row');
      const sourcePath=repositoryPath(entry.path);
      requireValue(sourcePath.startsWith('src/')||required.includes(sourcePath),`Unexpected Ship Lab source manifest path: ${sourcePath}`);
      requireValue(/^[a-f0-9]{64}$/.test(entry.sha256),`Invalid Ship Lab source digest: ${sourcePath}`);
      requireValue(!seen.has(sourcePath),`Duplicate Ship Lab source manifest path: ${sourcePath}`);
      seen.add(sourcePath);
      const currentBytes=readFileSync(checkoutFile(sourceRoot,sourcePath,'Standalone Ship Lab'));
      requireValue(sha256(currentBytes)===entry.sha256,`Standalone build is stale for source: ${sourcePath}`);
    }
    for(const sourcePath of required)requireValue(seen.has(sourcePath),`Ship Lab source manifest omits required input: ${sourcePath}`);
    sourceFreshness.status='current';sourceFreshness.files=manifest.files.length;sourceFreshness.sha256=sha256(manifestBytes);
  }catch(error){
    errors.push(`Ship Lab source freshness: ${error instanceof Error?error.message:String(error)}`);
  }
  return {ok:errors.length===0,profile:'ship-lab-standalone',
    scope:'Ship Lab and SpaceshipLab HTML entries, their direct local module/modulepreload/stylesheet references, recursively checked literal static/dynamic JavaScript imports and re-exports, source hashes for emitted project modules plus required page/config inputs, and the three provenance-checked spacecraft assets; bare/external URLs, computed imports, runtime and external URL availability are not checked.',
    directory,rows,assets,sourceFreshness,animalLab:[],animalLabKit:null,errors};
}
function verifyAtlasBuildInfo(directory,errors){
  let filename;
  try{filename=outputFile(directory,'build-info.json');}
  catch(error){
    if(error?.code==='ENOENT')return {status:'unavailable',reason:'This output has no build-info.json; source revision cannot be checked.'};
    errors.push(`Build metadata: ${error instanceof Error?error.message:String(error)}`);
    return {status:'invalid'};
  }
  try{
    const bytes=readFileSync(filename);
    requireValue(bytes.byteLength<=64*1024,'Build metadata exceeds 64 KiB');
    const built=parseUniqueJson(bytes.toString('utf8'));
    requireValue(built&&typeof built==='object'&&!Array.isArray(built)
      &&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(built.commit)
      &&typeof built.branch==='string'&&built.branch.length>0&&built.branch.length<=256
      &&typeof built.subject==='string'&&built.subject.length<=4096
      &&typeof built.dirty==='boolean'&&typeof built.builtAt==='string'&&Number.isFinite(Date.parse(built.builtAt)),
      'Build metadata fields are invalid');
    const head=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
    if(head.error)throw head.error;
    requireValue(head.status===0&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head.stdout.trim()),head.stderr||'Could not resolve the current Git commit');
    const currentStatus=spawnSync('git',['status','--porcelain=v1','--untracked-files=all'],{cwd:root,encoding:'utf8'});
    if(currentStatus.error)throw currentStatus.error;
    requireValue(currentStatus.status===0,currentStatus.stderr||'Could not read the current Git worktree status');
    const commitMatches=built.commit===head.stdout.trim(),currentDirty=currentStatus.stdout.length>0;
    const status=!commitMatches?'stale-commit':built.dirty||currentDirty?'dirty-source-unverified':'current-clean-commit';
    if(!commitMatches)errors.push(`Build metadata: output commit ${built.commit} differs from current HEAD ${head.stdout.trim()}`);
    return {status,commit:built.commit,currentCommit:head.stdout.trim(),branch:built.branch,subject:built.subject,
      builtAt:built.builtAt,builtFromDirtyWorktree:built.dirty,currentWorktreeDirty:currentDirty,
      scope:'Commit and dirty-state metadata only; dirty source bytes are not fingerprinted.'};
  }catch(error){
    errors.push(`Build metadata: ${error instanceof Error?error.message:String(error)}`);
    return {status:'invalid'};
  }
}
function verify(){
  const args=process.argv.slice(2);
  let profile='atlas',directoryArg;
  if(args.length===2&&args[0]==='--directory')directoryArg=args[1];
  else if(args.length===4&&args[0]==='--profile'&&args[1]==='ship-lab-standalone'&&args[2]==='--directory'){
    profile='ship-lab-standalone';directoryArg=args[3];
  }else throw new Error('Usage: node scripts/verify-lab-build.mjs --directory <existing-atlas-build-output> | --profile ship-lab-standalone --directory <existing-ship-lab-build-output>');
  const directory=realpathSync(directoryArg);
  requireValue(statSync(directory).isDirectory(),'Build output path must be an existing directory');
  if(profile==='ship-lab-standalone')return verifyStandaloneShipLab(directory);
  const inventoryRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:root,encoding:'utf8'});
  if(inventoryRun.error)throw inventoryRun.error;
  requireValue(inventoryRun.status===0,inventoryRun.stdout||inventoryRun.stderr||'Lab source inventory failed');
  const inventory=JSON.parse(inventoryRun.stdout);
  requireValue(inventory.ok&&Array.isArray(inventory.rows),'Lab source inventory returned an invalid report');
  const rows=[],assets=[],animalLab=[],errors=[];
  let animalLabKit=null;
  const buildInfo=verifyAtlasBuildInfo(directory,errors);
  for(const card of inventory.rows){
    if(card.deliveryKind==='external')continue;
    const builtPath=card.deliveryKind==='receipt-listed-public'?card.localSourcePath.replace(/^public\//,''):card.localSourcePath;
    try{
      const html=readFileSync(outputFile(directory,builtPath),'utf8'),errorCount=errors.length;
      const dependencies=verifyHtmlDependencies(directory,builtPath,html,card.deliveryKind==='atlas-vite-input'||card.deliveryKind==='same-page-fragment',errors);
      rows.push({title:card.title,sourcePath:card.localSourcePath,builtPath,status:errors.length===errorCount?'present':'invalid-dependencies',dependencies});
    }catch(error){
      rows.push({title:card.title,sourcePath:card.localSourcePath,builtPath,status:'missing'});
      errors.push(`${card.title} (${builtPath}): ${error instanceof Error?error.message:String(error)}`);
    }
  }
  for(const asset of spaceshipFiles){
    try{
      const sourceBytes=readFileSync(repositoryFile(asset.sourcePath)),publicBytes=readFileSync(repositoryFile(asset.publicPath));
      requireValue(sha256(sourceBytes)===sha256(publicBytes),`${asset.name}: authoring source and public copy differ`);
      const builtBytes=readFileSync(outputFile(directory,asset.builtPath));
      requireValue(sha256(sourceBytes)===sha256(builtBytes),`${asset.name}: build output differs from the validated source`);
      assets.push({...asset,bytes:sourceBytes.byteLength,sha256:sha256(sourceBytes),status:'identical'});
    }catch(error){
      assets.push({...asset,status:'missing-or-mismatched'});
      errors.push(`${asset.name}: ${error instanceof Error?error.message:String(error)}`);
    }
  }
  try{
    const receipt=JSON.parse(readFileSync(repositoryFile(animalLabReceiptPath),'utf8'));
    requireValue(receipt.schema==='creature-kit-lab-1'&&Array.isArray(receipt.files),`Invalid Animal Lab receipt: ${animalLabReceiptPath}`);
    requireValue(receipt.files.length>0,`Animal Lab receipt has no files: ${animalLabReceiptPath}`);
    const vendorReceipt=JSON.parse(readFileSync(repositoryFile('vendor/creature-kit/VENDOR.json'),'utf8'));
    const packageReceipt=JSON.parse(readFileSync(repositoryFile('vendor/creature-kit/PACKAGE.json'),'utf8'));
    animalLabKit=creatureKitReceiptIdentity({labReceipt:receipt,vendorReceipt,packageReceipt});
    for(const entry of receipt.files){
      try{
        requireValue(typeof entry.path==='string'&&/\.(?:html|js|css)$/.test(entry.path),`Unsupported Animal Lab receipt artifact: ${entry.path}`);
        requireValue(typeof entry.sha256==='string'&&/^[a-f0-9]{64}$/.test(entry.sha256),`Invalid Animal Lab receipt hash: ${entry.path}`);
        const publicPath=`${animalLabRoot}/${repositoryPath(entry.path)}`;
        const builtPath=`animal-lab/${repositoryPath(entry.path)}`;
        const publicBytes=readFileSync(repositoryFile(publicPath));
        const normalizedHash=sha256(Buffer.from(publicBytes.toString('utf8').replace(/\r+\n/g,'\n')));
        requireValue(normalizedHash===entry.sha256,`Animal Lab public artifact differs from receipt: ${entry.path}`);
        const builtBytes=readFileSync(outputFile(directory,builtPath));
        requireValue(sha256(publicBytes)===sha256(builtBytes),`Animal Lab build artifact differs from public copy: ${entry.path}`);
        animalLab.push({path:entry.path,builtPath,bytes:publicBytes.byteLength,sha256:sha256(publicBytes),status:'identical'});
      }catch(error){
        animalLab.push({path:entry.path,status:'missing-or-mismatched'});
        errors.push(`Animal Lab ${entry.path}: ${error instanceof Error?error.message:String(error)}`);
      }
    }
  }catch(error){
    errors.push(`Animal Lab receipt: ${error instanceof Error?error.message:String(error)}`);
  }
  return {ok:errors.length===0,profile:'atlas',scope:'Existing Lab Center HTML and its direct local module, modulepreload and stylesheet references, recursively checked literal static/dynamic JavaScript imports and re-exports, Animal Lab receipt-listed runtime files bound to the vendored and built Creature Kit identity, SpaceshipLab kit provenance, and Vite commit/dirty metadata; bare/external URLs, computed imports, dirty-source fingerprint, build, runtime, publication, or external URL availability are not checked.',directory,buildInfo,rows,assets,animalLab,animalLabKit,errors};
}
try{
  const result=verify();console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}catch(error){
  console.log(JSON.stringify({ok:false,rows:[],assets:[],animalLab:[],animalLabKit:null,errors:[error instanceof Error?error.message:String(error)]},null,2));process.exitCode=1;
}
