import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {database} from './sqlite.ts'
import {exchange,Lobby,validRequest} from '../src/edge/lobby.ts'
import type {Update,Order} from '../src/edge/packet.ts'
import {Decoder} from '../src/shared/wire.ts'
import {HOME_RADIUS,MYTHIC,neutral,TARGET} from '../src/shared/world.ts'
import {Match} from '../src/server/match.ts'

const seat=(i:number)=>i.toString(16).padStart(32,'0')
const query=(n:number,seq:number,orders:Order[]=[],sea='TEMPEST'):Update=>({
  sea,seat:seat(n),after:0,rev:-1,cmd:{seq,orders}
})
const crew=(id:number,ship=0):Order=>({kind:'crew',num:1,join:{name:'Guest '+id,ship,flag:id%8}})
test('server checkpoint round trips an entire race with its deterministic treasure supply',()=>{
  const m=new Match(555)
  m.join(1,crew(1).join!)
  m.act(1,'use');m.input(1,{...neutral(),forward:1})
  m.step()
  const restored=Match.restore(JSON.parse(JSON.stringify(m.checkpoint())))
  for(const game of [m,restored]){
    for(let j=0;j<1100;j++)game.step()
    game.sink(game.ships.get(1)!)
    for(let j=0;j<1000;j++)game.step()
    game.spawnItem({x:2,z:1},MYTHIC,1)
    for(let j=0;j<1500;j++)game.step()
  }
  assert.deepEqual(restored.checkpoint(),m.checkpoint())
})
test('simultaneous joins, independent worlds, retries and session expiry',async()=>{
  const db=database(),now=100000
  await Promise.all([1,2].map(id=>exchange(db,query(id,1,[crew(id)]),now)))
  for(const n of [1,2]){
    const response=await exchange(db,query(n,2,[crew(n)]),now+200)
    const f=new Decoder().read(response.state!)
    assert.equal(f.players.length,2);assert.equal(f.ships.length,2)
    assert.equal(response.handled,1)
    assert.ok(!JSON.stringify(response).includes(seat(2)))
    assert.ok(!JSON.stringify(response).includes('hidden'))
  }
  const other=await exchange(db,query(3,1,[crew(3)],'ELSE'),now+250)
  assert.equal(other.state?.u.length,1)
  const q=query(3,1,[crew(3,1)])
  const joined=await exchange(db,q,now+300)
  assert.equal(joined.state?.u.length,3)
  assert.equal(joined.state?.s.length,2)
  const q4=query(4,1,[crew(4)])
  const fresh=await exchange(db,q4,now+20000)
  assert.equal(fresh.state?.s.length,1)
  assert.equal(fresh.state?.u.length,1)
  assert.notEqual(fresh.round,joined.round)
})
test('two simultaneous would-be thieves get one chest and one crew payout',async()=>{
  const db=database(),t=100000
  await exchange(db,query(1,1,[crew(1)]),t)
  await exchange(db,query(2,1,[crew(2)]),t+300)
  await exchange(db,query(3,1,[crew(3,2)]),t+600)
  async function resize(fn:(m:Match)=>void){
    const row=await db.prepare('SELECT snapshot FROM races').all<{snapshot:string}>()
    const lobby=Lobby.restore(row.results[0].snapshot)
    fn(lobby.game)
    await db.prepare('UPDATE races SET snapshot=?').bind(lobby.snapshot()).run()
  }
  await resize(m=>{
    m.ships.get(1)!.z=HOME_RADIUS-50
    const s=m.ships.get(2)!
    s.x=10;s.z=HOME_RADIUS-50
    for(const p of [m.players.get(2)!,m.players.get(3)!])Object.assign(p,{x:1,z:2,deck:1,yaw:0,pitch:-.7})
    m.spawnItem({x:1,z:1},MYTHIC,1)
  })
  const attempt=(n:number)=>query(n,2,[{num:2,kind:'use'}])
  await Promise.all([2,3].map(n=>exchange(db,attempt(n),t+1100)))
  const observed=await exchange(db,query(1,2),t+1250)
  assert.equal(observed.state?.u.filter(p=>p[10]).length,1)
  await resize(m=>{
    const s=m.ships.get(1)!
    s.z=HOME_RADIUS-25
    m.step()
    assert.equal(s.score,0)
    const thief=[...m.players.values()].find(p=>p.held)!
    Object.assign(thief,{x:1,z:1,deck:2})
    const island=m.islands.find(i=>i.home===2)!
    Object.assign(m.ships.get(2)!,{x:island.x,z:island.z+28})
  })
  for(const n of [2,3,1]){
    const response=await exchange(db,query(n,3),t+1500)
    const f=new Decoder().read(response.state!)
    assert.equal(f.ships.find(s=>s.id===1)?.score,0)
    assert.equal(f.ships.find(s=>s.id===2)?.score,2000)
    assert.equal(f.players.find(p=>p.id===n)?.wallet,n===1?0:1000)
    assert.equal(f.players.filter(p=>p.held).length,0)
  }
})
test('frozen winner stays on the results if the last winning sailor leaves',()=>{
  const m=new Match()
  m.join(1,crew(1).join!);m.join(2,crew(2).join!)
  const s=m.ships.get(1)!;s.score=TARGET-500
  m.spawnItem({x:1,z:1},500,1)
  m.step();m.remove(1)
  assert.equal(m.winner,s.id)
  assert.equal(m.finish?.teams[0]?.score,TARGET)
  assert.deepEqual(m.finish?.teams[0]?.crew,['Guest 1'])
})
test('reject malformed sessions and oversized input backlogs',()=>{
  const q=query(1,1,[crew(1)])
  assert.equal(validRequest(q),true)
  assert.equal(validRequest({...q,seat:'bad'}),false)
  assert.equal(validRequest({...q,sea:'a/b'}),false)
  assert.equal(validRequest({...q,cmd:{seq:2,orders:Array(20).fill(crew(1))}}),false)
})
