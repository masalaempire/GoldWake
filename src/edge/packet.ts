import {snapshots} from '../server/snapshots.ts'
import type {Packet} from '../shared/wire.ts'
import type {Match} from '../server/match.ts'
import type {Action,ChatMessage,Join,Effect} from '../shared/protocol.ts'
import type {Input} from '../shared/world.ts'

export type Order = {num:number;kind:Action|'chat'|'crew'|'leave';join?:Join;message?:ChatMessage;arg?:number;input?:Input}
export type Commands = {seq:number;orders:Order[];input?:Input}
export type Update = {sea:string;seat:string;cmd?:Commands;rev:number;after:number;round?:string}
export type Reply = {state?:Packet;rev?:number;after?:number;round?:string;version?:number;handled?:number;events?:Effect[];error?:string}

export function packet(m:Match,id:number,rev:number):Packet{
  return snapshots(m)(id,true,rev)
}
