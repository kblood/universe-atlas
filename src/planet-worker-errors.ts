export function bindPlanetWorkerFailureHandlers(worker:Pick<Worker,'onerror'|'onmessageerror'>,fail:()=>void){
  worker.onerror=event=>{event.preventDefault();fail();};
  worker.onmessageerror=()=>fail();
}
