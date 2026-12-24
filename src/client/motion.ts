import {
  HELM,
  TICK,
  angle,
  clamp,
  dist2,
  helmStep,
  lerp,
  mixAngle,
  neutral,
  walkStep,
} from '../shared/world.ts'
import type { Input, Island, Pirate, Pose, Ship } from '../shared/world.ts'

// Render remote motion on a continuous server clock. Adjust playback speed
// slightly as the network queue grows or shrinks. Stop extrapolating on a stall.
export class Playback {
  private latest = -1
  private received = -1
  private cursor = 0
  private offset = 0
  private delays: number[] = []
  private intervals: number[] = []
  spacing = 1/15
  get time(){return this.cursor}
  receive(t: number, now: number) {
    const reset = this.latest < 0 || t < this.latest || t - this.latest > 1 || now - this.received > 1
    if (reset) {
      this.delays = [now - t]
      this.intervals = []
      this.spacing = 1/15
      this.offset = now - t + .064
      this.cursor = t - .064
    } else if (t > this.latest) {
      this.delays.push(now - t)
      this.intervals.push(t - this.latest)
      if (this.delays.length > 36) this.delays.shift()
      if (this.intervals.length > 12) this.intervals.shift()
      // On steady 30 Hz links allow a fraction of a tick of extrapolation.
      // Retain the full buffer for slower feeds or irregular arrivals.
      // A late update raises the buffer only when jitter persists. A cluster
      // of queued frames cannot run the display clock backwards.
      const cadence = [...this.intervals].sort((a,b)=>a-b)
      const delays = [...this.delays].sort((a,b)=>a-b)
      this.spacing = clamp(cadence[Math.floor(cadence.length / 2)], TICK, .1)
      const stable = delays[Math.floor(delays.length * .1)]
      const slow = delays[Math.floor(delays.length * .88)]
      const jitter = Math.min(.075, slow - stable)
      const trim = this.spacing < .045 ? Math.max(0, .016 - jitter) : 0
      this.offset = stable + this.spacing + .007 + jitter - trim
    }
    this.latest = t
    this.received = now
    return reset
  }
  step(dt: number, now: number) {
    const aim = now - this.offset
    const delta = aim - (this.cursor + dt)
    this.cursor += dt * (1 + clamp(delta * 3, -0.14, 0.14))
    if (delta > 0.25) this.cursor = Math.min(aim, this.latest)
    this.cursor = Math.min(this.cursor, this.latest + 0.095)
    return this.cursor
  }
}

// No rendering code may mutate the authoritative sample. A player or a
// chest on deck moves with the interpolated hull, never as a second world path.
export class Track<T extends Pose> {
  private entries: { time: number; pose: T }[] = []
  add(time: number, pose: T, reset = false) {
    const prev = this.entries.at(-1)
    if (reset || (prev && time < prev.time)) this.entries = []
    else if (prev?.pose === pose) return
    else if (prev?.time === time) this.entries.pop()
    this.entries.push({ time, pose })
    if (this.entries.length > 10) this.entries.shift()
  }
  sample(time: number, dest: T) {
    const history = this.entries
    while (history.length > 2 && history[1].time <= time) history.shift()
    const a = history[0],
      b = history[1]
    if (!b) {
      if (a) Object.assign(dest, a.pose)
      return
    }
    const duration = Math.max(0.001, b.time - a.time)
    const k = clamp((time - a.time) / duration, 0, 1 + Math.min(0.09 / duration, 0.9))
    const x = lerp(a.pose.x, b.pose.x, k),
      z = lerp(a.pose.z, b.pose.z, k),
      yaw = mixAngle(a.pose.yaw, b.pose.yaw, k)
    Object.assign(dest, b.pose, { x, z, yaw })
    if ('y' in b.pose && 'y' in a.pose && 'y' in dest) {
      dest.y = lerp(a.pose.y as number, b.pose.y as number, k)
    }
  }
}

type Sample = { at: number; i: Input; jump: boolean }
const offsets = () => ({ x: 0, y: 0, z: 0, heading: 0, bow: 0, stern: 0 })
function decay(e: ReturnType<typeof offsets>, dt: number) {
  const k = Math.exp(-dt * 12)
  e.x *= k
  e.y *= k
  e.z *= k
  e.heading *= k
  e.bow *= k
  e.stern *= k
}

/**
 * Replay the recent local controls over a new server snapshot. The short
 * correction is applied visually, outside the physics state, so a new input
 * takes effect immediately even while a previous error is settling.
 */
export class Pilot {
  private player?: Pirate
  private ship?: Ship
  private islands: Island[] = []
  private ships = new Map<number, Ship>()
  private history: Sample[] = []
  private error = offsets()
  private updated = 0
  private received = 0
  private jump = false
  private frozen = false

