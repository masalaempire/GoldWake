import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { newOrders, Sailor } from '../src/server/sailor.ts'
import { snapshots } from '../src/server/snapshots.ts'
import { Decoder } from '../src/shared/wire.ts'
import {
  absPos, angle, atBase, BANK_RADIUS, bearing, clamp, dist, home, ISLANDS, MYTHIC, neutral,
  SEA_LIMIT, TICK, type Point,
} from '../src/shared/world.ts'
import {
  CRAG, GOLDHEART, groundHeight, jungle, obstacles, pool, riverX, shoreDistance, waterDistance,
} from '../src/shared/goldheart.ts'

function add(m: Match, id: number, ship = 0) {
  assert.equal(m.join(id,{name:'Sailor '+id,ship,flag:0}), '')
  return m.players.get(id)!
}

test('Goldheart is one contiguous treasure island with navigable tidal water and dry, reachable loot',()=>{
  assert.deepEqual(ISLANDS,[GOLDHEART])
  assert.ok(SEA_LIMIT < 550 && GOLDHEART.radius >= 180)
  for(let z=pool.z;z<205;z++){
    assert.ok(waterDistance(riverX(z),z)>=12)
    assert.ok(groundHeight(riverX(z),z)<-.58)
  }
  for(const o of jungle)assert.ok(groundHeight(o.x,o.z)>0)
  for(let seed=0;seed<24;seed++){
    const m=new Match(seed)
    assert.equal(m.items.size,92)
    assert.equal(m.hidden.length,34)
    assert.ok([...m.items.values()].some(i=>dist(i,GOLDHEART)<55))
    assert.ok([...m.items.values()].some(i=>waterDistance(i.x,i.z)>-15))
    for(const i of [...m.items.values(),...m.hidden]){
      assert.ok(dist(i,GOLDHEART)>CRAG+2)
      assert.ok(groundHeight(i.x,i.z)>.35)
      assert.ok(!obstacles(i).some(o=>dist(o,i)<o.radius+1))
    }
  }
})

test('an entire river trip by player actions, from helm to scanner to the home outfitter',()=>{
  const m=new Match(17),p=add(m,1),s=m.ships.get(p.team)!
  const port=home(s.slot,s.id),a=new Sailor(m,p,newOrders())
  function until(condition:()=>boolean,control:()=>void,limit:number){
    for(let n=0;n<limit/TICK;n++){
      if(condition())return
      if(!(n%3))control()
      m.step()
    }
    assert.fail('Timed out at '+JSON.stringify({at:m.now,s,p}))
  }
  function steer(waypoint:Point) {
    const diff=angle(bearing(s,waypoint)-s.yaw)
    m.input(1,{...neutral(),forward:Math.abs(diff)<.56?1:0,right:clamp(diff*2.9-s.turn*.5,-1,1)})
  }
  m.act(1,'use')
  assert.equal(p.station,1)
  until(()=>s.z<189,()=>steer({x:riverX(188),z:188}),70)
  until(()=>s.z<pool.z+2,()=>{
    const z=Math.max(pool.z,s.z-8)
    steer({x:riverX(z),z})
    assert.ok(waterDistance(s.x,s.z)>5)
  },55)
  m.act(1,'jump');m.act(1,'use')
  assert.ok(dist(s,pool)<6)
  // A real cache on the east bank. No position, loot or money is injected.
  const cache=m.hidden.find(i=>i.x>58 && i.x<67 && Math.abs(i.z-pool.z)<4)!
  assert.ok(cache)
  m.act(1,'select',3)
  until(()=>m.signal(p)>=2,()=>a.walkTo(cache),16)
  assert.equal(p.deck,0)
  const before=snapshots(m)(1,true,-1)
  assert.ok(!before.l?.some(row=>row[1]===Math.round(cache.x*100)&&row[2]===Math.round(cache.z*100)))
  m.act(1,'attack')
  const prize=[...m.items.values()].find(i=>i.value===MYTHIC)!
  assert.ok(prize)
  assert.equal(m.hidden.includes(cache),false)
  until(()=>p.held===prize.id,()=>a.pickup(prize),5)
  until(()=>prize.deck===s.id,()=>a.stow(),18)
  assert.equal(s.score,0)
  assert.equal(p.held,0)
  until(()=>p.station===1,()=>a.station(1),6)
  until(()=>s.z>189,()=>{
    const z=Math.min(195,s.z+8)
    steer({x:riverX(z),z})
  },60)
  until(()=>s.score>0,()=>steer(port),70)
  assert.ok(dist(s,port)<=BANK_RADIUS)
  assert.equal(s.score,MYTHIC)
  assert.equal(p.wallet,MYTHIC)
  assert.equal(s.trips,1)
  assert.ok(!m.items.has(prize.id))
  m.act(1,'jump')
  m.act(1,'buy',3)
  assert.equal(s.power,1)
  assert.equal(s.score,MYTHIC)
  assert.equal(p.wallet,MYTHIC-250)
  const frame=new Decoder().read(snapshots(m)(1,true,-1))
  assert.equal(frame.ships[0].power,1)
  assert.equal(frame.ships[0].cannons.length,4)
  assert.equal(frame.players[0].wallet,p.wallet)
  for(let n=0;n<41/TICK;n++)m.step()
  assert.equal(m.hidden.length,34)
  assert.ok(m.hidden.every(i=>shoreDistance(GOLDHEART,i)<0))
})

