import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Playback } from '../src/client/motion.ts'
import { ConnectionTiming } from '../src/cloudflare/timing.ts'
import { candidate, findPublicRace, routeScore } from '../src/cloudflare/routes.ts'
import { publicRace, type Reservation } from '../src/cloudflare/harbor.ts'
import { publicRooms, roomLocation, routes } from '../src/shared/socket.ts'
import { roomCode } from '../src/shared/protocol.ts'
import { CompactStream, Decoder } from '../src/shared/wire.ts'
import { Match } from '../src/server/match.ts'
import { Rivals } from '../src/server/rivals.ts'
import { snapshots } from '../src/server/snapshots.ts'
import { GOLD, neutral, TICK } from '../src/shared/world.ts'

test('a guest stays marked across crew changes, chat, race restores and compact snapshots', () => {
  const game = new Match(), fleet = new Rivals(game, undefined, 0)
  assert.equal(fleet.join(1, { name: 'Marlin', flag: 1, ship: 0 }, true), '')
  assert.equal(fleet.join(2, { name: 'Marlin', flag: 2, ship: 0 }), '')
  const ship = game.players.get(2)!.team
  assert.equal(fleet.join(1, { name: 'SomeoneElse', flag: 2, ship }), '')
  const restored = Match.restore(game.checkpoint())
  const stream = new CompactStream(), decoder = new Decoder()
  for (const full of [true, false]) {
    const frame = decoder.read(stream.encode(snapshots(restored)(1, full, -1)))
    assert.equal(frame.players.find(p => p.id === 1)?.name, 'Marlin')
    assert.equal(frame.players.find(p => p.id === 1)?.guest, true)
    assert.equal(frame.players.find(p => p.id === 2)?.guest, undefined)
  }
  restored.chat(1, { channel: 'team', text: 'Ahoy!' })
  assert.ok(restored.events.some(e => e.type === 'chat' && e.sender === 'Marlin' && e.guest && e.target === 2))
})

test('shared links retain one location hint, including after copying or case folding', () => {
  for (const key of Object.keys(routes) as (keyof typeof routes)[]) {
    const code = candidate(key)
    assert.equal(code.length, 10)
    assert.equal(roomCode(code.toLowerCase()), code)
    assert.equal(roomLocation(code), routes[key])
  }
  assert.equal(roomLocation('OPEN'), 'apac')
  assert.equal(roomLocation('ABC1234567'), 'apac')
  assert.ok(routeScore([99,100,96,97,100]) < routeScore([46,85,90,110,230]))
  assert.equal(routeScore([12,21]), Infinity)
})

test('automatic placement is limited to nearby connections and room codes survive link cleanup', () => {
  const general = publicRooms()
  assert.deepEqual(general.map(code => roomLocation(code)), ['apac', 'apac-ne', 'apac-se'])
  const separate = candidate('A')
  for (const country of ['TW', 'SG', 'PH', 'MY', 'TH', 'VN', 'ID', 'JP']) {
    const rooms = publicRooms(country)
    assert.deepEqual(rooms.slice(0, 3), general)
    assert.equal(rooms.length, 5)
    assert.equal(rooms[4], 'OPEN')
    assert.equal(new Set(rooms).size, 5)
    for (const code of rooms) assert.equal(roomCode(code.toLowerCase()), code)
    assert.equal(roomLocation(rooms[3], country), undefined)
    assert.equal(roomLocation(separate, country), undefined)
    assert.equal(roomLocation('OPEN', country), 'apac')
  }
  assert.notEqual(publicRooms('TW')[3], publicRooms('SG')[3])
  for (const country of ['US', 'GB', 'XX', '']) {
    assert.deepEqual(publicRooms(country), general)
    assert.equal(roomLocation(separate, country), 'apac-ne')
  }
})

test('public visitors respect a live legacy race, simultaneous arrivals and a later change of route', async () => {
  let last: Reservation | undefined
  let current = 'OPEN', probes = 0, writes = 0
  const [, north, south] = publicRooms()
  const enter = (now: number, pick = '') => publicRace(last, pick, now,
    async code => { probes++; return code === current },
    async value => { writes++; last = value })
  assert.equal(await enter(0), 'OPEN')
  assert.equal(await enter(5, north), 'OPEN')
  current = ''
  assert.equal(await enter(10), '')
  assert.equal(writes, 0)
  assert.equal(await enter(80, north), north)
  assert.equal(await enter(81, south), north)
  assert.equal(await enter(19000), north)
  assert.equal(probes, 4)
  current = north
  assert.equal(await enter(24000, south), north)
  assert.equal(await enter(45000), north)
  assert.equal(writes, 1)
  current = ''
  assert.equal(await enter(46000), '')
  assert.equal(await enter(47000, south), south)
  assert.equal(writes, 2)
})

test('a busy public race bypasses probing and a directory failure leaves the original sea playable', async t => {
  const rooms = publicRooms('TW')
  let calls = 0, checks = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/harbor')
    assert.equal(init.method, 'GET')
    assert.equal(init.cache, 'no-store')
    return ++calls === 1 ? Response.json({ code: rooms[1], rooms }) : new Response('', { status: 503 })
  })
  const controller = new AbortController()
  const enter = () => findPublicRace(controller.signal, () => { checks++ })
  assert.equal((await enter()).code, rooms[1])
  assert.equal((await enter()).code, 'OPEN')
  controller.abort()
  assert.equal((await enter()).code, '')
  assert.equal(checks, 0)
})

