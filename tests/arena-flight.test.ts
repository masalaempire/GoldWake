import assert from 'node:assert/strict'
import test from 'node:test'
import { TICK } from '../src/arena/catalog.ts'
import { Prediction } from '../src/arena/client/prediction.ts'
import { Arena } from '../src/arena/game.ts'
import { decode, encode, type Snapshot } from '../src/arena/protocol.ts'
import { DUCK, JUMP, RUN, type Input } from '../src/arena/sim.ts'

test('spectator flight predicts unacknowledged motion and drops it on return to the course', () => {
  const game = new Arena(5, true, 'parkour'), client = new Prediction()
  game.join(1, 'Lookout')
  const player = game.players.get(1)!
  const receive = () => client.accept(decode(encode(game.sample()(1, true))) as Snapshot, game.now, false)
  receive()
  const start = player.body
  game.spectate(1, start.life, true)
  assert.equal(receive(), true)
  const fly = (n: number, keys: number): Input => ({ n, life: player.body.life, ms: TICK,
    x: .35, f: .7, yaw: .6, pitch: .1, keys, slot: 0, seen: game.now })
  const rise = fly(1, JUMP | RUN), descend = fly(2, DUCK)
  client.apply(rise)
  assert.ok(client.body!.y > start.y)
  const predicted = client.preview(descend)
  assert.ok(predicted.y < client.body!.y)
  client.apply(descend)
  game.advance(TICK)
  game.input(1, rise)
  assert.equal(receive(), false)
  assert.deepEqual(client.body, predicted)
  game.advance(TICK)
  game.input(1, descend)
  assert.deepEqual(client.body, player.body)
  client.apply(fly(3, RUN | JUMP))
  game.spectate(1, player.body.life, false)
  assert.equal(receive(), true)
  assert.deepEqual(client.body, player.body)
  assert.equal(client.body?.ghost, undefined)
  assert.equal(client.body?.y, start.y)
})
