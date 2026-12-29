import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { WebSocket } from 'ws'
import { GAME_SITE } from '../src/arena/beijing.ts'
import {
  arenaMode, courseForRoom, defaultMap, isCourse, localCode, localRoom, mapName, newLocalRoom, publicRoom,
  queueKey, quickRoom, readLocalCode, roomKey, withMode,
} from '../src/arena/catalog.ts'
import { arenaSocketUrl, regionRooms } from '../src/arena/client/regions.ts'
import { arenaMap } from '../src/arena/map.ts'
import { decode, FPS_VERSION, type Update } from '../src/arena/protocol.ts'
import { fill } from '../src/arena/queue.ts'
import { attachArena } from '../src/server/arena.ts'

test('Parkour LAN invitations keep their mode when typed, pasted or shared as links', () => {
  const code = newLocalRoom('parkour')
  assert.match(code, /^K[ABCDEFGHJKMNPQRSTUVWXYZ234567]{8}$/)
  assert.equal(arenaMode(code), 'parkour')
  assert.equal(defaultMap(arenaMode(code)), 'highwater')
  assert.equal(mapName(arenaMode(code)), 'Highwater')
  assert.equal(localCode('KABCD2345'), 'K-ABCD-2345')
  assert.equal(readLocalCode(' k–abcd–2345 '), 'KABCD2345')
  assert.equal(readLocalCode(localCode(code)), code)
  assert.equal(readLocalCode('https://example.test/fps/?room=' + code + '&size=5'), code)
  assert.equal(publicRoom(code), false)
  assert.equal(roomKey(code, 5), '5:' + code)
  assert.equal(roomKey(code, 2), '')
  for (const tag of ['D', 'K', 'R', 'M']) {
    assert.equal(localRoom(readLocalCode('NEA-OPEN-' + tag)), false)
    assert.equal(arenaMode('NABCDEFGH' + tag), 'elimination')
    assert.equal(arenaMode('LABCD234' + tag), 'elimination')
  }
  for (const bad of ['OPEN-K-D', 'KABCD23456', 'NABCDEFGHIKD', 'BJ-KABCD2345', 'NEA-AABCDEFGHIK'])
    assert.equal(roomKey(bad, 5), '')
})

test('course markers survive matchmaking, regional probes, and LAN invite formatting', () => {
  assert.equal(isCourse('foundry'), false)
  for (const [course, tag] of [['highwater', 'K'], ['redwash', 'R'], ['mossfall', 'M']] as const) {
    assert.equal(isCourse(course), true)
    assert.equal(queueKey(5, 'parkour', false, course), 'queue:5:' + tag)
    assert.equal(queueKey(5, 'parkour', true, course), 'queue:5:' + tag + ':NEA')
    const local = newLocalRoom('parkour', course)
    assert.equal(local[0], tag)
    assert.equal(readLocalCode(localCode(local)), local)
    assert.equal(courseForRoom(local), course)
    assert.equal(arenaMode(local), 'parkour')
    for (const prefix of ['', 'NEA-', 'BJ-'] as const) {
      const request = withMode(prefix + 'OPEN', 'parkour', course)
      assert.equal(request, prefix + 'OPEN-' + tag)
      const filled = fill(undefined, 0, 5, 0, arenaMode(request), prefix, courseForRoom(request))
      assert.equal(arenaMode(filled.code), 'parkour')
      assert.equal(courseForRoom(filled.code), course)
      assert.ok(roomKey(filled.code, 5))
    }
    for (const open of [false, true]) for (const code of regionRooms('auto', 'parkour', open, course)) {
      assert.equal(quickRoom(code), open)
      assert.equal(arenaMode(code), 'parkour')
      assert.equal(courseForRoom(code), course)
      assert.ok(roomKey(code, 5))
    }
  }
})

test('regional probes, assigned queues and private Parkour invites preserve mode and host', () => {
  assert.equal(queueKey(5, 'elimination', false), 'queue:5')
  assert.equal(queueKey(5, 'defusal', true), 'queue:5:D:NEA')
  assert.equal(queueKey(5, 'parkour', true), 'queue:5:K:NEA')
  for (const prefix of ['', 'NEA-', 'BJ-'] as const) {
    const request = withMode(prefix + 'OPEN', 'parkour')
    const first = fill(undefined, 0, 5, 0, arenaMode(request), prefix)
    assert.ok(first.code.startsWith(prefix + 'Q'))
    assert.equal(publicRoom(first.code), true)
    assert.equal(quickRoom(first.code), false)
    assert.equal(arenaMode(first.code), 'parkour')
    assert.equal(roomKey(first.code, 5), '5:' + first.code)
    assert.equal(fill(first, 9, 5, 1000, 'parkour', prefix), first)
    assert.notEqual(fill(first, 10, 5, 1000, 'parkour', prefix), first)
  }
  for (const open of [false, true]) for (const code of regionRooms('auto', 'parkour', open)) {
    assert.equal(quickRoom(code), open)
    assert.equal(publicRoom(code), open)
    assert.equal(arenaMode(code), 'parkour')
    assert.equal(roomKey(code, 5), '5:' + code)
    const direct = arenaSocketUrl(GAME_SITE, true, code, 5)
    const relay = arenaSocketUrl(GAME_SITE, true, code, 5, false, true)
    assert.equal(direct.searchParams.get('room'), code)
    assert.equal(relay.search, direct.search)
  }
})

