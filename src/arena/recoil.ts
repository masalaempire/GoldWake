import { WEAPONS, canScope, clip, isGun, type WeaponId } from './catalog.ts'

// Angles in radians. Seed and sweep belong to one life, never to an input
// sequence number. Replaying the same accepted shots produces the same drift.
export type Spray = {
  seed: number; count: number; age: number; rise: number; side: number; sweep: number
}
export function clearSpray(seed: number): Spray {
  return { seed, count: 0, age: 0, rise: 0, side: 0, sweep: 0 }
}
export const ADA_RESET = 1000
export const hasSpray = (gun: WeaponId) => isGun(gun) && (WEAPONS[gun].auto || !!WEAPONS[gun].burst)
const stance = (duck: number) => 1 - clip(duck, 0, 1) * .27
export function kick(gun: WeaponId, aim: boolean, crouch: number) {
  return WEAPONS[gun].kick * (aim && canScope(gun) ? .66 : 1) * stance(crouch)
}

function roll(s: Spray) {
  s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0
  return s.seed / 4294967296
}

// Patterned recoil is deterministic for prediction and server reconciliation.
export function recoil(s: Spray, gun: WeaponId, duck: number, aim: boolean) {
  const strength = kick(gun, aim, duck)
  s.age = 0
  s.count++
  if (gun === 'ada') {
    if (s.count <= 2) {
      s.rise += strength * .01
      return
    }
    // Shot three breaks up and sideways immediately. Continue in short
    // alternating sweeps, bounded even in unlimited-ammo lobbies.
    if (s.count === 3) s.sweep = roll(s) < .5 ? -1 : 1
    else if (s.count % 3 === 0 || Math.abs(s.side) >= .1) s.sweep = -Math.sign(s.side || s.sweep)
    s.rise += strength * (1 - s.rise / .38)
    s.side = clip(s.side + s.sweep * strength * (.45 + roll(s) * .42), -.14, .14)
    return
  }
  const ramp = Math.min(1, s.count / 6)
  const step = strength * (.46 + .54 * ramp)
  if (gun === 'riptide') {
    // At the 11 m practice wall the upper corners of this pattern are
    // 44 cm from center, just inside the 47 cm ring. No target tracking.
    const top = .035 * stance(duck), width = .020 * stance(duck)
    if (s.rise < top) {
      s.rise = Math.min(top, s.rise + step)
      return
    }
    s.rise = top
    // Pick a new point on the opposite side at each turn. Travel toward
    // it a little per round, keeping the sight level for the rest of the burst.
    if (!s.sweep || Math.abs(s.side - s.sweep) < 1e-6) {
      const sign = s.sweep ? -Math.sign(s.sweep) : roll(s) < .5 ? -1 : 1
      s.sweep = sign * width * (.58 + .42 * roll(s))
    }
    s.sweep = clip(s.sweep, -width, width)
    const travel = strength * (.33 + .34 * roll(s))
    s.side += clip(s.sweep - s.side, -travel, travel)
    return
  }

  s.rise += step * (1 - s.rise / .24)
  if (s.count < 3) return

  // Change direction in short, readable runs instead of jittering every frame.
  if (Math.abs(s.sweep) <= 1 || Math.abs(s.side) > .042) {
    const sign = Math.abs(s.side) > .042 ? -Math.sign(s.side) :
      s.sweep ? -Math.sign(s.sweep) : roll(s) < .5 ? -1 : 1
    s.sweep = sign * (2 + Math.floor(roll(s) * 4))
  } else s.sweep -= Math.sign(s.sweep)
  s.side += Math.sign(s.sweep) * strength * ramp * (.33 + .42 * roll(s))
}

// A short pause lets the weapon settle. Use only time credited by drive,
// even when a direct LAN guest resends several commands together.
export function settle(s: Spray, ms: number, gun: WeaponId) {
  if (!s.count) return
  s.age += ms
  if (gun === 'ada') {
    if (s.age >= ADA_RESET - 1e-7) Object.assign(s, clearSpray(s.seed))
    return
  }
  if (s.age <= 135) return
  if (s.age >= 500) {
    Object.assign(s, clearSpray(s.seed))
    return
  }
  const factor = Math.exp(-Math.min(ms, s.age - 135) / 82)
  s.rise *= factor
  s.side *= factor
}