  pressJump() {
    this.jump = true
  }
  private integrate(i: Input, duration: number) {
    const p = this.player
    if (!p || p.dead || this.frozen) return
    p.yaw = i.yaw
    for (let remaining = duration; remaining > 0.00001; remaining -= TICK) {
      const dt = Math.min(remaining, TICK)
      if (p.station === HELM && this.ship) helmStep(this.ship, i, dt, this.islands)
      else if (!p.station) walkStep(p, i, dt, this.islands, this.ships)
    }
  }
  private impulse() {
    const p = this.player
    if (!p || p.dead || this.frozen) return
    if (p.station === HELM && this.ship) this.ship.speed = this.ship.turn = this.ship.throttle = 0
    else if (!p.station && p.vy === 0 && p.y > -0.5) p.vy = 6.6
  }
  reconcile(
    p: Pirate,
    ship: Ship | undefined,
    ships: Map<number, Ship>,
    islands: Island[],
    ack: number,
    now: number,
    replayMs: number,
    reset: boolean,
    frozen = false,
  ) {
    const old = this.player,
      oldShip = this.ship,
      e = this.error
    const fresh =
      !old ||
      reset ||
      now - this.received > 0.65 ||
      frozen ||
      old.dead ||
      old.station !== p.station ||
      old.deck !== p.deck
    // Carry the old view up to this packet's arrival time. Otherwise the
    // fraction of a render frame before each packet is lost to reconciliation.
    const recent = this.history.at(-1)
    if (!fresh && recent && now - this.received < 0.35) {
      const gap = clamp(now - this.updated, 0, 0.08)
      this.integrate(recent.i, gap)
      decay(e, gap)
    }
    this.frozen = frozen
    this.player = { ...p }
    this.ship = p.station === HELM && ship ? { ...ship } : undefined
    this.islands = islands
    this.ships = ships
    this.updated = this.received = now
    this.error = offsets()
    if (fresh) {
      this.history.length = 0
      this.jump = false
      return
    }
    // Socket snapshots use the acknowledged command's exact local time,
    // falling back to the measured ping for hosts without simulation age.
    const cutoff = now - clamp(replayMs * 0.001, 0, 0.45)
    let held = neutral(),
      from = cutoff
    for (const sample of this.history) {
      if (sample.at <= cutoff || sample.i.seq <= ack) {
        held = sample.i
        from = Math.max(from, sample.at)
        continue
      }
      this.integrate(held, sample.at - from)
      from = sample.at
      held = sample.i
      if (sample.jump) this.impulse()
    }
    this.integrate(held, now - from)
    const q = this.player
    if (dist2(old, q) < 2.8 ** 2 && Math.abs(old.y - q.y) < 2.5) {
      this.error.x = clamp(old.x + e.x - q.x, -1.65, 1.65)
      this.error.y = clamp(old.y + e.y - q.y, -0.95, 0.95)
      this.error.z = clamp(old.z + e.z - q.z, -1.65, 1.65)
    }
    const s = this.ship
    if (s && oldShip && oldShip.id === s.id && dist2(s, oldShip) < 16) {
      this.error.bow = clamp(oldShip.x + e.bow - s.x, -2, 2)
      this.error.stern = clamp(oldShip.z + e.stern - s.z, -2, 2)
      this.error.heading = clamp(angle(oldShip.yaw + e.heading - s.yaw), -0.32, 0.32)
    }
  }
  advance(input: Input, now: number) {
    if (!this.player) return
    if (this.jump) this.impulse()
    const dt = clamp(now - this.updated, 0, 0.08)
    this.updated = now
    this.history.push({ i: input, at: now, jump: this.jump })
    this.jump = false
    while (this.history.length > 1 && this.history[1].at < now - 0.56) this.history.shift()
    if (now - this.received < 0.35) this.integrate(input, dt)
    decay(this.error, dt)
  }
  renderPlayer(out: Pirate) {
    const p = this.player
    if (!p) return
    const e = this.error
    Object.assign(out, p, { x: p.x + e.x, z: p.z + e.z, y: p.y + e.y })
  }
  renderShip(out: Ship) {
    const s = this.ship,
      e = this.error
    if (!s || out.id !== s.id) return false
    Object.assign(out, s, { x: s.x + e.bow, z: s.z + e.stern, yaw: angle(s.yaw + e.heading) })
    return true
  }
}

// When a helmsman walks away, the local hull is ahead of the buffered fleet.
// Blend that difference out over sailing time instead of pulling the whole
// deck backwards on the first frame after the wheel is released.
export class HullTrack extends Track<Ship> {
  private steering = false
  private handoff?: Pose & { start: number; duration: number }
  override add(t: number, ship: Ship, reset = false) {
    if (reset) {
      this.steering = false
      this.handoff = undefined
    }
    super.add(t, ship, reset)
  }
  display(t: number, out: Ship, pilot: Pilot) {
    if (pilot.renderShip(out)) {
      this.steering = true
      this.handoff = undefined
      return
    }
    const x = out.x,
      z = out.z,
      yaw = out.yaw
    this.sample(t, out)
    if (this.steering) {
      this.steering = false
      const gap = Math.hypot(x - out.x, z - out.z)
      if (!out.sunk && gap < 5) {
        this.handoff = {
          x: x - out.x,
          z: z - out.z,
          yaw: angle(yaw - out.yaw),
          start: t,
          duration: clamp((gap * 1.86) / Math.max(2, Math.abs(out.speed)), 0.27, 1.12),
        }
      }
    }
    const h = this.handoff
    if (!h) return
    const u = clamp((t - h.start) / h.duration, 0, 1)
    const k = 1 - u * u * (3 - 2 * u)
    out.x += k * h.x
    out.z += k * h.z
    out.yaw = angle(out.yaw + k * h.yaw)
    if (u >= 1) this.handoff = undefined
  }
}
