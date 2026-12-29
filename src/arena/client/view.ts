import * as T from 'three'
import { PotatoResolution, potatoScale } from '../../client/render-scale.ts'
import { Batch, cached, unlit } from './batch.ts'
import { WEAPONS, canScope, clip, isCourse, isGun, lerp, type ArenaMode, type Item, type MapId, type WeaponId } from '../catalog.ts'
import { arenaMap, blocked, distance, ground, type ArenaMap, type Vec } from '../map.ts'
import { eyes, FIRE, type Body, type Pose, type Shot } from '../sim.ts'
import { cloudBetween } from '../utility.ts'
import type { Effect, Hazard, Snapshot } from '../protocol.ts'
import { barrel, firstPerson, illustrations, lightArms, model, sight } from './arms.ts'
import { antialiasing, startup, type Graphics } from './graphics.ts'
import { Reflection, REFLECTED } from './mirror.ts'
import { clock as seconds, physical, prepare, surroundings } from './pbr.ts'
import { flair, type Flair } from './finish-art.ts'
import { neutral, Post, type Air, type Grade } from './post.ts'
import type { ArenaSound } from './audio.ts'
import type { Controls } from './controls.ts'
import { Raider } from './raider.ts'
import { knifePose, KnifeSwing, knifeTrail, traceBlade } from './knife-motion.ts'
import { inspectInsets, inspectionPose } from './inspection.ts'
import { skinById } from '../skins.ts'
import type { ReplayFrame } from './replay.ts'
import { Smoke } from './smoke.ts'
import { noise } from './volume.ts'
import type { Sky } from './sky.ts'
import { disposeYard, foundryYard, yard } from './world.ts'
import { highwaterYard } from './maps/highwater.ts'
import { buildRedwash } from './maps/redwash.ts'
import { buildMossfall } from './maps/mossfall.ts'

const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
// Breakwater is a clear noon with blue shade. Foundry sets teal shadow against
// its orange sky, so steel, smoke and players separate from the brick.
const grades: Record<MapId, Grade> = {
  breakwater: { shade: vec(.84, .97, 1.17), gleam: vec(1.06, 1.005, .92), mood: vec(.98, 1.16, 1.08), bloom: .17 },
  redwash: { shade: vec(.92, .96, 1.1), gleam: vec(1.09, 1.01, .89), mood: vec(1.03, 1.08, 1.02), bloom: .13 },
  mossfall: { shade: vec(.83, 1, 1.1), gleam: vec(1.04, 1.02, .91), mood: vec(.97, 1.11, 1.04), bloom: .15 },
  highwater: { shade: vec(.86, .98, 1.13), gleam: vec(1.05, 1.01, .94), mood: vec(.99, 1.12, 1.04), bloom: .14 },
  foundry: { shade: vec(.66, .93, 1.32), gleam: vec(1.05, 1, .9), mood: vec(1.06, 1.17, 1.03), bloom: .27 },
}
type Particle = { obj: T.Object3D; from: number; duration: number; scale: number; move?: Vec; fall?: number; grow?: number; fade?: T.MeshBasicMaterial }
export type VisibleMate = { id: number; left: number; top: number }
const v3 = (p: Vec) => new T.Vector3(p.x, p.y, p.z)
const decay = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

