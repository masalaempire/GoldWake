import {Match} from '../server/match.ts'
import {Rivals,type FleetSave} from '../server/rivals.ts'
import type {Effect} from '../shared/protocol.ts'
import {CAPACITY,TICK} from '../shared/world.ts'
import {packet} from './packet.ts'
import type {Commands,Reply,Update} from './packet.ts'

export type RecordRow={seat:string;updated:number;seq:number;message:string}
type Session={id:number;seen:number;seq:number;handled:number;joinAt:number;error?:string;closed?:boolean}
type Notice={n:number;event:Effect}
const TIMEOUT=18000
export class Lobby {
  game:Match
  serial=0
  notices:Notice[]=[]
  nextEvent=0
  accumulator=0
  round:string
  sessions=new Map<string,Session>()
  private helpers:Rivals
  constructor(game:Match,round:string,saved?:FleetSave){
    this.game=game;this.round=round
    this.helpers=new Rivals(game,saved,0)
  }
  snapshot(){
    return JSON.stringify({game:this.game.checkpoint(),round:this.round,serial:this.serial,accumulator:this.accumulator,
      helpers:this.helpers.checkpoint(),events:this.notices,nextEvent:this.nextEvent,sessions:[...this.sessions]})
  }
  static restore(text:string){
    const data=JSON.parse(text)
    const lobby=new Lobby(Match.restore(data.game),data.round,data.helpers)
    lobby.sessions=new Map(data.sessions);lobby.serial=data.serial;lobby.accumulator=data.accumulator
    lobby.notices=data.events;lobby.nextEvent=data.nextEvent
    return lobby
  }
  private step(ms:number){
    this.accumulator+=Math.max(0,ms)/1000
    while(this.accumulator>=TICK){this.helpers.think();this.game.step();this.accumulator-=TICK}
  }
  private perform(entry:RecordRow){
    const m=this.game
    const c:Commands=JSON.parse(entry.message)
    let s=this.sessions.get(entry.seat)
    if(!s){
      if(!c.orders.some(a=>a.kind==='crew')||this.sessions.size>=CAPACITY*2)return
      s={id:++this.serial,seen:entry.updated,seq:0,handled:0,joinAt:-1}
      this.sessions.set(entry.seat,s)
    }
    if(s.closed||s.seq>=entry.seq)return
    s.seen=entry.updated;s.seq=entry.seq
    for(const a of c.orders){
      if(a.num<=s.handled)continue
      s.handled=a.num
      if(a.kind==='leave'){this.helpers.remove(s.id);s.closed=true;return}
      if(a.kind==='chat'&&a.message){m.chat(s.id,a.message);continue}
      if(a.kind==='crew'&&a.join){
        s.error=m.now-s.joinAt<.25?'Please wait a moment.':this.helpers.join(s.id,a.join)
        s.joinAt=m.now
      }else if(m.players.has(s.id)){
        if(a.input)m.input(s.id,a.input)
        m.act(s.id,a.kind,a.arg)
      }
    }
    if(c.input)m.input(s.id,c.input)
  }
  advance(rows:RecordRow[],oldTime:number,now:number){
    let stamp=Math.max(oldTime,now-1000)
    for(const row of rows.sort((a,b)=>a.updated-b.updated||a.seat.localeCompare(b.seat))){
      if(row.updated<now-TIMEOUT||(this.sessions.get(row.seat)?.seq??0)>=row.seq)continue
      const t=Math.max(stamp,Math.min(row.updated,now))
      this.step(t-stamp);stamp=t
      this.perform(row)
    }
    this.step(now-stamp)
    for(const [key,s] of this.sessions){
      if(s.seen<now-TIMEOUT){this.helpers.remove(s.id);this.sessions.delete(key)}
    }
    for(const event of this.game.events.splice(0)){
      this.notices.push({n:++this.nextEvent,event})
    }
    if(this.notices.length>64)this.notices=this.notices.slice(-64)
  }
  answer(input:Update,version:number):Reply{
    const s=this.sessions.get(input.seat)
    const p=s&&this.game.players.get(s.id)
    const same=input.round===this.round
    const effects=p?this.notices.filter(a=>a.n>(same?input.after:Math.max(0,this.nextEvent-4))&&this.game.visible(a.event,p.id)).map(a=>a.event):[]
    return {version,round:this.round,state:packet(this.game,s?.id??0,same?input.rev:-1),
      handled:s?.handled||0,rev:p?this.game.lootRevision:-1,after:this.nextEvent,events:effects,error:s?.error}
  }
}

