import {
  BOMB, KNIFE, PISTOL, PRIMARY, SMOKE, WEAPONS, canScope, clip, wrap,
  type Phase, type Side, type Slot, type WeaponId,
} from './catalog.ts'
import { BREAKWATER, FOOT_RADIUS as R, direction, ground, overlaps, type ArenaMap, type Vec } from './map.ts'
import { clearSpray, hasSpray, recoil, settle, type Spray } from './recoil.ts'
import type { Rules } from './rules.ts'

export const AIM = 1, RUN = 2, DUCK = 4, JUMP = 8, FIRE = 16, RELOAD = 32, USE = 64, DROP = 128
const WALK_SPEED = 5.55, SPRINT_SPEED = 7.35
// Keep the original primary and knife speeds. Throwables are as light as the knife.
export function carrySpeed(gun: WeaponId) {
  const slot = WEAPONS[gun].slot
  return slot === PRIMARY ? 1 : slot === PISTOL ? 1.055 : 1.095
}
export type Input = {
  n: number; life: number; ms: number; x: number; f: number
  yaw: number; pitch: number; keys: number; slot: number; seen: number
}
export type Pose = Vec & {
  id: number; life: number; side: Side; alive: boolean
  ghost?: true
  yaw: number; pitch: number; duck: number; aim: boolean; gun: WeaponId; skin?: string
  // Remote views only. The local player and host use the simulated body.
  moveSpread?: number
}
export type Load = { id: WeaponId; mag: number; reserve: number }
export type Belt = Partial<Record<Slot, Load>>
export type Body = Pose & {
  hp: number; armor: number; helmet: boolean
  vx: number; vy: number; vz: number; grounded: boolean
  belt: Belt; reload: number; wait: number; draw: number; keys: number
  spray: Spray; stowedAda: Spray | null; burst: number
}
export const load = (id: WeaponId): Load => ({ id, mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve })
export const starter = (): Belt => ({ [PISTOL]: load('flint'), [KNIFE]: load('knife') })
export const current = (p: Body) => p.belt[WEAPONS[p.gun].slot]!
export const eyeHeight = (p: Pose) => 1.62 - .54 * p.duck
export const eyes = (p: Pose): Vec => ({ x: p.x, y: p.y + eyeHeight(p), z: p.z })
export const live = (phase: Phase) => phase === 'warmup' || phase === 'live'
export function fresh(id: number, life: number, side: Side, index: number, map = BREAKWATER): Body {
  return {
    id, life, side, ...map.spawn(side, index), aim: false, duck: 0, alive: true,
    hp: 100, armor: 0, helmet: false, vx: 0, vy: 0, vz: 0, grounded: true,
    gun: 'flint', belt: starter(), reload: 0, wait: 0, draw: 0, keys: 0, spray: clearSpray(life),
    stowedAda: null, burst: 0,
  }
}
export function copyBody(p: Body): Body {
  const belt: Belt = {}
  for (const slot of [PRIMARY, PISTOL, KNIFE, BOMB, SMOKE] as const) {
    const l = p.belt[slot]
    if (l) belt[slot] = { ...l }
  }
  return { ...p, belt, spray: { ...p.spray }, stowedAda: p.stowedAda && { ...p.stowedAda } }
}
export function valid(i: Input) {
  return !!i && Number.isSafeInteger(i.n) && i.n > 0 && Number.isSafeInteger(i.life) &&
    Number.isFinite(i.ms) && i.ms >= 0 && i.ms <= 64 &&
    Number.isFinite(i.x) && Math.abs(i.x) <= 1 && Number.isFinite(i.f) && Math.abs(i.f) <= 1 &&
    Number.isFinite(i.yaw) && Math.abs(i.yaw) <= 6.29 && Number.isFinite(i.pitch) && Math.abs(i.pitch) <= 1.56 &&
    Number.isInteger(i.keys) && i.keys >= 0 && i.keys < 256 &&
    Number.isInteger(i.slot) && i.slot >= 0 && i.slot <= SMOKE && Number.isFinite(i.seen)
}

