import test from 'node:test'
import { strict as assert } from 'node:assert'
import { Arena } from '../src/arena/game.ts'
import { BUY_TIME, LIMIT_CASH, ROUND_TIME, START_CASH, WIN_SCORE, roomKey, type Item, type Size } from '../src/arena/catalog.ts'
import { AIM, FIRE, copyBody, load } from '../src/arena/sim.ts'
import { cloudBetween, fly, toss } from '../src/arena/utility.ts'
import { purchase } from '../src/arena/shop.ts'

function room(size: Size = 1) {
  const a = new Arena(size)
  for (let id = 1; id <= size * 2; id++) assert.equal(a.join(id, 'Finch ' + id), undefined)
  return a
}
function buy(a: Arena, id: number, item: Item) {
  return a.buy(id, item, a.players.get(id)!.body.life)
}
function fire(a: Arena, id: number, pitch = 0, keys = FIRE) {
  const p = a.players.get(id)!
  a.sample()
  a.input(id, { n: p.ack + 1, life: p.body.life, x: 0, f: 0, keys, ms: 8,
    seen: a.now, yaw: p.body.side === 0 ? 0 : Math.PI, pitch, slot: 0 })
}
function duel(a: Arena) {
  a.players.get(1)!.body.x = a.players.get(2)!.body.x = 9
}
test('independent room sizes, explicit teams, automatic balancing and no artificial players', () => {
  assert.equal(roomKey('OPEN', 1), '1:OPEN')
  assert.equal(roomKey('OPEN', 0), '')
  assert.equal(roomKey('NOT-AN-INVITE', 2), '')
  assert.equal(roomKey('NABCDEFGHI', 6), '')
  for (const size of [1, 2, 3, 4, 5] as const) {
    const a = room(size)
    assert.equal(a.players.size, 2 * size)
    assert.equal([...a.players.values()].filter(p => p.body.side === 0).length, size)
    assert.equal(a.board.phase, 'buy')
    assert.ok(a.join(15, 'Other'))
    assert.ok(a.change(1, 1))
  }
  const a = new Arena(2)
  assert.ok(a.join(1, '<>'))
  a.join(1, 'Star', 1); a.join(2, 'Gull', 1)
  assert.ok(a.join(3, 'Crow', 1))
  a.join(3, 'Crow')
  assert.equal(a.players.get(3)?.body.side, 0)
  assert.equal(a.change(1, 0), undefined)
  assert.equal(a.players.get(1)?.body.side, 0)
  assert.equal(a.board.phase, 'warmup')
  a.online(1, false)
  a.join(4, 'Pearl')
  assert.equal(a.board.phase, 'warmup')
  a.online(1, true)
  assert.equal(a.board.phase, 'buy')
})

test('warm-up deaths respawn, free gear and warm-up kills cannot be banked for the match', () => {
  const a = new Arena(2)
  a.join(1, 'Star'); a.join(2, 'Gull')
  const p = a.players.get(1)!, q = a.players.get(2)!
  const before = q.body.life
  assert.equal(buy(a, 1, 'long'), undefined)
  assert.equal(buy(a, 1, 'helmet'), undefined)
  duel(a); fire(a, 1, 0, AIM | FIRE)
  assert.equal(q.body.alive, false)
  assert.equal(p.score.kills, 1)
  assert.deepEqual(a.board.scores, [0, 0])
  a.advance(1800)
  assert.ok(q.body.alive)
  assert.notEqual(before, q.body.life)
  a.join(3, 'Coral'); a.join(4, 'Ruby')
  assert.equal(p.body.gun, 'flint')
  assert.equal(p.body.helmet, false)
  assert.equal(p.score.kills, 0)
  assert.equal(q.score.deaths, 0)
  assert.equal(p.cash, START_CASH)
})

