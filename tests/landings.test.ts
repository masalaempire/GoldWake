import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { Rivals } from '../src/server/rivals.ts'
import { crewIndex, member } from '../src/server/crew.ts'
import { Practice } from '../src/server/practice.ts'
import { coastRadius, GOLDHEART, groundHeight, pool, riverX } from '../src/shared/goldheart.ts'
import {
  ahead, angle, atBase, BANK_RADIUS, bearing, CAPACITY, DECK, dist, GOLD, HELM, home,
  HOME_RADIUS, HULL_HP, neutral, SHIPS, STATIONS, TAU, TICK,
} from '../src/shared/world.ts'

const join=(id:number,ship=0,helpers=false)=>({name:'Crew '+id,ship,flag:0,helpers})

function run(r:Rivals,seconds:number){
  for(let n=0;n<Math.round(seconds/TICK);n++){r.think();r.game.step()}
}

function landing(){
  const m=new Match(),r=new Rivals(m,undefined,0)
  assert.equal(r.join(1,join(1,0,true)),'')
  const p=m.players.get(1)!,s=m.ships.get(p.team)!
  const crew=[1,2].map(role=>m.players.get(member(crewIndex(s),role))!)
  const shore=coastRadius(Math.PI)
  Object.assign(s,{x:0,z:shore+9,yaw:0})
  m.hidden=[];m.items.clear()
  const chest=(x:number,d:number)=>m.spawnItem({x,z:shore-d},GOLD)
  const land=()=>Object.assign(p,{deck:0,x:0,z:shore-10,y:groundHeight(0,shore-10),station:0})
  const board=()=>Object.assign(p,{deck:s.id,x:0,z:6.4,y:DECK,station:0})
  const other=(id:number,x:number,z:number)=>{
    assert.equal(r.join(id,join(id)),'')
    const q=m.players.get(id)!,boat=m.ships.get(q.team)!
    Object.assign(boat,{x,z,yaw:Math.PI/2})
    Object.assign(q,{x:STATIONS[5].x,z:STATIONS[5].z,station:6,yaw:-Math.PI/2,pitch:.14})
    return boat
  }
  return {r,m,p,s,crew,chest,land,board,other}
}

test('both helpers collect separate chests repeatedly and wait for their last player',()=>{
  const {r,m,s,p,crew,chest,land,board,other}=landing()
  const cargo=[chest(-6,10),chest(6,14),chest(-6,22),chest(6,24),chest(4,32),chest(-2,38)]
  const passer=other(2,2.65,s.z+42)
  land()
  run(r,4)
  assert.ok(crew.every(q=>!q.deck&&q.held))
  assert.notEqual(crew[0].held,crew[1].held)
  run(r,31)
  assert.ok(cargo.every(c=>c.deck===s.id&&!c.owner))
  assert.equal(s.speed,0)
  assert.equal(s.score,0)
  assert.equal(p.deck,0)
  assert.ok(!m.events.some(e=>e.type==='fire'))
  board()
  run(r,49)
  assert.equal(passer.hp,HULL_HP)
  assert.equal(s.score,GOLD*cargo.length)
  assert.ok(atBase(p,s)&&p.wallet>0)
})

test('a vacant helm sends both hands out and lets a slower runner finish before departure',()=>{
  const {r,m,s,crew,chest}=landing()
  const close=chest(-3,6),far=chest(8,43)
  run(r,7)
  assert.equal(close.deck,s.id)
  assert.ok(crew.some(q=>!q.deck))
  assert.equal(s.speed,0)
  const saved=structuredClone({match:m.checkpoint(),rivals:r.checkpoint()})
  const resumed=new Rivals(Match.restore(saved.match),saved.rivals,0)
  run(r,60);run(resumed,60)
  assert.equal(s.score,2*GOLD)
  assert.ok(!m.items.has(far.id))
  assert.deepEqual(resumed.game.checkpoint(),m.checkpoint())
})

