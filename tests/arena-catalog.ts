// Optional headless WebGL sweep. Run with node tests/arena-render.mjs --catalog.
import * as T from 'three'
import { COLLECTIONS, SKINS } from '../src/arena/skins.ts'
import { illustration, previewModel } from '../src/arena/client/arms.ts'
import { getCrateThumbnail } from '../src/arena/client/locker-preview.ts'
import { prepare } from '../src/arena/client/pbr.ts'

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message)
}

function run() {
  const renderer = new T.WebGLRenderer()
  prepare(renderer)
  const crates = COLLECTIONS.map(getCrateThumbnail)
  check(new Set(crates).size === COLLECTIONS.length, 'duplicate crate appearance')

  const pictures = new Set<string>()
  const memory = renderer.info.memory
  let baseline: typeof memory | undefined
  for (const skin of SKINS) {
    const url = illustration(renderer, skin.weapon, skin.id)
    check(url.startsWith('data:image/png') && url.length > 1000, skin.id + ' is blank')
    check(!pictures.has(url), skin.id + ' duplicates another thumbnail')
    pictures.add(url)
    baseline ??= { ...memory }
    check(memory.geometries === baseline.geometries && memory.textures === baseline.textures,
      skin.id + ' left a model or texture in the thumbnail renderer')
    if (skin.weapon !== 'knife') continue
    const { piece, dispose } = previewModel(skin, 'close')
    const blade = piece.getObjectByName('enamel') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    check(blade.material.map && blade.material.emissiveMap, skin.id + ' missing art or glow')
    const uv = blade.geometry.getAttribute('uv')
    check(Array.from(uv.array).every(n => n >= 0 && n <= 1), skin.id + ' has clipped UVs')
    dispose()
  }
  const gl = renderer.getContext()
  check(gl.getError() === gl.NO_ERROR && !gl.isContextLost(), 'WebGL error')
}

const result = document.getElementById('result')!
const errors: string[] = []
console.error = (...args) => errors.push(args.join(' '))
try {
  run()
  result.textContent = errors.length ? errors.join('\n') : 'PASS'
} catch (error) { result.textContent = [...errors, String(error)].join('\n') }
