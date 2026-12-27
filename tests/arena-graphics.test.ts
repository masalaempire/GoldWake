import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { antialiasing, choices, load, presets, presetOf, startup } from '../src/arena/client/graphics.ts'
import { Smoke } from '../src/arena/client/smoke.ts'
import { chargedLacquer, lacquer } from '../src/arena/client/pbr.ts'
import { disposeYard } from '../src/arena/client/world.ts'
import { base } from '../src/arena/client/batch.ts'
import { twoSidedShadows } from '../src/arena/client/surface.ts'
import { Reflection } from '../src/arena/client/mirror.ts'
import type { Hazard } from '../src/arena/protocol.ts'

test('desktop and touch defaults are bounded, while explicit preferences and old quality survive', () => {
  assert.equal(presetOf(load(undefined, false)), 'balanced')
  assert.equal(presetOf(load(undefined, true)), 'low')
  const store = (value: string, legacy = '') => ({ getItem: (key: string) => key === 'gw:fps:quality' ? legacy : value })
  assert.equal(presetOf(load(store('bad json', '1'), false)), 'high')
  assert.equal(presetOf(load(store('{"textures":999999,"smoothing":-1}', '.6'), false)), 'low')
  for (const [name, preset] of Object.entries(presets)) {
    const selection = load(store(JSON.stringify(preset)), true)
    assert.equal(presetOf(selection), name)
    assert.deepEqual(Object.keys(selection).sort(), Object.keys(choices).sort())
  }
  const menu = { ...startup }
  Object.assign(menu, presets.ultra)
  assert.equal(startup.textures, 2048)
  assert.equal(menu.textures, 8192)
})

test('Potato reduces the cost of Low without changing the default presets', () => {
  const { potato, low } = presets
  assert.ok(potato.scale < low.scale && potato.textures < low.textures)
  assert.ok(potato.scenery < low.scenery && potato.smoke < low.smoke)
  assert.deepEqual(antialiasing(potato.smoothing), { samples: 0, fxaa: false })
  for (const key of ['materials', 'shadows', 'characters', 'reflections', 'fog', 'clouds', 'occlusion', 'lamps', 'bloom', 'grade'] as const)
    assert.equal(potato[key], 0, key)
  assert.equal(presetOf({ ...potato, scale: .5 }), undefined)
})

const camera = new T.PerspectiveCamera()
function hazard(id: number): Hazard {
  return { kind: 'cloud', id, x: 0, y: 0, z: -id, until: 10000 }
}
function layers(smoke: Smoke, now: number, steps = 12) {
  const passes: { id: number; size: number; alpha: number }[][] = []
  smoke.render(now, camera, {
    overlay(quad) {
      const u = (quad.material as T.ShaderMaterial).uniforms
      passes.push(Array.from({ length: u.count.value }, (_, i) => ({
        id: u.clouds.value[i].w, size: u.states.value[i].x, alpha: u.states.value[i].y,
      })))
      return true
    },
  }, steps)
  return passes
}

test('warm-up smoke is composited in batches without dropping distant clouds', () => {
  const smoke = new Smoke(new T.Data3DTexture())
  const clouds = Array.from({ length: 23 }, (_, i) => hazard(23 - i))
  smoke.update(250, 500, clouds)
  const passes = layers(smoke, 250)
  assert.deepEqual(passes.map(p => p.length), [3, 10, 10])
  assert.deepEqual(passes.reverse().flat().map(c => c.id), Array.from({ length: 23 }, (_, i) => i + 1))
  assert.ok(passes.flat().every(c => c.size === 1 && c.alpha === 1))
  smoke.clear()
  assert.deepEqual(layers(smoke, 250), [])
})

test('flasks provide cover immediately and leave only faint wisps on expiry at every detail level', () => {
  for (const [steps] of choices.smoke) {
    const smoke = new Smoke(new T.Data3DTexture())
    smoke.update(0, 0, [hazard(1)])
    const first = layers(smoke, 0, steps)[0][0]
    assert.ok(first.size < 1)
    assert.equal(first.alpha, 1)
    assert.equal(layers(smoke, 320, steps)[0][0].size, 1)
    smoke.update(10000, 10000, [])
    const opacity = (ms: number) => layers(smoke, 10000 + ms, steps)[0][0].alpha
    assert.ok(opacity(0) <= .16 && opacity(0) > opacity(400))
    assert.ok(opacity(400) > 0 && opacity(400) < .05)
    smoke.update(10850, 10850, [])
    assert.deepEqual(layers(smoke, 10850, steps), [])
  }
})

test('first-person firing pulses stay independent while sharing finish textures', () => {
  const preview = lacquer(2.6, true)
  preview.map = new T.Texture()
  const a = new T.Uniform(0), b = new T.Uniform(0)
  function compile(pulse: T.Uniform<number>) {
    const m = chargedLacquer(preview, pulse)
    assert.notEqual(m, preview)
    assert.equal(m.map, preview.map)
    const shader = { uniforms: {}, fragmentShader: T.ShaderLib.physical.fragmentShader } as Parameters<T.Material['onBeforeCompile']>[0]
    m.onBeforeCompile(shader, {} as T.WebGLRenderer)
    return shader.uniforms.charge
  }
  const one = compile(a), two = compile(b)
  a.value = .7
  assert.equal(one.value, .7)
  assert.equal(two.value, 0)
})

test('reflection targets reuse matching sizes and follow the selected MSAA mode', () => {
  const mirror = new Reflection()
  for (const mode of [0, 1, 2, 3] as const) {
    const aa = antialiasing(mode)
    assert.equal(aa.fxaa, mode === 1 || mode === 3)
    mirror.resize(800, 600, .5, aa.samples)
    const tex = mirror.shared.map.value!
    assert.equal(tex.renderTarget?.samples, mode >= 2 ? 4 : 0)
    mirror.resize(800, 600, .5, aa.samples)
    assert.equal(mirror.shared.map.value, tex)
  }
  mirror.resize(800, 600, 0, 0)
  assert.equal(mirror.shared.map.value, null)
  assert.notEqual(twoSidedShadows, T.ShaderChunk.shadowmap_vertex)
})

test('discarding a large yard releases its packed render target once and preserves shared materials', () => {
  const scene = new T.Scene(), target = new T.WebGLRenderTarget(16, 16)
  let released = 0, shared = 0
  target.addEventListener('dispose', () => released++)
  base.material.addEventListener('dispose', () => shared++)
  const packed = new T.MeshStandardMaterial({ roughnessMap: target.texture, aoMap: target.texture })
  scene.add(new T.Mesh(new T.BoxGeometry(), packed), new T.Mesh(new T.BoxGeometry(), base.material))
  disposeYard(scene)
  assert.equal(released, 1)
  assert.equal(shared, 0)
})
