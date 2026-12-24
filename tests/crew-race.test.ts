import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { Rivals } from '../src/server/rivals.ts'
import { crewIndex, member } from '../src/server/crew.ts'
import { Practice } from '../src/server/practice.ts'
import { GOLDHEART, coastRadius } from '../src/shared/goldheart.ts'
import { ahead, BELT, CAPACITY, GOLD, HELM, HULL_HP, RACE_DURATION, raceClock, raceSecondsLeft, ROLES, TARGET, TICK } from '../src/shared/world.ts'
import { packet } from '../src/edge/packet.ts'
import { Decoder } from '../src/shared/wire.ts'

const join=(id:number,ship=0,helpers=false)=>({name:'Crew '+id,ship,flag:2,helpers})
const crew=(m:Match,id:number)=>[...m.players.values()].filter(p=>p.team===id)
const sail=(r:Rivals,seconds:number)=>{
  for(let i=0;i<Math.round(seconds/TICK);i++){r.think();r.game.step()}
}

test('a new crew has an explicit choice, and human arrivals replace only helpers',()=>{
  const m=new Match(),r=new Rivals(m,undefined,0)
  assert.equal(r.join(1,join(1,0,true)),'')
  const ship=m.ships.get(m.players.get(1)!.team)!,id=ship.id
  const mates=()=>crew(m,id).filter(p=>p.bot)
  assert.equal(mates().length,2)
  assert.equal(new Set(crew(m,id).map(p=>p.name)).size,3)
  const deckhand=m.players.get(member(crewIndex(ship),2))!
  const chest=m.spawnItem({x:0,z:0},GOLD)
  Object.assign(chest,{owner:deckhand.id})
  deckhand.held=chest.id
  const survivor=m.players.get(member(crewIndex(ship),1))!
  Object.assign(ship,{score:1800,hp:128,arsenal:3})
  assert.equal(r.join(2,join(2,id)),'')
  assert.deepEqual(mates(),[survivor])
  assert.equal(chest.deck,id)
  assert.equal(chest.owner,0)
  assert.equal(r.join(3,join(3,id)),'')
  assert.equal(mates().length,0)
  assert.equal(r.join(4,join(4,id)),'')
  assert.deepEqual(crew(m,id).map(p=>p.id),[1,2,3,4])
  assert.deepEqual([ship.score,ship.hp,ship.arsenal],[1800,128,3])
  r.remove(4);r.remove(3)
  assert.equal(mates().length,1)
  r.remove(1)
  assert.equal(mates().length,2)
  assert.equal(r.join(2,join(2)),'')
  assert.ok(!m.ships.has(id))
  const solo=m.players.get(2)!.team
  assert.equal(r.join(5,join(5,solo,true)),'')
  assert.equal(crew(m,solo).length,2)
  r.remove(5)
  assert.equal(m.players.size,1)
})

test('take over the helm on an active ship, preserve the race and restore its crew on departure',()=>{
  const m=new Match(),r=new Rivals(m,undefined,1)
  assert.equal(r.join(1,join(1)),'')
  sail(r,8)
  const captain=m.players.get(-1)!,s=m.ships.get(captain.team)!,start=m.started
  assert.equal(captain.station,HELM)
  s.score=3950
  const saved={x:s.x,z:s.z}
  assert.equal(r.join(2,join(2,s.id)),'')
  assert.equal(m.started,start)
  assert.equal(m.ships.size,2)
  assert.deepEqual({x:s.x,z:s.z},saved)
  assert.equal(s.score,3950)
  assert.equal(crew(m,s.id).length,3)
  assert.ok(!m.players.has(-1))
  assert.equal(s.throttle,0)
  m.act(2,'use')
  assert.equal(m.players.get(2)!.station,HELM)
  sail(r,1)
  const copy=Match.restore(JSON.parse(JSON.stringify(m.checkpoint())))
  const fleet=new Rivals(copy,JSON.parse(JSON.stringify(r.checkpoint())),1)
  assert.equal(copy.players.get(2)!.station,HELM)
  assert.equal(copy.ships.size,2)
  assert.ok(!copy.players.has(-1))
  assert.equal(fleet.join(3,join(3,s.id)),'')
  assert.equal(fleet.join(4,join(4,s.id)),'')
  assert.equal(crew(copy,s.id).filter(p=>p.bot).length,0)
  for(const id of [2,3,4])fleet.remove(id)
  assert.equal(copy.players.get(-1)!.team,s.id)
  assert.equal(copy.ships.get(s.id)!.score,3950)
  assert.equal(crew(copy,s.id).filter(p=>p.bot).length,3)
})

test('a helper gunner actually shoots, yields a cannon, and cannot displace a human',()=>{
  const m=new Match(),r=new Rivals(m,undefined,0)
  r.join(1,join(1,0,true));r.join(2,join(2))
  const [s,t]=m.ships.values()
  Object.assign(s,{x:0,z:255,yaw:0})
  Object.assign(t,{x:42,z:255,yaw:0})
  sail(r,3)
  const gunner=m.players.get(member(crewIndex(s),1))!,slot=gunner.station
  assert.ok(slot>=4&&t.hp<HULL_HP)
  const p=m.players.get(1)!
  Object.assign(p,{x:gunner.x,z:gunner.z,yaw:gunner.yaw,pitch:gunner.pitch})
  m.act(1,'use')
  assert.equal(p.station,slot)
  assert.equal(gunner.station,0)
  sail(r,2)
  assert.equal(p.station,slot)
  assert.equal(s.throttle,0)
})

