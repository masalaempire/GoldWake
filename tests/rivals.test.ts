import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../src/server/match.ts'
import { Rivals, RIVAL_COUNT } from '../src/server/rivals.ts'
import { newOrders, Sailor } from '../src/server/sailor.ts'
import { CAPACITY, HULL_HP, dist, home, neutral, TARGET, TICK } from '../src/shared/world.ts'
import type { Effect } from '../src/shared/protocol.ts'

const name = (id: number, ship = 0) => ({ name: 'Visitor ' + id, flag: 1, ship })
function run(r: Rivals, t: number) {
  const m = r.game
  for (let i = 0; i < Math.round(t / TICK); i++) {
    r.think()
    m.step()
  }
}
function testSea() {
  const m = new Match(73921),
    r = new Rivals(m)
  assert.equal(r.join(1, name(1)), '')
  const p = m.players.get(1)!,
    s = m.ships.get(p.team)!
  const bot = m.players.get(-1)!,
    rival = m.ships.get(bot.team)!
  return { m, r, p, s, bot, rival }
}
function crewCount(m: Match) {
  const pirates = [...m.players.values()].filter((p) => p.bot)
  const teams = new Set(pirates.map((p) => p.team))
  for (const id of teams) assert.equal(pirates.filter((p) => p.team === id).length, 3)
  return teams.size
}

test('all five crews operate their own helm, sails and guns while the harbor is empty', () => {
  const m = new Match(),
    r = new Rivals(m)
  assert.equal(crewCount(m), RIVAL_COUNT)
  const starts = [...m.ships.values()].map((s) => ({ ...s }))
  r.catchUp(15)
  assert.equal(r.humans, 0)
  for (const a of starts) {
    const s = m.ships.get(a.id)!
    assert.ok(dist(a, s) > 40)
    assert.ok(s.sail !== a.sail)
    const crew = [...m.players.values()].filter((p) => p.team === s.id)
    assert.ok(crew.some((p) => p.station === 1))
    assert.ok(crew.some((p) => p.station >= 4))
    assert.ok(crew.every((p) => p.id < 0 && p.bot && p.deck === s.id))
  }
})

test('harbor bots load, bank, win and play again. The first person starts on equal terms', () => {
  const m = new Match(),
    r = new Rivals(m)
  const epoch = m.epoch
  r.catchUp(200)
  assert.ok([...m.ships.values()].some((s) => s.score > 0 && s.trips > 0))
  // Contested landings can sink a crew on its first journey. Verify that
  // even the losing ship recovers, reloads and banks in this round.
  r.catchUp(200)
  assert.ok([...m.ships.values()].every((s) => s.score > 0 && s.trips > 0))
  assert.ok(r.join(1, name(1, 9001)).includes('ship has left'))
  assert.equal(m.epoch, epoch)
  r.catchUp(1280)
  assert.ok(m.epoch > epoch, 'automatically started another race')
  assert.equal(crewCount(m), RIVAL_COUNT)
  assert.equal(r.join(1, name(1)), '')
  assert.equal(r.humans, 1)
  assert.ok([...m.ships.values()].every((s) => !s.score && !s.trips))
  assert.equal(m.now, m.started)
  run(r, 20)
  const at = m.now,
    started = m.started
  r.catchUp(3600)
  assert.equal(m.now, at)
  assert.equal(r.join(2, name(2)), '')
  assert.equal(m.started, started)
  assert.equal(crewCount(m), RIVAL_COUNT)
})

test('separate chests, sailing home, and human-controlled ships in a contested race', () => {
  const { m, r, p, s } = testSea()
  const start = { ...s }
  let sharedLoad = false
  for (let step = 0; step < 205 / TICK; step++) {
    r.think()
    m.step()
    const carriers = [...m.players.values()].filter((u) => u.bot && u.held)
    const ids = new Set(carriers.map((q) => q.held))
    assert.equal(ids.size, carriers.length)
    if (new Set(carriers.map((q) => q.team)).size < carriers.length) sharedLoad = true
  }
  assert.ok(sharedLoad)
  assert.equal(p.hp, 100)
  assert.equal(s.hp, HULL_HP)
  assert.equal(s.score, 0)
  assert.equal(dist(s, start), 0)
  assert.ok(m.events.some((e) => e.type === 'bank' && e.team !== s.id))
  assert.ok(m.events.every((e) => e.type !== 'fire' || e.who !== p.id))
})

