import type {Action,ChatMessage,Join,Effect,Frame} from '../shared/protocol.ts'
import {roomCode} from '../shared/protocol.ts'
import {Decoder} from '../shared/wire.ts'
import {Match} from '../server/match.ts'
import {Practice} from '../server/practice.ts'
import {TICK} from '../shared/world.ts'
import type {Input} from '../shared/world.ts'
import {packet} from './packet.ts'
import type {Order,Reply,Update} from './packet.ts'

type Mode='live'|'practice'
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
const sea=roomCode(new URLSearchParams(location.search).get('sea'))||'OPEN'

export class Fleet{
  mode:Mode='live'
  connected=false
  room=false
  latency=0
  invited=sea==='OPEN'?'':sea
  current?:Frame
  onFrame:(f:Frame)=>void=()=>{}
  onNotice:(e:Effect[])=>void=()=>{}
  onRefusal:(s:string)=>void=()=>{}
  onStatus:(s:string)=>void=()=>{}
  onError:(s:string)=>void=()=>{}
  private active=false
  private timer=0
  private round?:string
  private version=-1
  private generation=0
  private seq=0
  private counter=0
  private seat=''
  private rev=-1
  private after=0
  private input?:Input
  private queue:Order[]=[]
  private sim?:Match
  private local?:Practice
  private decoder=new Decoder()
  private lastResponse=0
  private inflight=0
  private lastSent=0
  private lastHandled=0
  private sent?:Input
  private leave=()=>{
    if(!this.active||this.mode!=='live')return
    this.active=false
    const message=this.update()
    message.cmd={seq:++this.seq,orders:[{kind:'leave',num:++this.counter}]}
    void fetch('/race',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(message),keepalive:true}).catch(()=>{})
  }
  constructor(){
    window.addEventListener('pagehide',e=>{if(!e.persisted)this.leave()})
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  }
  async connect(mode:Mode='live'){
    this.leave()
    const id=++this.generation
    clearInterval(this.timer)
    this.seat=token();this.current=undefined;this.seq=this.counter=this.after=this.inflight=this.lastHandled=0
    this.round=undefined;this.version=this.rev=-1;this.input=this.sent=undefined
    this.queue=[];this.mode=mode;this.active=false;this.sim=undefined;this.local=undefined;this.decoder=new Decoder()
    this.connected=true;this.room=true
    this.lastResponse=performance.now();this.lastSent=-5000
    if(mode==='practice'){
      const m=this.sim=new Match(crypto.getRandomValues(new Uint32Array(1))[0]),practice=this.local=new Practice(m)
      let last=performance.now(),carry=0
      this.onStatus('Practice')
      this.timer=window.setInterval(()=>{
        if(id!==this.generation||!m.players.has(1))return
        const now=performance.now()
        carry+=Math.min((now-last)/1000,.25);last=now
        while(carry>=TICK){practice.think();m.step();carry-=TICK}
        this.current=this.decoder.read(packet(m,1,this.rev));this.rev=m.lootRevision
        this.onFrame(this.current)
        const fx=m.events.splice(0).filter(e=>m.visible(e,1))
        if(fx.length)this.onNotice(fx)
      },1000/30)
      return
    }
    this.onStatus('Connecting…')
    this.timer=window.setInterval(()=>this.schedule(),24)
    this.schedule()
  }
  private schedule(urgent=false){
    if(this.sim||this.inflight>=(urgent?5:3)||!this.room)return
    const gap=performance.now()-this.lastSent
    const next=this.active?(document.hidden?1000:100):document.hidden?10000:2200
    if(!urgent&&gap<next)return
    this.lastSent=performance.now()
    void this.sync(this.generation)
  }
  private update():Update{
    const payload:Update={sea,seat:this.seat,rev:this.rev,after:this.after,round:this.round}
    if(this.active)payload.cmd={seq:++this.seq,input:this.input,orders:this.queue.slice(0,16)}
    return payload
  }
  private fail(reason:string){
    this.connected=false;this.room=false;this.active=false;clearInterval(this.timer);this.generation++
    this.onStatus('Disconnected');this.onError(reason)
  }
  private async sync(id:number){
    this.inflight++
    const start=performance.now(),message=this.update()
    this.sent=this.input
    const stop=new AbortController(),timeout=window.setTimeout(()=>stop.abort(),5500)
    try{
      const res=await fetch('/race',{method:'POST',signal:stop.signal,headers:{'content-type':'application/json'},body:JSON.stringify(message)})
      if(!res.ok)throw new Error('Race unavailable')
      const r:Reply=await res.json()
      if(id!==this.generation||(!message.cmd&&this.active))return
      this.lastResponse=performance.now();this.latency=Math.round(performance.now()-start)
      if(!r.state){if(r.error)this.fail(r.error);return}
      if(r.round===this.round&&r.version!<=this.version)return
      if(this.active&&this.round&&this.current?.self&&this.round!==r.round){this.fail('This race has closed. Start a new one in the harbor.');return}
      if(r.round!==this.round)this.decoder=new Decoder()
      if(!this.current||!this.connected){this.connected=true;this.onStatus('Connected')}
      this.round=r.round;this.version=r.version!;this.after=r.after??0;this.rev=r.rev??-1
      const handled=r.handled||0
      if(handled>this.lastHandled){
        const join=this.queue.some(a=>a.kind==='crew'&&a.num<=handled)
        this.lastHandled=handled
        this.queue=this.queue.filter(a=>a.num>handled)
        if(join&&r.error){this.onRefusal(r.error);if(!this.current?.self)this.active=false}
      }
      if(this.current?.players.some(p=>p.id===this.current?.self)&&!r.state.self){this.fail('Your pirate has left this race.');return}
      this.current=this.decoder.read(r.state)
      this.onFrame(this.current)
      if(r.events?.length)this.onNotice(r.events)
    }catch(e){
      if(id!==this.generation)return
      const age=performance.now()-this.lastResponse
      if(age>12000)this.fail('Lost contact with the race. Return to the harbor to rejoin.')
      else if(age>2100&&this.connected){this.connected=false;this.onStatus('Reconnecting…')}
    }finally{clearTimeout(timeout);if(id===this.generation)this.inflight--}
  }
  crew(join:Join){
    if(this.sim){
      const error=this.local!.join(1,join)
      if(error)this.onRefusal(error)
      return
    }
    this.active=true;this.queue.push({kind:'crew',num:++this.counter,join});this.schedule(true)
  }
  chat(message:ChatMessage){
    if(this.sim){this.sim.chat(1,message);return}
    if(!this.active||this.queue.length>=20)return
    this.queue.push({kind:'chat',num:++this.counter,message});this.schedule(true)
  }
  controls(input:Input){
    if(this.sim){this.sim.input(1,input);return}
    const sent=this.sent
    this.input=input
    if(this.active&&(!sent||input.forward!==sent.forward||input.right!==sent.right||input.run!==sent.run))this.schedule(true)
  }
  act(kind:Action,arg?:number,input?:Input){
    if(this.sim){if(input)this.sim.input(1,input);this.sim.act(1,kind,arg);return}
    if(!this.active||this.queue.length>=20)return
    this.input=input
    this.queue.push({kind,arg,num:++this.counter,input});this.schedule(true)
  }
  link(){
    const url=new URL(location.origin)
    if(sea!=='OPEN')url.searchParams.set('sea',sea)
    return url.href
  }
}