function spark(color: number) {
  return cached('spark' + color, () => new Batch().gem([0, 0, 0], [1, 1, 1], color).mesh(unlit, false))
}
function muzzle(style?: Flair) {
  return cached('fps-flash' + (style ? style.edge + ':' + style.core : ''), () => {
    const b = new Batch()
    for (let j = 0; j < 7; j++) {
      const a = j / 7 * 2 * Math.PI
      b.gem([0, 0, -.05], [.021, .175, .042], style?.edge ?? 0xffb329, [-.61, 0, a])
    }
    b.gem([0, 0, -.126], [.084, .084, .26], style?.core ?? 0xffed99)
    // Rare finishes throw a second crown of long, thin rays.
    if (style) for (let j = 0; j < 5; j++) b.gem([0, 0, -.09], [.009, .27, .02], style.core, [-.35, 0, (j + .5) / 5 * 2 * Math.PI])
    return b.mesh(unlit, false)
  })
}
// Glowing shells that spread and fade: rings, haze and the knife's wake.
function halo(color: number, strength: number) {
  return new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(strength), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })
}
const wave = new T.RingGeometry(.86, 1, 48)
export class View {
  renderer: T.WebGLRenderer
  private post: Post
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
  private style?: Flair
  private wake = knifeTrail()
  private swing = new KnifeSwing()
  private lastShot?: WeaponId
  private flashAt = -1000
  // Always in the scene at zero, so the first shot never compiles a shader.
  private blast = new T.PointLight(0xffa54a, 0, 11, 1.6)
  private armBlast = new T.PointLight(0xffb866, 0, 3, 1.4)
  private blastPower = 0
  private blastUntil = 0
  private blastTime = 1
  private zoom = 1
  private kick = 0
  private stride = 0
  private foot = 0
  private old?: Vec
  private particles: Particle[] = []
  private targets: T.Group
  private reflection = new Reflection()
  private smoke: Smoke
  private maps = new Map<ArenaMap, { scene: T.Scene; targets: T.Group; air: Air }>()
  private map: ArenaMap
  private charge: T.Mesh
  private explosive() { return new Batch().box([0, .04, 0], [.45, .18, .3], 0x35474f)
    .box([0, .15, 0], [.24, .04, .17], 0xdda840)
    .box([.13, .16, 0], [.055, .05, .07], 0xf94633).mesh() }
  private beepAt = 0
  private sound: ArenaSound
  private watching = 0
  private lastCamera?: number
  private replaying = false
  pictures: Record<Item, string>
  mates: VisibleMate[] = []
  spectator?: Pose
  scoped = false
  graphics: Graphics = { ...startup }
  private resolution = new PotatoResolution()
  fov = Number(localStorage.getItem('gw:fps:fov')) || 71
  constructor(canvas: HTMLCanvasElement, sound: ArenaSound, mode: ArenaMode = 'elimination', course?: MapId) {
    this.sound = sound
    const renderer = this.renderer = new T.WebGLRenderer({
      canvas, alpha: true, antialias: false, powerPreference: 'high-performance',
    })
    renderer.autoClear = false
    this.post = new Post(renderer)
    prepare(renderer)
    this.smoke = new Smoke(noise(renderer))
    renderer.shadowMap.enabled = !!this.graphics.shadows
    renderer.shadowMap.type = T.PCFShadowMap
    this.charge = this.explosive()
    this.pictures = illustrations(renderer)
    this.map = arenaMap(mode, mode === 'parkour' ? course : undefined)
    const world = this.build(this.map)
    this.scene = world.scene
    this.targets = world.targets
    this.post.air = world.air
    this.targets.visible = false
    lightArms(this.armScene)
    this.armScene.add(this.flash, this.armBlast, this.wake)
    this.wake.visible = false
    this.scene.add(this.blast)
    this.blast.layers.enable(REFLECTED)
    this.dress()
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
    this.blast.removeFromParent()
    const shadow = this.post.air!.sun.shadow
    shadow.dispose()
    shadow.map = null
    // Keep small maps ready for quick switching. Large atlases can use
    // nearly a GiB per map, so release them before building the next one.
    if (startup.textures > 2048) {
      this.maps.delete(this.map)
      this.sky?.dispose()
      disposeYard(this.scene)
    } else this.sky?.rest()
    this.map = map
    const world = this.maps.get(map) ?? this.build(map)
    this.scene = world.scene
    this.scene.add(this.blast)
    this.targets = world.targets
    this.post.air = world.air
    this.dress()
    this.sharpen()
    this.renderer.shadowMap.needsUpdate = true
  }
  private get sky() { return this.scene.userData.sky as Sky | undefined }
  private build(map: ArenaMap) {
    const scene = new T.Scene(), daylight = map.id !== 'foundry'
    const build = { breakwater: yard, foundry: foundryYard, highwater: highwaterYard, redwash: buildRedwash, mossfall: buildMossfall }[map.id]
    const targets = build(scene, this.reflection.shared, map.sites.length > 0)
    const sun = scene.children.find(o => o instanceof T.DirectionalLight) as T.DirectionalLight
    for (const o of scene.children) if (o !== targets) o.traverse(child => child.layers.enable(REFLECTED))
    // The paving cannot appear in its own reflection.
    scene.getObjectByName('paving')?.layers.disable(REFLECTED)
    const world = { scene, targets, air: { sun, falloff: daylight ? .16 : .11, density: daylight ? .0034 : .0052,
      ambient: new T.Color(daylight ? 0xbfe4f2 : 0xa9a0b4).multiplyScalar(daylight ? .42 : .2) } }
    if (physical) {
      targets.visible = false
      this.renderer.shadowMap.needsUpdate = true
      const eye = map.id === 'redwash' ? vec(-21, 10.2, -17) : map.id === 'mossfall' ? vec(-23, 9, 28) :
        map.id === 'highwater' ? vec(-18, 8, 18) : daylight ? vec(-1.5, 2.6, 5.6) : vec(-3.6, 3.2, -10.5)
      scene.environment = surroundings(scene, eye)
      scene.environmentIntensity = daylight ? .66 : .85
    }
    this.maps.set(map, world)
    return world
  }
  // Held weapons reflect the map around the player.
  private dress() {
    this.post.grade = this.graphics.grade ? grades[this.map.id] : neutral
    this.armScene.environment = this.scene.environment
    this.armScene.environmentIntensity = 1.1
  }
  adjustResolution(fps: number) {
    if (this.graphics.scale === potatoScale && this.resolution.sample(fps)) this.resize()
  }
  resize() {
    this.safeArea = undefined
    const w = innerWidth, h = innerHeight, r = this.renderer
    const { scale, shadows, reflections, smoothing, occlusion, bloom, fog } = this.graphics
    const baseline = Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(2_300_000 / (w * h)))
    const ratio = scale === potatoScale ? this.resolution.pixelRatio(w, h, devicePixelRatio || 1) : Math.max(.4, baseline * scale)
    r.setPixelRatio(Math.min(ratio, r.capabilities.maxTextureSize / Math.max(w, h)))
    r.setSize(w, h, false)
    this.armCamera.aspect = this.camera.aspect = w / h
    this.armCamera.updateProjectionMatrix()
    this.camera.updateProjectionMatrix()
    r.shadowMap.enabled = !!shadows
    this.sharpen()
    r.shadowMap.needsUpdate = true
    this.dress()
    const aa = antialiasing(smoothing)
    this.post.resize({ ...aa, occlusion, bloom, fog: shadows ? fog : 0,
      simple: scale === potatoScale && !this.graphics.grade && !bloom && !occlusion && !fog && !smoothing })
    const size = r.getDrawingBufferSize(new T.Vector2())
    this.reflection.resize(size.x, size.y, physical ? reflections : 0, aa.samples)
  }
  // The architecture casts its shadows once, so a large map costs only memory.
  private sharpen() {
    const size = Math.min(this.graphics.shadows, this.renderer.capabilities.maxTextureSize)
    const shadow = this.post.air!.sun.shadow
    if (size && shadow.mapSize.x === size) return
    if (size) shadow.mapSize.set(size, size)
    shadow.dispose()
    shadow.map = null
  }
  lobby(now: number) {
    seconds.value = now / 1000 % 3600
    const c = this.camera, portrait = c.aspect < 1
    const drift = Math.sin(now / 12800), lift = Math.cos(now / 8700)
    c.fov = portrait ? 68 : 61
    if (this.map.id === 'highwater') {
      c.position.set(-19 + drift, 9.5 + lift * .35, 32 + drift * .7)
      c.lookAt(portrait ? -24 : -31, 5.2, 9)
    } else if (this.map.id === 'redwash') {
      c.position.set(-25 + drift, 14.3 + lift * .35, 7 + drift * .7)
      c.lookAt(portrait ? -18 : -25, 8.1, -15)
    } else if (this.map.id === 'mossfall') {
      c.position.set(-23 + drift, 8 + lift * .4, 48 + drift)
      c.lookAt(-23, 6, 23)
    } else if (this.map.id === 'foundry') {
      c.position.set(-19.4 + 1.46 * drift, 9 + lift * .39, 5.9 + 1.5 * drift)
      c.lookAt(portrait ? -27 : -31.5, 5.72, -13)
    } else {
      c.position.set(-12 + drift, 6.65 + lift * .24, 11.2 + drift * .81)
      c.lookAt(portrait ? -2 : -6.3, 3.65, -5.5)
    }
    c.updateProjectionMatrix()
    this.sky?.tick()
    this.reflection.render(this.renderer, this.scene, c)
    this.post.world(this.scene, c)
    this.post.finish()
  }
  clear() {
    for (const r of this.fighters.values()) this.scene.remove(r.root)
    for (const o of this.objects.values()) this.scene.remove(o.obj)
    this.fighters.clear()
    this.objects.clear()
    this.smoke.clear()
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
    this.scoped = false
    this.lastCamera = undefined
    this.swing.reset()
    this.safeArea = this.lastShot = undefined
    this.flashAt = -1000
    this.blastUntil = 0
    for (const part of this.particles) this.removeParticle(part)
    this.particles.length = 0
  }
  private removeParticle(part: Particle) {
    part.obj.removeFromParent()
    part.fade?.dispose()
  }
  cycle() { this.watching++ }
  private effect(obj: T.Object3D, pos: Vec, scale: number, duration: number, move?: Vec) {
    if (this.particles.length >= 260) this.removeParticle(this.particles.shift()!)
    obj.position.copy(pos)
    obj.scale.setScalar(scale)
    this.scene.add(obj)
    this.particles.push({ obj, from: performance.now(), duration, scale, move })
  }
  // Extra flourish for your own shots with a rare finish. Opponents get the
  // same tracer everyone has, recolored, so a finish never marks a position.
  private flourish(style: Flair, start: T.Vector3, end: Vec, hit: boolean) {
    const to = v3(end), path = to.clone().sub(start), length = path.length()
    if (length < 1) return
    const dir = path.clone().normalize()
    for (let j = 0; j < style.motes; j++) {
      const at = start.clone().addScaledVector(dir, 1.1 + (length - 1.1) * ((j + Math.random()) / style.motes) ** 1.5)
      const drift = { x: Math.random() - .5, y: style.molten ? .4 : .9 * Math.random() + .3, z: Math.random() - .5 }
      this.effect(spark(j % 3 ? style.edge : style.core), at, .012 + Math.random() * .016, 380 + Math.random() * 260, drift)
      this.particles.at(-1)!.fall = style.molten ? 5 : -.6
    }
    if (style.ring) this.ripple(style.core, start.clone().addScaledVector(dir, .55), dir, .02, .3, 210)
    if (!hit) return
    const face = to.clone().addScaledVector(dir, -.03)
    this.ripple(style.edge, face, dir, .03, style.ring ? .62 : .34, 330)
    if (style.ring) this.ripple(style.core, face, dir, .02, .36, 230)
    for (let j = 0; j < style.motes; j++) {
      const a = j * 2.4, speed = 1.4 + Math.random() * 2.4
      this.effect(spark(j % 2 ? style.core : style.edge), face, .014 + Math.random() * .02, 420,
        { x: Math.cos(a) * speed - dir.x * 1.5, y: Math.random() * 3.2, z: Math.sin(a) * speed - dir.z * 1.5 })
      this.particles.at(-1)!.fall = style.molten ? 13 : 7
    }
  }
  private ripple(color: number, at: T.Vector3, facing: T.Vector3, from: number, to: number, duration: number) {
    const material = halo(color, 2.4), ring = new T.Mesh(wave, material)
    this.effect(ring, at, from, duration)
    ring.lookAt(at.clone().add(facing))
    Object.assign(this.particles.at(-1)!, { grow: to, fade: material })
  }
  private tracer(a: Vec, b: Vec, color = 0xffde8a) {
    const len = distance(a, b)
    if (len < .55) return
    const line = cached('fps-line' + color, () => new Batch().box([0, 0, -.5], [.008, .008, 1], color).mesh(unlit, false))
    this.effect(line, a, 1, 55)
    line.lookAt(v3(a).multiplyScalar(2).sub(v3(b)))
    line.scale.z = len
  }
  private gunTracer(origin: Vec, end: Vec, aimed: boolean, style?: Flair, hit = false) {
    if (distance(origin, end) <= 1.1) return
    const start = v3(origin), dir = v3(end).sub(start).normalize()
    start.addScaledVector(dir, .81)
    start.y -= aimed ? .052 : .14
    if (!aimed) {
      const yaw = Math.atan2(dir.x, -dir.z)
      start.x += Math.cos(yaw) * .172
      start.z += Math.sin(yaw) * .172
    }
    this.tracer(start, end, style?.core)
    if (style && this.graphics.scenery >= 0) this.flourish(style, start, end, hit)
  }
  // Light only your own shots and explosions. Lighting an opponent's shots
  // would give away someone behind cover to players on higher settings.
  private light(pos: T.Vector3, power: number, duration: number) {
    this.blast.position.copy(pos)
    this.blastPower = power
    this.blastTime = duration
    this.blastUntil = performance.now() + duration
  }
  fire(shot: Shot) {
    this.flashAt = performance.now()
    this.lastShot = shot.gun
    if (shot.gun === 'knife') {
      const carry = this.safeArea || this.swing.carrying
      this.swing.strike(this.flashAt, carry ? this.arm : undefined)
    }
    if (isGun(shot.gun) && shot.gun !== 'wisp')
      this.light(new T.Vector3(.12, -.12, -.9).applyQuaternion(this.camera.quaternion).add(this.camera.position), 9, 90)
    this.blast.color.set(this.style?.edge ?? 0xffa54a)
    this.kick = shot.soft ? .04 : 1
    this.sound.shot(shot.gun)
  }
  event(e: Effect, self: number) {
    if (e.t === 'burst') {
      this.sound.boom(e.pos, e.smoke)
      if (e.smoke) return
      this.effect(spark(0xffbd68), e.pos, 1.8, 240)
      this.blast.color.set(0xffa54a)
      this.light(v3(e.pos).add(new T.Vector3(0, .5, 0)), 60, 320)
      const debris = this.graphics.scenery < 0 ? 4 : 20
      for (let j = 0; j < debris; j++) this.effect(spark(j % 2 ? 0x66402d : 0xff9634), e.pos, .23, 450,
        { x: Math.sin(j * 1.8) * 6, y: Math.random() * 8, z: Math.cos(j * 1.8) * 6 })
    }
    if (e.t !== 'shot') return
    if (e.id === self) {
      // Predict the flash immediately. Tracers follow the server's actual
      // impact points for live fire, spectating and replays.
      if (isGun(e.gun)) for (let j = 0; j < e.impacts.length; j += 4)
        this.gunTracer(e.origin, e.impacts[j], !!e.aim, this.style, e.impacts[j].kind !== 'air' && e.impacts[j].kind !== 'body')
    } else {
      this.sound.shot(e.gun, e.origin)
      const actor = this.fighters.get(e.id)
      if (actor) {
        actor.fired = performance.now()
        actor.softShot = !!e.soft
        if (e.gun === 'knife') actor.swing.strike(actor.fired)
      }
      if (isGun(e.gun) && e.impacts.length) {
        const start = v3(e.origin), dir = v3(e.impacts[0]).sub(start).normalize()
        start.addScaledVector(dir, .67)
        start.y -= .15
        const style = flair(actor?.skin)
        for (let j = 0; j < e.impacts.length; j += 4) this.tracer(start, e.impacts[j], style?.core)
        if (e.gun !== 'wisp') this.effect(muzzle(), start, 1, 75)
      }
    }
    for (const pt of e.impacts) {
      if (pt.kind === 'air') continue
      const pos = v3(pt).lerp(v3(e.origin), .024 / Math.max(.05, distance(pt, e.origin)))
      const minimal = this.graphics.scenery < 0
      if (!minimal && pt.kind !== 'body') this.effect(spark(0x4b3629), pos, .036, 4800)
      for (let j = 0; j < (minimal ? 1 : 3); j++) this.effect(spark(pt.kind === 'body' ? 0xff8d47 : 0xffe195), pos, .046, 170,
        { x: Math.random() * 3 - 1.5, y: Math.random() * 3, z: Math.random() * 3 - 1.5 })
    }
  }
  private animateFx(now: number, dt: number, hazards: Hazard[]) {
    for (let j = this.particles.length - 1; j >= 0; j--) {
      const p = this.particles[j], t = (now - p.from) / p.duration
      if (t >= 1) {
        this.removeParticle(p)
        this.particles.splice(j, 1)
        continue
      }
      if (p.move) {
        p.obj.position.addScaledVector(p.move, dt)
        p.move.y -= dt * (p.fall ?? 16)
        p.obj.scale.setScalar(p.scale * (1 - t))
      }
      if (p.grow && p.fade) {
        p.obj.scale.setScalar(lerp(p.scale, p.grow, 1 - (1 - t) ** 3))
        p.fade.opacity = (1 - t) ** 1.6
      }
    }
    for (const [id, obj] of this.objects) if (!hazards.some(h => h.id === id && h.kind === obj.kind)) {
      this.scene.remove(obj.obj)
      this.objects.delete(id)
    }
    for (const h of hazards) {
      if (h.kind === 'cloud') continue
      if (!this.objects.has(h.id)) {
        const obj = model(h.kind)
        this.objects.set(h.id, { obj, kind: h.kind })
        this.scene.add(obj)
      }
      const obj = this.objects.get(h.id)!.obj
      obj.position.copy(h)
      obj.rotation.y = now * .0075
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
      this.style = flair(p.skin)
      this.flash.removeFromParent()
      this.armScene.add(this.flash = muzzle(this.style))
      this.armBlast.color.set(this.style?.edge ?? 0xffb866)
      this.wake.material.color.set(this.style?.edge ?? 0xffffff).multiplyScalar(2.4)
      this.armScene.add(this.arm.root)
    }
    const { root, support, sleeves, charge } = this.arm!
    const g = WEAPONS[p.gun], gun = isGun(p.gun)
    const aim = canScope(p.gun) ? clip((this.zoom - 1) / (g.zoom - 1), 0, 1) : 0
    const hip = 1 - aim
    const cycle = p.id === local?.id && local.reload ? 1 - local.reload / g.reload : 0
    const tilt = Math.sin(Math.PI * cycle)
    const draw = p.id === local?.id ? local.draw / (g.slot === 1 ? 265 : 155) : 0
    const stride = hip * clip(speed / 6, 0, 1)
    const pitch = gun ? -.028 : -.11
    const side = Math.min(1, this.camera.aspect / 1.32)
    const scale = (gun ? .735 : .72) * Math.min(1, .61 + this.camera.aspect * .39)
    root.scale.setScalar(scale)
    support.position.set(-.038 * tilt, -.122 * tilt, tilt * .153)
    support.rotation.set(-.265 * tilt, 0, 0, 'XYZ')
    support.release = 0
    this.wake.visible = false
    // Measure the current HUD once per inspection and on resize.
    const inset = this.safeArea = inspection ? this.safeArea ?? inspectInsets() : undefined
    const age = this.lastShot === p.gun ? Math.max(0, now - this.flashAt) : Infinity
    if (p.gun === 'knife') {
      const swing = this.spectator ? this.fighters.get(p.id)?.swing ?? this.swing : this.swing
      const held = p === local && !!(local.keys & FIRE)
      // Carry low enough to see the near edge of the next landing. Ease back
      // to the normal pose for inspections and decorative swings.
      const low = isCourse(this.map.id) ? .3 * T.MathUtils.smoothstep(swing.progress(now), .65, 1) *
        (1 - T.MathUtils.smoothstep(Math.min(inspection, 1 - inspection), 0, .17)) : 0
      knifePose(this.arm!, swing, now, this.camera.aspect, Math.max(draw, low), stride, this.stride, inspection, inset, held)
      if (this.style) traceBlade(this.wake, this.arm!, swing, now, this.camera.aspect)
      charge.value = clip(1 - swing.progress(now), 0, 1)
    } else {
      root.position.set(
        hip * (.206 * side + Math.sin(this.stride) * .008 * stride) - tilt * .021,
        lerp(-.164, -sight(p.gun) * scale - .009, aim) + Math.sin(this.stride * 2) * .005 * stride - draw * .21 - tilt * .093,
        -.537 + aim * .063 + this.kick * .052)
      root.rotation.set(hip * pitch + this.kick * g.kick * 2.58 + tilt * .23 - draw * .41,
        hip * .167 * side + tilt * .29, hip * -.045 + tilt * -.71, 'XYZ')
      sleeves(inspection ? inspectionPose(this.arm!, inspection, this.camera.aspect, inset) : 0)
      charge.value = clip(1 - age / 460, 0, 1)
    }
    this.flash.visible = gun && p.gun !== 'wisp' && age < 56
    if (this.flash.visible && isGun(p.gun)) {
      this.flash.position.set(...barrel(p.gun)).multiplyScalar(scale).applyEuler(root.rotation).add(root.position)
      this.flash.rotation.copy(root.rotation)
      this.flash.rotateZ(age / 24)
      this.flash.scale.setScalar((g.slot === 2 ? .65 : 1) * scale)
    }
    this.armBlast.position.copy(this.flash.position)
    this.armBlast.intensity = this.flash.visible ? 1.1 : 0
    this.kick *= Math.exp(-dt * 19)
    this.renderer.clearDepth()
    this.renderer.render(this.armScene, this.armCamera)
    this.post.occlude(this.armCamera, .07)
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
    if (p.gun !== 'knife' || !p.alive || p.ghost || this.spectator) this.swing.reset()
    const g = WEAPONS[p.gun]
    this.targets.visible = live.phase === 'warmup'
    seconds.value = now / 1000 % 3600
    const c = this.camera, pos = eyes(p)
    if (p.id !== this.lastCamera) {
      this.lastCamera = p.id
      this.old = undefined
      this.kick = 0
    }
    const step = this.old && !p.ghost ? Math.min(.5, Math.hypot(pos.x - this.old.x, pos.z - this.old.z)) : 0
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
      // Shared starts and narrow beams must stay visible as runners pass through each other.
      if (q.id === p.id || !q.alive || (live.run && distance(p, q) < (p.ghost ? .55 : 2.25))) {
        player.root.visible = false
        continue
      }
      // Flying heads are visible but never project a shadow or a floating name over a landing.
      if (q.ghost) continue
      if (foot && distance(pos, q) < 26) this.sound.foot(q, q.duck > .5)
      const teammate = !!live.run || q.side === p.side, head = eyes(q)
      const visible = (teammate || !!this.graphics.characters) &&
        !blocked(pos, head, this.map) && !cloudBetween(pos, head, f.hazards)
      player.contactShadow = !!this.graphics.characters && visible
      if (teammate && visible) {
        const pt = v3(head)
        pt.y += .41
        pt.project(c)
        if (pt.z < 1 && pt.z > 0 && Math.abs(pt.x) < 1)
          this.mates.push({ id: q.id, left: (1 + pt.x) * 50, top: (1 - pt.y) * 50 })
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
    this.smoke.update(now, f.at, f.hazards)
    const glow = clip((this.blastUntil - now) / this.blastTime, 0, 1) ** 2
    this.blast.intensity = this.blastPower * glow
    this.sky?.tick()
    this.reflection.render(this.renderer, this.scene, c)
    this.post.world(this.scene, c)
    this.smoke.render(now, c, this.post, this.graphics.smoke, this.blast)
    const inspection = p === local ? input.inspection.progress(local, now) : 0
    if (p.alive && !p.ghost && !this.scoped) this.renderGun(p, replay ? undefined : local, now, dt, step / Math.max(.001, dt), inspection)
    this.post.finish()
  }
}