// Resolve each axis against the circular footprint, allowing sliding around
// corners and one stair tread at a time. The ceiling is open everywhere.
function slide(p: Body, axis: 'x' | 'z', delta: number, high: number, map: ArenaMap) {
  if (!delta) return
  const other = axis === 'x' ? 'z' : 'x'
  p[axis] += delta
  for (const b of map.solids) {
    if (b.h <= high || !overlaps(p.x, p.z, b, R)) continue
    const gap = Math.max(0, Math.abs(p[other] - b[other]) - (other === 'z' ? b.d : b.w) * .5)
    const limit = Math.sqrt(Math.max(0, R * R - gap * gap)) + (axis === 'x' ? b.w : b.d) * .5
    p[axis] = b[axis] - Math.sign(delta) * limit
    if (axis === 'x') p.vx = 0
    else p.vz = 0
  }
}
// The camera flies along the view ray. Rise and descend remain vertical
// regardless of pitch. Only the outer course bounds constrain spectators.
function flyCamera(p: Body, i: Input, ms: number, map: ArenaMap) {
  p.yaw = wrap(i.yaw)
  p.pitch = clip(i.pitch, -1.54, 1.54)
  const look = direction(p.yaw, p.pitch)
  const x = look.x * i.f + Math.cos(p.yaw) * i.x
  const y = look.y * i.f + (i.keys & JUMP ? 1 : 0) - (i.keys & DUCK ? 1 : 0)
  const z = look.z * i.f + Math.sin(p.yaw) * i.x
  const speed = (i.keys & RUN ? 18 : 9) / Math.max(1, Math.hypot(x, y, z))
  p.vx = x * speed
  p.vy = y * speed
  p.vz = z * speed
  const side = map.width / 2 + 8, end = map.length / 2 + 8
  p.x = clip(p.x + p.vx * ms * .001, -side, side)
  p.y = clip(p.y + p.vy * ms * .001, -1, 48)
  p.z = clip(p.z + p.vz * ms * .001, -end, end)
}
export function move(p: Body, i: Input, ms: number, map = BREAKWATER, multiplier = 1) {
  if (p.ghost) return flyCamera(p, i, ms, map)
  const duck = !!(i.keys & DUCK)
  const speed = (duck ? 2.75 : p.aim ? 3.32 : (i.keys & RUN) ? SPRINT_SPEED : WALK_SPEED) * carrySpeed(p.gun)
  const scale = speed * multiplier / Math.max(1, Math.hypot(i.f, i.x))
  // Gun kick changes the sight line without steering a running player.
  const s = Math.sin(i.yaw), c = Math.cos(i.yaw)
  const dx = (i.f * s + i.x * c) * scale, dz = (-i.f * c + i.x * s) * scale
  if ((i.keys & JUMP) && !(p.keys & JUMP) && p.grounded) {
    p.vy = 7.2
    p.grounded = false
  }
  for (let left = ms; left > 0; left -= 8) {
    const dt = Math.min(left, 8) * .001
    p.duck = clip(p.duck + (duck ? 1 : -1) * dt * 9, 0, 1)
    const accel = Math.min(1, (p.grounded ? 34 : 7.5) * dt)
    p.vx += (dx - p.vx) * accel
    p.vz += (dz - p.vz) * accel
    const high = p.y + (p.grounded ? .235 : 1e-6)
    slide(p, 'x', p.vx * dt, high, map)
    slide(p, 'z', p.vz * dt, high, map)
    const floor = ground(p.x, p.z, high, R, map)
    if (p.grounded && p.y - floor <= .235) {
      p.y = floor
      continue
    }
    p.grounded = false
    p.y += (p.vy - 10.5 * dt) * dt
    p.vy -= 21 * dt
    if (p.y <= floor) {
      p.y = floor
      p.vy = 0
      p.grounded = true
    }
  }
}

// Extra radius at one metre. A jump stays inaccurate through its apex.
// Normalize room speed so ordinary walking never counts as sprinting.
export function movementSpread(p: Pose | Body, multiplier = 1) {
  if (!WEAPONS[p.gun].spread) return 0
  if (!('grounded' in p)) return p.moveSpread ?? 0
  if (!p.grounded) return .08
  const speed = Math.hypot(p.vx, p.vz) / (multiplier * carrySpeed(p.gun))
  // Ramp up with actual sprint speed. Releasing Shift or tapping scope
  // while still above walking speed cannot instantly steady the weapon.
  // The saved keys retain the scope input even if this shot began a reload.
  const sprinting = (p.keys & RUN) && !(p.keys & (DUCK | AIM))
  const fraction = sprinting ? speed / SPRINT_SPEED : (speed - WALK_SPEED) / (SPRINT_SPEED - WALK_SPEED)
  // Ignore the tiny residual velocity as movement settles.
  return fraction < .01 ? 0 : .04 * Math.min(fraction, 1)
}

