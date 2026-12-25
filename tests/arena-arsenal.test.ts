import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3 } from 'three'
import { shotSpread, trace } from '../src/arena/aim.ts'
import { BUY_TIME, GUN_GROUPS, SHOP, WEAPONS, type GunId } from '../src/arena/catalog.ts'
import { barrel, firstPerson, model } from '../src/arena/client/arms.ts'
import { Prediction } from '../src/arena/client/prediction.ts'
import { Arena } from '../src/arena/game.ts'
import { decode, encode, type Snapshot } from '../src/arena/protocol.ts'
import { defaults, readRules } from '../src/arena/rules.ts'
import { AIM, DUCK, FIRE, RELOAD, copyBody, current, drive, fresh, load, type Body, type Input } from '../src/arena/sim.ts'
import { random } from '../src/shared/world.ts'

const guns = GUN_GROUPS.flatMap(group => group.items)
const additions = ['mako', 'wisp', 'gale', 'trident', 'ada', 'bastion', 'mariner', 'kite'] as const
function armed(gun: GunId) {
  const p = fresh(1, 1, 0, 0)
  p.gun = gun
  p.belt[WEAPONS[gun].slot] = load(gun)
  return p
}
function command(p: Body, ms: number, keys = 0, slot = 0, n = 1): Input {
  return { n, ms, keys, slot, life: p.life, x: 0, f: 0, yaw: 0, pitch: 0, seen: 0 }
}
const step = (p: Body, ms: number, keys = 0, slot = 0) => drive(p, command(p, ms, keys, slot), 'live')
function pause(p: Body, ms: number, keys = 0) {
  for (; ms > 0; ms -= 50) step(p, Math.min(ms, 50), keys)
}

test('Corsair takes three unarmored body hits, Harrier retains its damage, Blunderbuss fires five shells', () => {
  assert.equal(WEAPONS.corsair.damage, 34)
  assert.equal(WEAPONS.harrier.damage, 54)
  const p = armed('blunder')
  assert.equal(current(p).mag, 5)
  for (let k = 0; k < 5; k++) {
    if (k) pause(p, WEAPONS.blunder.cycle)
    assert.ok(step(p, 0, FIRE))
    assert.equal(current(p).mag, 4 - k)
    assert.equal(p.reload, k === 4 ? WEAPONS.blunder.reload : 0)
  }
  pause(p, WEAPONS.blunder.reload)
  assert.deepEqual(current(p), { id: 'blunder', mag: 5, reserve: 15 })
})

test('all guns have distinct armory models and valid warm-up, fixed-loadout, purchase and refund paths', () => {
  assert.equal(guns.length, 16)
  assert.equal(new Set(SHOP.flatMap(group => group.items)).size, 20)
  const silhouettes = new Set<string>()
  for (const id of guns) {
    const gun = WEAPONS[id]
    const bounds = new Box3().setFromObject(model(id))
    assert.ok(!bounds.isEmpty() && Number.isFinite(bounds.max.y) && bounds.min.z <= barrel(id)[2] + .001)
    silhouettes.add(bounds.min.z.toFixed(3) + '/' + bounds.max.y.toFixed(3))
    assert.equal(firstPerson(id).support.children.length, gun.slot === 1 ? 1 : 0)
    for (const mode of ['elimination', 'defusal'] as const) {
      const rules = { ...defaults(mode), loadout: id }
      assert.deepEqual(readRules(rules), rules)
      const a = new Arena(1, true, mode)
      a.join(1, 'Test')
      const p = a.players.get(1)!
      assert.equal(a.buy(1, id, p.body.life), undefined)
      assert.equal(p.body.gun, id)
      assert.equal(a.configure(1, rules), undefined)
      assert.deepEqual(current(p.body), load(id))
      assert.equal(a.configure(1, defaults(mode)), undefined)
      a.join(2, 'Other')
      assert.equal(a.board.phase, 'buy')
      if (id === 'flint') continue
      p.cash = gun.price
      assert.equal(a.buy(1, id, p.body.life), undefined)
      assert.equal(p.cash, 0)
      assert.equal(a.buy(1, id, p.body.life), undefined)
      assert.equal(p.cash, gun.price)
      assert.deepEqual(p.body.belt, p.base.belt)
    }
  }
  assert.equal(silhouettes.size, guns.length)
})

