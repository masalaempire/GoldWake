import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Match} from '../src/server/match.ts'
import {Rivals} from '../src/server/rivals.ts'
import {snapshots} from '../src/server/snapshots.ts'
import {CompactStream, Decoder} from '../src/shared/wire.ts'
import {FIRE,SCATTER,hasRound,reloadTime,shotDamage,shotSpeed} from '../src/shared/gunnery.ts'
import {guns} from '../src/shared/firearms.ts'
import {HULL_HP,STATIONS,TICK,dist,neutral} from '../src/shared/world.ts'

function duel(){
  const m=new Match(232)
  m.join(1,{name:'Gunner',ship:0,flag:1})
  m.join(2,{name:'Opponent',ship:0,flag:2})
  const p=m.players.get(1)!,q=m.players.get(2)!,s=m.ships.get(p.team)!,t=m.ships.get(q.team)!
  Object.assign(s,{x:0,z:300,yaw:0})
  Object.assign(t,{x:42,z:302.65,yaw:0})
  for(const u of [p,q])Object.assign(u,{safe:0,x:0,z:0,pitch:0,yaw:0})
  Object.assign(p,{x:STATIONS[6].x,z:STATIONS[6].z,station:7,yaw:Math.PI/2,pitch:.14})
  m.now=6;m.events=[]
  return {m,p,q,s,t}
}
function tick(m:Match,n:number){for(let i=0;i<n;i++)m.step()}

test('the outfitter sells each round once per ship, gunners choose independently and share reloads',()=>{
  const m=new Match()
  m.join(1,{name:'One',ship:0,flag:0})
  const p=m.players.get(1)!,s=m.ships.get(p.team)!
  m.join(2,{name:'Two',ship:s.id,flag:0})
  const q=m.players.get(2)!
  const stream=new CompactStream(),decoder=new Decoder()
  decoder.read(stream.encode(snapshots(m)(1,true,-1)))
  p.wallet=2000;q.wallet=750
  p.station=4;q.station=5
  m.act(1,'ammo',1);assert.equal(p.ammo,0)
  m.act(2,'buy',7);assert.equal(q.wallet,750)
  m.act(1,'buy',6);m.act(2,'buy',6)
  assert.equal(p.wallet,1250);assert.equal(q.wallet,750)
  assert.ok(hasRound(s,SCATTER));assert.ok(!hasRound(s,FIRE))
  m.act(1,'buy',7);assert.equal(p.wallet,0);assert.equal(s.score,0)
  m.act(2,'ammo',SCATTER);m.act(1,'ammo',FIRE)
  for(const invalid of [-1,3,4,1.1,Infinity,NaN])m.act(2,'ammo',invalid)
  assert.equal(p.ammo,FIRE);assert.equal(q.ammo,SCATTER)
  m.act(1,'attack')
  assert.equal(s.cannons[0],reloadTime(s,FIRE))
  m.act(1,'ammo',0);m.act(1,'attack')
  assert.equal(m.shots.length,1);assert.equal(m.shots[0].ammo,FIRE)
  const f=decoder.read(stream.encode(snapshots(m)(1,false,m.lootRevision)))
  assert.equal(f.ships[0].arsenal,3);assert.equal(f.players[1].ammo,SCATTER);assert.equal(f.shots[0].ammo,FIRE)
  assert.deepEqual(Match.restore(structuredClone(m.checkpoint())).checkpoint(),m.checkpoint())
  m.restartAt=m.now;m.winner=s.id;m.step()
  assert.equal(s.arsenal,0);assert.equal(q.ammo,0)
})

test('Scatter travels as seven distinct weak balls with one report and one reload',()=>{
  const {m,p,s,t}=duel()
  s.arsenal=SCATTER
  m.act(p.id,'ammo',SCATTER);m.act(p.id,'attack');m.act(p.id,'attack')
  const ids=m.shots.map(o=>o.id)
  assert.equal(new Set(ids).size,7)
  assert.equal(new Set(m.shots.map(o=>o.vz)).size,7)
  for(const o of m.shots){
    assert.equal(o.damage,7)
    assert.equal(dist(o,m.shots[0]),0)
    assert.equal(o.y,m.shots[0].y)
  }
  assert.equal(m.events.length,1)
  assert.deepEqual(m.events[0].volley,ids)
  assert.equal(s.cannons[3],reloadTime(s,SCATTER))
  tick(m,90)
  const hits=m.events.filter(e=>e.type==='impact'&&e.team===t.id)
  assert.ok(hits.length>=3)
  assert.equal(t.hp,HULL_HP-7*hits.length)
  assert.equal(new Set(m.events.filter(e=>e.type==='impact'||e.type==='splash').map(e=>e.shot)).size,7)
})

test('Fireshot takes three close hits to sink a fresh ship and still has short range',()=>{
  const {m,p,s,t}=duel()
  s.arsenal=FIRE;t.x=22
  m.act(p.id,'ammo',FIRE);m.act(p.id,'attack')
  assert.equal(m.shots.length,1);assert.equal(m.shots[0].damage,64)
  tick(m,26);assert.equal(t.hp,HULL_HP-64)
  assert.equal(Math.ceil(HULL_HP/shotDamage(s)),7)
  assert.equal(Math.ceil(HULL_HP/shotDamage(s,FIRE)),3)
  assert.ok(shotSpeed(s,FIRE)<shotSpeed(s))
  const ranges=[0,FIRE].map(ammo=>{
    const {m,p,s,t}=duel()
    t.x=160;s.arsenal=3;p.pitch=.68
    m.act(p.id,'ammo',ammo);m.act(p.id,'attack')
    tick(m,190)
    return m.events.find(e=>e.type==='splash')!.x!
  })
  assert.ok(ranges[1]<50&&ranges[0]>100)
})

