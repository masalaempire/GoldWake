import assert from 'node:assert/strict'
import test from 'node:test'
import { Arena } from '../src/arena/game.ts'
import { CT, TERRORIST, TICK, type ArenaMode } from '../src/arena/catalog.ts'
import { defaults } from '../src/arena/rules.ts'
import { AIM, FIRE, USE } from '../src/arena/sim.ts'
import { decode, encode, type Snapshot } from '../src/arena/protocol.ts'
import { Replay } from '../src/arena/client/replay.ts'

function fixture(mode: ArenaMode = 'elimination') {
  const a = new Arena(1, true, mode)
  a.join(1, 'Sora', CT, { ...defaults(mode), loadout: 'long', rounds: 1 })
  a.join(2, 'Finch', TERRORIST)
  a.advance(3000)
  const ct = a.players.get(1)!, t = a.players.get(2)!
  const tape = new Replay(), other = new Replay()
  const tick = (actor = 1, keys = 0, age = 0) => {
    a.advance(TICK)
    const player = a.players.get(actor)!
    a.input(actor, { n: player.ack + 1, life: player.body.life, keys, x: 0, f: 0, ms: TICK,
      yaw: player.body.yaw, pitch: 0, seen: a.now - age, slot: 0 })
    for (const e of a.events.splice(0)) { tape.event(e); other.event(e) }
    const snapshot = a.sample()
    const frame = decode(encode(snapshot(1, true))) as Snapshot
    tape.accept(frame, a.now)
    other.accept(decode(encode(snapshot(2, false))) as Snapshot, a.now)
    return frame
  }
  return { a, ct, t, tape, other, tick }
}

test('both clients replay the same winning first-person shot, with rewind, scope and no private effects', () => {
  const { a, ct, t, tape, other, tick } = fixture()
  ct.body.x = 9
  for (let j = 0; j < 170; j++) {
    t.body.x = j < 164 ? 9 : 10
    ct.body.yaw = (170 - j) * .002
    tick(1, AIM)
  }
  a.chat(1, 'private', true)
  ct.body.yaw = 0
  const end = tick(1, AIM | FIRE, TICK * 8)
  assert.equal(end.clutch?.id, 1)
  assert.equal(end.clutch?.play, 'kill')
  assert.equal(end.mvp?.id, 1)
  assert.equal(end.phase, 'end')
  assert.equal(end.self.body.aim, false, 'the single-round rifle starts to reload')
  assert.ok(tape.active)
  const start = a.now + 200
  assert.equal(tape.draw(start - 1), undefined)
  const first = tape.draw(start)!
  assert.ok(first.actor.yaw > .2)
  assert.equal(first.actor.id, 1)
  assert.deepEqual(first, other.draw(start))
  const before = tape.draw(start + 2440)!
  assert.equal(before.poses[1].x, 9)
  assert.ok(before.poses[1].alive)
  assert.ok(before.actor.yaw < .01)
  const last = tape.draw(start + 2500)!
  assert.ok(last.final && last.actor.aim)
  assert.equal(last.actor.yaw, 0)
  assert.equal(last.progress, 1)
  assert.equal(last.poses[1].alive, false)
  assert.deepEqual(last.events.map(e => e.t), ['shot'])
  assert.ok(!('self' in last) && !('roster' in last))
  assert.deepEqual(tape.draw(start + 2550)?.events, [])
  assert.equal(tape.draw(start + 2990), undefined)
  assert.equal(tape.active, false)
  tape.accept(end, a.now + 3330)
  assert.equal(tape.active, false, 'a result never loops')
  assert.equal(ct.score.kills, 1)
})

test('winning plant stays available after the fuse even if the planter dies, or the defender gets the defuse', () => {
  for (const defuse of [true, false]) {
    const { a, ct, t, tape, tick } = fixture('defusal')
    const site = a.map.sites[1]
    Object.assign(t.body, { x: site.x, z: site.z })
    for (let j = 0; j < 220 && !a.bomb?.site; j++) tick(2, USE)
    assert.equal(a.bomb?.site, 'B')
    Object.assign(ct.body, { x: site.x, z: site.z + 1, yaw: 0 })
    tick(1, FIRE)
    assert.equal(t.body.alive, false)
    assert.equal(a.board.phase, 'live')
    for (let j = 0; j < 2700 && a.board.phase === 'live'; j++) tick(1, defuse ? USE : 0)
    assert.equal(a.board.phase, 'end')
    assert.equal(a.board.mvp?.id, 1)
    assert.equal(a.board.mvp?.objectives, defuse ? 1 : 0)
    const moment = tape.draw(a.now + 500)!
    assert.equal(moment.actor.id, defuse ? 1 : 2)
    assert.ok(moment.actor.alive)
    assert.equal(moment.play.play, defuse ? 'defuse' : 'plant')
    assert.ok(moment.bomb?.progress)
    assert.equal(moment.bomb?.actor, moment.actor.id)
    assert.ok(tape.draw(a.now + 2820)?.final)
    assert.equal(tape.draw(a.now + 3700), undefined)
  }
})

test('draws, forfeits, no recorded history, reconnects and the next match do not show stale clips', () => {
  const { a, ct, t, tape, other, tick } = fixture()
  ct.body.x = t.body.x = 9
  for (let j = 0; j < 80; j++) tick()
  const end = tick(1, AIM | FIRE)
  assert.ok(tape.active)
  assert.ok(other.active)
  other.accept(end, a.now, true)
  assert.ok(!other.active)
  const late = new Replay()
  late.accept(end, a.now)
  assert.ok(!late.active)
  a.advance(15000)
  tick()
  assert.ok(!tape.active)
  assert.equal(a.board.mvp, undefined)
  a.advance(3000)
  tick()
  a.advance(a.board.until - a.now)
  assert.equal(tick().winner, -1)
  assert.ok(!tape.active)
  assert.equal(a.board.clutch, undefined)
  const fresh = fixture()
  fresh.a.remove(1)
  assert.equal(fresh.a.board.reason, 'Forfeit')
  assert.equal(fresh.a.board.clutch, undefined)
  assert.equal(fresh.a.board.mvp?.id, 2)
})

test('replays preserve different finishes for identical weapons after the winner leaves', () => {
  const { a, ct, t, tick, tape } = fixture()
  ct.body.x = t.body.x = 9
  ct.equipped = { long: 'breakwater-long', knife: 'foundry-knife' }
  t.equipped = { long: 'foundry-long' }
  for (let j = 0; j < 80; j++) tick()
  const end = tick(1, AIM | FIRE)
  assert.equal(end.clutch?.id, 1)
  assert.doesNotMatch(JSON.stringify(end), /equipped|foundry-knife|inventory/)
  ct.equipped.long = 'foundry-long'
  a.remove(1)
  const moment = tape.draw(a.now + 300)!
  assert.equal(moment.actor.skin, 'breakwater-long')
  assert.equal(moment.poses.find(p => p.id === 2)?.skin, 'foundry-long')
})
