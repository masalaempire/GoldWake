import { Match } from '../src/server/match.ts'
import { Rivals, CREW_SIZE, RIVAL_COUNT } from '../src/server/rivals.ts'
import { TARGET, TICK, dist, neutral, home, BANK_RADIUS } from '../src/shared/world.ts'
import assert from 'node:assert/strict'

const n = Number(process.env.RACES || 6)
const observer = process.env.MODE || 'dock'
const trace = process.env.TRACE === '1'
let cannons = 0,
  shots = 0,
  knives = 0,
  sinks = 0,
  thefts = 0,
  kills = 0,
  victories = 0,
  firstContact = 0
const summaries = []
for (let i = 0; i < n; i++) {
  const m = new Match(73921 + 8309 * i),
    bots = new Rivals(m)
  if (observer !== 'empty') assert.equal(bots.join(1, { ship: 0, flag: 0, name: 'Scout' }), '')
  const human = m.players.get(1)
  const boat = human ? m.ships.get(human.team) : undefined
  if (observer === 'sail' && human) m.act(human.id, 'use')
  const crews = [...m.ships.values()].filter((s) => s !== boat)
  const log: unknown[] = []
  let contact = 0,
    hit = 0
  let naval = 0,
    foot = 0,
    wrecks = 0
  for (let j = 0; j < 3600 / TICK && !m.winner; j++) {
    if (boat && observer === 'sail' && j % 5 === 0 && m.now < 58)
      m.input(1, { ...neutral(), forward: 1, seq: j })
    if (boat && observer === 'sail' && j === 1750) m.act(1, 'jump')
    bots.think()
    m.step()
    for (const e of m.events) {
      const at = Math.round(m.now)
      if (e.type === 'bank' && trace) log.push([at, 'bank', e.team, e.n])
      if (e.type === 'fire' && (e.who ?? 0) < 0) {
        const shooter = m.players.get(e.who!)!
        if (e.n === 0) {
          cannons++
          naval++
        }
        if (e.n === 1 || e.n === 5 || e.n === 6) {
          shots++
          foot++
        }
        if (e.n === 2) {
          knives++
          foot++
        }
        // On the smaller sea two rivals may exchange fire within earshot
        // of a dock. Check actual damage there, count encounters under way.
        if (observer === 'sail' && boat && dist(m.ships.get(shooter.team)!, boat) < 105 && !contact) {
          contact = at
          assert.ok(dist(boat, home(boat.slot, boat.id)) >= BANK_RADIUS)
        }
        if (trace && at < 170) log.push([at, 'fire', e.who, e.n])
      }
      if (e.type === 'sink') {
        sinks++
        wrecks++
        if (trace) log.push([at, 'sunk', e.team])
      }
      if (e.type === 'steal') thefts++
      if (e.type === 'toast' && e.text?.includes(' defeated ')) kills++
      if (e.type === 'hit' && (e.surface === 'hull' ? e.who === boat?.id : e.who === human?.id) && !hit) {
        assert.notEqual(observer, 'dock', 'idle human in port took damage')
        hit = at
      }
    }
    m.events.length = 0
  }
  if (contact) firstContact++
  const s = m.ships.get(m.winner)
  if (s && s.score >= TARGET) victories++
  const summary = {
    i,
    t: Math.round(m.now),
    trips: s?.trips ?? 0,
    win: s?.id,
    naval,
    foot,
    wrecks,
    contact,
    hit,
    scores: crews.map((c) => c.score),
  }
  if (trace) console.log(JSON.stringify(log))
  console.log(JSON.stringify(summary))
  summaries.push(summary)
  assert.equal([...m.players.values()].filter((p) => p.bot).length, CREW_SIZE * RIVAL_COUNT)
}
const median = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
const times = summaries.map((r) => r.t)
console.log(
  JSON.stringify({
    n,
    observer,
    victories,
    medianSeconds: median(times),
    min: Math.min(...times),
    max: Math.max(...times),
    medianTrips: median(summaries.map((r) => r.trips)),
    cannons,
    shots,
    knives,
    sinks,
    kills,
    thefts,
    firstContact,
  }),
)
assert.equal(victories, n)
