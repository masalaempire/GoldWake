import assert from 'node:assert/strict'
import test from 'node:test'
import { BUY_TIME, TICK } from '../src/arena/catalog.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { decode, encode, FPS_VERSION, type Snapshot } from '../src/arena/protocol.ts'
import { Prediction } from '../src/arena/client/prediction.ts'
import { FIRE, JUMP, RELOAD, carrySpeed, copyBody, type Input } from '../src/arena/sim.ts'
import { InputWindow, RECOVERY_MS, readInputs } from '../src/arena/inputs.ts'

function session(direct = true) {
  const host = new ArenaHost(5, 'LABCD2345')
  const messages: string[] = []
  const peer: Peer = {
    direct, readyState: 1, bufferedAmount: 0,
    send(data) { messages.push(data) },
    close(code, reason) { assert.fail('Unexpected close ' + code + ' ' + reason) },
  }
  host.open(peer)
  host.message(peer, JSON.stringify({ t: 'join', name: 'Guest', v: FPS_VERSION }))
  const game = host.game, guest = game.players.get(1)!
  const frame = () => decode(encode(game.sample()(1, false))) as Snapshot
  const prediction = new Prediction()
  prediction.accept(frame(), 0, true)
  const input = (n: number, patch: Partial<Input> = {}): Input => ({
    n, life: guest.body.life, ms: TICK, x: 1, f: 0, yaw: 0, pitch: 0, keys: 0, slot: 0, seen: game.now, ...patch,
  })
  return { host, messages, game, guest, frame, prediction, input, send: (data: string) => host.message(peer, data),
    close: () => host.close(peer, true) }
}

test('direct guest keeps moving forward when 188 ms of inputs reach the host together', () => {
  const s = session()
  const queue: string[] = []
  try {
    for (let n = 1; n <= 64; n++) {
      const i = s.input(n)
      s.game.advance(TICK)
      s.prediction.apply(i)
      queue.push(JSON.stringify({ t: 'input', i }))
      if (n < 24 || n >= 36) for (const raw of queue.splice(0)) s.send(raw)
      const before = copyBody(s.prediction.body!)
      s.prediction.accept(s.frame(), s.game.now, false)
      assert.equal(s.prediction.body!.x, before.x, 'no backward correction on tick ' + n)
    }
    assert.deepEqual(s.guest.body, s.prediction.body)
  } finally { s.close() }
})

test('only direct peers negotiate redundant input packets and a bounded catch-up window', () => {
  for (const direct of [true, false]) {
    const s = session(direct)
    try {
      assert.equal(!!JSON.parse(s.messages[0]).fastInputs, direct)
      s.game.advance(3000)
      for (let n = 1; n <= 40; n++) s.send(JSON.stringify({ t: 'input', i: s.input(n) }))
      assert.ok(s.guest.body.x <= 5.55 * carrySpeed('flint') * (direct ? .35 : .096))
      assert.equal(s.guest.budget, 0)
    } finally { s.close() }
  }
})

test('a live round keeps a small scheduling margin for direct guests without banking the buy phase', () => {
  const s = session()
  try {
    s.game.join(2, 'Other', 1)
    assert.equal(s.game.start(1), undefined)
    s.game.advance(BUY_TIME)
    assert.equal(s.game.board.phase, 'live')
    assert.ok(s.guest.budget <= 35)
    s.prediction.accept(s.frame(), s.game.now, true)
    for (let n = 1; n <= 16; n++) {
      // Guest and host ticks can fall on opposite sides of a packet.
      s.game.advance(n === 9 ? 8 : n === 10 ? 2 * TICK - 8 : TICK)
      const i = s.input(n)
      s.prediction.apply(i)
      s.send(JSON.stringify({ t: 'input', i }))
      const before = copyBody(s.prediction.body!)
      s.prediction.accept(s.frame(), s.game.now, false)
      assert.equal(s.prediction.body!.x, before.x, 'scheduler slip on tick ' + n)
    }
  } finally { s.close() }
})

test('direct guest recovers missing inputs in order, even when a shot and its release arrive together', () => {
  const s = session()
  const window = new InputWindow()
  const packets: string[] = []
  try {
    for (let n = 1; n <= 60; n++) {
      const i = s.input(n, { keys: n === 27 ? FIRE : 0, yaw: n / 120, pitch: .02 })
      s.game.advance(TICK)
      s.prediction.apply(i)
      const { data, important } = window.push(i)
      assert.ok(data.length <= 1100)
      if (n === 27 || n === 28) assert.equal(important, true)
      packets.push(data)
      // No messages at all for 12 ticks, then only the newest input arrives.
      if (n < 24 || n >= 36) s.send(data)
      if (n === 36) for (const old of packets.slice(23).reverse()) s.send(old)
      const before = copyBody(s.prediction.body!)
      const f = s.frame()
      window.acknowledge(f.self.ack)
      s.prediction.accept(f, s.game.now, false)
      assert.deepEqual(s.prediction.body, before)
    }
    assert.equal(s.guest.ack, 60)
    assert.deepEqual(s.prediction.body, s.guest.body)
    assert.equal(s.messages.filter(data => JSON.parse(data).t === 'shot').length, 1)
  } finally { s.close() }
})