test('freeze time blocks damage and movement, purchases and full refunds are server-checked', () => {
  const a = room()
  const p = a.players.get(1)!
  a.input(1, { n: 1, life: p.body.life, x: 1, f: 1, keys: FIRE, yaw: .57, pitch: .1, ms: 32, seen: 0, slot: 0 })
  assert.equal(p.body.x, 0)
  assert.equal(p.body.belt[2]?.mag, 1)
  assert.ok(buy(a, 1, 'long'))
  assert.ok(buy(a, 1, 'constructor' as Item))
  assert.ok(a.buy(1, 'fin', -1))
  assert.equal(buy(a, 1, 'fin'), undefined)
  assert.equal(p.cash, 600)
  assert.equal(buy(a, 1, 'twin'), undefined)
  assert.equal(p.cash, 150)
  assert.equal(p.body.gun, 'twin')
  assert.equal(buy(a, 1, 'helmet'), 'Not enough gold.')
  assert.equal(p.body.helmet, false)
  assert.ok(buy(a, 1, 'vest'))
  buy(a, 1, 'twin')
  assert.equal(buy(a, 1, 'helmet'), undefined)
  assert.equal(p.cash, 700)
  buy(a, 1, 'helmet')
  assert.equal(p.cash, START_CASH)
  assert.equal(p.body.gun, 'flint')
  assert.equal(p.body.helmet, false)
  assert.deepEqual(p.purchases, [])
  a.advance(BUY_TIME)
  assert.ok(buy(a, 1, 'fin'))
  assert.equal(p.cash, START_CASH)
})

test('both FPS modes enforce the same prices and refund each purchase in full', () => {
  for (const mode of ['elimination', 'defusal'] as const) {
    const a = new Arena(1, false, mode)
    a.join(1, 'Tern')
    a.join(2, 'Gull')
    const p = a.players.get(1)!
    for (const [gun, price] of [['twin', 850], ['riptide', 1750], ['harrier', 1900], ['long', 3500]] as const) {
      p.cash = price - 1
      assert.equal(buy(a, 1, gun), 'Not enough gold.')
      p.cash = price
      assert.equal(buy(a, 1, gun), undefined)
      assert.equal(p.cash, 0)
      assert.equal(buy(a, 1, gun), undefined)
      assert.equal(p.cash, price)
    }
  }
})

test('selling restores a survivor’s old weapon and damaged vest, with no extra trade-in credit', () => {
  const a = room()
  const p = a.players.get(1)!
  p.cash = LIMIT_CASH
  p.body.armor = 11
  p.body.belt[1] = load('long')
  p.body.gun = 'long'
  p.base = copyBody(p.body)
  assert.ok(purchase(p, p.base, 'long', 'buy'))
  for (let i = 0; i < 10; i++) {
    for (const id of ['blunder', 'harrier', 'corsair', 'vest', 'vest', 'corsair'] as const)
      assert.equal(purchase(p, p.base, id, 'buy'), undefined)
    assert.equal(p.cash, LIMIT_CASH)
    assert.equal(p.body.armor, 11)
    assert.equal(p.body.gun, 'long')
    assert.deepEqual(p.purchases, [])
  }
})

test('5 rounds, death resets, survivor gear, capped bank, final standings and automatic rematch', () => {
  const a = room()
  const p = a.players.get(1)!, q = a.players.get(2)!
  buy(a, 1, 'twin'); buy(a, 2, 'fin')
  for (let k = 1; k <= WIN_SCORE; k++) {
    assert.equal(a.board.round, k)
    assert.equal(p.body.gun, 'twin')
    assert.ok(q.body.alive)
    if (k > 1) assert.equal(q.body.gun, 'flint')
    a.advance(BUY_TIME)
    duel(a); fire(a, 1)
    assert.equal(q.body.hp, 0)
    assert.equal(p.score.kills, k)
    assert.equal(q.score.deaths, k)
    assert.equal(p.score.heads, k)
    assert.equal(p.score.damage, 100 * k)
    assert.deepEqual(a.board.scores, [k, 0])
    fire(a, 2)
    assert.equal(p.body.hp, 100)
    if (k < WIN_SCORE) a.advance(3700)
  }
  assert.equal(a.board.phase, 'end')
  assert.equal(p.cash, LIMIT_CASH)
  assert.equal(a.board.winner, 0)
  a.advance(15000)
  assert.deepEqual(a.board.scores, [0, 0])
  assert.equal(a.board.round, 1)
  assert.equal(p.cash, START_CASH)
  assert.equal(p.score.kills, 0)
  assert.equal(p.body.gun, 'flint')
})

