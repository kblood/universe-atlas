import {starMap} from './star-map.ts';
import {findAnimalWorlds} from './animal-world-finder.ts';

self.onmessage=({data})=>{
  const {id,args}=data;
  try{
    const result=findAnimalWorlds({seed:args.seed,galaxy:args.galaxy,
      refs:starMap(args.galaxy).refs,dateNs:BigInt(args.dateNs),versions:args.versions,
      startIndex:args.startIndex,cursor:args.cursor});
    self.postMessage({id,result});
  }catch(error){self.postMessage({id,error:String(error)});}
};
