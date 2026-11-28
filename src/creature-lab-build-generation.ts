/** Commit a staged Composer build side effect only while its generation is current. */
export function runIfComposerBuildCurrent(token:number,currentToken:number,commit:()=>void):boolean{
 if(token!==currentToken)return false;
 commit();
 return true;
}
