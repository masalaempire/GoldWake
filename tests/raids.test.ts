import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { Rivals } from '../src/server/rivals.ts'
import { cargoByShip, DECK, HULL_HP, GOLD, MYTHIC, neutral, TARGET, TICK } from '../src/shared/world.ts'
import { groundHeight, waterDistance } from '../src/shared/goldheart.ts'
import { guns } from '../src/shared/firearms.ts'

const crew=(id:number)=>({name:'Sailor '+id,ship:0,flag:1})

function duel(){
  const m=new Match(123)
  assert.equal(m.join(1,crew(1)),'')
  assert.equal(m.join(2,crew(2)),'')
  const p=m.players.get(1)!,q=m.players.get(2)!
  const s=m.ships.get(p.team)!,t=m.ships.get(q.team)!
  Object.assign(s,{x:0,z:330,yaw:0})
  Object.assign(t,{x:0,z:234,yaw:0})
  for(const u of [p,q]) Object.assign(u,{x:0,z:0,y:DECK,yaw:0,pitch:0,safe:0})
  m.now=5
  m.events.length=0
  return {m,p,q,s,t}
}

test('the long rifle reaches past the flintlock and gives one confirmed headshot',()=>{
  const {m,p,q}=duel()
  m.act(p.id,'attack')
  assert.equal(q.hp,100)
  assert.equal(m.events[0].traces?.[0][3],'air')
  m.act(p.id,'select',5)
  m.act(p.id,'attack')
  assert.equal(m.events.length,1,'changing guns must respect the previous reload')
  for(let i=0;i<Math.ceil(guns[1].reload/TICK);i++)m.step()
  m.act(p.id,'attack')
  assert.equal(q.hp,0)
  const hits=m.events.filter(e=>e.type==='hit')
  assert.equal(hits.length,1)
  assert.ok(hits[0].head && hits[0].kill)
  assert.equal(hits[0].target,p.id)
  assert.equal(p.toolReady,guns[5].reload)
})

test('Sun Gate pillars block bullets while the opening between them allows a body shot',()=>{
  for(const x of [4,0]){
    const {m,p,q}=duel()
    Object.assign(p,{deck:0,x,z:-71,y:groundHeight(x,-71)})
    Object.assign(q,{deck:0,x,z:-81,y:groundHeight(x,-81)})
    p.pitch=Math.atan2(q.y-p.y-.65,10)
    m.act(p.id,'select',5)
    m.act(p.id,'attack')
    assert.equal(m.events[0].traces?.[0][3],x?'land':'pirate')
    assert.equal(q.hp,x?100:100-guns[5].damage)
  }
})

test('aim tightens the blunderbuss spread and its nine pellets resolve as a single hit',()=>{
  const damage=[false,true].map(aim=>{
    const {m,p,q}=duel()
    Object.assign(q,{deck:p.team,z:-5})
    m.act(p.id,'select',6)
    m.input(p.id,{...neutral(),pitch:-.15,aim,seq:1})
    m.act(p.id,'attack')
    const traces=m.events.find(e=>e.type==='fire')!.traces!
    assert.equal(traces.length,9)
    const hits=m.events.filter(e=>e.type==='hit')
    assert.equal(hits.length,1)
    assert.equal(hits[0].n,traces.filter(t=>t[3]==='pirate').length*guns[6].damage)
    return hits[0].n!
  })
  assert.ok(damage[1]>damage[0])
})

test('ship totals include crew-held gold on deck but exclude shore parties, thieves and the bank',()=>{
  const {m,p,q,s,t}=duel()
  s.score=12500
  const total=()=>cargoByShip([...m.items.values()],[p,q]).get(s.id)??0
  m.spawnItem({x:-1,z:-4},GOLD,s.id)
  m.spawnItem({x:0,z:-1},MYTHIC,s.id)
  m.spawnItem({x:1,z:-4},GOLD,t.id)
  assert.equal(total(),2500)
  m.act(p.id,'use')
  assert.ok(p.held)
  assert.equal(total(),2500)
  p.deck=0
  assert.equal(total(),500)
})

test('a bot passes an empty decoy, boards a human ship and banks the stolen chest at its own base',()=>{
  const m=new Match(123),r=new Rivals(m,undefined,1)
  for(const id of [1,2]){
    assert.equal(r.join(id,crew(id)),'')
    Object.assign(m.players.get(id)!,{deck:0,x:0,z:100,y:groundHeight(0,100)})
  }
  const deckhand=m.players.get(-3)!,bot=m.ships.get(deckhand.team)!
  const trader=m.ships.get(m.players.get(1)!.team)!,decoy=m.ships.get(m.players.get(2)!.team)!
  Object.assign(bot,{x:-68,z:260,yaw:Math.PI/2})
  Object.assign(trader,{x:10,z:260,yaw:0,score:9000})
  Object.assign(decoy,{x:-70,z:237,yaw:0})
  m.spawnItem({x:-1,z:-3},MYTHIC,bot.id)
  m.spawnItem({x:1,z:-3},GOLD,bot.id)
  m.spawnItem({x:1,z:-2},GOLD,bot.id)
  const chest=m.spawnItem({x:1,z:-2},MYTHIC,trader.id)
  let boarded=false,carried=false,stowed=false
  for(let i=0;i<130/TICK && !bot.score;i++){
    r.think()
    m.step()
    if(deckhand.deck===trader.id)boarded=true
    if(deckhand.held===chest.id && !carried){
      assert.ok(boarded)
      const alarm=m.events.find(e=>e.type==='steal')
      assert.equal(alarm?.team,trader.id)
      assert.equal(alarm?.n,MYTHIC)
      const cargo=cargoByShip([...m.items.values()],[...m.players.values()])
      assert.equal(cargo.has(trader.id),false)
      assert.equal(bot.score,0)
      carried=true
    }
    if(chest.deck===bot.id && carried)stowed=true
  }
  assert.ok(boarded && carried && stowed,JSON.stringify({boarded,carried,stowed}))
  assert.equal(bot.score,5000)
  assert.equal(m.items.has(chest.id),false)
  assert.equal(trader.score,9000)
  assert.equal(trader.hp,HULL_HP)
})

test('a saved race on the smaller island keeps its upgrades, wallet, cargo and higher win target',()=>{
  const {m,p,s}=duel()
  Object.assign(s,{x:0,z:145,score:27500,rig:2,powder:1})
  p.wallet=450
  const loot=m.spawnItem({x:1,z:-4},MYTHIC,s.id)
  const save=structuredClone(m.checkpoint())
  save.mapVersion=2
  const next=Match.restore(save),ship=next.ships.get(s.id)!
  assert.ok(waterDistance(ship.x,ship.z)>5)
  assert.equal(ship.rig,2)
  assert.equal(ship.powder,1)
  assert.equal(next.players.get(p.id)?.wallet,450)
  assert.equal(next.items.get(loot.id)?.deck,s.id)
  Object.assign(ship,{x:0,z:390})
  next.bank()
  assert.equal(ship.score,29500)
  assert.equal(next.winner,0)
  next.spawnItem({x:1,z:-4},GOLD,ship.id)
  next.bank()
  assert.equal(TARGET,30000)
  assert.equal(ship.score,TARGET)
  assert.equal(next.winner,ship.id)
})
