export type MembershipNumericMode='strict'|'bundle'|'record'|'ledger'|'transport';
export function validMembershipNumber(value:unknown):boolean;
export function allowsMembershipNumber(path:(string|number)[],mode:MembershipNumericMode):boolean;
export function membershipCanonicalString(value:unknown):string;
export function membershipCanonicalBytes(value:unknown):Uint8Array;
export function freezeMembershipJson<T>(value:T):T;
export function parseMembershipJson(text:string,label?:string,mode?:MembershipNumericMode):unknown;
