import test from 'node:test'
import assert from 'node:assert/strict'
import { Arena } from '../src/arena/game.ts'
import { BUY_TIME, DEFUSE_HALF, DEFUSE_TIME, FUSE_TIME, PLANT_TIME, START_CASH, TICK, CT, TERRORIST, DEFUSE_ROUND_TIME,
  arenaMode, localCode, newLocalRoom, readLocalCode, roomKey, withMode } from '../src/arena/catalog.ts'
import { BREAKWATER, FOUNDRY, blocked, overlaps, siteAt } from '../src/arena/map.ts'
import { DROP, USE, FIRE } from '../src/arena/sim.ts'
import { decode, encode } from '../src/arena/protocol.ts'
import { ArenaHost } from '../src/arena/host.ts'
import { fill } from '../src/arena/queue.ts'
import { Bindings } from '../src/arena/client/bindings.ts'

function match() {
  const game = new Arena(1, true, 'defusal')
  assert.equal(game.join(1, 'Defender', CT), undefined)
  assert.equal(game.join(2, 'Attacker', TERRORIST), undefined)
  assert.equal(game.board.phase, 'buy')
  assert.equal(game.bomb?.carrier, 2)
  game.advance(BUY_TIME)
  assert.equal(game.board.until - game.now, DEFUSE_ROUND_TIME)
  return game
}
function send(game: Arena, id: number, keys: number, f = 0, ms = TICK) {
  const p = game.players.get(id)!
  game.advance(ms)
  game.input(id, { n: p.ack + 1, life: p.body.life, x: 0, f, ms, keys,
    yaw: p.body.yaw, pitch: p.body.pitch, slot: 0, seen: game.now })
}
function hold(game: Arena, id: number, keys: number, time: number) {
  for (let elapsed = 0; elapsed < time; elapsed += TICK) send(game, id, keys, 0, Math.min(TICK, time - elapsed))
}
function site(game: Arena, id: number, index = 0) {
  const { x, z } = FOUNDRY.sites[index]
  Object.assign(game.players.get(id)!.body, { x, z, y: 0, vx: 0, vz: 0, grounded: true })
}
function next(game: Arena) {
  game.advance(game.board.until - game.now)
  assert.equal(game.board.phase, 'buy')
  game.advance(BUY_TIME)
}
test('room identity separates local, private and public defusal from elimination', () => {
  const d = newLocalRoom('defusal')
  assert.equal(readLocalCode(localCode(d)), d)
  assert.equal(arenaMode(d), 'defusal')
  assert.equal(roomKey(d, 5), '5:' + d)
  assert.equal(new ArenaHost(5, d).game.map, FOUNDRY)
  const r = withMode('NABCDEFGHI', 'defusal')
  assert.equal(new ArenaHost(5, r).game.mode, 'defusal')
  assert.equal(new ArenaHost(5, 'NABCDEFGHI').game.map, BREAKWATER)
  const q = fill(undefined, 0, 2, 0, 'defusal')
  assert.equal(arenaMode(q.code), 'defusal')
  assert.equal(roomKey(q.code, 2), '2:' + q.code)
  assert.notEqual(roomKey('OPEN-D', 2), roomKey('OPEN', 2))
})

test('Foundry is substantially larger, has protected spawns, and both sites are reachable by either side', () => {
  assert.ok(FOUNDRY.width * FOUNDRY.length > 3 * BREAKWATER.width * BREAKWATER.length)
  for (const side of [CT, TERRORIST] as const) for (let i = 0; i < 5; i++) {
    const spawn = FOUNDRY.spawn(side, i)
    assert.ok(!FOUNDRY.solids.some(b => overlaps(spawn.x, spawn.z, b, .32)))
    const other = FOUNDRY.spawn((1 - side) as 0 | 1, i)
    assert.ok(blocked({ ...spawn, y: 1.62 }, { ...other, y: 1.62 }, FOUNDRY))
  }
  for (const side of [CT, TERRORIST] as const) {
    const spawn = FOUNDRY.spawn(side, 0)
    const key = (x: number, z: number) => x + ',' + z
    const visited = new Set([key(spawn.x, spawn.z)]), queue = [[spawn.x, spawn.z]]
    const reached = new Set<string>()
    for (let i = 0; i < queue.length; i++) {
      const [x, z] = queue[i], s = siteAt({ x, z, y: 0 })
      if (s) reached.add(s.id)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const px = x + dx, pz = z + dz, k = key(px, pz)
        if (visited.has(k) || Math.abs(px) >= FOUNDRY.width / 2 || Math.abs(pz) >= FOUNDRY.length / 2 ||
            FOUNDRY.solids.some(b => overlaps(px, pz, b, .42))) continue
        visited.add(k); queue.push([px, pz])
      }
    }
    assert.deepEqual([...reached].sort(), ['A', 'B'])
  }
})
test('only the carrier can plant on a site, and moving or releasing resets the hold', () => {
  const game = match()
  hold(game, 2, USE, PLANT_TIME)
  assert.equal(game.bomb?.site, undefined)
  site(game, 1); hold(game, 1, USE, PLANT_TIME)
  assert.equal(game.bomb?.site, undefined)
  site(game, 2, 1)
  hold(game, 2, USE, 1600)
  assert.ok(game.bomb!.progress! > 1500)
  send(game, 2, 0)
  assert.equal(game.bomb?.progress, undefined)
  hold(game, 2, USE, 1600)
  send(game, 2, USE, 1)
  assert.equal(game.bomb?.progress, undefined)
  site(game, 2, 1)
  hold(game, 2, USE, PLANT_TIME + TICK)
  assert.equal(game.bomb?.site, 'B')
  assert.ok(game.board.until - game.now >= FUSE_TIME - 2 * TICK)
  assert.equal(game.bomb?.carrier, 0)
  const frame = game.sample()(2, true)
  assert.deepEqual(decode(encode(frame)), frame)
})

