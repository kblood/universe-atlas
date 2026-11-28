type Data=Record<string,any>;
export const ANNUAL_SETTLEMENT_INDIVIDUAL_MEMBERSHIP_VERSION:string;
export const ANNUAL_SETTLEMENT_INDIVIDUAL_MEMBERSHIP_LEDGER_VERSION:string;
export const ANNUAL_MEMBERSHIP_SOURCE_LIMITS:Readonly<Record<string,number>>;
export function createAnnualMembershipContext(sources:Data,pins:Data,child:Data,state:{record:Data;status:string}):Promise<Data>;
export function replayAnnualMembershipLedger(ledger:Data,parentHistories:Data,isCurrent?:()=>boolean):Promise<Data[]>;
export function reviewAnnualMembershipHistory(ledger:Data,parentHistories:Data,context:Data,isCurrent?:()=>boolean):Promise<{ledger:Data;records:{record:Data;status:string}[];active:{record:Data;status:string}[]}>;
export function reconstructAnnualMembership(request:Data,parentHistories:Data,context:Data,priorLedger:Data,isCurrent?:()=>boolean):Promise<Data>;
