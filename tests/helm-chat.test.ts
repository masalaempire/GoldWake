import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { Rivals } from '../src/server/rivals.ts'
import { CHAT_LIMIT } from '../src/shared/protocol.ts'
import { BANK_RADIUS, DECK, HELM, TICK, dist, home } from '../src/shared/world.ts'
import { GOLDHEART, shoreDistance } from '../src/shared/goldheart.ts'

const join=(n:number, ship=0, helpers=false)=>({name:'Pirate '+n,ship,flag:1,helpers})
function setup(){
  const m=new Match(73921),r=new Rivals(m,undefined,0)
  assert.equal(r.join(1,join(1,0,true)),'')
  const p=m.players.get(1)!,s=m.ships.get(p.team)!
  const driver=()=>[...m.players.values()].find(q=>q.team===s.id&&q.station===HELM)
  const advance=(seconds:number)=>{
    for(let tick=0;tick<Math.round(seconds/TICK);tick++){r.think();m.step()}
  }
  return {m,r,s,p,driver,advance}
}

test('a helper walks to the wheel, yields to a human, and resumes after release',()=>{
  const {m,s,p,driver,advance}=setup()
  const start={...s}
  advance(9)
  assert.ok(driver()?.bot)
  assert.ok(s.speed>1&&dist(s,start)>2)
  m.act(p.id,'use')
  assert.equal(driver()?.id,p.id)
  m.act(p.id,'jump')
  advance(6)
  assert.equal(driver()?.id,p.id)
  assert.equal(s.speed,0)
  m.act(p.id,'use')
  advance(5)
  assert.ok(driver()?.bot)
  assert.ok(s.speed>1)
  assert.equal([...m.players.values()].filter(q=>q.station===HELM).length,1)
})

test('a helper sails to the island and returns with a real deposit, then pauses for shopping',()=>{
  const {m,s,advance}=setup()
  let landed=false,loaded=false
  for(let i=0;i<140&&!s.score;i++){
    advance(1)
    if(shoreDistance(GOLDHEART,s)<13&&s.speed===0)landed=true
    if([...m.items.values()].some(t=>t.deck===s.id))loaded=true
  }
  assert.ok(landed&&loaded&&s.score>=500)
  advance(5)
  assert.equal(s.speed,0)
  assert.ok(dist(s,home(s.slot,s.id))<=BANK_RADIUS)
})

test('a single helper waits for swimmers even with cargo, then pilots home',()=>{
  const {m,r,s,p,driver,advance}=setup()
  assert.equal(r.join(2,join(2,s.id)),'')
  advance(20)
  assert.ok(driver()?.bot)
  const q=m.players.get(2)!
  Object.assign(q,{deck:0,x:s.x+20,z:s.z,y:-.68})
  m.spawnItem({x:1,z:-2},500,s.id)
  advance(3)
  const stop={...s}
  advance(12)
  assert.equal(s.speed,0)
  assert.ok(dist(s,stop)<.1)
  assert.equal(s.score,0)
  Object.assign(q,{deck:s.id,x:-1,z:2,y:DECK})
  advance(25)
  assert.equal(s.score,500)
  assert.ok(p.wallet>0&&q.wallet>0)
})

test('chat uses server names, limits text, and scopes team delivery to current crewmates',()=>{
  const {m,r,s}=setup()
  r.join(2,join(2,s.id))
  r.join(3,join(3))
  m.events.length=0
  m.chat(99,{channel:'global',text:'spectator'})
  m.chat(1,{channel:'team',text:'  '})
  m.chat(1,JSON.parse('{"channel":"secret","text":"no"}'))
  m.chat(1,JSON.parse('{"channel":"global","text":123}'))
  assert.equal(m.events.length,0)
  m.chat(1,JSON.parse('{"channel":"team","text":"  回船  <b>  ","sender":"fake","team":2}'))
  m.chat(1,{channel:'global',text:'G'.repeat(500)})
  const heard=(id:number)=>m.events.filter(e=>e.type==='chat'&&m.visible(e,id))
  assert.deepEqual(heard(1).map(e=>e.text),['回船 <b>','G'.repeat(CHAT_LIMIT)])
  assert.deepEqual(heard(2).map(e=>e.sender),['Pirate 1','Pirate 1'])
  assert.deepEqual(heard(3).map(e=>e.text),['G'.repeat(CHAT_LIMIT)])
  assert.equal(r.join(2,join(2,m.players.get(3)!.team)),'')
  assert.equal(heard(2).length,1)
  m.epoch++
  assert.equal(heard(1).length,0)
})