type Result<T>={results:T[];meta:{changes?:number}}
export type Statement={bind(...args:unknown[]):Statement;all<T>():Promise<Result<T>>;run():Promise<Result<unknown>>}
export type Database={prepare(query:string):Statement;batch(list:Statement[]):Promise<Result<unknown>[]>}
type RaceRow={version:number;updated:number;snapshot:string}

export function validRequest(r:Update){
  if(!r||typeof r.sea!=='string'||!(/^[A-Z0-9]{1,12}$/).test(r.sea)||
    typeof r.seat!=='string'||!/^[a-f0-9]{32}$/.test(r.seat)||!Number.isSafeInteger(r.rev)||!Number.isSafeInteger(r.after))return false
  const c=r.cmd
  return c===undefined||!!(c&&Number.isSafeInteger(c.seq)&&c.seq>0&&Array.isArray(c.orders)&&
    c.orders.length<=16&&c.orders.every(a=>a&&Number.isSafeInteger(a.num)&&a.num>0&&typeof a.kind==='string'&&a.kind.length<20))
}
const fresh=(time:number)=>new Lobby(new Match(time>>>0),crypto.randomUUID())

// The Worker can run in a different region on every request. Commands have
// independent per-seat sequence numbers. A conditional commit elects exactly
// one authoritative simulation for each version, even on simultaneous pickups.
export async function exchange(db:Database,r:Update,now=Date.now()):Promise<Reply>{
  const key=r.sea
  const read=db.prepare('SELECT updated, version, snapshot FROM races WHERE sea=?').bind(key)
  const watch=!r.cmd
  const joined=r.cmd?.orders.some(a=>a.kind==='crew')
  const orders=db.prepare('SELECT seat,updated,seq,message FROM orders WHERE sea=? AND updated>? LIMIT 104').bind(key,now-TIMEOUT)
  const batch=[read]
  if(r.cmd){
    const order=db.prepare(`INSERT INTO orders (sea,seat,updated,seq,message) VALUES (?,?,?,?,?)
      ON CONFLICT(sea,seat) DO UPDATE SET updated=excluded.updated,seq=excluded.seq,message=excluded.message
      WHERE orders.seq<excluded.seq`).bind(key,r.seat,now,r.cmd.seq,JSON.stringify(r.cmd))
    batch.unshift(order)
    batch.push(orders)
  }
  const data=await db.batch(batch)
  let prev=(data[watch?0:1].results as RaceRow[])[0]
  if(watch&&(!prev||now-prev.updated>TIMEOUT)){
    const empty=new Match(0)
    return {version:0,state:packet(empty,0,-1),rev:-1,after:0}
  }
  if(!prev&&!joined)return {error:'Your pirate has left this race.'}
  const refresh=!prev||now-prev.updated>TIMEOUT
  let lobby=refresh?fresh(now):Lobby.restore(prev.snapshot)
  if(!watch&&(refresh||now-prev.updated>=64||r.cmd!.orders.length>0)){
    const rows=data[2].results as RecordRow[]
    lobby.advance(rows,refresh?now:prev.updated,Math.max(prev?.updated??0,now))
    const version=(prev?.version||0)+1
    const write=prev?db.prepare(`UPDATE races SET updated=?,version=?,snapshot=? WHERE sea=? AND version=?`)
      .bind(Math.max(prev.updated,now),version,lobby.snapshot(),key,prev.version):
      db.prepare(`INSERT OR IGNORE INTO races (updated,version,snapshot,sea) VALUES (?,?,?,?)`).bind(now,version,lobby.snapshot(),key)
    const result=await write.run()
    if(result.meta.changes===1)return lobby.answer(r,version)
    // Another player committed first. Unacknowledged actions stay in the
    // sender's queue until a winner incorporates them into a later frame.
    prev=(await read.all<RaceRow>()).results[0]
    if(!prev)return {error:'Please rejoin the race.'}
    lobby=Lobby.restore(prev.snapshot)
  }
  return lobby.answer(r,prev.version)
}
export async function sweep(db:Database){
  const when=Date.now()-60000
  await db.batch([db.prepare('DELETE FROM orders WHERE updated<?').bind(when),db.prepare('DELETE FROM races WHERE updated<?').bind(when)])
}
