import * as T from 'three'
import { isGun, PISTOL, WEAPONS, type WeaponId } from '../catalog.ts'
import { frameInspection, type Handheld, type Insets } from './inspection-framing.ts'
import { gunInspection } from './gun-inspection.ts'
import { knifePalmY, orientKnife } from './hands.ts'
import { AIM, FIRE, RELOAD, USE, DROP, type Body } from '../sim.ts'

// This clock belongs to the local controller. Neither pressing Inspect nor
// cancelling it sends an input packet or changes any gameplay timers.
export const inspectionDuration = (id: WeaponId) =>
  id === 'knife' ? 5100 : WEAPONS[id].slot === PISTOL ? 3600 : 4700
const interrupted = (p: Body) => !p.alive || p.aim || p.draw || p.reload || p.burst || p.wait ||
  (p.keys & (AIM | FIRE | RELOAD | USE | DROP))

export class Inspection {
  private weapon?: WeaponId
  private start = 0
  private life = 0
  get active() { return !!this.weapon }

  begin(body: Body, now: number) {
    if (this.weapon || interrupted(body) || (!isGun(body.gun) && body.gun !== 'knife')) return
    this.weapon = body.gun
    this.life = body.life
    this.start = now
  }
  cancel() { this.weapon = undefined }
  progress(body: Body, now: number) {
    if (!this.weapon) return 0
    const elapsed = now - this.start, duration = inspectionDuration(this.weapon)
    if (this.life !== body.life || this.weapon !== body.gun || interrupted(body) || elapsed >= duration) {
      this.cancel()
      return 0
    }
    return Math.max(0, elapsed / duration)
  }
}

const defaultInsets = { top: .18, bottom: .125, side: .065 }
export function inspectInsets() {
  const top = document.getElementById('matchTools')!.getBoundingClientRect().bottom
  const touch = document.body.classList.contains('touch')
  const portrait = touch && innerWidth < innerHeight
  const bottom = document.querySelector(portrait ? '#pad .jump' : '#right')!.getBoundingClientRect().top
  return {
    top: T.MathUtils.clamp((top + 12) / innerHeight, .14, .4),
    bottom: T.MathUtils.clamp((innerHeight - bottom + 8) / innerHeight, .11, portrait ? .33 : .27),
    side: touch && !portrait ? Math.min(.19, 143 / innerWidth) : defaultInsets.side,
  }
}

const face = new T.Quaternion()
const { smoothstep: ease, lerp } = T.MathUtils

// Keep the elbow tucked under the fist. Rock from one diagonal to the
// other to show both flats without pushing the arm out at full extension.
function knifeInspection(kit: Handheld, t: number, aspect: number, inset: Insets, lift: number) {
  const reach = ease(t, .314, .506) - ease(t, .568, .752)
  const roll = ease(t, .352, .521) - ease(t, .589, .743)
  const settle = ease(t, .11, .176) - ease(t, .176, .27)
  const narrow = 1 - ease(aspect, .48, 1.16)
  const rock = Math.sin(2 * Math.PI * (t - .11))
  const drift = Math.sin(5 * Math.PI * (t - .12))
  const tuck = 4 * roll * (1 - roll)
  const yaw = lerp(-.24 - .44 * narrow, .69 + .08 * narrow, reach)
  const rise = lerp(1.08 - .07 * narrow, .94, reach)
  const turn = lerp(1.1 - .59 * narrow, -.65 + .27 * narrow, roll)
  orientKnife(face,
    yaw + .036 * drift,
    rise + .038 * settle + .03 * rock + .15 * tuck,
    turn + .051 * drift,
    .54 + .047 * rock - .058 * settle - .21 * tuck - .06 * narrow)
  frameInspection(kit, face, aspect, inset, lift, 1.012 + .006 * rock,
    (.37 - .3 * reach + .022 * drift) * Math.min(1, 1.55 / aspect), -.88, knifePalmY)
}

export function inspectionPose(kit: Handheld, progress: number, aspect: number, inset = defaultInsets) {
  const lift = ease(progress, 0, .17) * (1 - ease(progress, .78, 1))
  if (!lift) return 0
  if (kit.id === 'knife') knifeInspection(kit, progress, aspect, inset, lift)
  else gunInspection(kit, progress, aspect, inset, lift)
  return lift
}