test('Fireshot power scales from 64 to 70 for both hulls and direct hits on pirates',()=>{
  for(const power of [0,1,2,3]){
    const {m,p,q,s,t}=duel()
    s.arsenal=FIRE;s.power=power
    t.x=15
    const damage=64+power*2
    assert.equal(shotDamage(s,FIRE),damage)
    assert.equal(Math.ceil(HULL_HP/damage),3)
    m.act(p.id,'ammo',FIRE);m.act(p.id,'attack')
    tick(m,26)
    assert.equal(q.hp,100-damage)
    assert.equal(t.hp,HULL_HP)
  }
})

test('old checkpoint retains hull fraction, position and bank with standard ammunition',()=>{
  const {m,p,s}=duel()
  s.score=23000
  m.act(p.id,'attack')
  const before=JSON.parse(JSON.stringify(m.checkpoint()))
  before.ships[0][1].hp=70
  for(const [,ship] of before.ships)delete ship.arsenal
  for(const [,pirate] of before.players)delete pirate.ammo
  delete before.shots[0].ammo;delete before.contacts;delete before.threats
  const next=Match.restore(before),ship=next.ships.get(s.id)!
  assert.equal(dist(ship,s),0);assert.equal(ship.hp,126)
  assert.equal(ship.arsenal,0);assert.equal(ship.score,s.score)
  assert.equal(next.players.get(p.id)?.ammo,0);assert.equal(next.shots[0].ammo,0)
  const restored=Match.restore(structuredClone(next.checkpoint()))
  assert.equal(restored.ships.get(s.id)!.hp,126)
})

test('a lone captain responds to actual incoming fire, operates a cannon and returns to the wheel',()=>{
  for(const alone of [true,false]){
    const m=new Match(77),bots=new Rivals(m,undefined,1)
    bots.join(1,{name:'Raider',flag:2,ship:0})
    const p=m.players.get(1)!,captain=m.players.get(-1)!,s=m.ships.get(p.team)!,target=m.ships.get(captain.team)!
    Object.assign(s,{x:0,z:277,yaw:0})
    Object.assign(target,{x:42,z:279.65,yaw:0})
    Object.assign(p,{station:7,yaw:Math.PI/2,pitch:.14})
    Object.assign(captain,{station:1,x:.61,z:5.82})
    for(const id of alone?[-2,-3]:[-3])m.players.get(id)!.dead=24
    m.act(p.id,'attack');tick(m,34)
    assert.equal(m.attacker(target)?.id,s.id)
    assert.equal(target.hp,HULL_HP-26)
    let mounted=false,fire=false,returned=false
    for(let n=0;n<19/TICK;n++){
      bots.think();m.step()
      mounted ||= captain.station>=4
      for(const e of m.events)if(e.type==='fire'&&e.n===0&&e.who===captain.id){
        assert.ok(mounted&&captain.station>=4)
        assert.ok(target.cannons[captain.station-4]>0)
        fire=true
      }
      m.events=[]
      returned ||= fire&&captain.station===1
    }
    assert.equal(fire,alone);assert.equal(mounted,alone);assert.equal(returned,alone)
  }
})

test('firearm rewind tracks moving targets, ignores future times and expires past a quarter second',()=>{
  for(const delay of [0,.2,.55,-1,NaN]){
    const {m,p,q,t}=duel()
    Object.assign(t,{x:0,z:252})
    Object.assign(p,{station:0,x:0,z:0,item:5,yaw:0,pitch:0})
    m.step()
    const then=m.now
    m.input(q.id,{...neutral(),right:1,run:true})
    tick(m,Math.round(Math.max(.2,delay||0)/TICK))
    assert.ok(q.x>1)
    m.input(p.id,{...neutral(),seq:1,viewTime:delay>0?then:m.now-delay})
    m.act(p.id,'attack')
    assert.equal(q.dead>0,delay===.2,'view delay '+delay)
    assert.equal(m.events.filter(e=>e.type==='fire').length,1)
  }
})

test('moving hull cover rewinds with its occupants and a stale shot cannot hit a defeated pirate',()=>{
  for(const cover of [false,true]){
    const {m,p,q,s,t}=duel()
    Object.assign(p,{station:0,x:0,z:308,y:-.68,deck:0,item:5,yaw:0,pitch:0})
    Object.assign(q,{x:0,z:274,y:-.68,deck:0})
    Object.assign(s,{x:42,z:317})
    Object.assign(t,{x:cover?0:12,z:290})
    m.step()
    const viewTime=m.now
    t.x=cover?12:0
    tick(m,5)
    m.input(p.id,{...neutral(),seq:1,viewTime})
    m.act(p.id,'attack')
    const fire=m.events.find(e=>e.type==='fire')!
    assert.equal(fire.traces?.[0][3],cover?'wood':'pirate')
    assert.equal(q.dead>0,!cover)
    if(!cover){
      p.toolReady=0
      m.act(p.id,'attack')
      assert.equal(m.events.filter(e=>e.type==='hit').length,1)
    }
  }
})

test('a trigger just before reload completes buffers once without shortening the cooldown',()=>{
  const {m,p}=duel()
  p.station=0;p.item=1
  m.act(p.id,'attack')
  const ticks=Math.ceil(guns[1].reload/TICK)
  tick(m,ticks-2)
  for(let i=0;i<4;i++)m.act(p.id,'attack')
  const count=()=>m.events.filter(e=>e.type==='fire').length
  assert.equal(count(),1)
  m.step();assert.equal(count(),1)
  m.step();assert.equal(count(),2)
  tick(m,ticks*2);assert.equal(count(),2)
})
