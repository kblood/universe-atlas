export type BiosphereDatedEvent = Readonly<{dateMyr:number;kind:string}>;
export type BiosphereSelectableEvent = Readonly<{id:string;kind:string}>;
export type AdjacentBiosphereEventDates = Readonly<{
  previous?:readonly [number,number];
  next?:readonly [number,number];
  count:number;
}>;

/** A history event is actionable only while its date/view state is ready and
 * its exact event remains present under the active type filter. */
export function canGoToBiosphereHistoryEvent(
  ready:boolean,
  events:readonly BiosphereSelectableEvent[],
  selectedId:string,
  kindFilter:string|null,
):boolean {
  return ready&&events.some(event=>event.id===selectedId&&(kindFilter===null||event.kind===kindFilter));
}

/** Group valid generated events by date and find the strict neighbors of the
 * applied date. A kind filter is optional; an empty date field draft is not an
 * input to this calculation. */
export function adjacentBiosphereEventDates(
  events:readonly BiosphereDatedEvent[],
  appliedDateMyr:number,
  minDateMyr:number,
  maxDateMyr:number,
  kindFilter:string|null=null,
):AdjacentBiosphereEventDates|null {
  if(!Number.isInteger(appliedDateMyr)||appliedDateMyr<minDateMyr||appliedDateMyr>maxDateMyr)return null;
  const counts=new Map<number,number>();
  for(const event of events){
    if(kindFilter!==null&&event.kind!==kindFilter)continue;
    if(!Number.isInteger(event.dateMyr)||event.dateMyr<minDateMyr||event.dateMyr>maxDateMyr)continue;
    counts.set(event.dateMyr,(counts.get(event.dateMyr)??0)+1);
  }
  const dates=[...counts].sort(([a],[b])=>a-b);
  let previous:[number,number]|undefined,next:[number,number]|undefined;
  for(const entry of dates){
    if(entry[0]<appliedDateMyr)previous=entry;
    else if(entry[0]>appliedDateMyr){next=entry;break;}
  }
  return {previous,next,count:dates.length};
}
