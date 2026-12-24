import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Match} from '../src/server/match.ts'
import {snapshots} from '../src/server/snapshots.ts'
import {CompactStream,Decoder} from '../src/shared/wire.ts'
import {DECK,GOLD,HULL_HP,MYTHIC,TICK,absPos,angle,dist,floorAt,home,neutral,onDeck,toWorld} from '../src/shared/world.ts'

function setup(){
  const m=new Match(321)
  for(const id of [1,2])m.join(id,{name:'Test '+id,ship:0,flag:id})
  const p=m.players.get(1)!,q=m.players.get(2)!,s=m.ships.get(p.team)!,t=m.ships.get(q.team)!
  Object.assign(s,{x:0,z:300,yaw:0})
  Object.assign(t,{x:30,z:300,yaw:0})
  for(const u of [p,q])Object.assign(u,{x:0,z:0,yaw:0,pitch:0,safe:0})
  m.now=5;m.events=[]
  return {m,p,q,s,t}
}
function tick(m:Match,n:number){for(let i=0;i<n;i++)m.step()}

test('death ashore and in open water drops the original chest, even across a compact update',()=>{
  for(const z of [130,265]){
    const {m,p,q}=setup()
    const at={x:0,z}
    const y=floorAt(m.islands,at)
    Object.assign(q,{...at,deck:0,y})
    Object.assign(p,{...at,z:z+2,deck:0,y,item:5})
    const chest=m.spawnItem({...at,z:z-.6},MYTHIC)
    m.act(q.id,'use')
    assert.equal(q.held,chest.id)
    const stream=new CompactStream(),decoder=new Decoder(),rev=m.lootRevision
    decoder.read(stream.encode(snapshots(m)(p.id,true,-1)))
    m.act(p.id,'attack')
    assert.equal(q.dead,10);assert.equal(q.held,0)
    assert.equal(m.items.get(chest.id),chest)
    assert.deepEqual(chest,{...at,id:chest.id,deck:0,owner:0,value:MYTHIC})
    const update=decoder.read(stream.encode(snapshots(m)(p.id,false,rev)))
    assert.deepEqual(update.loot?.find(l=>l.id===chest.id),chest)
    m.act(p.id,'use');assert.equal(p.held,chest.id)
    tick(m,299);assert.ok(q.dead>0)
    m.step();assert.equal(q.dead,0);assert.equal(q.deck,q.team)
    assert.equal(q.hp,100);assert.equal(p.held,chest.id)
  }
})

test('wreck cargo, crew-held treasure and shore loot are distinct and can be stolen and banked once',()=>{
  const {m,p,q,s,t}=setup()
  m.join(3,{name:'Scout',flag:1,ship:s.id})
  const mate=m.players.get(3)!
  Object.assign(mate,{deck:0,x:0,z:220,y:-.68,yaw:0})
  const away=m.spawnItem({x:0,z:219},GOLD)
  m.act(mate.id,'use')
  s.yaw=1.22;s.score=3000;s.arsenal=3
  const carried=m.spawnItem({x:0,z:-.5},GOLD,s.id)
  m.act(p.id,'use')
  const cargo=m.spawnItem({x:1.8,z:4.5},MYTHIC,s.id)
  const at=toWorld(s,cargo)
  Object.assign(q,{deck:s.id,x:1.8,z:4.5})
  const count=m.items.size,hidden=m.hidden.length
  m.sink(s);m.sink(s)
  assert.equal(s.sunk,10);assert.equal(p.dead,10);assert.equal(mate.dead,10)
  assert.equal(q.deck,0);assert.equal(q.dead,0)
  assert.equal(p.held,0);assert.equal(mate.held,0)
  assert.equal(m.items.size,count);assert.equal(m.hidden.length,hidden)
  for(const i of [cargo,carried,away]){
    assert.equal(i.deck,0);assert.equal(i.owner,0);assert.equal(m.items.get(i.id),i)
  }
  assert.equal(dist(at,cargo),0);assert.equal(dist(away,mate),0)
  m.act(q.id,'use');assert.equal(q.held,cargo.id)
  Object.assign(q,{deck:t.id,x:0,z:0,y:DECK})
  const port=home(t.slot,t.id)
  Object.assign(t,{x:port.x,z:port.z})
  m.bank();m.bank()
  assert.equal(t.score,MYTHIC);assert.equal(q.wallet,MYTHIC)
  assert.equal(m.items.has(cargo.id),false)
  tick(m,299);assert.ok(s.sunk>0)
  m.step();assert.equal(s.sunk,0);assert.equal(p.dead,0)
  assert.equal(s.hp,HULL_HP);assert.equal(s.arsenal,3);assert.equal(s.score,3000)
  assert.equal(m.items.get(carried.id),carried)
})