test('helpers keep searching alongside a player after the usual fleet haul',()=>{
  const {r,m,s,chest,land,board}=landing()
  land()
  for(let i=0;i<10;i++)m.spawnItem({x:1,z:2},GOLD,s.id)
  const a=chest(-5,11),b=chest(5,13)
  run(r,20)
  assert.equal(a.deck,s.id);assert.equal(b.deck,s.id)
  assert.equal(s.score,0)
  board()
  run(r,48)
  assert.equal(s.score,12*GOLD)
})

test('a picked-clean beach sends both helpers inland for more treasure',()=>{
  const {r,s,crew,chest}=landing()
  const a=chest(-8,83),b=chest(10,95)
  run(r,20)
  assert.deepEqual(new Set(crew.map(p=>p.held)),new Set([a.id,b.id]))
  run(r,60)
  assert.equal(s.score,2*GOLD)
})

test('a helper can take cargo from the falls out to sea and back to the northern lighthouse',()=>{
  const m=new Match()
  assert.equal(m.join(1,join(1,0,true),false,44),'')
  const r=new Rivals(m,undefined,0),p=m.players.get(1)!,s=m.ships.get(p.team)!
  assert.ok(home(s.slot,s.id).z<-410)
  Object.assign(s,{x:riverX(pool.z),z:pool.z,yaw:0})
  m.spawnItem({x:1,z:-3},GOLD,s.id)
  let passedMouth=false
  for(let i=0;i<230/TICK&&!s.score;i++){
    r.think();m.step()
    if(s.z>185&&Math.abs(s.x-riverX(s.z))<14)passedMouth=true
  }
  assert.ok(passedMouth&&atBase(p,s))
  assert.equal(s.score,GOLD)
})

test('an attack recalls both hunters, turns the ship and hits the attacker instead of a closer decoy',()=>{
  const {r,m,s,crew,chest,land,other}=landing()
  const a=chest(-6,10),b=chest(6,14),c=chest(-6,22),d=chest(6,26)
  const target=other(2,2.65,s.z+42),decoy=other(3,-26,s.z+10)
  land()
  run(r,4)
  assert.ok(crew.every(q=>!q.deck&&q.held))
  m.act(2,'attack')
  run(r,8)
  assert.equal(m.attacker(s)?.id,target.id)
  assert.equal(s.hp,HULL_HP-26)
  assert.ok(crew.every(q=>q.deck===s.id&&!q.held))
  assert.equal(a.deck,s.id);assert.equal(b.deck,s.id)
  assert.ok(crew.some(q=>q.station===HELM)&&crew.some(q=>q.station>=4))
  assert.ok(target.hp<HULL_HP)
  assert.equal(decoy.hp,HULL_HP)
  assert.ok(Math.abs(s.yaw)>1)
  run(r,28)
  assert.equal(c.deck,s.id);assert.equal(d.deck,s.id)
  assert.equal(s.speed,0)
  assert.equal(s.score,0)
  assert.equal(decoy.hp,HULL_HP)
})

test('a rival crew with a captain answers a hit even with the attacker directly astern',()=>{
  const m=new Match(721),r=new Rivals(m,undefined,1)
  assert.equal(r.join(1,join(1)),'')
  const p=m.players.get(1)!,s=m.ships.get(p.team)!,victim=m.ships.get(m.players.get(-1)!.team)!
  Object.assign(victim,{x:0,z:246,yaw:0})
  Object.assign(s,{x:2.65,z:288,yaw:Math.PI/2})
  Object.assign(p,{station:6,yaw:-Math.PI/2,pitch:.14})
  m.act(1,'attack')
  for(let i=0;i<35;i++)m.step()
  assert.equal(m.attacker(victim)?.id,s.id)
  assert.equal(victim.hp,HULL_HP-26)
  run(r,6)
  assert.ok(m.events.some(e=>e.type==='impact'&&e.team===s.id&&e.who===-2))
  assert.equal(m.players.get(-1)!.station,HELM)
  assert.ok(s.hp<HULL_HP)
})

