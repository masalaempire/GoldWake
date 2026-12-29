import * as T from 'three'
import { Batch, cached, shadow } from './batch.ts'
import { TEAM, isGun, type Side, type WeaponId } from '../catalog.ts'
import { BREAKWATER, ground } from '../map.ts'
import { eyeHeight, type Pose } from '../sim.ts'
import { cutCenter, cutEnd, cutStart, KnifeSwing } from './knife-motion.ts'
import { remoteModel } from './arms.ts'

// Keep the raider's knotted scarf and hoop earring in a single translucent
// silhouette. It tests against scenery but never writes into the depth buffer.
function ghostHead() {
  const b = new Batch(), scarf = 0x147f9a, gold = 0xffda83
  b.rock([0, -.01, 0], [.242, .24, .235], 0x83f9eb, [0, 0, 0], 1)
  b.tube([0, .062, 0], [0, .177, 0], .253, scarf, 14, .206)
  b.tube([0, .175, 0], [0, .238, 0], .206, 0x2acabf, 14, .092)
  const trim = new T.CylinderGeometry(.248, .255, .019, 14, 1, true).toNonIndexed()
  b.primitive(trim, [0, .074, 0], [1, 1, 1], gold)
  b.rock([.17, .113, .155], [.075, .066, .064], scarf)
  b.gem([.242, .041, .215], [.054, .164, .042], 0x39edda, [-.51, 0, .71])
  b.gem([.191, .003, .218], [.05, .137, .035], scarf, [-.52, 0, .21])
  b.hoop([-.228, -.08, 0], .05, .012, gold)
  // One-sided eyes let runners see which way the spectator is looking.
  const eye = new T.CircleGeometry(1, 12).toNonIndexed()
  for (const s of [-1, 1]) {
    const yaw = Math.PI - s * .36
    b.primitive(eye, [s * .09, -.015, -.218], [.054, .069, 1], 0x032643, [0, yaw, 0])
    b.primitive(eye, [s * .09, -.012, -.218], [.018, .035, 1], 0xf3fffd, [0, yaw, 0])
  }
  return b.mesh(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .57, depthWrite: false }), false)
}