test('input packets stay small, start independently, preserve precision, and reset on a new life', () => {
  const s = session(), window = new InputWindow()
  try {
    const expected: Input[] = []
    for (let n = 1; n <= 200; n++) {
      const i = s.input(n, { ms: n % 4 ? TICK : 0, seen: n * TICK - Math.sin(n), x: Math.sin(n), f: Math.cos(n),
        yaw: Math.sin(n / 75) * 3, pitch: Math.cos(n / 90), slot: n === 3 ? 3 : 0,
        keys: n === 17 ? JUMP : n === 19 ? RELOAD : 0 })
      expected.push(i)
      const { data, important } = window.push(i)
      assert.equal(important, [3, 17, 18, 19, 20].includes(n))
      assert.ok(data.length <= 1100)
      const inputs = readInputs(JSON.parse(data))!
      assert.deepEqual(inputs, expected.slice(-inputs.length))
      assert.ok(inputs.length <= 26 && inputs.reduce((a, c) => a + c.ms, 0) <= RECOVERY_MS)
    }
    const next = s.input(201, { life: 99 })
    assert.deepEqual(readInputs(JSON.parse(window.push(next).data)), [next])
    window.acknowledge(next.n)
    const following = { ...next, n: next.n + 1 }
    assert.deepEqual(readInputs(JSON.parse(window.push(following).data)), [following])
  } finally { s.close() }
})

test('untrusted, stale, and invalid input windows cannot grant movement or extra fire', () => {
  for (const direct of [true, false]) {
    const s = session(direct)
    try {
      const payload = JSON.parse(new InputWindow().push(s.input(1, { keys: FIRE })).data)
      const full = payload.rows[0]
      const initial = copyBody(s.guest.body)
      for (const bad of [{ rows: [] }, { n: -1 }, { n: 1.5 }, { life: 99 }, { rows: [[15, 2]] },
        { rows: [full, [15, 1, 200, 200]] }, { rows: Array(27).fill([0, ...full.slice(1)]) }, { rows: [null] },
        { rows: [full, [65, 1]] }, { rows: Array(6).fill([64, ...full.slice(1)]) }]) {
        s.send(JSON.stringify({ ...payload, ...bad }))
      }
      assert.deepEqual(s.guest.body, initial)
      assert.equal(s.guest.ack, 0)
      for (let n = 1; n <= 24; n++) s.send(JSON.stringify({ ...payload, n }))
      assert.equal(s.guest.ack, direct ? 24 : 0)
      assert.ok(s.guest.body.x <= 5.55 * carrySpeed('flint') * .035)
      assert.equal(s.messages.filter(raw => JSON.parse(raw).t === 'shot').length, direct ? 1 : 0)
    } finally { s.close() }
  }
})

test('a 300 ms Wi-Fi blackout does not rewind a moving guest, even under sustained automatic fire', () => {
  const s = session(), window = new InputWindow()
  try {
    assert.equal(s.game.buy(1, 'riptide', s.guest.body.life), undefined)
    s.prediction.accept(s.frame(), 0, true)
    for (let n = 1; n <= 80; n++) {
      const i = s.input(n, { keys: FIRE, seen: s.game.now + .125 })
      s.game.advance(TICK)
      s.prediction.apply(i)
      const { data } = window.push(i)
      // No direct or reliable delivery for twenty ticks (312.5 ms).
      if (n < 21 || n > 40) s.send(data)
      const before = copyBody(s.prediction.body!)
      const f = s.frame()
      window.acknowledge(f.self.ack)
      s.prediction.accept(f, s.game.now, false)
      assert.equal(s.prediction.body!.x, before.x, 'movement setback on tick ' + n)
      assert.deepEqual(s.prediction.body!.belt, before.belt, 'ammunition drift on tick ' + n)
    }
    const shots = s.messages.map(m => JSON.parse(m)).filter(m => m.t === 'shot')
    assert.ok(shots.length > 1)
    assert.equal(new Set(shots.map(e => e.n)).size, shots.length)
    assert.equal(s.guest.body.belt[1]!.mag, 30 - shots.length)
  } finally { s.close() }
})