test('a deckhand leaves a stopped ship, retrieves a real chest and stows it without banking it',()=>{
  const m=new Match(),r=new Rivals(m,undefined,0)
  r.join(1,join(1,0,true))
  const [s]=m.ships.values(),radius=coastRadius(0)
  Object.assign(s,ahead(GOLDHEART,0,radius+9),{yaw:Math.PI})
  m.hidden=[];m.items.clear()
  const chest=m.spawnItem(ahead(GOLDHEART,0,radius-7),GOLD)
  const hand=m.players.get(member(crewIndex(s),2))!
  let carried=false
  for(let j=0;j<12/TICK&&!chest.deck;j++){
    r.think();m.step()
    if(!hand.deck&&hand.held===chest.id)carried=true
  }
  assert.ok(carried)
  assert.equal(chest.deck,s.id)
  assert.equal(chest.owner,0)
  assert.equal(s.score,0)
})

test('even at capacity every seat can go to a person and helpers return when possible',()=>{
  const m=new Match(),r=new Rivals(m)
  const original=m.players.get(-1)!.team
  r.join(1,join(1,original))
  for(let id=2;id<=CAPACITY;id++){
    assert.equal(r.join(id,join(id,0,true)),'')
    assert.equal(r.humans,id)
    assert.ok(m.players.size<=CAPACITY)
    for(const ship of m.ships.values())assert.ok(crew(m,ship.id).length)
  }
  assert.equal(m.players.size,CAPACITY)
  assert.ok(r.join(CAPACITY+1,join(CAPACITY+1,original)).includes('full'))
  assert.equal(r.join(1,join(1,0,true)),'')
  assert.equal(r.humans,CAPACITY)
  for(let id=CAPACITY;id>1;id--)r.remove(id)
  assert.equal(r.humans,1)
  assert.equal(crew(m,m.players.get(1)!.team).length,3)
  assert.equal(m.ships.size,6)
})

test('practice crews support both choices and transfer to an existing ship',()=>{
  const m=new Match(),r=new Practice(m)
  assert.equal(r.join(1,join(1,0,true)),'')
  const [own]=m.ships.values()
  assert.equal(crew(m,own.id).length,3)
  const target=m.players.get(-1)!.team
  assert.equal(r.join(1,join(1,target)),'')
  assert.equal(m.players.get(1)!.team,target)
  assert.equal(crew(m,target).length,3)
  assert.ok(!m.ships.has(own.id))
  assert.equal(m.ships.size,4)
})

test('a full 40 minutes includes last-tick deposits, excludes unbanked loot and freezes the result',()=>{
  const m=new Match()
  assert.equal(RACE_DURATION,2400)
  assert.equal(raceClock(raceSecondsLeft(0,-1)),'40:00')
  m.join(1,join(1));m.join(2,join(2))
  const [a,b]=m.ships.values()
  Object.assign(a,{x:0,z:255,score:2000})
  b.score=2000-GOLD+1
  m.spawnItem({x:0,z:-2},GOLD,a.id)
  for(let i=1;i<Math.round(RACE_DURATION/TICK);i++)m.step()
  assert.equal(m.winner,0)
  assert.equal(raceClock(raceSecondsLeft(m.now,m.started)),'0:01')
  m.spawnItem({x:0,z:1},GOLD,b.id)
  m.step()
  assert.equal(m.winner,b.id)
  assert.equal(m.finish?.reason,'time')
  assert.equal(m.finish?.elapsed,2400)
  assert.equal(raceClock(raceSecondsLeft(m.now,m.started)),'0:00')
  assert.deepEqual(m.finish?.teams.map(team=>team.score),[2001,2000])
  const result=new Decoder().read(packet(m,1,-1))
  assert.deepEqual(result.finish,m.finish)
  m.remove(2)
  m.step()
  assert.equal(m.finish?.teams[0].id,b.id)
  m.act(1,'ready')
  for(let i=0;i<35;i++)m.step()
  assert.equal(m.winner,0)
  assert.equal(a.score,0)
  assert.equal(raceClock(raceSecondsLeft(m.now,m.started)),'40:00')
})

test('a shared first place survives a checkpoint, and reaching 30,000 still wins early',()=>{
  const m=new Match()
  for(const id of [1,2,3])m.join(id,join(id))
  const [a,b,c]=m.ships.values()
  a.score=b.score=1000;c.score=200
  m.now=RACE_DURATION-TICK
  const restored=Match.restore(JSON.parse(JSON.stringify(m.checkpoint())))
  restored.step()
  assert.deepEqual(restored.finish?.winners,[a.id,b.id])
  assert.equal(restored.finish?.reason,'time')
  m.now=12
  c.score=TARGET-GOLD
  m.spawnItem({x:0,z:0},GOLD,c.id)
  m.step()
  assert.equal(m.winner,c.id)
  assert.equal(m.finish?.reason,'target')
  assert.equal(m.finish?.teams[0].score,30000)
})

test('crossing the target on the last tick counts every crew’s deposit before ranking',()=>{
  const m=new Match()
  m.join(1,join(1));m.join(2,join(2))
  const [a,b]=m.ships.values()
  a.score=b.score=TARGET-GOLD
  m.spawnItem({x:0,z:-1},GOLD,a.id)
  m.spawnItem({x:0,z:-1},2*GOLD,b.id)
  m.now=RACE_DURATION-TICK
  m.step()
  assert.equal(m.winner,b.id)
  assert.equal(m.finish?.reason,'time')
  assert.deepEqual(m.finish?.teams.map(t=>t.score),[TARGET+GOLD,TARGET])
})

test('the same belt order groups weapons before tools without changing saved item IDs',()=>{
  assert.deepEqual(BELT.map(id=>ROLES[id]),['Flintlock','Long rifle','Blunderbuss','Knife','Scanner','Binoculars'])
})
