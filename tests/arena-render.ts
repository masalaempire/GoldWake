// Browser-only regression checks. Run with node tests/arena-render.mjs.
import * as T from 'three'
import { firstPerson, model, remoteModel } from '../src/arena/client/arms.ts'
import { graphicsMenu } from '../src/arena/client/graphics-menu.ts'
import { choices, load, presetOf, presets, startup } from '../src/arena/client/graphics.ts'
import { REFLECTED } from '../src/arena/client/mirror.ts'
import { prepare, sheet } from '../src/arena/client/pbr.ts'
import { Post } from '../src/arena/client/post.ts'
import { Raider } from '../src/arena/client/raider.ts'
import { Smoke } from '../src/arena/client/smoke.ts'
import { noise } from '../src/arena/client/volume.ts'
import { WEAPONS } from '../src/arena/catalog.ts'
import { fresh } from '../src/arena/sim.ts'
import { cloudBetween } from '../src/arena/utility.ts'

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message)
}

function run() {
  const r = new T.WebGLRenderer({ antialias: false })
  const w = 401, h = 201, camera = new T.PerspectiveCamera(60, w / h, .038, 245)
  r.setSize(w, h)
  r.autoClear = false
  prepare(r)
  const gl = r.getContext(), post = new Post(r)
  const smoke = new Smoke(noise(r))
  const scene = new T.Scene()
  const cloud = { kind: 'cloud' as const, id: 12, x: 0, y: 0, z: -10, until: 10000 }
  const target = new T.WebGLRenderTarget(w, h, { depthBuffer: false })
  const pixels = new Uint8Array(w * h * 4)
  post.resize({ samples: 0, fxaa: false, occlusion: 0, bloom: 0, fog: 0 })
  post.world(scene, camera)
  const edge = new T.Vector3(135.5 / w * 2 - 1, 126.5 / h * 2 - 1, 1).unproject(camera)
  check(cloudBetween(camera.position, edge, [cloud]), 'fixture must hit the edge of the cloud')
  function transmission(now: number, steps: number) {
    smoke.render(now, camera, post, steps)
    // The smoke quad now has the scene depth and camera from the actual post pass.
    // Render into RGBA8 to read back its transmission channel without tone mapping.
    r.setRenderTarget(target)
    smoke.quad.render(r)
    r.readRenderTargetPixels(target, 0, 0, w, h, pixels)
    return pixels.filter((_, i) => i % 4 === 3)
  }
  smoke.update(0, 0, [cloud])
  check(transmission(0, 12)[100 * w + 235] === 0, 'the growing cloud must already block sight')
  const low = transmission(1000, 12)
  check(low[126 * w + 135] === 0 && low[0] === 255, 'incorrect edge or clear-air transmission')
  for (const [steps] of choices.smoke) {
    const high = transmission(1000, steps)
    check(low.every((value, i) => value === high[i]), 'smoke cover changed with detail')
  }
  smoke.update(10000, 10000, [])
  check(transmission(10400, 12).every(value => value >= 242), 'expired smoke still blocks sight')
  smoke.clear()
  smoke.update(500, 500, [{ ...cloud, z: 0 }])
  check(transmission(500, 12).every(value => value === 0), 'inside the cloud must be fully covered')

  const raider = new Raider(2, 1)
  raider.update({ ...fresh(2, 1, 0, 0), gun: 'ada', skin: 'foundry-ada' }, 1000)
  raider.contactShadow = true
  raider.root.traverse(o => check(!o.layers.isEnabled(REFLECTED) && !o.castShadow, 'indirect player silhouette'))
  const panel = (o: T.Object3D) => (o.getObjectByName('enamel') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material
  const own = firstPerson('ada', 'foundry-ada'), remote = remoteModel('ada', 'foundry-ada')
  own.charge.value = 1
  check(panel(remote).emissiveMap === null && !panel(remote).emissive.getHex(), 'remote gun glows')
  check(panel(own.root).emissiveMap && panel(model('ada', 'foundry-ada')).emissiveMap, 'local glow lost')

  const fighter = { ...fresh(2, 1, 0, 0), x: 0, yaw: 0, pitch: 0, gun: 'knife' as const }
  raider.update(fighter, 1100)
  const blade = raider.root.getObjectByProperty('geometry', (model('knife') as T.Mesh).geometry)!
  const cycle = WEAPONS.knife.cycle
  for (let i = 0; i < 2; i++) {
    const start = 1200 + i * cycle, direction = i ? -1 : 1
    raider.swing.strike(start)
    const bladeX = (phase: number) => {
      raider.update(fighter, start + phase * cycle)
      return blade.localToWorld(new T.Vector3(.006, .288, 0)).x * direction
    }
    check(bladeX(.18) > .45 && Math.abs(bladeX(.3)) < .08 && bladeX(.45) < -.45, 'remote slash missed its arc')
  }
  raider.update(fresh(2, 1, 0, 0), 2000)
  check(raider.swing.progress(2000) === 1 && !raider.swing.backhand, 'switch left remote swing active')
  const ghost = { ...fighter, life: 2, ghost: true as const, pitch: .42 }
  check(!raider.update(ghost, 2100), 'flying spectator produced a footstep')
  const visible = () => {
    const meshes: T.Mesh[] = []
    raider.root.traverseVisible(o => { if (o instanceof T.Mesh) meshes.push(o) })
    return meshes
  }
  const [head, ...otherParts] = visible()
  check(!otherParts.length && !Array.isArray(head.material) && head.material.transparent && head.material.opacity < 1 &&
    !head.material.depthWrite && !head.castShadow && !head.layers.isEnabled(REFLECTED),
    'spectator must render only a translucent head')
  check(head.rotation.x === ghost.pitch && Math.abs(head.position.y - 1.62) < .05, 'ghost head lost camera alignment')
  raider.update({ ...fighter, life: 3 }, 2200)
  check(!visible().includes(head) && visible().length > 1, 'returning to play did not restore the runner')

  let inGame = true
  const settings = { ...startup }, before = sheet()
  const refresh = graphicsMenu(settings, () => {}, () => inGame)
  const quality = document.getElementById('quality') as HTMLSelectElement
  quality.value = 'potato'
  quality.dispatchEvent(new Event('change'))
  check(presetOf(settings) === 'potato' && presetOf(load(localStorage, false)) === 'potato', 'Potato was not applied and saved')
  for (const [key, value] of Object.entries(presets.potato)) {
    const control = document.getElementById('graphics-' + key) as HTMLSelectElement
    check(control.value === String(value), 'Potato option missing for ' + key)
  }
  const scale = document.getElementById('graphics-scale') as HTMLSelectElement
  scale.value = '0.5'
  scale.dispatchEvent(new Event('change'))
  check(quality.value === 'custom', 'changing a Potato option should select Custom')
  quality.value = 'ultra'
  quality.dispatchEvent(new Event('change'))
  const restart = document.getElementById('graphicsRestart') as HTMLButtonElement
  check(settings.textures === presets.ultra.textures && sheet() === before, 'pending texture setting escaped into a new map')
  check(restart.hidden && restart.disabled, 'reload available inside a match')
  inGame = false
  refresh()
  check(!restart.hidden && !restart.disabled, 'reload unavailable in lobby')
  post.resize({ samples: 0, fxaa: false, occlusion: 0, bloom: 0, fog: 0, simple: true })
  post.world(scene, camera)
  check(r.getRenderTarget()?.texture.type === T.UnsignedByteType, 'simple pass allocated HDR')
  check(transmission(500, presets.potato.smoke).every(value => value === 0), 'Potato lost smoke cover')
  post.finish()
  for (const fxaa of [false, true]) {
    post.resize({ samples: 4, fxaa, occlusion: 0, bloom: 0, fog: 0 })
    post.world(scene, camera)
    smoke.render(500, camera, post, 12)
    post.finish()
  }
  check(gl.getError() === gl.NO_ERROR, 'WebGL error')
}
const result = document.getElementById('result')!
const errors: string[] = []
console.error = (...args) => errors.push(args.join(' '))
try {
  run()
  result.textContent = errors.length ? errors.join('\n') : 'PASS'
} catch (error) { result.textContent = [...errors, String(error)].join('\n') }