for (const region of ['local', 'beijing'] as const) test(region + ' serves live knife-only Parkour for public and private invites', { timeout: 5000 }, async () => {
  const server = createServer(), clients: WebSocket[] = []
  const beijing = region === 'beijing', prefix = beijing ? 'BJ-' : ''
  attachArena(server, region)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr === 'object')
  const join = async (room: string, create = false) => {
    const page = 'http://127.0.0.1:' + addr.port
    const ws = new WebSocket(arenaSocketUrl(page, false, room, 5, create), { origin: beijing ? GAME_SITE : page })
    clients.push(ws)
    await once(ws, 'open')
    // Everyone requests the same side. Runners should still be able to fill all ten seats.
    ws.send(JSON.stringify({ t: 'join', name: 'Runner ' + clients.length, v: FPS_VERSION, side: 0 }))
    let hello: Extract<Update, { t: 'hello' }> | undefined
    for await (const [raw] of on(ws, 'message', { close: ['close'] })) {
      const msg = decode(raw.toString())
      if (msg.t === 'error') assert.fail(msg.message)
      if (msg.t === 'hello') hello = msg
      if (msg.t !== 'frame') continue
      assert.ok(hello)
      assert.equal(courseForRoom(hello.room), courseForRoom(room))
      assert.equal(msg.mode ?? 'elimination', arenaMode(room))
      if (msg.mode === 'parkour') {
        assert.equal(msg.course, courseForRoom(room))
        const start = arenaMap('parkour', msg.course).solids[0]
        const { x, y, z } = msg.self.body
        assert.deepEqual([x, y, z], [start.x, start.h, start.z])
        assert.equal(msg.phase, 'live')
        assert.equal(msg.until, 0)
        assert.equal(msg.run?.step, 0)
        assert.equal(msg.self.body.gun, 'knife')
        assert.deepEqual(Object.keys(msg.self.body.belt), ['3'])
        assert.equal(msg.self.cash, 0)
        assert.equal(msg.host, undefined)
        assert.equal(msg.rules, undefined)
        assert.equal(msg.bomb, undefined)
        assert.ok(msg.roster?.every(p => p.run?.step === 0))
      }
      return hello
    }
    assert.fail('Disconnected before first frame')
  }
  try {
    const quick = prefix + 'OPEN-K', first = await join(quick)
    assert.ok(first.room.startsWith(prefix + 'Q'))
    assert.equal((await join(prefix + 'OPEN')).id, 1)
    assert.equal((await join(prefix + 'OPEN-D')).id, 1)
    for (const course of ['redwash', 'mossfall'] as const) {
      const request = withMode(prefix + 'OPEN', 'parkour', course)
      const other = await join(request)
      assert.equal(other.id, 1)
      assert.equal((await join(request)).room, other.room)
      assert.equal((await join(other.room)).id, 3)
      const privateRoom = withMode(beijing ? 'BJ-AABCDEFGHI' : 'PABCDEFGHI', 'parkour', course)
      assert.equal((await join(privateRoom)).room, privateRoom)
      if (!beijing) {
        const lan = newLocalRoom('parkour', course)
        assert.equal((await join(lan, true)).id, 1)
        assert.equal((await join(readLocalCode(localCode(lan)))).id, 2)
      }
    }
    assert.equal((await join(quick)).room, first.room)
    for (let i = 3; i <= 10; i++) assert.equal((await join(first.room)).id, i)
    assert.notEqual((await join(quick)).room, first.room)
    const room = (beijing ? 'BJ-A' : 'P') + 'ABCDEFGHIK'
    assert.equal((await join(room)).id, 1)
    assert.equal((await join(room)).id, 2)
    if (!beijing) {
      const lan = newLocalRoom('parkour')
      assert.equal((await join(lan, true)).id, 1)
      assert.equal((await join(readLocalCode(localCode(lan)))).id, 2)
    }
  } finally {
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"leave"}')
      ws.close(1000)
    }
    server.close()
  }
})
