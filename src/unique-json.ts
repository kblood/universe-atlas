/** Parse bounded JSON while rejecting duplicate object keys after escape decoding. */
export function parseUniqueJson(source:string,maxDepth=32,nodeBudget?:{remaining:number}):unknown{
  if(typeof source!=='string')throw new TypeError('JSON source must be a string');
  if(nodeBudget&&(!Number.isSafeInteger(nodeBudget.remaining)||nodeBudget.remaining<0))throw new TypeError('Invalid shared JSON node budget');
  let index=0;
  const invalid=(message='invalid JSON'):never=>{throw new SyntaxError(message);};
  const whitespace=()=>{while(source[index]===' '||source[index]==='\t'||source[index]==='\r'||source[index]==='\n')index++;};
  const string=():string=>{
    if(source[index]!=='"')return invalid();
    const start=index++;
    while(index<source.length){
      const character=source[index++]!;
      if(character==='\\'){if(index>=source.length)return invalid();index++;}
      else if(character==='"'){
        try{return JSON.parse(source.slice(start,index)) as string;}catch{return invalid();}
      }
    }
    return invalid();
  };
  const value=(depth:number):void=>{
    if(nodeBudget&&--nodeBudget.remaining<0)invalid('JSON aggregate node budget exceeded');
    if(depth>maxDepth)invalid(`JSON nesting exceeds ${maxDepth} levels`);
    whitespace();
    if(source[index]==='{'){
      index++;whitespace();const keys=new Set<string>();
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
    while(index<source.length&&!/[\s,}\]]/.test(source[index]!))index++;
    if(index===start)invalid();
  };
  value(0);whitespace();
  if(index!==source.length)invalid();
  return JSON.parse(source) as unknown;
}
