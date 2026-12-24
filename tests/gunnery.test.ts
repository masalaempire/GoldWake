import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Match} from '../src/server/match.ts'
import {snapshots} from '../src/server/snapshots.ts'
import {BARREL,GUN_HEIGHT,mount,shotDamage,shotSpeed,reloadTime} from '../src/shared/gunnery.ts'
import {DECK,HULL_HP,STATIONS,TARGET,TICK,dist,home,neutral,toWorld} from '../src/shared/world.ts'
import {Decoder} from '../src/shared/wire.ts'

function setup(){
  const m=new Match(393)
  m.join(1,{name:'Gunner',ship:0,flag:0})
  m.join(2,{name:'Captain',ship:0,flag:1})
  const p=m.players.get(1)!, s=m.ships.get(p.team)!, rival=m.ships.get(m.players.get(2)!.team)!
  Object.assign(s,{x:0,z:250,yaw:0})
  Object.assign(rival,{x:46,z:252.65,yaw:0})
  const st=STATIONS[6]
  Object.assign(p,{x:st.x,z:st.z,yaw:st.angle})
  m.act(1,'use')
  assert.equal(p.station,7)
  m.input(1,{...neutral(),yaw:Math.PI/2,pitch:.138})
  m.events=[]
  return {m,s,p,rival}
}
function tick(m:Match,t:number){
  for(let i=0;i<Math.ceil(t/TICK);i++)m.step()
}

test('side guns launch at the rotating muzzle, with separate shot identity, recoil and one reload per gun',()=>{
  for(const index of [0,1,2,3]){
    const {m,s,p}=setup()
    s.yaw=.47;p.station=index+4
    const st=STATIONS[index+3]
    p.yaw=st.angle+.8;p.pitch=.35
    const start=toWorld(s,mount(index)),yaw=p.yaw+s.yaw
    m.act(1,'attack');m.act(1,'attack')
    assert.equal(m.shots.length,1)
    const ball=m.shots[0],fx=m.events[0]
    assert.ok(Math.abs(dist(ball,start)-BARREL*Math.cos(p.pitch))<1e-6)
    assert.ok(Math.abs(ball.y-DECK-GUN_HEIGHT-BARREL*Math.sin(p.pitch))<1e-6)
    assert.ok(Math.abs(ball.vx-shotSpeed(s)*Math.cos(p.pitch)*Math.sin(yaw))<1e-6)
    assert.ok(Math.abs(Math.hypot(ball.vx,ball.vz,ball.vy)-39)<1e-6)
    assert.equal(fx.gun,index);assert.equal(fx.shot,ball.id)
    assert.equal(fx.x,ball.x);assert.equal(fx.z,ball.z)
    assert.equal(fx.y,ball.y)
    assert.ok(s.pushX*ball.vx+s.pushZ*ball.vz<0)
    assert.equal(s.cannons.filter(n=>n).length,1)
    assert.equal(s.cannons[index],reloadTime(s))
    const frame=new Decoder().read(snapshots(m)(1,true,-1))
    assert.equal(frame.ships[0].cannons.length,4)
    assert.equal(frame.shots[0].damage,26)
    tick(m,3.2);m.act(1,'attack')
    assert.equal(m.events.filter(e=>e.type==='fire').length,2)
  }
})

test('a hit shoves the other ship, applies damage once and has separate shooter and public effects',()=>{
  const {m,s,rival}=setup()
  m.act(1,'attack')
  tick(m,.52)
  assert.equal(rival.hp,HULL_HP)
  assert.ok(s.x<0)
  const copy=Match.restore(structuredClone(m.checkpoint()))
  for(const game of [copy,m]){
    tick(game,1.4)
    assert.equal(game.shots.length,0)
    assert.equal(game.events.filter(e=>e.type==='impact'&&e.surface==='hull').length,1)
    assert.ok(game.events.some(e=>e.type==='hit'&&e.target===1&&e.n===26))
    assert.ok(game.events.some(e=>e.type==='impact'&&e.team===rival.id&&!e.target))
    assert.ok(!game.events.some(e=>e.type==='splash'||e.type==='burst'))
  }
  assert.equal(rival.hp,HULL_HP-26)
  assert.ok(rival.x>46.4)
  assert.deepEqual(copy.checkpoint(),m.checkpoint())
})

test('faster balls, heavy shot and a shorter reload still let the server sink and respawn a defended ship',()=>{
  const {m,s,p,rival}=setup()
  Object.assign(s,{power:2,powder:3,reload:3})
  const loot=m.spawnItem({x:0,z:0},500,rival.id)
  rival.score=1000
  assert.equal(shotDamage(s),34)
  assert.ok(Math.abs(shotSpeed(s)-53.04)<1e-6)
  assert.ok(Math.abs(reloadTime(s)-2.2)<1e-6)
  p.pitch=.075
  for(let i=0;i<Math.ceil(HULL_HP/34);i++){
    m.act(1,'attack')
    assert.equal(m.shots.length,1)
    assert.equal(m.shots[0].damage,34)
    // Changing current equipment cannot alter an in-flight round.
    s.power=0
    tick(m,.96);s.power=2
    assert.equal(rival.hp,Math.max(0,HULL_HP-(i+1)*34))
    tick(m,1.29)
  }
  assert.ok(rival.sunk>0)
  assert.equal(m.items.get(loot.id),loot);assert.equal(loot.deck,0)
  assert.equal(m.events.filter(e=>e.type==='sink').length,1)
  tick(m,9)
  assert.equal(rival.sunk,0);assert.equal(rival.hp,HULL_HP);assert.equal(rival.score,1000)
  assert.equal(rival.pushX,0)
})

test('cannon fire distinguishes open water, terrain and a swimmer even at top speed',()=>{
  for(const surface of ['water','ground','pirate']){
    const {m,s,p,rival}=setup()
    rival.x=240
    s.powder=3
    p.pitch=-.14
    if(surface==='ground')Object.assign(s,{x:-196,z:0})
    if(surface==='pirate'){
      const q=m.players.get(2)!
      Object.assign(q,{deck:0,x:17,z:252.65,y:-.68,safe:0})
    }
    m.act(1,'attack')
    tick(m,1.75)
    assert.equal(m.shots.length,0)
    assert.equal(m.events.filter(e=>(e.type==='impact'||e.type==='splash')&&e.surface===surface).length,1)
    assert.equal(m.events.some(e=>e.type==='splash'),surface==='water')
    if(surface==='pirate')assert.equal(m.players.get(2)!.hp,25)
  }
})

test('a new round clears all ship tuning, active impulses, projectiles and reloads',()=>{
  const {m,s,p}=setup()
  Object.assign(s,{rig:3,powder:2,reload:1,power:3,score:TARGET-500})
  p.swim=3
  m.act(1,'attack')
  const port=home(s.slot,s.id)
  Object.assign(s,{x:port.x,z:port.z-30})
  m.spawnItem({x:1,z:1},500,s.id)
  m.step()
  assert.equal(m.winner,s.id)
  m.act(1,'ready');m.act(2,'ready');tick(m,1.3)
  assert.equal(m.winner,0)
  assert.deepEqual([s.rig,s.power,s.powder,s.reload,s.pushX,s.pushZ,p.swim,p.wallet],[0,0,0,0,0,0,0,0])
  assert.deepEqual(s.cannons,[0,0,0,0])
  assert.equal(m.shots.length,0)
})