// The neck, head and crouch offset match the shared hit volumes. A compact
// headscarf keeps the visible silhouette close to the headshot boundary.
export class Raider {
  root = new T.Group()
  private body = new T.Group()
  private ghost?: T.Object3D
  private torso = new T.Group()
  private arms = new T.Group()
  private weaponArm = new T.Group()
  private offhand = new T.Group()
  private legs: T.Object3D[] = []
  private grip = new T.Group()
  private shade = cached('fps-shade', () => shadow(1.4, 1.3, .58))
  private gun?: WeaponId
  private finish?: string
  get skin() { return this.finish }
  private walk = 0
  private last?: Pose
  private footstep = 0
  side: Side
  born = 0
  fired = -Infinity
  swing = new KnifeSwing()
  softShot = false
  private map = BREAKWATER
  constructor(id: number, side: Side, map = BREAKWATER) {
    this.map = map
    this.side = side
    const color = TEAM[side].paint, trim = 0xffc259, ink = 0x202737, leather = 0x4d2f29, shirt = 0xffefc6
    const skin = [0xb36d44, 0xe2a371, 0x8f543f, 0xd48c54][id % 4]
    const key = 'fps' + side + '-' + id % 4
    this.root.add(this.body)
    this.body.add(this.torso, this.shade)
    this.torso.add(cached(key, () => {
      const b = new Batch()
      b.tube([0, .711, 0], [0, 1.359, 0], .248, color, 10, .312)
      b.tube([0, 1.334, 0], [0, 1.445, 0], .319, shirt, 10, .163)
      b.tube([0, .79, 0], [0, .936, 0], .274, leather, 10, .282)
      b.box([0, .862, -.273], [.156, .116, .04], trim)
      b.box([0, .862, -.295], [.101, .077, .014], ink)
      b.tube([-.219, .914, -.161], [.213, 1.37, -.246], .059, leather, 6)
      for (let i = 0; i < 3; i++)
        b.box([-.068 + i * .058, 1.078 + i * .06, -.254], [.046, .104, .054], trim, [0, 0, -.73])
      b.rock([0, 1.616, 0], [.226, .234, .219], skin, [0, 0, 0], 1)
      b.rock([0, 1.58, .098], [.223, .177, .151], ink, [0, 0, 0], 1)
      b.tube([0, 1.683, 0], [0, 1.782, 0], .231, color, 10, .195)
      b.tube([0, 1.78, 0], [0, 1.855, 0], .198, color, 10, .086)
      b.tube([0, 1.68, 0], [0, 1.711, 0], .236, trim, 10)
      b.gem([.119, 1.635, .191], [.052, .168, .066], color, [-.52, 0, .55])
      for (const s of [-1, 1]) {
        b.rock([s * .083, 1.622, -.198], [.027, .034, .021], ink)
        b.box([s * .083, 1.664, -.198], [.091, .021, .029], ink, [0, -s * .27, s * .19])
        b.hoop([s * .218, 1.557, 0], .037, .009, trim, [0, 0, 0], 9)
      }
      b.tube([0, 1.416, 0], [0, 1.565, -.018], .143, ink, 8, .211)
      b.gem([0, 1.202, .288], [.095, .157, .021], shirt)
      b.gem([0, 1.202, .313], [.044, .082, .011], trim)
      return b.mesh(undefined, false)
    }))
    this.torso.add(this.arms)
    this.arms.add(this.weaponArm, this.offhand)
    this.arms.position.y = 1.294
    for (const s of [-1, 1]) {
      const leg = cached('fps-boot', () => {
        const b = new Batch()
        b.tube([0, 0, 0], [0, -.465, 0], .134, ink, 8, .104)
        b.tube([0, -.373, 0], [0, -.735, 0], .119, leather, 8, .092)
        b.tube([0, -.37, 0], [0, -.424, 0], .123, trim)
        b.box([0, -.718, -.048], [.191, .154, .302], leather)
        b.box([0, -.785, -.051], [.199, .038, .304], ink)
        return b.mesh(undefined, false)
      })
      leg.position.x = .134 * s
      this.body.add(leg)
      this.legs.push(leg)
      const arm = cached(key + 'arm' + s, () => {
        const b = new Batch()
        b.tube([s * .249, .016, -.02], [s * .315, -.14, -.252], .107, color, 8, .095)
        b.tube([s * .317, -.138, -.231], [s * .315, -.157, -.28], .103, shirt)
        const x = s > 0 ? .112 : .06, z = s > 0 ? -.454 : -.603
        b.tube([s * .315, -.149, -.264], [x, .003, z], .081, skin, 8, .069)
        b.rock([x, .028, z], [.086, .097, .087], leather, [0, 0, 0], 1)
        return b.mesh(undefined, false)
      })
      if (s < 0) {
        // Pivot at the shoulder so the free hand can clear the cut.
        this.offhand.position.set(-.249, .016, -.02)
        arm.position.copy(this.offhand.position).negate()
        this.offhand.add(arm)
      } else this.weaponArm.add(arm)
    }
    this.grip.position.set(.108, .129, -.482)
    this.grip.scale.setScalar(.77)
    this.weaponArm.add(this.grip)
  }
  // Puddles and sun shadows only draw scenery. Never reveal a hidden
  // fighter through an indirect view, even after a weapon change.
  set contactShadow(on: boolean) { this.shade.visible = on }
  update(p: Pose, now: number) {
    this.root.visible = p.alive
    if (!p.alive || p.gun !== 'knife' || (this.last && this.last.life !== p.life)) this.swing.reset()
    if (!p.alive) { this.last = undefined; return false }
    this.root.position.set(p.x, p.y, p.z)
    this.root.rotation.y = -p.yaw
    this.body.visible = !p.ghost
    if (p.ghost) {
      if (!this.ghost) this.root.add(this.ghost = cached('fps-ghost', ghostHead))
      this.ghost.visible = true
      this.ghost.position.y = eyeHeight(p) + .04 * Math.sin(now * .0028 + p.id)
      this.ghost.rotation.x = p.pitch
      this.last = undefined
      this.footstep = 0
      return false
    }
    if (this.ghost) this.ghost.visible = false
    if (this.gun !== p.gun || this.finish !== p.skin) {
      this.gun = p.gun
      this.finish = p.skin
      this.grip.clear()
      this.grip.add(remoteModel(p.gun, p.skin))
    }
    const floor = ground(p.x, p.z, p.y, .32, this.map), air = p.y - floor > .05
    const step = this.last && this.last.life === p.life ? Math.min(.28, Math.hypot(p.x - this.last.x, p.z - this.last.z)) : 0
    this.last = p
    this.walk += step * 2.22
    this.footstep += air ? 0 : step
    this.shade.position.y = floor - p.y + .016
    this.shade.scale.setScalar(1 / (1 + (p.y - floor) * .45))
    this.torso.position.y = -.54 * p.duck
    const recoil = Math.max(0, 1 - (now - this.fired) / 160) * (this.softShot ? .04 : 1)
    this.arms.rotation.set(p.pitch * .82, 0, 0)
    this.grip.rotation.set(p.pitch * .18, 0, 0)
    if (p.gun === 'knife') {
      const t = this.swing.progress(now)
      const direction = this.swing.backhand ? -1 : 1
      const active = T.MathUtils.smoothstep(t, 0, cutStart) * (1 - T.MathUtils.smoothstep(t, cutEnd, .94))
      const cut = T.MathUtils.smoothstep(t, cutStart, 2 * cutCenter - cutStart)
      const side = direction * (2 * cut - 1)
      // Sweep both the shoulder and point across the aim line. Offset
      // the pivot to account for the grip resting right of centre.
      this.offhand.rotation.set(-.74 * active, .48 * active, 0)
      this.weaponArm.rotation.set((.14 - .39 * cut) * active, (.23 + .8 * side) * active, 0)
      this.grip.rotation.z = T.MathUtils.lerp(.47, .69 * side, active)
      this.grip.rotation.x -= .57 + 1.72 * cut * (1 - cut)
      // Keep the centre of the handle in the palm as the wrist rotates.
      this.grip.position.set(0, .09 * this.grip.scale.x, 0).applyQuaternion(this.grip.quaternion)
      this.grip.position.x += .112
      this.grip.position.y += .028
      this.grip.position.z -= .454
    } else {
      this.offhand.rotation.set(0, 0, 0)
      this.weaponArm.rotation.set(0, 0, 0)
      this.grip.position.set(.108, .129, -.482)
      this.arms.rotation.x += recoil * (isGun(p.gun) ? .19 : -.55)
    }
    const angle = air ? .52 : Math.sin(this.walk) * Math.min(1, step * 25) * .59
    for (const [j, leg] of this.legs.entries()) {
      leg.position.y = .8 - p.duck * .45
      leg.scale.y = 1 - p.duck * .5625
      leg.rotation.x = (j ? 1 : -1) * angle
    }
    if (this.footstep > 1.48) { this.footstep = 0; return true }
    return false
  }
}
