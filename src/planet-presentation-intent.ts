/** One explicit Atlas planet illustration owns the shared preview scene at a time. */
let activePlanetPresentationToken:string|null=null;

export function claimPlanetPresentationIntent(token:string):void{
  if(!token)throw new TypeError('An explicit planet presentation token is required.');
  activePlanetPresentationToken=token;
}

export function ownsPlanetPresentationIntent(token:string):boolean{return activePlanetPresentationToken===token;}

export function retirePlanetPresentationIntent(token:string|null):void{
  if(token&&activePlanetPresentationToken===token)activePlanetPresentationToken=null;
}