test('a human at the wheel stays in charge during a landing and incoming fire',()=>{
  const {r,m,s,p,crew,chest,other}=landing()
  chest(-6,10);chest(6,14)
  m.act(p.id,'use')
  assert.equal(p.station,HELM)
  const attacker=other(2,2.65,s.z+42)
  run(r,4)
  assert.ok(crew.every(q=>!q.deck&&q.held))
  m.act(2,'attack')
  run(r,5)
  assert.equal(p.station,HELM)
  assert.equal(s.yaw,0)
  m.input(p.id,{...neutral(),right:1,seq:1})
  run(r,.25)
  assert.ok(s.turn>0)
  assert.equal(attacker.hp,HULL_HP)
})

test('the opening fleet surrounds Goldheart, then every new ship fills the largest gap',()=>{
  const m=new Match(),r=new Rivals(m)
  assert.equal(r.join(1,join(1)),'')
  const sites=()=>[...m.ships.values()].map(s=>home(s.slot,s.id))
  const first=sites()
  assert.equal(first.length,6)
  assert.equal(SHIPS[m.ships.get(m.players.get(1)!.team)!.slot],'Sundancer')
  for(const port of first){
    assert.ok(Math.abs(dist(GOLDHEART,port)-HOME_RADIUS)<.001)
    for(const other of first)if(other!==port)assert.ok(dist(port,other)>390)
  }
  for(let id=2;id<=12;id++){
    const before=sites()
    const gap=(slot:number)=>Math.min(...before.map(site=>dist(home(slot,0),site)))
    const best=Math.max(...Array.from({length:CAPACITY},(_,i)=>gap(i)))
    assert.equal(r.join(id,join(id)),'')
    const s=m.ships.get(m.players.get(id)!.team)!
    assert.ok(Math.abs(gap(s.slot)-best)<.001)
    assert.ok(atBase(m.players.get(id)!,s))
  }
  const practice=new Match()
  new Practice(practice).join(1,join(1))
  const points=[...practice.ships.values()].map(s=>home(s.slot,s.id))
  assert.equal(points.length,5)
  for(const point of points)for(const other of points)if(point!==other)assert.ok(dist(point,other)>390)
})

test('old harbors move with docked crews and their cargo while voyages in progress stay put',()=>{
  const m=new Match(),r=new Rivals(m)
  const docked=m.ships.get(m.players.get(-1)!.team)!,atSea=m.ships.get(m.players.get(-4)!.team)!
  const old=ahead(GOLDHEART,Math.PI-docked.slot*TAU/CAPACITY,HOME_RADIUS)
  const yaw=bearing(old,GOLDHEART)
  Object.assign(docked,{...ahead(old,yaw,29),yaw,score:7000,power:2})
  const swimmer=m.players.get(-3)!
  Object.assign(swimmer,{...ahead(old,yaw,19),deck:0,yaw})
  Object.assign(atSea,{x:0,z:267,speed:3,yaw:.75,score:1500})
  const cargo=m.spawnItem({x:1,z:2},GOLD,docked.id)
  const save=structuredClone(m.checkpoint())
  save.mapVersion=3
  const restored=Match.restore(save)
  const moved=restored.ships.get(docked.id)!,port=home(moved.slot,moved.id)
  assert.ok(dist(port,old)>300)
  assert.ok(Math.abs(dist(moved,port)-29)<.001)
  assert.ok(Math.abs(angle(moved.yaw-bearing(port,GOLDHEART)))<.001)
  assert.ok(dist(restored.players.get(swimmer.id)!,port)<BANK_RADIUS)
  assert.equal(moved.score,7000)
  assert.equal(moved.power,2)
  assert.deepEqual(restored.items.get(cargo.id),cargo)
  assert.deepEqual(restored.ships.get(atSea.id),atSea)
  assert.equal(restored.epoch,m.epoch)
  assert.equal(new Rivals(restored,r.checkpoint()).humans,0)
  assert.deepEqual(Match.restore(structuredClone(restored.checkpoint())).checkpoint(),restored.checkpoint())
})
