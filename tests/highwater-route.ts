// A reproducible run using just look, forward, sprint and jump. Read the
// simulated feet after each input; never assign to a pose or checkpoint.
import { TICK, wrap } from '../src/arena/catalog.ts'
import type { ArenaMap } from '../src/arena/map.ts'
import { FINISH, HIGHWATER } from '../src/arena/parkour.ts'
import { JUMP, RUN, type Body, type Input } from '../src/arena/sim.ts'

export function* highwaterRoute(read: () => Readonly<Body>, ms = TICK, early = 0, start = 0, map: ArenaMap = HIGHWATER): Generator<Input> {
  const life = read().life
  let n = 0
  const cmd = (yaw: number, pitch: number, keys = 0): Input => ({
    life, n: ++n, ms, yaw, pitch, f: keys ? 1 : 0, x: 0, keys, slot: 0, seen: 0,
  })
  const decks = map.solids
  for (let j = start + 1; j <= FINISH; j++) {
    const a = decks[j - 1], b = decks[j]
    const body = read()
    const from = body.yaw, angle = wrap(Math.atan2(b.x - body.x, body.z - b.z) - from)
    const turn = Math.ceil((180 + Math.abs(angle) * 115) / ms)
    for (let t = 1; t <= turn; t++) {
      const k = t / turn
      yield cmd(wrap(from + angle * k * k * (3 - 2 * k)), -.32)
    }
    const { x, z } = read()
    const dx = b.x - x, dz = b.z - z, length = Math.hypot(dx, dz)
    const yaw = Math.atan2(dx, -dz)
    // Leave enough runway to accelerate. Aim for the centre of broad decks,
    // and jump close to the lip when ascending or crossing a long gap.
    const lip = Math.min((a.w / 2 + Math.sign(dx) * (a.x - x)) / Math.abs(dx / length),
      (a.d / 2 + Math.sign(dz) * (a.z - z)) / Math.abs(dz / length))
    const flight = (7.2 + Math.sqrt(7.2 ** 2 - 42 * (b.h - a.h))) / 21
    const runUp = Math.max(.45, Math.min(lip - .10, length - flight * 8.05 - .23)) - early
    for (let t = 0; Math.hypot(read().x - x, read().z - z) < runUp; t += ms) {
      if (t > 1000 || !read().grounded) throw Error('Lost footing before jump ' + j)
      yield cmd(yaw, -.32, RUN)
    }
    yield cmd(yaw, -.32, RUN | JUMP)
    if (read().grounded) throw Error('Failed to jump ' + j)
    for (let t = ms; !read().grounded; t += ms) {
      if (t > 1000) throw Error('Missed jump ' + j)
      yield cmd(yaw, -.32 - .26 * Math.sin(Math.PI * t / (flight * 1000)), RUN)
    }
    if (read().y !== b.h) throw Error('Landed at wrong height on jump ' + j)
    for (let t = 0; (dx * (b.x - read().x) + dz * (b.z - read().z)) / length > .22; t += ms) {
      if (t > 600) throw Error('Failed to brake after jump ' + j)
      yield cmd(yaw, -.32, RUN)
    }
    for (let t = 0; t < 90; t += ms) yield cmd(yaw, -.32)
  }
}
