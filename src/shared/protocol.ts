import type {Pirate,Ship,Treasure,Shot} from './world.ts'
export const CHAT_LIMIT=160
export type ChatMessage={channel:'global'|'team';text:string}
export type Action = 'use'|'jump'|'attack'|'select'|'ammo'|'buy'|'recall'|'ready'|'leaveStation'
export type Join = {name:string; ship:number; flag:number; helpers?:boolean}
export type Trace = [x:number,y:number,z:number,contact:'land'|'water'|'wood'|'pirate'|'air']
export type Effect = {
  type:'chat'|'toast'|'fire'|'hit'|'splash'|'impact'|'ram'|'burst'|'bank'|'sink'|'respawn'|'scan'|'bell'|'join'|'leave'|'win'|'hurt'|'steal'
  sender?:string;guest?:true;round?:number
  ammo?:number; volley?:number[]; other?:number
  surface?:'hull'|'pirate'|'ground'|'water'; shot?:number; gun?:number; yaw?:number; pitch?:number
  traces?:Trace[]; head?:boolean; kill?:boolean
  text?:string; x?:number; z?:number; y?:number; who?:number; team?:number; n?:number; target?:number
}
export type Finish={elapsed:number;reason?:'target'|'time';winners?:number[];teams:{id:number;slot:number;flag:number;trips:number;score:number;crew:string[]}[]}
export type Frame={
  finish?:Finish
  replayMs?:number
  t:number; self:number; epoch:number; win:number; next:number; ready:number; since:number
  players:Pirate[];ships:Ship[];loot?:Treasure[];shots:Shot[];hint:number;near:number;ack:number
}
export function cleanName(s:unknown){
  if(typeof s!=='string')return ''
  // Filtering can bring two letters together that compose into one.
  // A second pass through this function must never change a checked name.
  const text=s.normalize('NFKC').replace(/[^\p{L}\p{N} _'-]/gu,'').normalize('NFKC')
  return Array.from(text.trim()).slice(0,18).join('').trimEnd()
}
export const playerLabel=(p:{name:string;guest?:boolean})=>p.guest?p.name+' (Guest)':p.name
export const q=(v:number)=>Math.round(v*100)/100
export const roomCode=(s:unknown)=>typeof s==='string'?s.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10):''
