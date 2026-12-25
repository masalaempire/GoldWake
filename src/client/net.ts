import {Client} from '@colyseus/sdk'
import type {Room} from '@colyseus/sdk'
import type {Action,ChatMessage,Join,Effect,Frame} from '../shared/protocol.ts'
import {roomCode} from '../shared/protocol.ts'
import {Decoder} from '../shared/wire.ts'
import type {Packet} from '../shared/wire.ts'
import type {Input} from '../shared/world.ts'

export type Mode='live'|'practice'
export type RosterClient=Pick<Fleet,'mode'|'connected'|'latency'|'current'|'invited'|'onFrame'|'onNotice'|'onRefusal'|'onStatus'|'onError'|'connect'|'crew'|'chat'|'controls'|'act'|'link'> & {room:unknown}
export class Fleet{
  refreshAccount?:()=>void
  findRace?: (signal:AbortSignal)=>Promise<string>
  timing?: { confirmationMs:number; gapMs:number }
  room:Room|null=null
  mode:Mode='live'
  client=new Client()
  connected=false
  latency=0
  current?:Frame
  generation=0
  invited=new URLSearchParams(location.search).get('room')||''
  channel=roomCode(new URLSearchParams(location.search).get('sea'))||'OPEN'
  onFrame: (f:Frame)=>void=()=>{}
  onNotice: (fx:Effect[])=>void=()=>{}
  onRefusal: (s:string)=>void=()=>{}
  onStatus: (s:string)=>void=()=>{}
  onError: (s:string)=>void=()=>{}
  private ping=0
  async connect(mode:Mode='live'){
    const id=++this.generation
    this.connected=false;this.current=undefined;this.mode=mode
    window.clearInterval(this.ping)
    this.room?.leave().catch(()=>{})
    this.room=null
    this.onStatus('Connecting…')
    const decoder=new Decoder()
    try{
      let r:Room
      if(mode==='practice')r=await this.client.create('practice')
      else if(this.invited){
        r=await this.client.joinById(this.invited)
      }else r=await this.client.joinOrCreate('sea',{channel:this.channel})
      if(this.generation!==id){void r.leave();return}
      this.room=r
      r.onMessage('f',(packet:Packet)=>{
        if(id!==this.generation)return
        this.current=decoder.read(packet)
        this.onFrame(this.current)
      })
      r.onMessage('fx',(events:Effect[])=>{if(id===this.generation)this.onNotice(events)})
      r.onMessage('refused',(s:string)=>this.onRefusal(s))
      r.onMessage('aboard',()=>{})
      r.onMessage('pong',(point:number)=>this.latency=Math.round(performance.now()-point))
      r.onDrop(()=>{if(id===this.generation){this.connected=false;this.onStatus('Reconnecting…')}})
      r.onReconnect(()=>{if(id===this.generation){this.connected=true;this.onStatus('Connected')}})
      r.onLeave(()=>{
        if(id!==this.generation)return
        window.clearInterval(this.ping);this.connected=false;this.room=null
        this.onStatus('Disconnected')
        this.onError('The connection closed. Rejoin the sea to play.')
      })
      r.onError((code,message)=>{console.warn('Room',code,message)})
      const ping=()=>{if(this.connected)r.send('ping',performance.now())}
      this.connected=true
      this.ping=window.setInterval(ping,4000)
      ping();this.onStatus('Connected')
    }catch(e){
      if(id!==this.generation)return
      this.onStatus('Offline')
      this.onError(this.invited?'This invitation expired or the race is full.':'Could not connect to the game server.')
      console.error('Connection failed',e)
    }
  }
  crew(info:Join){if(this.connected)this.room?.send('crew',info)}
  chat(message:ChatMessage){if(this.connected)this.room?.send('chat',message)}
  controls(input:Input){if(this.connected)this.room?.send('controls',input)}
  act(kind:Action,arg?:number,input?:Input){if(this.connected)this.room?.send('act',{kind,arg,input})}
  link(){
    const url=new URL(location.href)
    url.search='';url.hash=''
    if(this.room&&this.mode==='live')url.searchParams.set('room',this.room.roomId)
    return url.href
  }
}
