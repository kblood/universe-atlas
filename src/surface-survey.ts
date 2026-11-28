import {hash64,type Body,type V3} from './catalog.ts';
import {terrainSampler} from './terrain.ts';
import {surfaceNormal} from './planet-tiles.ts';
import {biomeClassifier,SURVEY_VERSION} from './surface-biomes.ts';
/** 'surface-survey-2' (declared in surface-biomes.ts, see there): candidates and
 * categories are unchanged; sites move with classifier v2. */
export {SURVEY_VERSION};
export type SurfaceSite={id:string;name:string;direction:V3;elevationM:number;biome:string;slopeDeg:number;category:string};
const SITE_NAMES=['Aster','Bracken','Cairn','Dun','Ember','Flint','Gale','Hollow','Iris','Jasper','Kestrel','Larch','Morrow','Nacre','Ochre','Pale'] as const;
/** Fixed global candidates keep site identity independent of view/LOD or requests.
 * A reconnaissance list, not a claim to have sampled every beach or mountain. */
export function surfaceSurvey(body:Body):SurfaceSite[]{
  if(body.kind==='star'||body.type==='Gas giant')return [];
  // Sparse-global (mountains cost plan T4): 1536 candidates over the whole sphere, picked from the orbit view, so the
  // survey samples the S0 representation, lod-ladder-2 level 0 (M3 carving +0, an upper envelope; no M3 block solved).
  // In a carved massif a site's elevation and slope are therefore the uncarved values; landing and walking use the
  // full-detail truth. While the mountains are not wired the level changes nothing (no survey value moves).
  const sample=terrainSampler(body,undefined,undefined,undefined,0,undefined,false,{lodLevel:0}),classify=biomeClassifier(body),chosen=new Map<string,{site:SurfaceSite;score:number}>();
  for(let i=0;i<1536;i++){
    const y=1-2*(i+.5)/1536,phi=i*2.399963229728653,r=Math.sqrt(1-y*y),d:V3=[Math.cos(phi)*r,y,Math.sin(phi)*r];
    const s=sample(d);if(s.ocean)continue;
    const normal=surfaceNormal(body,d,sample),biome=classify(d,s.elevationM,d.reduce((a,x,j)=>a+x*normal[j],0));
    if(biome.slopeDeg>28)continue;
    const categories:[string,number][]=[['Highlands',s.elevationM],['Plains',-Math.abs(s.elevationM-400)-biome.slopeDeg*120]];
    if(body.water&&s.elevationM>2&&s.elevationM<160)categories.push(['Coast',-Math.abs(s.elevationM-35)-biome.slopeDeg*5]);
    if(biome.forestPotential)categories.push(['Temperate',biome.moisture*1000-biome.slopeDeg*10]);
    if(biome.weights[3]>.7)categories.push(['Ice / snow',-biome.slopeDeg*10]);
    let candidateName:string|undefined;
    for(const [category,score] of categories){
      if((chosen.get(category)?.score??-Infinity)>=score)continue;
      if(candidateName===undefined)candidateName=SITE_NAMES[Number(hash64(body.seed+'/site/'+i)%16n)];
      chosen.set(category,{score,site:{id:body.id+'/site/'+i,name:candidateName+' '+(category==='Highlands'?'Heights':category==='Coast'?'Shore':category==='Ice / snow'?'Reach':category==='Plains'?'Plain':'Vale'),direction:d,elevationM:s.elevationM,biome:biome.name,slopeDeg:biome.slopeDeg,category}});
    }
  }
  return [...chosen.values()].map(x=>x.site).filter((x,i,a)=>a.findIndex(y=>y.id===x.id)===i);
}
