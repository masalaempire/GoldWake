import * as T from 'three'
import { Batch, cached, unlit } from '../../client/art/batch.ts'
import { WEAPONS, canScope, clip, isGun, lerp, type ArenaMode, type Item, type MapId } from '../catalog.ts'
import { arenaMap, blocked, BREAKWATER, distance, ground, type ArenaMap, type Vec } from '../map.ts'
import { eyes, type Body, type Pose, type Shot } from '../sim.ts'
import { CLOUD_RADIUS, cloudBetween } from '../utility.ts'
import type { Effect, Hazard, Snapshot } from '../protocol.ts'
import { barrel, firstPerson, illustrations, lightArms, model, sight } from './arms.ts'
import type { ArenaSound } from './audio.ts'
import type { Controls } from './controls.ts'
import { Raider } from './raider.ts'
import { inspectInsets, inspectionPose } from './inspection.ts'
import { skinById } from '../skins.ts'
import type { ReplayFrame } from './replay.ts'
import { foundryYard, yard } from './world.ts'

type Particle = { obj: T.Object3D; from: number; duration: number; scale: number; move?: Vec }
export type VisibleMate = { id: number; left: number; top: number }
const v3 = (p: Vec) => new T.Vector3(p.x, p.y, p.z)
const decay = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

function puff() {
  return cached('fps-cloud', () => {
    const b = new Batch()
    b.rock([0, 0, 0], [CLOUD_RADIUS, CLOUD_RADIUS, CLOUD_RADIUS], 0xa0adb1, [0, 0, 0], 2)
    for (let j = 0; j < 18; j++) {
      const a = j * 2.4, h = (j % 3 - 1) * 1.3
      b.rock([Math.cos(a) * 2.1, h, Math.sin(a) * 2.1], [1.84, 1.73, 1.84],
        [0x9fabad, 0xb2bcba, 0xbac8c7][j % 3], [0, a, 0], 1)
    }
    return b.mesh(undefined, false)
  })
}
function spark(color: number) {
  return cached('spark' + color, () => new Batch().gem([0, 0, 0], [1, 1, 1], color).mesh(unlit, false))
}
function muzzle() {
  return cached('fps-flash', () => {
    const b = new Batch()
    for (let j = 0; j < 7; j++) {
      const a = j / 7 * 2 * Math.PI
      b.gem([0, 0, -.05], [.021, .175, .042], 0xffb329, [-.61, 0, a])
    }
    b.gem([0, 0, -.126], [.084, .084, .26], 0xffed99)
    return b.mesh(unlit, false)
  })
}
export class View {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(70, 1, .038, 245)
  armScene = new T.Scene()
  private armCamera = new T.PerspectiveCamera(54, 1, .03, 5)
  private fighters = new Map<number, Raider>()
  private objects = new Map<number, { obj: T.Object3D; kind: Hazard['kind'] }>()
  private kits = new Map<string, ReturnType<typeof firstPerson>>()
  private arm?: ReturnType<typeof firstPerson>
  private kit?: string
  private safeArea?: ReturnType<typeof inspectInsets>
  private flash = muzzle()
  private flashAt = -1000
  private zoom = 1
  private kick = 0
  private stride = 0
  private foot = 0
  private old?: Vec
  private particles: Particle[] = []
  private targets: T.Group
  private maps = new Map<ArenaMap, { scene: T.Scene; targets: T.Group }>()
  private map = BREAKWATER
  private charge = new Batch().box([0, .04, 0], [.45, .18, .3], 0x35474f)
    .box([0, .15, 0], [.24, .04, .17], 0xdda840)
    .box([.13, .16, 0], [.055, .05, .07], 0xf94633).mesh()
  private beepAt = 0
  private sound: ArenaSound
  private watching = 0
  private lastCamera?: number
  private replaying = false
  pictures: Record<Item, string>
  mates: VisibleMate[] = []
  spectator?: Pose
  scoped = false
  inSmoke = false
  quality = Number(localStorage.getItem('gw:fps:quality')) || .85
  fov = Number(localStorage.getItem('gw:fps:fov')) || 71
  constructor(canvas: HTMLCanvasElement, sound: ArenaSound) {
    this.sound = sound
    const renderer = this.renderer = new T.WebGLRenderer({
      canvas, alpha: true, antialias: true, powerPreference: 'high-performance',
    })
    renderer.autoClear = false
    this.pictures = illustrations(renderer)
    this.targets = yard(this.scene)
    this.maps.set(BREAKWATER, { scene: this.scene, targets: this.targets })
    this.targets.visible = false
    lightArms(this.armScene)
    this.armScene.add(this.flash)
    renderer.shadowMap.type = T.PCFShadowMap
    // Only the stationary architecture casts into this shadow map. Render
    // it once. Moving silhouettes get inexpensive ground-contact shadows.
    renderer.shadowMap.autoUpdate = false
    window.addEventListener('resize', () => this.resize())
    this.resize()
  }
  setMode(mode: ArenaMode, id?: MapId) {
    const map = arenaMap(mode, id)
    if (this.map === map) return
    this.clear()
    this.charge.removeFromParent()
    this.map = map
    let world = this.maps.get(map)
    if (!world) {
      const scene = new T.Scene()
      const build = map.id === 'breakwater' ? yard : foundryYard
      world = { scene, targets: build(scene, mode === 'defusal') }
      this.maps.set(map, world)
    }
    this.scene = world.scene
    this.targets = world.targets
    this.renderer.shadowMap.needsUpdate = true
  }
  resize() {
    this.safeArea = undefined
    const w = innerWidth, h = innerHeight, r = this.renderer
    const px = Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(2300000 / (w * h)))
    r.setPixelRatio(Math.max(.5, px * this.quality))
    r.setSize(w, h, false)
    this.armCamera.aspect = this.camera.aspect = w / h
    this.armCamera.updateProjectionMatrix()
    this.camera.updateProjectionMatrix()
    r.shadowMap.enabled = this.quality > .61
    r.shadowMap.needsUpdate = true
  }
  lobby(now: number) {
    const c = this.camera, portrait = c.aspect < 1
    const drift = Math.sin(now / 12800), lift = Math.cos(now / 8700)
    c.fov = portrait ? 68 : 61
    if (this.map.id === 'foundry') {
      c.position.set(-19.4 + 1.46 * drift, 9 + lift * .39, 5.9 + 1.5 * drift)
      c.lookAt(portrait ? -27 : -31.5, 5.72, -13)
    } else {
      c.position.set(-12 + drift, 6.65 + lift * .24, 11.2 + drift * .81)
      c.lookAt(portrait ? -2 : -6.3, 3.65, -5.5)
    }
    c.updateProjectionMatrix()
    this.renderer.clear()
    this.renderer.render(this.scene, c)
  }
  clear() {
    for (const r of this.fighters.values()) this.scene.remove(r.root)
    for (const o of this.objects.values()) this.scene.remove(o.obj)
    this.fighters.clear()
    this.objects.clear()
    this.targets.visible = false
    this.charge.removeFromParent()
    this.beepAt = 0
    this.reset()
  }
  reset() {
    this.zoom = 1
    this.kick = 0
    this.watching = 0
    this.old = undefined
    this.scoped = this.inSmoke = false
    this.lastCamera = undefined
    this.flashAt = -1000
    for (const part of this.particles) this.scene.remove(part.obj)
    this.particles = []
  }
  cycle() { this.watching++ }
  private effect(obj: T.Object3D, pos: Vec, scale: number, duration: number, move?: Vec) {
    if (this.particles.length > 150) this.scene.remove(this.particles.shift()!.obj)
    obj.position.copy(pos)
    obj.scale.setScalar(scale)
    this.scene.add(obj)
    this.particles.push({ obj, from: performance.now(), duration, scale, move })
  }
  private tracer(a: Vec, b: Vec) {
    const len = distance(a, b)
    if (len < .55) return
    const line = cached('fps-line', () => new Batch().box([0, 0, -.5], [.008, .008, 1], 0xffde8a).mesh(unlit, false))
    this.effect(line, a, 1, 55)
    line.lookAt(v3(a).multiplyScalar(2).sub(v3(b)))
    line.scale.z = len
  }
  private gunTracer(origin: Vec, end: Vec, aimed: boolean) {
    if (distance(origin, end) <= 1.1) return
    const start = v3(origin), dir = v3(end).sub(start).normalize()
    start.addScaledVector(dir, .81)
    start.y -= aimed ? .052 : .14
    if (!aimed) {
      const yaw = Math.atan2(dir.x, -dir.z)
      start.x += Math.cos(yaw) * .172
      start.z += Math.sin(yaw) * .172
    }
    this.tracer(start, end)
  }
  fire(shot: Shot) {
    this.flashAt = performance.now()
    this.kick = shot.soft ? .04 : 1
    this.sound.shot(shot.gun)
  }
  event(e: Effect, self: number) {
    if (e.t === 'burst') {
      this.sound.boom(e.pos, e.smoke)
      if (e.smoke) return
      this.effect(spark(0xffbd68), e.pos, 1.8, 240)
      for (let j = 0; j < 20; j++) this.effect(spark(j % 2 ? 0x66402d : 0xff9634), e.pos, .23, 450,
        { x: Math.sin(j * 1.8) * 6, y: Math.random() * 8, z: Math.cos(j * 1.8) * 6 })
    }
    if (e.t !== 'shot') return
    if (e.id === self) {
      // Predict the flash immediately. Tracers follow the server's actual
      // impact points for live fire, spectating and replays.
      if (isGun(e.gun)) for (let j = 0; j < e.impacts.length; j += 4)
        this.gunTracer(e.origin, e.impacts[j], !!e.aim)
    } else {
      this.sound.shot(e.gun, e.origin)
      const actor = this.fighters.get(e.id)
      if (actor) {
        actor.fired = performance.now()
        actor.softShot = !!e.soft
      }
      if (isGun(e.gun) && e.impacts.length) {
        const start = v3(e.origin), dir = v3(e.impacts[0]).sub(start).normalize()
        start.addScaledVector(dir, .67)
        start.y -= .15
        for (let j = 0; j < e.impacts.length; j += 4) this.tracer(start, e.impacts[j])
        if (e.gun !== 'wisp') this.effect(muzzle(), start, 1, 75)
      }
    }
    for (const pt of e.impacts) {
      if (pt.kind === 'air') continue
      const pos = v3(pt).lerp(v3(e.origin), .024 / Math.max(.05, distance(pt, e.origin)))
      if (pt.kind !== 'body') this.effect(spark(0x4b3629), pos, .036, 4800)
      for (let j = 0; j < 3; j++) this.effect(spark(pt.kind === 'body' ? 0xff8d47 : 0xffe195), pos, .046, 170,
        { x: Math.random() * 3 - 1.5, y: Math.random() * 3, z: Math.random() * 3 - 1.5 })
    }
  }
  private animateFx(now: number, dt: number, hazards: Hazard[]) {
    for (let j = this.particles.length - 1; j >= 0; j--) {
      const p = this.particles[j], t = (now - p.from) / p.duration
      if (t >= 1) {
        this.scene.remove(p.obj)
        this.particles.splice(j, 1)
        continue
      }
      if (p.move) {
        p.obj.position.addScaledVector(p.move, dt)
        p.move.y -= dt * 16
        p.obj.scale.setScalar(p.scale * (1 - t))
      }
    }
    for (const [id, obj] of this.objects) if (!hazards.some(h => h.id === id && h.kind === obj.kind)) {
      this.scene.remove(obj.obj)
      this.objects.delete(id)
    }
    for (const h of hazards) {
      if (!this.objects.has(h.id)) {
        const obj = h.kind === 'cloud' ? puff() : model(h.kind)
        this.objects.set(h.id, { obj, kind: h.kind })
        this.scene.add(obj)
      }
      const obj = this.objects.get(h.id)!.obj
      obj.position.copy(h)
      obj.rotation.y = now * (h.kind === 'cloud' ? .00013 : .0075)
    }
  }
  private renderGun(p: Pose, local: Body | undefined, now: number, dt: number, speed: number, inspection: number) {
    const finish = skinById(p.skin)
    const key = finish?.weapon === p.gun ? finish.id : p.gun
    if (key !== this.kit) {
      if (this.arm) this.armScene.remove(this.arm.root)
      this.kit = key
      if (!this.kits.has(key)) this.kits.set(key, firstPerson(p.gun, p.skin))
      this.arm = this.kits.get(key)!
      this.armScene.add(this.arm.root)
    }
    const { root, support, sleeves } = this.arm!
    const g = WEAPONS[p.gun], gun = isGun(p.gun)
    const aim = canScope(p.gun) ? clip((this.zoom - 1) / (g.zoom - 1), 0, 1) : 0
    const hip = 1 - aim
    const cycle = p.id === local?.id && local.reload ? 1 - local.reload / g.reload : 0
    const tilt = Math.sin(Math.PI * cycle)
    const draw = p.id === local?.id ? local.draw / (g.slot === 1 ? 265 : 155) : 0
    const stride = hip * clip(speed / 6, 0, 1)
    const pitch = gun ? -.028 : p.gun === 'knife' ? -.79 : -.11
    const side = Math.min(1, this.camera.aspect / 1.32)
    const scale = (gun ? .735 : .72) * Math.min(1, .61 + this.camera.aspect * .39)
    const slash = gun ? 0 : Math.sin(Math.PI * clip((now - this.flashAt) / 290, 0, 1))
    root.scale.setScalar(scale)
    root.position.set(
      hip * (.206 * side + Math.sin(this.stride) * .008 * stride) - tilt * .021 - slash * .21,
      lerp(-.164, -sight(p.gun) * scale - .009, aim) + Math.sin(this.stride * 2) * .005 * stride - draw * .21 - tilt * .093 + slash * .07,
      -.537 + aim * .063 + this.kick * .052 - slash * .14)
    root.rotation.set(hip * pitch + this.kick * g.kick * 2.58 + tilt * .23 - draw * .41 - slash * 1.14,
      hip * .167 * side + tilt * .29 + slash * .8,
      hip * -.045 + tilt * -.71 + slash * 1.2)
    support.position.set(-.038 * tilt, -.122 * tilt, tilt * .153)
    support.rotation.x = -.265 * tilt
    // Measure once per inspection. Portrait, warm-up and defusal show
    // different HUD heights, particularly on short touch screens.
    if (!inspection) this.safeArea = undefined
    sleeves(inspection ? inspectionPose(this.arm!, inspection, this.camera.aspect, this.safeArea ??= inspectInsets()) : 0)
    this.flash.visible = gun && p.gun !== 'wisp' && now - this.flashAt < 56
    if (this.flash.visible && isGun(p.gun)) {
      this.flash.position.set(...barrel(p.gun)).multiplyScalar(scale).applyEuler(root.rotation).add(root.position)
      this.flash.rotation.copy(root.rotation)
      this.flash.rotateZ((now - this.flashAt) / 24)
      this.flash.scale.setScalar((g.slot === 2 ? .65 : 1) * scale)
    }
    this.kick *= Math.exp(-dt * 19)
    this.renderer.clearDepth()
    this.renderer.render(this.armScene, this.armCamera)
  }

  play(now: number, dt: number, live: Snapshot, local: Body, input: Controls, replay?: ReplayFrame) {
    if (this.replaying !== !!replay) {
      this.clear()
      this.replaying = !!replay
    }
    const f = replay ?? live
    const clock = input.prediction.clock
    const poses = replay?.poses ?? input.prediction.history.sample(clock.advance(now))
    const mates = poses.filter(p => p.id !== local.id && p.side === local.side && p.alive)
    this.spectator = replay || local.alive ? undefined : mates[this.watching % mates.length]
    const p = replay?.actor ?? this.spectator ?? local
    const g = WEAPONS[p.gun]
    this.targets.visible = live.phase === 'warmup'
    const c = this.camera, pos = eyes(p)
    if (p.id !== this.lastCamera) {
      this.lastCamera = p.id
      this.old = undefined
      this.kick = 0
    }
    const step = this.old ? Math.min(.5, Math.hypot(pos.x - this.old.x, pos.z - this.old.z)) : 0
    this.stride += step * 2
    this.foot += step
    this.old = pos
    // Keep all bob and animation on the viewmodel, never on the ray origin.
    c.position.copy(pos)
    const yaw = replay || this.spectator ? p.yaw : input.yaw, pitch = replay || this.spectator ? p.pitch : input.pitch
    c.rotation.set(pitch, -yaw, 0, 'YXZ')
    this.zoom = canScope(p.gun) && p.alive ? lerp(this.zoom, p.aim ? g.zoom : 1, decay(28, dt)) : 1
    if (!replay) input.zoom = this.zoom
    c.fov = 360 / Math.PI * Math.atan(Math.tan(this.fov * Math.PI / 360) / this.zoom)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    this.sound.head = pos
    this.sound.yaw = yaw
    if (replay) for (const e of replay.events) {
      if (e.t === 'shot' && e.id === p.id) this.fire({ gun: e.gun, aim: !!e.aim, soft: e.soft })
      this.event(e, p.id)
    }
    this.scoped = this.zoom > 1.6
    this.inSmoke = cloudBetween(pos, pos, f.hazards)
    if (this.foot > 1.52) {
      this.foot = 0
      if (Math.abs(ground(p.x, p.z, p.y, .32, this.map) - p.y) < .02) this.sound.foot(undefined, p.duck > .5)
    }
    this.mates.length = 0
    for (const [id, player] of this.fighters) if (!poses.some(q => q.id === id && q.side === player.side)) {
      this.scene.remove(player.root)
      this.fighters.delete(id)
    }
    for (const q of poses) {
      if (q.id === (replay ? p.id : local.id)) continue
      let player = this.fighters.get(q.id)
      if (!player) {
        player = new Raider(q.id, q.side, this.map)
        this.fighters.set(q.id, player)
        this.scene.add(player.root)
      }
      const foot = player.update(q, now)
      if (q.id === p.id || !q.alive) { player.root.visible = false; continue }
      if (foot && distance(pos, q) < 26) this.sound.foot(q, q.duck > .5)
      if (q.side === p.side) {
        const head = eyes(q)
        if (!blocked(pos, head, this.map) && !cloudBetween(pos, head, f.hazards)) {
          const pt = v3(head)
          pt.y += .41
          pt.project(c)
          if (pt.z < 1 && pt.z > 0 && Math.abs(pt.x) < 1)
            this.mates.push({ id: q.id, left: (1 + pt.x) * 50, top: (1 - pt.y) * 50 })
        }
      }
    }
    const bomb = f.bomb
    if (bomb?.pos) {
      if (this.charge.parent !== this.scene) this.scene.add(this.charge)
      this.charge.position.copy(bomb.pos)
      if (bomb.site && now >= this.beepAt) {
        this.sound.bombBeep(bomb.pos)
        this.beepAt = now + Math.max(120, Math.min(900, (f.until - f.at) / 28))
      }
    } else {
      this.charge.removeFromParent()
      this.beepAt = 0
    }
    this.animateFx(now, dt, f.hazards)
    this.renderer.clear()
    this.renderer.render(this.scene, c)
    const inspection = p === local ? input.inspection.progress(local, now) : 0
    if (p.alive && !this.scoped) this.renderGun(p, replay ? undefined : local, now, dt, step / Math.max(.001, dt), inspection)
  }
}
