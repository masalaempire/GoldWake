import { SocketPeer, host, percentile, seaCode, until, wait } from './socket-peer.ts'
import assert from 'node:assert/strict'
import { HULL_HP } from '../src/shared/world.ts'

const group = seaCode()
const humans = (u: SocketPeer) => u.frame!.players.filter((p) => !p.bot)
const pirates = (u: SocketPeer) => u.frame!.players.filter((p) => p.bot)
function checkTeams(u: SocketPeer) {
  const teams = new Set(pirates(u).map((p) => p.team))
  assert.equal(teams.size, 5)
  for (const id of teams) {
    assert.equal(pirates(u).filter((p) => p.team === id).length, 3)
    assert.ok(!humans(u).some((p) => p.team === id))
  }
}
const [a, b, c, d] = [new SocketPeer(), new SocketPeer(), new SocketPeer(), new SocketPeer()]
c.compact = false // Exercise full rows alongside compact clients on this protocol.
try {
  await a.connect(group)
  checkTeams(a)
  const harbor = a.frame!.t
  await wait(1700)
  a.send({ t: 'watch' })
  await until(() => a.frame!.t > harbor + 1.5, 'crews underway before players arrive')
  assert.ok(a.frame!.ships.some((s) => s.speed > 1))
  await a.join(1)
  checkTeams(a)
  await Promise.all([b.connect(group), c.connect(group), d.connect(seaCode())])
  assert.equal(humans(d).length, 0)
  checkTeams(d)
  checkTeams(b)
  assert.equal(b.frame?.ships.length, 6)
  const chosen=pirates(d)[0].team
  await d.join(4,chosen)
  assert.equal(d.ship.id,chosen)
  assert.equal(pirates(d).filter(p=>p.team===chosen).length,2)
  assert.equal(d.frame!.ships.length,5)
  d.action()
  await until(()=>d.me?.station===1,'taking over a crew at the helm')
  d.close()
  await b.join(2, a.ship.id)
  await c.join(3)
  await until(() => humans(a).length === 3, 'three real players')
  checkTeams(a)
  assert.equal(a.frame!.ships.length, 7)
  const heard=(u:SocketPeer,text:string)=>u.events.filter(e=>e.type==='chat'&&e.text===text)
  a.send({t:'chat',message:{channel:'team',text:'  守船  '}})
  a.send({t:'chat',message:{channel:'global',text:'Hello sea'}})
  await until(()=>[a,b,c].every(p=>heard(p,'Hello sea').length),'race chat to everyone')
  for(const peer of [a,b]){
    assert.equal(heard(peer,'守船').length,1)
    assert.equal(heard(peer,'守船')[0].sender,a.me!.name)
    assert.equal(heard(peer,'守船')[0].team,a.ship.id)
  }
  assert.equal(heard(c,'守船').length,0)
  const rivalsBefore = a.frame!.ships.filter((s) => pirates(a).some((p) => p.team === s.id))
  assert.equal(a.me!.team, b.me!.team)
  assert.equal(a.ship.hp,HULL_HP)
  assert.notEqual(a.me!.team, c.me!.team)
  assert.deepEqual(b.frame?.loot, c.frame?.loot)
  a.action()
  await until(() => a.me?.station === 1, 'pilot station')
  const start = a.ship.z,
    seat = a.frame!.self
  const bx = b.me!.x,
    bz = b.me!.z
  for (const u of [a, b, c]) u.gaps = []
  for (let i = 0; i < 24; i++) {
    a.drive({ forward: 1, right: 0.4 })
    if (i % 2 === 0) for (const u of [a, b, c]) u.ping()
    await wait(90)
  }
  a.action('jump')
  await until(
    () => a.ship.throttle === 0 && b.ship.throttle === 0 && a.ship.speed === 0 && b.ship.speed === 0,
    'stopped ship',
  )
  assert.ok(a.ship.z < start - 2 && a.ship.yaw > 0.21)
  assert.equal(b.me!.x, bx)
  assert.equal(b.me!.z, bz)
  assert.ok(Math.abs(a.ship.z - b.ship.z) < 0.2)
  assert.ok(
    rivalsBefore.every((s) => {
      const fresh = a.frame!.ships.find((ship) => ship.id === s.id)!
      return Math.hypot(s.x - fresh.x, s.z - fresh.z) > 1
    }),
    'all five bot captains sailed',
  )
  assert.ok(
    pirates(a).some((p) => p.station >= 4),
    'gunner at the ready',
  )
  const gaps = [a, b, c].flatMap((u) => u.gaps),
    times = [a, b, c].flatMap((u) => u.roundTrips)
  assert.ok(times.length > 0)
  assert.ok(a.confirmed.length > 0)
  assert.ok(a.deltas > 0 && b.deltas > 0)
  assert.equal(c.deltas, 0)
  // Walk the first mate down the port aisle. Both clients should see the
  // same muzzle, flight, hull recoil and single impact despite a second click.
  // A scripted peer steers from delayed snapshots without the browser's
  // movement prediction. On long links approach at half stick to avoid
  // running past the cannon into the sail station before seeing the stop.
  const approachGun = () => b.drive({ forward: percentile(times) > 150 ? .5 : 1 })
  const toGun = setInterval(approachGun, 150)
  approachGun()
  try {
    await until(() => b.me!.z < 3.45, 'port aisle')
  } finally {
    clearInterval(toGun)
  }
  b.drive()
  const aim = { yaw: -Math.PI / 2, pitch: -0.09 }
  b.action('use', 0, aim)
  await until(() => b.me?.station === 6, 'port cannon')
  b.action('ammo', 1, aim)
  await until(() => b.events.some(e=>e.type==='toast'&&e.text?.includes('Unlock Scatter')), 'locked Scatter round')
  assert.equal(b.me!.ammo,0)
  const gunner = b.frame!.self
  const shots = (u: SocketPeer) => u.events.filter(e => e.type === 'fire' && e.who === gunner && e.n === 0)
  b.action('attack', 0, aim)
  b.action('attack', 0, aim)
  await until(() => shots(a).length && shots(b).length, 'shared muzzle flash')
  const fire = shots(a)[0]
  assert.equal(fire.gun, 2)
  assert.ok(fire.shot)
  assert.deepEqual(fire, shots(b)[0])
  await until(() => a.frame?.shots.some(o => o.id === fire.shot && o.damage === 26), 'ball in flight')
  assert.ok(a.ship.cannons[2] > 0 && a.ship.pushX > 0)
  const splashes = (u: SocketPeer) => u.events.filter(e => e.type === 'splash' && e.shot === fire.shot)
  await until(() => splashes(a).length && splashes(b).length, 'round shot splashes')
  assert.deepEqual(splashes(a), splashes(b))
  assert.equal(splashes(a).length, 1)
  assert.equal(shots(a).length, 1)
  b.action('leaveStation')
  await until(() => b.me?.station === 0, 'cannon released')
  const original = a.ws!
  a.close(true)
  await wait(460)
  await until(() => original.readyState === WebSocket.CLOSED, 'close handshake', 3000)
  assert.equal(humans(b).length, 3)
  await a.connect(group)
  assert.ok(a.resumed)
  assert.equal(a.frame!.self, seat)
  assert.equal(a.me?.station, 1)
  a.action()
  await until(() => a.me?.station === 0, 'helm released')
  const moving = setInterval(() => b.drive({ forward: -1 }), 150)
  b.drive({ forward: -1 })
  try {
    await until(() => !b.me?.deck, 'overboard')
  } finally {
    clearInterval(moving)
  }
  b.drive()
  await wait(350)
  const approach=()=>b.drive({deck:0,forward:1,yaw:a.ship.yaw})
  const boarding=setInterval(approach,150)
  try{
    approach()
    await until(() => b.me?.deck === a.ship.id, 'automatic boarding without a key press')
  }finally{
    clearInterval(boarding)
    b.drive()
  }
  b.action('select',4)
  await until(()=>a.frame?.players.find(p=>p.id===gunner)?.item===4,'crew sees binoculars')
  await b.join(2, c.ship.id)
  a.close()
  await until(() => c.frame?.ships.length === 6 && humans(c).length === 2, 'abandoned ship removed')
  checkTeams(c)
  const t = c.frame!.t
  b.close()
  c.close()
  await wait(1850)
  await d.connect(group)
  assert.ok(d.frame!.t > t + 1)
  assert.equal(humans(d).length, 0)
  checkTeams(d)
  const fresh=seaCode()
  await a.connect(fresh)
  await a.join(1,0,true)
  const helpers=()=>pirates(a).filter(p=>p.team===a.ship.id)
  assert.equal(helpers().length,2)
  await Promise.all([b.connect(fresh),c.connect(fresh)])
  await b.join(2,a.ship.id)
  await until(()=>helpers().length===1,'second player replaces a helper')
  await c.join(3,a.ship.id)
  await until(()=>helpers().length===0&&humans(a).length===3,'third player replaces the final helper')
  assert.ok(humans(a).every(p=>p.team===a.ship.id))
  c.close()
  await until(()=>helpers().length===1,'a helper returns after someone leaves')
  await until(()=>helpers().some(p=>p.station===1)&&a.ship.speed>1,'helper steering with two people aboard',12000)
  a.action()
  await until(()=>a.me?.station===1&&!helpers().some(p=>p.station===1),'human helm priority')
  console.log(
    JSON.stringify({
      host,
      roundTrips: times.length,
      pingMs: percentile(times),
      pingP95Ms: percentile(times, 0.95),
      confirmed: a.confirmed.length,
      confirmedMs: percentile(a.confirmed),
      confirmedP95Ms: percentile(a.confirmed, 0.95),
      frames: gaps.length,
      frameIntervalMs: percentile(gaps),
      frameP95Ms: percentile(gaps, 0.95),
    }),
  )
  console.log(
    'PASS · Global and private crew chat, auto helm and handoff, helper replacement, isolated races, gunnery, reboarding and recovery.',
  )
} finally {
  for (const u of [a, b, c, d]) u.close()
}