test('the first crossing brings combat, real cannon reloads and time to respond', () => {
  const { r, m, p, s } = testSea()
  m.act(p.id, 'use')
  const cannons = new Map<number, number>()
  const fire: Effect[] = []
  let firstHit = 0
  for (let i = 0; i < 100 / TICK; i++) {
    if (i % 5 === 0 && m.now < 58) m.input(p.id, { ...neutral(), forward: 1, seq: i })
    if (i === 1750) m.act(p.id, 'jump')
    r.think()
    m.step()
    for (const e of m.events.splice(0)) {
      if (e.type === 'fire' && (e.who ?? 0) < 0) {
        fire.push(e)
        if (e.n === 0) {
          assert.ok(m.now - (cannons.get(e.who!) ?? 0) > 3.1)
          cannons.set(e.who!, m.now)
          // Rivals keep firing at each other after a player respawns at
          // home. Only a gun in range of this ship can threaten it.
          if(dist(s,m.ships.get(e.team!)!)<85)assert.ok(dist(s, home(s.slot, s.id)) > 90)
        }
      }
      if (!firstHit && (s.hp < 100 || p.hp < 100)) firstHit = m.now
    }
  }
  assert.ok(fire.some((e) => e.n === 0))
  assert.ok(fire.some((e) => e.n === 1 || e.n === 2 || e.n === 5 || e.n === 6))
  assert.ok(firstHit > 13 && firstHit < 95)
})

test('a crew repels boarders with the same weapon cooldowns as people', () => {
  const { m, r, p, rival } = testSea()
  run(r, 3)
  Object.assign(p, { deck: rival.id, x: 1.12, z: -3.6, safe: 0 })
  run(r, 2.8)
  assert.ok(m.events.some((e) => e.type === 'fire' && e.n === 2 && (e.who ?? 0) < 0))
  assert.ok(p.hp < 100)
})

test('a deckhand must board and bring loot back, with no access to banked gold', () => {
  const { m, s, rival } = testSea()
  Object.assign(s, { x: 17, z: 260, yaw: 0, score: 3000 })
  Object.assign(rival, { x: 0, z: 260, yaw: 0 })
  const p = m.players.get(-3)!,
    o = newOrders(),
    gold = m.spawnItem({ x: 0, z: 2 }, 500, s.id)
  let boarded = false,
    carried = false
  for (let k = 0; k < 24 / TICK && gold.deck !== rival.id; k++) {
    if (k % 4 === 0) {
      const a = new Sailor(m, p, o)
      if (p.held) a.stow()
      else a.steal(s, [gold])
    }
    m.step()
    boarded ||= p.deck === s.id
    carried ||= gold.owner === p.id
  }
  assert.ok(boarded && carried)
  assert.equal(gold.deck, rival.id)
  assert.equal(s.score, 3000)
  assert.equal(rival.score, 0)
  assert.ok(m.events.some((e) => e.type === 'steal' && e.who === p.id && e.team === s.id))
})

test('a checkpoint mid-voyage resumes the same decisions and cargo without duplicate crews', () => {
  const { m, r } = testSea()
  run(r, 83)
  const copy = structuredClone({ game: m.checkpoint(), rivals: r.checkpoint() })
  const restored = Match.restore(copy.game),
    other = new Rivals(restored, copy.rivals)
  run(r, 125)
  run(other, 125)
  assert.deepEqual(restored.checkpoint(), m.checkpoint())
  assert.deepEqual(other.checkpoint(), r.checkpoint())
  assert.equal(crewCount(restored), RIVAL_COUNT)
})

test('bot crews make room as a unit, never taking a seat from a player', () => {
  const { m, r } = testSea()
  for (let i = 2; i <= CAPACITY; i++) {
    assert.equal(r.join(i, name(i)), '')
    assert.equal(crewCount(m), Math.min(RIVAL_COUNT, Math.floor((CAPACITY - i) / 3)))
    assert.equal(r.humans, i)
    assert.equal(new Set([...m.ships.values()].map((s) => s.slot)).size, m.ships.size)
    if (i === 35) {
      assert.ok(r.join(77, { ...name(77), name: '' }))
      assert.equal(crewCount(m), RIVAL_COUNT)
    }
  }
  assert.equal(m.ships.size, CAPACITY)
  assert.ok(r.join(51, name(51)))
  for (let i = CAPACITY; i >= 35; i--) r.remove(i)
  assert.equal(r.humans, 34)
  assert.equal(crewCount(m), RIVAL_COUNT)
  run(r, 10)
  assert.equal([...m.players.values()].filter((p) => p.station === 1 && p.bot).length, RIVAL_COUNT)
})

test('a sunk bot ship returns to the race and a bot victory never blocks ready', () => {
  const { m, r, rival } = testSea()
  run(r, 10)
  m.sink(rival)
  run(r, 15)
  assert.equal(rival.hp, HULL_HP)
  assert.ok(rival.speed > 0)
  const port = home(rival.slot, rival.id)
  Object.assign(rival, { x: port.x, z: port.z, score: TARGET - 500 })
  m.spawnItem({ x: 1, z: -3 }, 500, rival.id)
  m.bank()
  assert.equal(m.winner, rival.id)
  assert.equal(m.finish?.teams.find((t) => t.id === rival.id)?.crew.length,3)
  assert.deepEqual(m.finish?.winners,[rival.id])
  const epoch = m.epoch
  m.act(1, 'ready')
  run(r, 4)
  assert.equal(m.epoch, epoch + 1)
  assert.equal(m.winner, 0)
  assert.equal(crewCount(m), RIVAL_COUNT)
  assert.ok([...m.ships.values()].every((s) => !s.score))
})
