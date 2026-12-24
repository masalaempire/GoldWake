import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Match} from '../src/server/match.ts'
import {absPos,angle,dist,RESPAWN,HULL_HP,HOME_RADIUS,home,ISLANDS,MYTHIC,neutral,SWITCH_DELAY,TICK,toLocal,toWorld,TARGET} from '../src/shared/world.ts'

function go(m: Match,t:number){
  for(let i=0;i<Math.ceil(t/TICK);i++)m.step()
}
function join(m:Match,id:number,ship=0){
  assert.equal(m.join(id,{name:'Sailor '+id,ship,flag:id%8}),'')
  return m.players.get(id)!
}
function race(){
  const m=new Match(),a=join(m,1),b=join(m,2)
  const s=m.ships.get(a.team)!,enemy=m.ships.get(b.team)!
  s.x=0;s.z=200;s.yaw=0
  return {m,a,b,s,enemy}
}
test('crew and cargo keep deck positions while moving and turning',()=>{
  const {m,s,a}=race(),friend=join(m,3,s.id)
  const chest=m.spawnItem({x:2,z:2},500,s.id)
  m.act(a.id,'use')
  assert.equal(a.station,1)
  Object.assign(friend,{x:-1,z:1})
  for(let i=0;i<64;i++){m.input(a.id,{...neutral(),right:1,forward:1});m.step()}
  assert.ok(s.yaw>1)
  const world=absPos(friend,m.ships)
  assert.ok(dist(world,friend)>150)
  assert.ok(dist(toLocal(s,world),{x:-1,z:1})<1e-6)
  assert.equal(chest.x,2);assert.equal(chest.z,2)
  m.act(a.id,'jump');assert.equal(s.speed,0)
  m.act(a.id,'use')
  assert.equal(a.station,0)
  for(let i=0;i<25;i++){m.input(friend.id,{...neutral(),right:-1});m.step()}
  assert.equal(friend.deck,0)
  assert.ok(dist(friend,s)<9)
  m.act(friend.id,'jump');assert.equal(friend.deck,s.id)
})
test('an occupied station stays exclusive, helm and sails are independent',()=>{
  const {m,s,a}=race(),q=join(m,3,s.id)
  Object.assign(q,{z:a.z,x:a.x})
  m.act(a.id,'use');m.act(q.id,'use')
  assert.equal(a.station,1);assert.equal(q.station,0)
  Object.assign(q,{z:.6,x:-.86,yaw:-Math.PI/2})
  go(m,.2);m.act(q.id,'use')
  assert.equal(q.station,2)
  m.input(q.id,{...neutral(),forward:1})
  go(m,.3)
  assert.ok(s.sail>.78);assert.equal(s.turn,0)
})
test('simultaneous theft requests assign one owner and a stolen haul follows the thief home',()=>{
  const {m,s,b,enemy}=race(),q=join(m,3,enemy.id)
  const chest=m.spawnItem({x:1,z:1},MYTHIC,s.id)
  for(const p of [b,q]){
    Object.assign(p,{deck:s.id,x:1,z:2,yaw:0})
    m.act(p.id,'use')
  }
  assert.equal(chest.owner,b.id);assert.equal(q.held,0)
  Object.assign(s,{z:HOME_RADIUS-30})
  m.step()
  assert.equal(s.score,0)
  m.remove(1)
  assert.ok(!m.ships.has(s.id));assert.equal(b.held,chest.id);assert.equal(b.deck,0)
  assert.equal(m.islands.length,ISLANDS.length+1)
  Object.assign(b,toWorld(enemy,{x:4,z:0}))
  m.step()
  assert.equal(enemy.score,0,'a swimmer must board to deliver the stolen chest')
  m.act(b.id,'jump')
  m.step()
  assert.equal(enemy.score,2000);assert.equal(b.wallet,1000)
  assert.equal(b.held,0);assert.equal(m.items.has(chest.id),false)
})
test('already banked treasure cannot be grabbed or credited twice',()=>{
  const {m,s,b}=race()
  m.spawnItem({x:1,z:1},MYTHIC,s.id)
  Object.assign(b,{deck:s.id,x:1,z:2,yaw:0})
  s.z=HOME_RADIUS-30;m.step();m.act(b.id,'use');go(m,.6)
  assert.equal(s.score,2000);assert.equal(b.held,0);assert.equal(s.trips,1)
})
test('even late joiners split the pool and upgrading never debits the bank',()=>{
  const {m,s,a}=race()
  const chest=m.spawnItem({x:0,z:1},MYTHIC,s.id)
  const c=join(m,3,s.id),d=join(m,4,s.id),e=join(m,5,s.id)
  s.z=HOME_RADIUS-30;m.step()
  assert.ok(!m.items.has(chest.id));assert.deepEqual([a,c,d,e].map(p=>p.wallet),[500,500,500,500])
  m.act(a.id,'buy',1);m.act(c.id,'buy',2)
  assert.equal(s.score,2000);assert.equal(a.wallet,250);assert.equal(a.swim,1);assert.equal(s.rig,1)
  for(let i=0;i<8;i++)m.act(c.id,'buy',2)
  assert.equal(s.rig,1)
})
test('wreck drops loose and crew carried treasure once, preserves upgrades and team',()=>{
  const {m,s,a}=race()
  const chest=m.spawnItem({x:1,z:1},500,s.id)
  Object.assign(a,{x:1,z:2})
  m.act(a.id,'use')
  assert.equal(a.held,chest.id)
  const myth=m.spawnItem({x:-1,z:0},MYTHIC,s.id)
  const count=m.items.size+m.hidden.length
  s.score=500;s.rig=2;m.sink(s);m.sink(s)
  assert.equal(m.items.get(chest.id),chest);assert.equal(m.items.get(myth.id),myth)
  assert.equal(chest.owner,0);assert.equal(chest.deck,0)
  assert.equal(myth.owner,0);assert.equal(myth.deck,0)
  assert.equal(dist(myth,toWorld(s,{x:-1,z:0})),0)
  assert.equal(a.held,0);assert.equal(m.items.size+m.hidden.length,count)
  assert.equal(a.dead,RESPAWN);go(m,RESPAWN)
  assert.equal(a.deck,s.id);assert.equal(s.hp,HULL_HP);assert.equal(s.score,500);assert.equal(s.rig,2)
  assert.ok(dist(s,home(s.slot,s.id))<46)
})
test('death drops carried item and respawns at the original ship',()=>{
  const {m,a,b,s}=race()
  go(m,3)
  Object.assign(b,{deck:s.id,x:1,z:2,yaw:0,pitch:0})
  Object.assign(a,{x:1,z:4,yaw:0,pitch:0})
  const chest=m.spawnItem({x:1,z:1},MYTHIC,s.id)
  const count=m.hidden.length
  m.act(b.id,'use')
  assert.equal(b.held,chest.id)
  m.act(a.id,'attack');go(m,1.6);m.act(a.id,'attack')
  assert.ok(b.dead);assert.equal(b.held,0);assert.equal(m.hidden.length,count)
  assert.equal(chest.owner,0);assert.equal(chest.deck,s.id)
  assert.equal(b.dead,10);go(m,RESPAWN);assert.equal(b.hp,100);assert.equal(b.deck,b.team)
})
test('binoculars leave hidden gold alone, a scanner reveals it',()=>{
  const {m,a}=race(),buried=m.hidden[0],count=m.items.size
  Object.assign(a,{deck:0,x:buried.x,z:buried.z,y:1})
  assert.equal(m.signal(a),3)
  m.act(a.id,'select',4);m.act(a.id,'attack')
  assert.equal(m.items.size,count);assert.equal(a.toolReady,0)
  assert.ok(!m.events.some(e=>e.type==='scan'||e.type==='fire'))
  m.act(a.id,'select',3);m.act(a.id,'attack')
  assert.equal(m.items.size,count+1)
  assert.equal([...m.items.values()].at(-1)?.value,MYTHIC)
  assert.equal(m.hidden.includes(buried),false)
})
test('all 50 can start separate crews or join the same one, with a cooldown on switching',()=>{
  const m=new Match()
  const users=Array.from({length:50},(_,i)=>join(m,i+1))
  assert.equal(m.ships.size,50);assert.equal(new Set([...m.ships.values()].map(s=>s.slot)).size,50)
  assert.ok(m.join(80,{name:'Overflow',ship:0,flag:2}))
  for(const p of users.slice(1))join(m,p.id,1)
  assert.equal(m.ships.size,1);assert.equal(m.players.size,50)
  const action={name:'Two',ship:0,flag:1}
  assert.match(m.join(2,action),/Change crews/)
  go(m,SWITCH_DELAY+.2);assert.equal(m.join(2,action),'')
  assert.equal(m.ships.size,2)
})
test('first to 30,000 freezes the race. Ready resets wallets, cargo, scores and upgrades',()=>{
  const {m,s,a,b,enemy}=race()
  assert.equal(TARGET,30000)
  for(let i=1;i<=TARGET/MYTHIC;i++){
    assert.equal(m.winner,0)
    s.z=HOME_RADIUS-70;m.step()
    m.spawnItem({x:1,z:1},MYTHIC,s.id)
    s.z=HOME_RADIUS-30;m.step()
  }
  assert.equal(m.winner,s.id);assert.equal(s.score,TARGET);assert.equal(s.trips,TARGET/MYTHIC)
  m.spawnItem({x:0,z:1},MYTHIC,enemy.id);go(m,2);assert.equal(enemy.score,0)
  m.act(a.id,'ready');m.act(b.id,'ready');go(m,1.2)
  assert.equal(m.epoch,2);assert.equal(m.winner,0);assert.equal(s.score,0);assert.equal(a.wallet,0)
  assert.equal(m.ships.size,2);assert.equal([...m.items.values()].some(i=>i.deck),false)
})
test('non-finite inputs and invalid selections cannot corrupt coordinates or inventory',()=>{
  const {m,a}=race()
  m.input(a.id,{...neutral(),yaw:Infinity});m.act(a.id,'select',-42);go(m,.8)
  assert.ok(Number.isFinite(a.x+a.z+a.yaw));assert.equal(a.item,1)
})