test('only the home outfitter can debit a wallet, even if someone stays behind, boards a rival or dies',()=>{
  const m=new Match(),p=add(m,1),q=add(m,2,p.team),enemy=add(m,3)
  const s=m.ships.get(p.team)!,other=m.ships.get(enemy.team)!
  const dock={x:s.x,z:s.z},away={x:200,z:0}
  p.wallet=10000
  const refused=()=>{
    assert.equal(atBase(p,s),false)
    for(let id=1;id<=7;id++)m.act(p.id,'buy',id)
    assert.equal(p.wallet,10000)
    assert.deepEqual([p.swim,s.rig,s.power,s.powder,s.reload],[0,0,0,0,0])
  }
  Object.assign(s,away);refused()
  Object.assign(p,{deck:0,...dock});refused()
  Object.assign(s,dock);Object.assign(p,away);refused()
  Object.assign(p,{deck:other.id,x:0,z:0});refused()
  Object.assign(s,{x:other.x,z:other.z});p.deck=s.id;refused()
  Object.assign(s,dock);p.dead=2;refused()
  p.dead=0
  for(const id of [0,8,1.5,NaN,Infinity])m.act(1,'buy',id)
  assert.equal(p.wallet,10000)
  for(let i=1;i<=5;i++)for(let j=0;j<4;j++)m.act(p.id,'buy',i)
  assert.equal(p.wallet,2000)
  assert.deepEqual([p.swim,s.rig,s.power,s.powder,s.reload],[3,3,3,3,3])
  const friend=new Decoder().read(snapshots(m)(q.id,true,-1))
  assert.equal(friend.ships.find(u=>u.id===s.id)?.powder,3)
  assert.equal(friend.players.find(u=>u.id===p.id)?.wallet,0)
  assert.equal(q.swim,0)
  assert.equal(other.power,0)
  m.sink(s)
  for(let n=0;n<10/TICK;n++)m.step()
  assert.ok(atBase(p,s))
  assert.deepEqual([p.swim,s.rig,s.power,s.powder,s.reload],[3,3,3,3,3])
  assert.equal(p.wallet,2000)
})

test('old sea checkpoints relocate crews without duplicating spending money, banked points or cargo',()=>{
  const m=new Match(4),p=add(m,1),s=m.ships.get(p.team)!
  Object.assign(s,{x:0,z:448,rig:2,score:2500})
  Object.assign(p,{wallet:500,deck:0,x:-411,z:22})
  const cargo=m.spawnItem({x:1,z:2},500,s.id)
  const data=JSON.parse(JSON.stringify(m.checkpoint()))
  delete data.mapVersion
  for(const key of ['power','powder','reload','pushX','pushZ'])delete data.ships[0][1][key]
  const game=Match.restore(data)
  const crew=game.players.get(1)!,ship=game.ships.get(s.id)!
  assert.equal(crew.wallet,500);assert.equal(crew.deck,ship.id)
  assert.ok(dist(absPos(crew,game.ships),GOLDHEART)<SEA_LIMIT)
  assert.equal(ship.score,2500);assert.equal(ship.rig,2);assert.equal(ship.power,0)
  assert.deepEqual(game.items.get(cargo.id),cargo)
  assert.equal(game.items.size,92)
  assert.equal(game.hidden.length,34)
  game.step()
  assert.deepEqual(Match.restore(structuredClone(game.checkpoint())).checkpoint(),game.checkpoint())
})

test('all 50 old home berths migrate inside their own distinct port',()=>{
  const m=new Match()
  for(let n=1;n<=50;n++)add(m,n)
  const data=JSON.parse(JSON.stringify(m.checkpoint()))
  delete data.mapVersion
  for(const [,s] of data.ships){
    const a=s.slot*2*Math.PI/50
    s.x=Math.sin(a)*719
    s.z=Math.cos(a)*719
  }
  const next=Match.restore(data)
  const ships=[...next.ships.values()]
  assert.equal(ships.length,50)
  for(const s of ships){
    const port=home(s.slot,s.id)
    assert.ok(Math.abs(dist(port,s)-29)<1e-6)
    for(const b of ships)if(b!==s)assert.ok(dist(port,home(b.slot,b.id))>BANK_RADIUS)
    assert.ok(atBase([...next.players.values()].find(p=>p.team===s.id)!,s))
  }
})