export function equip(p: Body, id: WeaponId, instant = false) {
  if (p.gun === id && !instant) return
  if (p.gun !== id) {
    // Swapping to a pistol and back must not grant another steady pair.
    if (p.gun === 'ada' && p.spray.count) p.stowedAda = p.spray
    if (id === 'ada' && p.stowedAda) {
      p.spray = p.stowedAda
      p.stowedAda = null
    } else p.spray = clearSpray(p.spray.seed)
  }
  p.burst = 0
  p.gun = id
  p.aim = false
  p.reload = 0
  p.draw = instant ? 0 : WEAPONS[id].slot === PRIMARY ? 265 : 155
}
function reload(p: Body) {
  const l = current(p), g = WEAPONS[p.gun]
  if (l.reserve > 0 && l.mag < g.mag && !p.reload && !p.draw) {
    p.reload = g.reload
    p.burst = 0
    p.aim = false
  }
}

// Integrate exactly the same bounded slices for the server and the local
// player. A command contains intent plus the view angles at the trigger edge.
// It never supplies a position, ammo amount, muzzle origin or hit claim.
export type Shot = { gun: WeaponId; aim: boolean; soft?: boolean }
export function drive(p: Body, i: Input, phase: Phase, map = BREAKWATER, rules?: Rules): Shot | undefined {
  if (!p.alive || p.life !== i.life || phase === 'end' || phase === 'result') return
  if (p.ghost) {
    p.keys = i.keys & (RUN | JUMP | DUCK)
    move(p, i, i.ms, map)
    return
  }
  const edge = i.keys & ~p.keys
  // Preserve the fraction of a held fire cycle that fell between input
  // samples. An idle weapon, draw or reload cannot bank this time.
  const overrun = p.wait > 0 && !p.draw && !p.reload ? Math.max(0, i.ms - p.wait) : 0
  p.draw = Math.max(0, p.draw - i.ms)
  p.wait = p.wait - i.ms > 1e-7 ? p.wait - i.ms : 0
  if (p.reload > 0) {
    p.reload = Math.max(0, p.reload - i.ms)
    if (!p.reload) {
      const l = current(p), count = Math.min(WEAPONS[p.gun].mag - l.mag, l.reserve)
      l.mag += count
      l.reserve -= count
    }
  }
  if (i.slot) {
    const next = p.belt[i.slot as Slot]
    if (next) equip(p, next.id)
  }
  const gun = p.gun, g = WEAPONS[gun]
  settle(p.spray, i.ms, gun)
  if (p.stowedAda) {
    settle(p.stowedAda, i.ms, 'ada')
    if (!p.stowedAda.count) p.stowedAda = null
  }
  // Keep the pose at the firing angle for hit tests, remote views and replays.
  p.yaw = wrap(i.yaw + p.spray.side)
  p.pitch = clip(i.pitch + p.spray.rise, -1.54, 1.54)
  p.aim = !!(i.keys & AIM) && canScope(gun) && !p.draw && !p.reload
  if (live(phase)) move(p, i, i.ms, map, rules?.speed)
  p.keys = canScope(gun) ? i.keys : i.keys & ~AIM
  if (!live(phase)) return
  if (edge & RELOAD) reload(p)
  const l = current(p)
  if (l.mag === 0) reload(p)
  if (p.wait > 0 || p.draw || p.reload || !l.mag) return
  const continuing = p.burst > 0
  if (!continuing && !((g.auto ? i.keys : edge) & FIRE)) return
  const shot: Shot = { gun, aim: p.aim }
  if (hasSpray(gun)) recoil(p.spray, gun, p.duck, p.aim)
  if (gun === 'ada') {
    if (p.spray.count <= 2) shot.soft = true
    else {
      // Apply the abrupt jump to the third bullet itself, not just the fourth.
      p.yaw = wrap(i.yaw + p.spray.side)
      p.pitch = clip(i.pitch + p.spray.rise, -1.54, 1.54)
    }
  }
  // Commit a short burst on the trigger edge. Carry sub-tick overrun only
  // while cycling so a fresh tap never gains a rate-of-fire advantage.
  if (g.burst) p.burst = (p.burst || g.burst.rounds) - 1
  const cycle = g.burst && !p.burst ? g.burst.cooldown : g.cycle
  p.wait = cycle - (continuing || (g.auto && !(edge & FIRE)) ? overrun : 0)
  if (g.slot >= BOMB) {
    delete p.belt[g.slot]
    equip(p, (p.belt[PRIMARY] ?? p.belt[PISTOL])!.id)
  } else if (gun !== 'knife' && !rules?.infinite) {
    l.mag--
    if (l.mag === 0) reload(p)
  }
  return shot
}
