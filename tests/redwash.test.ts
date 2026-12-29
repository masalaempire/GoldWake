import assert from 'node:assert/strict'
import test from 'node:test'
import { Arena } from '../src/arena/game.ts'
import { CHECKPOINTS, FINISH } from '../src/arena/parkour.ts'
import { REDWASH } from '../src/arena/redwash.ts'
import { highwaterRoute } from './highwater-route.ts'

test('Redwash can be sprinted from the trailhead or any checkpoint, with no missed landings', () => {
  for (const hz of [30, 40, 60, 64, 90, 120]) for (const early of [0, .24, -.13]) {
    const game = new Arena(5, true, 'parkour', 'redwash')
    assert.equal(game.map, REDWASH)
    assert.equal(game.join(1, 'Kestrel'), undefined)
    const p = game.players.get(1)!
    let rewards = 0
    game.onFinish = () => { rewards++ }
    let start = 0
    for (const stop of early ? [FINISH] : [...CHECKPOINTS, FINISH]) {
      const life = p.body.life, ack = p.ack
      for (const input of highwaterRoute(() => p.body, 1000 / hz, early, start, REDWASH)) {
        game.advance(input.ms)
        game.input(1, { ...input, n: ack + input.n })
        assert.equal(p.body.life, life, 'missed shelf after ' + p.score.run!.step)
        if (stop === FINISH || p.score.run!.step !== stop) continue
        start = p.score.run!.step
        // Walk off the outside edge. The next attempt must face up the trail.
        const a = REDWASH.solids[start], b = REDWASH.solids[start + 1]
        for (let k = 0; k < 120 && p.body.life === life; k++) {
          game.advance(16)
          game.input(1, { ...input, ms: 16, n: p.ack + 1, keys: 0, yaw: Math.atan2(a.x - b.x, b.z - a.z), f: 1 })
        }
        assert.notEqual(p.body.life, life)
        assert.equal(p.body.y, a.h)
        assert.ok(Math.abs(p.body.yaw - Math.atan2(b.x - a.x, a.z - b.z)) < 1e-5)
        break
      }
      assert.equal(p.score.run!.step, stop)
    }
    assert.equal(rewards, 1)
    assert.equal(p.score.run!.falls, early ? 0 : CHECKPOINTS.length)
  }
})
