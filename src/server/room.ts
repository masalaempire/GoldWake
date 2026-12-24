import {Room,type Client} from '@colyseus/core'
import {schema,t} from '@colyseus/schema'
import {Match} from './match.ts'
import {CAPACITY,TICK,neutral} from '../shared/world.ts'
import type {Input} from '../shared/world.ts'
import type {ChatMessage,Join} from '../shared/protocol.ts'
import {snapshots} from './snapshots.ts'
import {Practice} from './practice.ts'
import {Rivals} from './rivals.ts'

const RaceState=schema({sailors:t.uint8(),crews:t.uint8(),winner:t.string(),round:t.uint32()},'RaceState')
type Session={id:number;rev:number;fresh:boolean;lastJoin:number}
type Settings={channel?:string;practice?:boolean}
export class SeaRoom extends Room<{state:InstanceType<typeof RaceState>}>{
  maxClients=CAPACITY
  maxMessagesPerSecond=90
  state=new RaceState({sailors:0,crews:0,winner:'',round:1})
  game=new Match()
  sessions=new Map<string,Session>()
  private serial=1
  private ticks=0
  private batch=0
  private practice?:Practice
  private rivals?:Rivals
  onCreate(opts:Settings){
    if(this.roomName==='practice'){this.maxClients=1;this.practice=new Practice(this.game)}
    else this.rivals=new Rivals(this.game)
    this.onMessage('crew',(c,m:Join)=>{
      const user=this.sessions.get(c.sessionId);if(!user)return
      if(this.game.now-user.lastJoin<.25){c.send('refused','Please wait a moment.');return}
      user.lastJoin=this.game.now
      const error=(this.rivals??this.practice!).join(user.id,m)
      if(error){c.send('refused',error);return}
      this.refresh()
      c.send('aboard',user.id)
    })
    this.onMessage('chat',(c,msg:ChatMessage)=>{
      const id=this.sessions.get(c.sessionId)?.id
      if(id)this.game.chat(id,msg)
    })
    this.onMessage('controls',(c,i:Input)=>{
      const id=this.sessions.get(c.sessionId)?.id
      if(id)this.game.input(id,i)
    })
    this.onMessage('act',(c,a:{kind:string;arg?:number;input?:Input})=>{
      const id=this.sessions.get(c.sessionId)?.id
      if(!id||!a||typeof a.kind!=='string')return
      if(a.input)this.game.input(id,a.input)
      this.game.act(id,a.kind,a.arg)
    })
    this.onMessage('ping',(c,m:number)=>{if(Number.isFinite(m))c.send('pong',m)})
    this.setSimulationInterval((ms)=>{
      this.batch+=Math.min(ms/1000,.24)
      while(this.batch>=TICK){
        this.batch-=TICK
        this.practice?.think()
        this.rivals?.think()
        this.game.step()
        this.ticks++
        if(this.ticks%2===0)this.sync()
      }
    },1000/30)
  }
  private refresh(){for(const u of this.sessions.values())u.fresh=true}
  onJoin(client:Client){
    this.sessions.set(client.sessionId,{id:this.serial++,rev:-1,fresh:true,lastJoin:-1})
  }
  onDrop(client:Client){
    const s=this.sessions.get(client.sessionId)
    if(s){
      const p=this.game.players.get(s.id)
      if(p)this.game.input(s.id,{...neutral(),yaw:p.yaw,pitch:p.pitch})
    }
    this.allowReconnection(client,8).catch(()=>{})
  }
  onReconnect(c:Client){
    const s=this.sessions.get(c.sessionId)
    if(s){s.fresh=true;s.rev=-1}
  }
  onLeave(c:Client){
    const user=this.sessions.get(c.sessionId);if(!user)return
    if(this.rivals)this.rivals.remove(user.id)
    else this.game.remove(user.id)
    this.sessions.delete(c.sessionId);this.refresh()
  }
  // Complete roster snapshots reconcile adds/removals. Local motion is sent
  // at 15 Hz, vessels beyond 180 m at 3 Hz, and loot only when it changes.
  private sync(){
    const m=this.game
    this.state.sailors=this.rivals?.humans??m.players.size;this.state.crews=m.ships.size
    this.state.round=m.epoch;this.state.winner=m.winningName
    const events=m.events.splice(0)
    const get=snapshots(m)
    for(const c of this.clients){
      const u=this.sessions.get(c.sessionId);if(!u)continue
      const p=m.players.get(u.id)
      const full=u.fresh||this.ticks%10===0
      if(!p&&!full)continue
      const packet=get(u.id,full,u.fresh?-1:u.rev)
      if(p)u.rev=m.lootRevision
      u.fresh=false
      c.send('f',packet)
      if(p&&events.length){
        const relevant=events.filter(e=>m.visible(e,u.id))
        if(relevant.length)c.send('fx',relevant)
      }
    }
  }
}