test('charge can be dropped, picked up by attackers, and recovered following disconnection', () => {
  const game = match()
  site(game, 2)
  send(game, 2, DROP)
  assert.equal(game.bomb?.carrier, 0)
  site(game, 1); hold(game, 1, USE, 100)
  assert.equal(game.bomb?.carrier, 0)
  hold(game, 2, USE, 1100)
  assert.equal(game.bomb?.carrier, 2)
  game.online(2, false)
  assert.equal(game.bomb?.carrier, 0)
  assert.ok(game.bomb?.pos)
})
test('planted bomb survives attacker death, CT defuses after ten seconds, or bomb detonates', () => {
  for (const defuse of [true, false]) {
    const game = match()
    site(game, 2)
    hold(game, 2, USE, PLANT_TIME + TICK)
    assert.equal(game.bomb?.site, 'A')
    const p = game.players.get(1)!, q = game.players.get(2)!
    // Clear sightline for an authoritative headshot in the site.
    Object.assign(p.body, { x: q.body.x, z: q.body.z + 2, yaw: 0 })
    game.sample(); send(game, 1, FIRE)
    assert.equal(q.body.alive, false)
    assert.equal(game.board.phase, 'live')
    if (defuse) {
      site(game, 1); hold(game, 1, USE, 4500); send(game, 1, 0)
      assert.equal(game.bomb?.progress, undefined)
      hold(game, 1, USE, DEFUSE_TIME + TICK)
      assert.equal(game.board.winner, CT)
      assert.equal(game.board.reason, 'Bomb defused')
    } else {
      game.advance(game.board.until - game.now)
      assert.equal(game.board.winner, TERRORIST)
      assert.equal(game.board.reason, 'Bomb detonated')
    }
    assert.equal(game.bomb, undefined)
  }
})
test('pre-plant timeout wins for CT, halftime moves both teams, scores and cash reset correctly, and 13 wins', () => {
  const game = match()
  for (let r = 1; r <= DEFUSE_HALF; r++) {
    game.advance(game.board.until - game.now)
    assert.equal(game.board.winner, CT)
    assert.equal(game.board.phase, 'result')
    if (r < DEFUSE_HALF) next(game)
  }
  game.advance(game.board.until - game.now)
  assert.equal(game.board.round, 13)
  assert.equal(game.players.get(1)!.score.side, TERRORIST)
  assert.equal(game.players.get(2)!.score.side, CT)
  assert.deepEqual(game.board.scores, [0, 12])
  assert.equal(game.players.get(1)!.body.z, 38)
  assert.equal(game.players.get(1)!.cash, START_CASH)
  assert.equal(game.bomb?.carrier, 1)
  game.advance(BUY_TIME)
  site(game, 1)
  hold(game, 1, USE, PLANT_TIME + TICK)
  game.advance(game.board.until - game.now)
  assert.equal(game.board.phase, 'end')
  assert.equal(game.board.winner, TERRORIST)
  assert.deepEqual(game.board.scores, [0, 13])
})
test('12–12 ends in a draw, and reset creates a fresh first half', () => {
  const game = match()
  for (let r = 1; r <= DEFUSE_HALF * 2; r++) {
    game.advance(game.board.until - game.now)
    if (r < DEFUSE_HALF * 2) next(game)
  }
  assert.equal(game.board.phase, 'end')
  assert.equal(game.board.winner, -1)
  assert.deepEqual(game.board.scores, [12, 12])
  game.advance(game.board.until - game.now)
  assert.equal(game.board.round, 1)
  assert.deepEqual(game.board.scores, [0, 0])
})
test('legacy custom keybinds survive adding the two objective actions', () => {
  const original = new Bindings()
  original.assign('fire', 1, 'KeyE')
  original.assign('buy', 0, 'KeyH')
  const saved = JSON.parse(original.serialize())
  delete saved.use
  delete saved.dropCharge
  const upgraded = new Bindings(JSON.stringify(saved))
  assert.equal(upgraded.action('KeyE'), 'fire')
  assert.equal(upgraded.action('KeyH'), 'buy')
  assert.equal(upgraded.describe('use'), 'Unbound')
  assert.equal(upgraded.describe('dropCharge'), 'Unbound')
})
