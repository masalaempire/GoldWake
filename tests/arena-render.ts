// Browser-only regression checks. Run with node tests/arena-render.mjs.
import * as T from 'three'
import { firstPerson, model, remoteModel } from '../src/arena/client/arms.ts'
import { graphicsMenu } from '../src/arena/client/graphics-menu.ts'
import { presets, startup } from '../src/arena/client/graphics.ts'
import { REFLECTED } from '../src/arena/client/mirror.ts'
import { prepare, sheet } from '../src/arena/client/pbr.ts'
import { Post } from '../src/arena/client/post.ts'
import { Raider } from '../src/arena/client/raider.ts'
import { Smoke } from '../src/arena/client/smoke.ts'
import { noise } from '../src/arena/client/volume.ts'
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
  for (const steps of [24, 48]) {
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

  let inGame = true
  const settings = { ...startup }, before = sheet()
  const refresh = graphicsMenu(settings, () => {}, () => inGame)
  const quality = document.getElementById('quality') as HTMLSelectElement
  quality.value = 'ultra'
  quality.dispatchEvent(new Event('change'))
  const restart = document.getElementById('graphicsRestart') as HTMLButtonElement
  check(settings.textures === presets.ultra.textures && sheet() === before, 'pending texture setting escaped into a new map')
  check(restart.hidden && restart.disabled, 'reload available inside a match')
  inGame = false
  refresh()
  check(!restart.hidden && !restart.disabled, 'reload unavailable in lobby')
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
