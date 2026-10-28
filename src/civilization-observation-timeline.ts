export type CivilizationArcTimelineSample = Readonly<{year:number;era?:number|null}>;

const LEVELS = [0,1,2,3,4,5,6,7] as const;
const WIDTH=720,HEIGHT=260,LEFT=72,RIGHT=704,TOP=24,BOTTOM=184,UNKNOWN_Y=220;
const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const n=(value:number)=>Number(value.toFixed(2)).toString();

/** Render exact supplied arc eras as isolated dots. Missing rows and null-era
 * rows remain distinct; dots are never connected or interpolated. */
export function civilizationArcTimelineSvg(samples:readonly CivilizationArcTimelineSample[],arcId:string,lineageId:string,activeYear?:number):string {
  if(!Array.isArray(samples)||samples.length>10_000)throw new Error('Arc timeline exceeds the 10,000 supplied-observation limit.');
  if(typeof arcId!=='string'||typeof lineageId!=='string')throw new Error('Arc timeline identity must be text.');
  if(activeYear!==undefined&&(!Number.isSafeInteger(activeYear)||activeYear<0))throw new Error('Arc timeline active year must be a nonnegative safe integer.');
  let previous=-1;
  for(const sample of samples){
    if(!sample||!Number.isSafeInteger(sample.year)||sample.year<0||sample.year<=previous)throw new Error('Arc timeline years must be strictly increasing nonnegative safe integers.');
    previous=sample.year;
    if(sample.era!==undefined&&sample.era!==null&&(!Number.isInteger(sample.era)||sample.era<0||sample.era>7))throw new Error('Arc timeline era must be E0–E7, null, or absent.');
  }

  const firstYear=samples[0]?.year??0,lastYear=samples.at(-1)?.year??firstYear,span=Math.max(1,lastYear-firstYear);
  const x=(year:number)=>LEFT+(year-firstYear)/span*(RIGHT-LEFT),y=(level:number|null)=>level===null?UNKNOWN_Y:TOP+(7-level)/7*(BOTTOM-TOP);
  const byEra=new Map<number|null,{year:number;x:number;y:number}[]>();
  for(const sample of samples){
    if(sample.era===undefined)continue;
    const points=byEra.get(sample.era)??[];points.push({year:sample.year,x:x(sample.year),y:y(sample.era)});byEra.set(sample.era,points);
  }
  const radius=samples.length>512?1.6:3.2;
  const pointPath=(points:readonly {x:number;y:number}[])=>points.map(point=>{
    const start=n(point.x-radius),cy=n(point.y),diameter=n(radius*2),r=n(radius);
    return `M${start} ${cy}a${r} ${r} 0 1 0 ${diameter} 0a${r} ${r} 0 1 0 -${diameter} 0`;
  }).join('');
  const grid=LEVELS.map(level=>`<line class="arc-timeline-grid" x1="${LEFT}" y1="${n(y(level))}" x2="${RIGHT}" y2="${n(y(level))}"/><text class="arc-timeline-level" x="${LEFT-10}" y="${n(y(level)+4)}" text-anchor="end">E${level}</text>`).join('');
  const pathEntries: {level:number|null;points:{year:number;x:number;y:number}[]}[]=[
    ...LEVELS.map(level=>({level,points:byEra.get(level)??[]})),
    {level:null,points:byEra.get(null)??[]},
  ];
  const paths=pathEntries.filter(entry=>entry.points.length>0)
    .map(({level,points})=>`<path class="arc-timeline-dots ${level===null?'arc-timeline-null':`arc-timeline-e${level}`}" data-era="${level===null?'null':level}" data-years="${points.map(point=>point.year).join(' ')}" data-samples="${points.length}" d="${pointPath(points)}"/>`).join('');
  const middleYear=firstYear+Math.floor((lastYear-firstYear)/2);
  const ticks=[...new Set([firstYear,middleYear,lastYear])];
  const yearTicks=ticks.map(year=>`<line class="arc-timeline-tick" x1="${n(x(year))}" y1="${BOTTOM+5}" x2="${n(x(year))}" y2="${BOTTOM+10}"/><text class="arc-timeline-year" x="${n(x(year))}" y="${BOTTOM+25}" text-anchor="middle">${year}</text>`).join('');
  const currentYearMarker=activeYear!==undefined&&activeYear>=firstYear&&activeYear<=lastYear
    ?`<line class="arc-timeline-current" data-active-year="${activeYear}" x1="${n(x(activeYear))}" y1="${TOP}" x2="${n(x(activeYear))}" y2="${UNKNOWN_Y+10}" aria-hidden="true"/>`:'';
  const escapedArc=escape(arcId),escapedLineage=escape(lineageId);
  return `<figure class="civilization-arc-timeline"><figcaption>Udviklingsniveau pr. leveret arc-sample · uden interpolation</figcaption>
    <svg class="arc-timeline-chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Diskret arc-tidslinje for ${escapedArc}, lineage ${escapedLineage}">
      <title>Diskret udviklingsniveau for arc ${escapedArc}</title>
      <desc>Hver prik er en præcis leveret observation af denne arc og lineage. Prikker forbindes ikke. Et manglende punkt er ukendt; en separat null-prik betyder, at arc-recorden har ukendt niveau.${currentYearMarker?` Den stiplede lodrette linje markerer aktuelt Atlas-år ${activeYear}; den tilføjer ingen observation.`:''} Brug tabellen for år, sampledato og inspektionsstatus.</desc>
      ${grid}<line class="arc-timeline-axis" x1="${LEFT}" y1="${BOTTOM+5}" x2="${RIGHT}" y2="${BOTTOM+5}"/><text class="arc-timeline-level" x="${LEFT-10}" y="${UNKNOWN_Y+4}" text-anchor="end">null</text><line class="arc-timeline-grid arc-timeline-unknown-grid" x1="${LEFT}" y1="${UNKNOWN_Y}" x2="${RIGHT}" y2="${UNKNOWN_Y}"/>
      ${currentYearMarker}${paths}${yearTicks}<text class="arc-timeline-axis-label" x="${(LEFT+RIGHT)/2}" y="${HEIGHT-8}" text-anchor="middle">Leveret scenarioår</text>
    </svg>
    <ul class="arc-timeline-legend">${LEVELS.map(level=>`<li><span class="arc-timeline-key arc-timeline-e${level}"></span>E${level}</li>`).join('')}<li><span class="arc-timeline-key arc-timeline-null"></span>Arc registreret, niveau null</li><li><span class="arc-timeline-key arc-timeline-missing"></span>Uden prik: arc-state ukendt</li></ul>
  </figure>`;
}