test('team fire passes through, helmets and armor absorb damage, assists require a contribution', () => {
  const a = room(2)
  const p = a.players.get(1)!, q = a.players.get(2)!, mate = a.players.get(3)!
  buy(a, 2, 'vest'); buy(a, 2, 'helmet')
  a.advance(BUY_TIME); duel(a)
  Object.assign(mate.body, { x: 9, z: 12 })
  fire(a, 1)
  assert.equal(mate.body.hp, 100)
  assert.equal(q.body.helmet, false)
  assert.equal(q.body.armor, 50)
  assert.equal(q.body.hp, 32)
  fire(a, 3, -.018)
  assert.equal(q.body.armor, 27)
  assert.equal(q.body.alive, false)
  assert.equal(p.score.assists, 1)
  assert.equal(mate.score.kills, 1)
  assert.equal(mate.score.heads, 0)
  assert.equal(p.score.damage + mate.score.damage, 100)
  assert.equal(a.board.phase, 'live')
  a.advance(ROUND_TIME)
  assert.equal(a.board.winner, 0)
  assert.equal(a.board.reason, 'Time up')
})
test('time resolves by survivors, then health, then an unscored draw', () => {
  const a = room()
  a.advance(BUY_TIME)
  a.advance(ROUND_TIME)
  assert.equal(a.board.phase, 'result')
  assert.deepEqual(a.board.scores, [0, 0])
  a.advance(3700); a.advance(BUY_TIME); duel(a)
  fire(a, 2, -.013)
  a.advance(ROUND_TIME)
  assert.equal(a.board.winner, 1)
  assert.equal(a.board.scores[1], 1)
})
test('dropping and resuming preserves the life, mid-round joins spectate, an abandoned side forfeits', () => {
  const a = room(2)
  a.advance(BUY_TIME)
  const life = a.players.get(4)?.body.life
  a.online(4, false)
  a.advance(1000); a.online(4, true)
  assert.equal(a.players.get(4)?.body.life, life)
  a.remove(4)
  assert.equal(a.board.phase, 'live')
  a.join(7, 'Pearl')
  assert.equal(a.players.get(7)?.body.alive, false)
  a.remove(7); a.remove(2)
  assert.equal(a.board.phase, 'end')
  assert.equal(a.board.winner, 0)
  assert.equal(a.board.reason, 'Forfeit')
  a.advance(15000)
  assert.equal(a.board.phase, 'warmup')
})
test('powder bombs bounce, stop at walls and never damage allies; smoke blocks sight and expires', () => {
  const a = room(2)
  buy(a, 1, 'bomb'); buy(a, 2, 'smoke')
  a.advance(BUY_TIME)
  const p = a.players.get(1)!, friend = a.players.get(3)!, enemy = a.players.get(2)!
  const g = toss(100, a.now, p.body, 'bomb')
  fly(g, 720)
  assert.ok(g.velocity.z > 0 && g.z > 9.6)
  fire(a, 1)
  assert.equal(p.body.belt[4], undefined)
  assert.equal(p.body.gun, 'flint')
  const wall = a.hazards[0]
  Object.assign(wall, { x: 0, y: .1, z: 9.8, velocity: { x: 0, y: 0, z: 0 } })
  Object.assign(friend.body, { x: 1, z: 10.5 })
  Object.assign(enemy.body, { x: 0, z: 6.6 })
  a.advance(1500)
  assert.equal(friend.body.hp, 100)
  assert.equal(enemy.body.hp, 100)
  assert.equal(a.hazards.length, 0)
  fire(a, 2)
  assert.equal(enemy.body.belt[5], undefined)
  a.advance(1200)
  const h = a.hazards[0]
  assert.equal(h.kind, 'cloud')
  assert.equal(cloudBetween({ ...h, x: h.x - 8 }, { ...h, x: h.x + 8 }, [h]), true)
  assert.equal(cloudBetween({ ...h, x: h.x - 8 }, { ...h, x: h.x - 5 }, [h]), false)
  a.advance(10000)
  assert.equal(a.hazards.length, 0)
})