test('Ada deals 30 body and 60 head damage through server hit detection', () => {
  for (const [pitch, damage] of [[0, 60], [-.096, 30]]) {
    const a = new Arena(1, true)
    a.join(1, 'One', 0, { ...defaults('elimination'), loadout: 'ada' })
    a.join(2, 'Two', 1)
    a.advance(BUY_TIME)
    const p = a.players.get(1)!.body, q = a.players.get(2)!.body
    p.x = q.x = 9
    p.z = 4
    q.z = -4
    a.sample()
    a.input(1, { ...command(p, 16, FIRE), pitch, seen: a.now })
    assert.equal(q.hp, 100 - damage)
    assert.equal(a.events.find(e => e.t === 'hit')?.head, pitch === 0)
  }
})

test('Ada stays steady for two rounds, jumps on the third and only resets after a full second', () => {
  for (const stance of [0, DUCK, AIM, DUCK | AIM]) {
    const p = armed('ada')
    pause(p, 200, stance)
    assert.equal(step(p, 0, stance | FIRE)?.soft, true)
    assert.ok(p.spray.rise > 0 && p.spray.rise < .001)
    pause(p, 999, stance)
    assert.equal(step(p, 0, stance | FIRE)?.soft, true)
    assert.ok(p.pitch < .001 && p.spray.rise < .002)
    pause(p, 90, stance)
    const third = step(p, 0, stance | FIRE)
    assert.ok(third && !third.soft)
    assert.ok(p.pitch > .03 && Math.abs(p.yaw) > .01)
    const rise = p.spray.rise, side = p.spray.side
    pause(p, 999, stance)
    assert.equal(p.spray.rise, rise)
    assert.equal(p.spray.side, side)
    assert.equal(p.spray.count, 3)
    step(p, 1, stance)
    assert.equal(p.spray.count, 0)
    assert.equal(p.pitch, 0)
    assert.equal(p.yaw, 0)
    assert.equal(step(p, 0, stance | FIRE)?.soft, true)
  }
})

test('Ada cannot reset through a quick switch, refill or reconnect and never kicks the pistol', () => {
  const a = new Arena(5)
  a.join(1, 'Test')
  const p = a.players.get(1)!.body
  a.buy(1, 'ada', p.life)
  for (let k = 0; k < 3; k++) { pause(p, 90); step(p, 0, FIRE) }
  const rise = p.spray.rise
  a.buy(1, 'ada', p.life)
  assert.equal(p.spray.rise, rise)
  step(p, 0, 0, 2)
  pause(p, 165)
  assert.equal(p.pitch, 0)
  const f = decode(encode(a.sample()(1, true))) as Snapshot
  const predict = new Prediction()
  predict.accept(f, 0, true)
  assert.equal(predict.body?.stowedAda?.count, 3)
  assert.deepEqual(copyBody(p), predict.body)
  for (let n = 1; n <= 9; n++) {
    const i = command(p, 50, 0, n === 1 ? 1 : 0, n)
    predict.apply(i)
    drive(p, i, 'warmup')
    assert.deepEqual(predict.body, p)
  }
  assert.equal(p.spray.rise, rise)
  assert.equal(p.stowedAda, null)
  step(p, 0, 0, 3)
  pause(p, 385)
  assert.equal(p.stowedAda, null)
  step(p, 0, 0, 1)
  assert.equal(p.spray.count, 0)
})