test('command replay uses actual confirmed input time, even if reply packets bunch up', () => {
  const c = new ConnectionTiming()
  c.record(15, 1000)
  c.record(16, 1010)
  assert.equal(c.receive(1134, 16, 33, 245), 91)
  assert.equal(c.receive(1168, 16, 67, 245), 91)
  assert.equal(c.confirmationMs,124)
  assert.equal(c.gapMs,34)
  assert.equal(c.receive(1170, 16, 100, 245), 60)
  assert.equal(c.receive(1172, 16, 133, 245), 29)
  assert.equal(c.receive(1220, 0, 160, 88), 88)
  assert.equal(c.receive(1810, 16, 600, 88), 88)
  assert.equal(c.receive(2990, 16, undefined, 54), 54)
  assert.equal(c.gapMs,0)
})

test('playback lowers latency on a steady 30 Hz link and adds headroom only through jitter', () => {
  const playback = new Playback()
  const lags:number[] = []
  let prev = -1, last = 0
  for (let frame=0; frame<540; frame++) {
    const now=frame/60
    while (last<=now) {
      const jitter=last>=2 && last<5 && Math.round(last*30)%6===0 ? .059 : 0
      if (last+jitter>now)break
      playback.receive(last,last+jitter)
      last+=TICK
    }
    const shown=playback.step(1/60,now)
    assert.ok(shown>=prev && shown<=last-TICK+.095001)
    prev=shown
    lags.push(now-shown)
  }
  assert.ok(lags[118]>.020 && lags[118]<.030)
  assert.ok(lags[280]>.076)
  assert.ok(lags[535]<.030)
})

test('crowded 15 Hz feeds still retain a full update of interpolation time', () => {
  const playback = new Playback()
  let lag = 0
  for (let frame = 0; frame < 240; frame++) {
    const now = frame / 60
    if (frame % 4 === 0) playback.receive(now, now)
    lag = now - playback.step(1/60, now)
  }
  assert.ok(lag >= 1/15 && lag < .08)
})

test('compact frames preserve every ship, player, shot and chest through a contested voyage', () => {
  const m=new Match(72920), r=new Rivals(m)
  assert.equal(r.join(1,{name:'Aria',ship:0,flag:0}), '')
  const ship=m.ships.get(m.players.get(1)!.team)!
  const compact=new CompactStream(),receive=new Decoder(),plain=new Decoder()
  let size=0,previous=0,deltas=0,lootChanges=0,rev=-1,oldRev=-1
  let drop=0
  for(let tick=0;tick<660;tick++) {
    if(tick===1)m.act(1,'use')
    if(tick%3===1)m.input(1,{...neutral(),seq:tick,forward:1,right:Math.sin(tick/200)*.32})
    if(tick===302)drop=m.spawnItem({x:1,z:-4}, GOLD,ship.id).id
    if(tick===305){m.items.delete(drop);m.lootRevision++}
    if(tick===356)assert.equal(r.join(2,{name:'Sam',ship:ship.id,flag:1}), '')
    if(tick===427)r.remove(2)
    r.think()
    m.step()
    const snap=snapshots(m)
    const full=tick%10===0||tick===356||tick===427||tick===489
    if(tick===489)rev=oldRev=-1 // full refresh after a simulated reconnect
    const source=snap(1,full,rev)
    const want=plain.read(JSON.parse(JSON.stringify(source)))
    const data=compact.encode(snap(1,full,rev))
    if(data.d)deltas++
    if(data.dl)lootChanges++
    const wire=JSON.stringify(data)
    assert.deepEqual(receive.read(JSON.parse(wire)),want)
    size+=wire.length
    rev=m.lootRevision
    if (tick%2===0 || full){
      const old=snap(1,full,oldRev)
      old.me.pop() // previous packets did not include elapsed input time
      previous+=JSON.stringify(old).length
      oldRev=m.lootRevision
    }
  }
  assert.ok(deltas>550 && lootChanges>=2)
  assert.ok(size<previous,'30 Hz traffic '+size+' should fit within the old 15 Hz traffic '+previous)
})

test('compact worlds retain the race clock and send changed results between rosters',()=>{
  const m=new Match(),stream=new CompactStream(),decoder=new Decoder()
  m.join(1,{name:'Captain',flag:1,ship:0})
  const read=(full=false)=>{
    const packet=stream.encode(snapshots(m)(1,full,m.lootRevision))
    const frame=decoder.read(JSON.parse(JSON.stringify(packet)))
    assert.equal(frame.self,1)
    assert.equal(frame.epoch,m.epoch)
    assert.equal(frame.since,m.started)
    assert.equal(frame.win,m.winner)
    assert.equal(frame.ready,m.ready.size)
    assert.equal(frame.next,m.restartAt)
    return 'self' in packet
  }
  assert.ok(read(true))
  assert.ok(!read())
  m.winner=m.players.get(1)!.team;m.restartAt=10
  assert.ok(read())
  m.ready.add(1)
  assert.ok(read())
  assert.ok(read(true))
  assert.ok(!read())
})