test('walking into any side of either ship boards with cargo and preserves the world look direction',()=>{
  for(const rival of [false,true])for(const [x,z,yaw] of [[4.3,0,-Math.PI/2],[-4.3,0,Math.PI/2],[0,9.1,0],[0,-9.8,Math.PI]]){
    const {m,p,s,t}=setup(),boat=rival?t:s
    boat.yaw=.76
    const pos=toWorld(boat,{x,z})
    Object.assign(p,{...pos,deck:0,y:-.68,yaw:boat.yaw+yaw,pitch:-.25})
    const chest=m.spawnItem(pos)
    m.act(p.id,'use');assert.equal(p.held,chest.id)
    const before=p.yaw
    m.input(p.id,{...neutral(),deck:0,forward:1,yaw:before,pitch:-.25})
    tick(m,9)
    assert.equal(p.deck,boat.id);assert.equal(p.held,chest.id);assert.equal(p.y,DECK)
    assert.ok(onDeck(p));assert.ok(Math.abs(angle(before-p.yaw-boat.yaw))<1e-7)
    assert.equal(p.pitch,-.25)
    m.input(p.id,{...neutral(),deck:0,forward:1,yaw:0})
    assert.ok(Math.abs(angle(p.yaw-yaw))<1e-7)
  }
})

test('idle swimmers, parallel swimmers and pirates walking off deck are never pulled back aboard',()=>{
  const {m,p,s}=setup()
  Object.assign(p,{deck:0,x:3.5,z:s.z,y:-.68})
  tick(m,20);assert.equal(p.deck,0)
  m.input(p.id,{...neutral(),forward:1})
  tick(m,8);assert.equal(p.deck,0)
  Object.assign(p,{deck:s.id,x:3.05,z:0,y:DECK})
  m.input(p.id,{...neutral(),forward:1,yaw:Math.PI/2})
  tick(m,9);assert.equal(p.deck,0);assert.ok(absPos(p,m.ships).x>4)
})

test('a hard impact damages both crews once, persists through recovery and can sink both ships',()=>{
  const {m,s,t}=setup()
  Object.assign(s,{speed:6,throttle:1})
  Object.assign(t,{x:0,z:s.z-16.22,yaw:Math.PI,speed:6,throttle:1})
  m.step()
  const ram=m.events.filter(e=>e.type==='ram')
  assert.equal(ram.length,1);assert.ok(ram[0].n!>40)
  assert.equal(s.hp,t.hp);assert.equal(s.hp,HULL_HP-ram[0].n!)
  assert.ok(s.pushZ>0&&t.pushZ<0)
  const restored=Match.restore(structuredClone(m.checkpoint()))
  const [a,b]=[...restored.ships.values()]
  Object.assign(a,{speed:6,pushZ:0})
  Object.assign(b,{speed:6,pushZ:0})
  restored.step()
  assert.equal(a.hp,s.hp,'pressing into the same hull must not deal damage again')
  b.z-=5;restored.step()
  Object.assign(a,{hp:2,speed:6,pushZ:0})
  Object.assign(b,{z:a.z-16.18,hp:2,speed:6,pushZ:0})
  const loot=[a,b].map(u=>restored.spawnItem({x:0,z:1},GOLD,u.id))
  restored.step()
  assert.equal(a.sunk,10);assert.equal(b.sunk,10)
  assert.equal(restored.events.filter(e=>e.type==='sink').length,2)
  for(const chest of loot)assert.equal(chest.deck,0)
})

test('parallel sailing, resting contact and a gentle approach are safe',()=>{
  for(const [yaw,speed] of [[0,6],[0,0],[Math.PI/2,1]]){
    const {m,s,t}=setup()
    Object.assign(s,{yaw,speed})
    Object.assign(t,{x:yaw?11:6.1,yaw:0,speed:yaw?0:speed})
    tick(m,30)
    assert.equal(s.hp,HULL_HP);assert.equal(t.hp,HULL_HP)
    assert.equal(m.events.some(e=>e.type==='ram'),false)
  }
})
