import {strict as assert} from 'node:assert'
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import type {Order,Reply,Update} from '../src/edge/packet.ts'
import {Decoder} from '../src/shared/wire.ts'
import {neutral} from '../src/shared/world.ts'
import type {Input} from '../src/shared/world.ts'
import type {Frame,Action} from '../src/shared/protocol.ts'

const url=new URL('/race',process.env.SITE_URL||'http://127.0.0.1:4180/')
const sea=randomBytes(5).toString('hex').toUpperCase()
const durations:number[]=[]
class Tester{
  seat=randomBytes(16).toString('hex')
  status!:Frame
  id=0;seq=0;num=0;rev=-1;after=0;version=-1
  round?:string
  pending:Order[]=[]
  decoder=new Decoder()
  get me(){return this.decoder.people.get(this.id)!}
  get ship(){return this.decoder.vessels.get(this.me.team)!}
  async sync(i?:Partial<Input>){
    const seq=++this.seq
    const req:Update={sea,seat:this.seat,rev:this.rev,round:this.round,after:this.after,
      cmd:{seq,orders:this.pending,input:i?{...neutral(),...i,seq}:undefined}}
    const start=performance.now()
    const res=await fetch(url,{method:'POST',body:JSON.stringify(req),headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(7000)})
    if(!res.ok)throw Error('Server replied '+res.status+' '+(await res.text()).slice(0,100))
    const reply:Reply=await res.json()
    durations.push(performance.now()-start)
    if(reply.error)throw Error(reply.error)
    if(reply.version!<=this.version)return
    this.version=reply.version!;this.round=reply.round;this.rev=reply.rev!;this.after=reply.after!
    this.pending=this.pending.filter(x=>x.num>reply.handled!)
    this.status=this.decoder.read(reply.state!)
    this.id=this.status.self
  }
  async join(name:string,ship=0){
    this.pending.push({kind:'crew',join:{name,ship,flag:this.seq%8},num:++this.num})
    for(let a=0;a<6&&this.pending.length;a++){await this.sync();if(this.pending.length)await wait(100)}
    assert.ok(this.me)
  }
  async act(kind:Action|'leave'){
    this.pending.push({kind,num:++this.num})
    for(let a=0;a<6&&this.pending.length;a++){await this.sync();if(this.pending.length)await wait(100)}
    assert.equal(this.pending.length,0)
  }
}
const a=new Tester(),b=new Tester(),c=new Tester()
try{
  await a.join('River')
  await b.join('Salt',a.me.team)
  await c.join('Frost')
  assert.equal(a.me.team,b.me.team);assert.notEqual(a.me.team,c.me.team)
  await a.act('use')
  assert.equal(a.me.station,1)
  const start=a.ship.z
  const bx=b.me.x,bz=b.me.z
  for(let j=0;j<6;j++){
    await Promise.all([a.sync({forward:1,right:.36}),b.sync(),c.sync()])
    await wait(95)
  }
  await a.act('jump')
  await a.act('use')
  await wait(300)
  await Promise.all([a.sync(),b.sync(),c.sync()])
  assert.ok(a.ship.z<start-.25)
  assert.ok(Math.abs(a.ship.z-b.ship.z)<.1)
  assert.equal(a.ship.yaw,b.ship.yaw)
  assert.equal(b.me.x,bx);assert.equal(b.me.z,bz)
  assert.deepEqual(a.status.loot,c.status.loot)
  assert.equal(b.status.players.length,3)
  await a.act('leave')
  await b.sync()
  assert.ok(b.me);assert.equal(b.status.players.length,2)
  await b.act('leave')
  await c.sync()
  assert.equal(c.status.ships.length,1)
  durations.sort((x,y)=>x-y)
  console.log(JSON.stringify({origin:url.origin,sea,requests:durations.length,medianMs:Math.round(durations[Math.floor(durations.length*.5)]),p95Ms:Math.round(durations[Math.floor(durations.length*.95)]),clients:3,ships:2,loot:c.status.loot?.length}))
  console.log('OK · Shared helm movement, relative deck, equal treasure, join and cleanup')
}finally{
  await Promise.allSettled([a,b,c].filter(u=>u.me).map(u=>u.act('leave')))
}
