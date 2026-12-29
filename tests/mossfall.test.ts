import assert from 'node:assert/strict'
import test from 'node:test'
import { Arena } from '../src/arena/game.ts'
import { TICK } from '../src/arena/catalog.ts'
import { banks, MOSSFALL } from '../src/arena/mossfall.ts'
import { FINISH } from '../src/arena/parkour.ts'
import { JUMP, RUN } from '../src/arena/sim.ts'
import { highwaterRoute } from './highwater-route.ts'

test('Mossfall follows the whole creek with one sprint jump per landing', () => {
  for (const hz of [30, 40, 60, 64, 90, 120]) for (const early of [0, .24, -.13]) {
    const game = new Arena(5, true, 'parkour', 'mossfall')
    assert.equal(game.map, MOSSFALL)
    assert.equal(game.join(1, 'Heron'), undefined)
    const p = game.players.get(1)!
    let jumps = 0, finishes = 0
    game.onFinish = () => { finishes++ }
    for (const i of highwaterRoute(() => p.body, 1000 / hz, early, 0, MOSSFALL)) {
      if (i.keys & JUMP) jumps++
      game.advance(i.ms)
      game.input(1, i)
      assert.equal(p.body.life, 1)
      if (p.body.grounded) assert.equal(p.score.run!.step, jumps)
    }
    assert.equal(jumps, FINISH)
    assert.equal(finishes, 1)
    assert.equal(p.score.run!.falls, 0)
  }
})

test('running onto a wooded bank leaves the clock stopped until takeoff', () => {
  const game = new Arena(5, true, 'parkour', 'mossfall')
  game.join(1, 'Finch')
  const p = game.players.get(1)!, left = banks.get(0)!
  for (let n = 1; p.body.x > left.x && n <= 80; n++) {
    game.advance(TICK)
    game.input(1, { n, life: 1, ms: TICK, f: 1, x: 0, keys: RUN, yaw: -Math.PI / 2, pitch: 0, slot: 0, seen: 0 })
  }
  assert.ok(p.body.x <= left.x && p.body.grounded)
  assert.equal(p.body.y, left.h)
  assert.equal(p.score.run!.started, undefined)
})