test('Trident completes a three-shot tap, gates held fire, honors a short magazine and cancels on switch', () => {
  const p = armed('trident')
  const rounds: number[] = []
  for (let ms = 0; ms <= 500; ms += 4) if (step(p, 4, ms ? 0 : FIRE)) rounds.push(ms)
  assert.deepEqual(rounds, [0, 68, 136])
  assert.equal(current(p).mag, 21)
  pause(p, 1000, FIRE)
  assert.equal(current(p).mag, 18)
  pause(p, 50)
  assert.ok(step(p, 1, FIRE))
  assert.equal(p.burst, 2)
  step(p, 25, 0, 2)
  assert.equal(p.burst, 0)
  pause(p, 400)
  assert.equal(p.belt[1]!.mag, 17)
  const short = armed('trident')
  current(short).mag = 2
  step(short, 0, FIRE)
  pause(short, 100)
  assert.equal(current(short).mag, 0)
  assert.ok(short.reload)
  assert.equal(short.burst, 0)
  pause(short, WEAPONS.trident.reload)
  assert.equal(current(short).mag, 24)
  const manual = armed('trident')
  step(manual, 0, FIRE)
  step(manual, 30, RELOAD)
  assert.equal(manual.burst, 0)
})

test('all new guns reconcile private firing state and magazine counts across delayed snapshots', () => {
  for (const id of additions) {
    const game = new Arena(5, true)
    assert.equal(game.join(1, 'Test', 0, { ...defaults('elimination'), loadout: id }), undefined)
    const player = game.players.get(1)!
    const prediction = new Prediction(), pending: Input[] = []
    const state = () => decode(encode(game.sample()(1, true))) as Snapshot
    prediction.accept(state(), 0, true)
    for (let n = 1; n <= 235; n++) {
      const keys = (n % 40 < 29 ? FIRE : 0) | (n % 80 < 40 ? DUCK | AIM : 0)
      const i = command(player.body, 16, keys, 0, n)
      prediction.apply(i)
      pending.push(i)
      game.advance(16)
      if (pending.length > 5) {
        game.input(1, pending.shift()!)
        const expected = copyBody(prediction.body!)
        prediction.accept(state(), game.now, false)
        assert.deepEqual(prediction.body, expected, id)
      }
    }
    for (const i of pending) { game.advance(16); game.input(1, i) }
    assert.deepEqual(prediction.body, player.body, id)
    assert.ok(game.events.some(e => e.t === 'shot' && e.gun === id), id)
  }
})

test('every firearm disperses on the host, tightens crouched, and only fitted scopes improve accuracy', () => {
  for (const gun of guns) {
    const stats = WEAPONS[gun]
    const hip = shotSpread({ gun, aim: false }, 0)
    assert.ok(hip > 0)
    const sample = (duck: number, aim: boolean) => {
      const rng = random(888), shooter = armed(gun)
      shooter.duck = duck
      let sum = 0, count = 0
      for (let k = 0; k < 120; k++) {
        const { origin, impacts } = trace(shooter, { gun, aim }, [], true, undefined, false, rng)
        for (const pt of impacts) {
          const radius = Math.hypot(pt.x - origin.x, pt.y - origin.y) / (origin.z - pt.z)
          assert.ok(radius <= shotSpread({ gun, aim }, duck) + 1e-8, gun)
          count++
          sum += radius ** 2
        }
      }
      return Math.sqrt(sum / count)
    }
    const standing = sample(0, false), crouched = sample(1, false), scoped = sample(0, true)
    assert.ok(standing > hip * .45 && crouched > 0 && crouched < standing * .5, gun)
    if (stats.zoom > 1) {
      assert.ok(scoped < standing * .1, gun)
      assert.ok(sample(1, true) <= scoped)
    } else assert.equal(scoped, standing)
  }
  for (const gun of ['knife', 'bomb', 'smoke'] as const) assert.equal(shotSpread({ gun, aim: false }, 0), 0)
})
