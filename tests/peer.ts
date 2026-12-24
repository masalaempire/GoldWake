import {Client} from '@colyseus/sdk'
import type {Room} from '@colyseus/sdk'
import type {Frame} from '../src/shared/protocol.ts'
import type {Packet} from '../src/shared/wire.ts'
import {Decoder} from '../src/shared/wire.ts'
import {neutral} from '../src/shared/world.ts'
import type {Input} from '../src/shared/world.ts'
import {setTimeout as wait} from 'node:timers/promises'
export {wait}
export const endpoint=process.env.GAME_URL||'ws://127.0.0.1:4173'
export async function until(fn:()=>unknown,label:string,timeout=5000){
  const start=Date.now()
  while(!fn()){
    if(Date.now()-start>timeout)throw Error('Timed out waiting for '+label)
    await wait(18)
  }
}
export class Peer {
  room!:Room
  id=0
  data!:Frame
  decoder=new Decoder()
  error=''
  gaps:number[]=[]
  seen=0
  last=0
  seq=0
  get me(){return this.decoder.people.get(this.id)!}
  get ship(){return this.decoder.vessels.get(this.me.team)!}
  async connect(code:string,seat?:string){
    const client=new Client(endpoint)
    this.room=seat?await client.joinById(seat):await client.joinOrCreate('sea',{channel:code})
    this.room.onMessage('f',(msg:Packet)=>{
      this.data=this.decoder.read(msg)
      const now=performance.now()
      if(this.last&&this.me)this.gaps.push(now-this.last)
      this.last=now;this.seen++
    })
    this.room.onMessage('aboard',(id:number)=>this.id=id)
    this.room.onMessage('refused',(x:string)=>this.error=x)
    this.room.onMessage('fx',()=>{})
    this.room.onError((_,message)=>this.error=message??'Error')
    return this
  }
  async join(n:number,ship=0){
    this.error=''
    const count=this.seen
    this.room.send('crew',{name:'Guest '+n,ship,flag:n%8})
    await until(()=>this.error||(this.seen>count&&this.me&&(!ship||this.me.team===ship)),'crew join',9000)
    if(this.error)throw Error(this.error)
  }
  use(kind='use',arg?:number){this.room.send('act',{kind,arg})}
  steer(input:Partial<Input>={}){this.room.send('controls',{...neutral(),...input,seq:++this.seq})}
  async close(){if(this.room)await this.room.leave()}
}
