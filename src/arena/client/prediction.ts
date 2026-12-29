import { History } from '../aim.ts'
import { TICK, clip, type Phase } from '../catalog.ts'
import { arenaMap, BREAKWATER } from '../map.ts'
import { unpack, type Snapshot } from '../protocol.ts'
import type { Rules } from '../rules.ts'
import { copyBody, drive, type Body, type Input } from '../sim.ts'

// Keep a small jitter buffer on the remote timeline, independent of the
// render rate and wall clock. Never rewind on a late batch or fabricate a
// pose after the newest valid snapshot. Shots carry this exact cursor.
export class SceneClock {
  private samples: number[] = []
  private offset = 0
  private last = 0
  private latest = 0
  cursor = 0
  receive(at: number, now: number, reset = false) {
    const lag = now - at
    if (reset || !this.samples.length || at < this.latest || at - this.latest > 500) {
      this.samples = []
      this.cursor = at
      this.last = now
      this.offset = lag + TICK
    }
    this.latest = at
    this.samples.push(lag)
    if (this.samples.length > 48) this.samples.shift()
    const order = this.samples.slice().sort((a, b) => a - b)
    const low = order[Math.floor(order.length * .08)], high = order[Math.floor(order.length * .9)]
    this.offset = low + TICK + clip(high - low, 0, 55)
  }
  advance(now: number) {
    const dt = clip(now - this.last, 0, 100)
    this.last = now
    const delta = now - this.offset - (this.cursor + dt)
    const step = dt * clip(1 + delta * .009, .78, 1.18)
    this.cursor = Math.min(this.latest, this.cursor + (delta > 110 ? dt + delta : step))
    return this.cursor
  }
}

type Pending = { i: Input; phase: Phase }
export class Prediction {
  body?: Body
  map = BREAKWATER
  rules?: Rules
  clock = new SceneClock()
  history = new History()
  private pending: Pending[] = []
  private phase: Phase = 'warmup'
  accept(f: Snapshot, now: number, reconnect: boolean) {
    const first = reconnect || !this.body || this.body.life !== f.self.body.life
    this.rules = f.rules
    this.map = arenaMap(f.mode ?? 'elimination', f.course ?? this.rules?.map)
    this.body = copyBody(f.self.body)
    this.phase = f.phase
    this.pending = first || !this.body.alive ? [] : this.pending.filter(p => p.i.n > f.self.ack)
    // Only reconcile simulation state. The local view angles stay under
    // mouse control. Replay never generates a second muzzle flash or sound.
    for (const p of this.pending) drive(this.body, p.i, p.phase, this.map, this.rules)
    if (first) this.history.frames.length = 0
    this.history.push(f.at, f.poses.map(unpack))
    this.clock.receive(f.at, now, first)
    return first
  }
  apply(i: Input) {
    if (!this.body || !this.body.alive) return
    this.pending.push({ i, phase: this.phase })
    if (this.pending.length > 160) this.pending.shift()
    return drive(this.body, i, this.phase, this.map, this.rules)
  }
  preview(i: Input) {
    const b = copyBody(this.body!)
    drive(b, i, this.phase, this.map, this.rules)
    return b
  }
}
