import {Peer,until,wait} from './peer.ts'
import {strict as assert} from 'node:assert'
const code='NET'+Date.now().toString(36)
const [a,b,c]=[new Peer(),new Peer(),new Peer()]
try{
  await a.connect(code);await a.join(1)
  await b.connect(code);assert.equal(a.room.roomId,b.room.roomId)
  await b.join(2,a.me.team)
  await c.connect('',a.room.roomId);await c.join(3)
  await until(()=>a.data.players.filter(p=>!p.bot).length===3,'three signed-in pirates')
  assert.equal(a.data.players.filter(p=>p.bot).length,15)
  assert.equal(a.data.ships.length,7)
  assert.equal(a.me.team,b.me.team)
  assert.notEqual(a.me.team,c.me.team)
  a.use()
  await until(()=>a.me.station===1,'occupied helm')
  const before=a.ship.z
  const bx=b.me.x,bz=b.me.z
  for(let i=0;i<28;i++){a.steer({forward:1,right:.4});await wait(60)}
  a.use('jump');a.use()
  await until(()=>a.ship.speed===0&&b.ship.speed===0,'anchor')
  assert.ok(a.ship.z<before-2)
  assert.ok(a.ship.yaw>.25)
  assert.equal(b.me.x,bx);assert.equal(b.me.z,bz)
  assert.ok(Math.abs(a.ship.z-b.ship.z)<.1)
  assert.equal(a.data.loot!.length,b.data.loot!.length)
  const moving=setInterval(()=>b.steer({forward:-1}),150)
  b.steer({forward:-1})
  try{await until(()=>!b.me.deck,'swimmer')}
  finally{clearInterval(moving)}
  b.steer()
  await wait(550)
  b.use()
  await until(()=>b.me.deck===b.me.team,'reboarding')
  const old=b.ship.id
  await b.join(2,c.me.team)
  assert.equal(b.me.team,c.me.team)
  await a.close()
  await until(()=>!c.decoder.vessels.has(old),'last sailor removing the abandoned ship')
  assert.equal(c.data.ships.length,6)
  console.log('OK · 3 clients, shared room, 2 ships, deck, boarding, transfer, island despawn')
}finally{await Promise.allSettled([b.close(),c.close(),a.close()])}
