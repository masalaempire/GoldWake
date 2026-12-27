import * as T from 'three'
import { isGun, PISTOL, WEAPONS, type WeaponId } from '../catalog.ts'
import { frameInspection, type Handheld, type Insets } from './inspection-framing.ts'
import { gunInspection } from './gun-inspection.ts'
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

const turn = new T.Euler(), face = new T.Quaternion()
const ease = T.MathUtils.smoothstep

// Raise the guard, show the near flat, turn edge-on to catch the light on
// the reverse and roll back into the working grip. The long pauses have a
// little drift, with the leading edge settling just after the wrist.
function knifeInspection(kit: Handheld, t: number, aspect: number, inset: Insets, lift: number) {
  const roll = ease(t, .36, .495) - ease(t, .619, .756)
  const settle = ease(t, .103, .178) - ease(t, .178, .25)
  const cant = ease(t, .33, .523) - ease(t, .625, .795)
  const look = ease(t, .19, .38) - ease(t, .53, .711)
  const rock = Math.sin(2 * Math.PI * (t - .11))
  const drift = Math.sin(5 * Math.PI * (t - .12))
  const pitch = -.115 + .06 * rock + .045 * settle
  const twist = .135 + 2.89 * roll - .085 * settle + .13 * drift
  const angle = .035 + .36 * cant + .048 * look - .092 * settle + .033 * drift
  face.setFromEuler(turn.set(pitch, twist, angle, 'ZXY'))
  frameInspection(kit, face, aspect, inset, lift, 1.018 + .011 * rock,
    (.445 - .116 * cant + .024 * drift) * Math.min(1, 1.5 / aspect), -.15)
}

export function inspectionPose(kit: Handheld, progress: number, aspect: number, inset = defaultInsets) {
  const lift = ease(progress, 0, .17) * (1 - ease(progress, .78, 1))
  if (!lift) return 0
  if (kit.id === 'knife') knifeInspection(kit, progress, aspect, inset, lift)
  else gunInspection(kit, progress, aspect, inset, lift)
  return lift
}
