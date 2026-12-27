import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { PotatoResolution } from '../src/client/render-scale.ts'
import { Sea } from '../src/client/art/sea.ts'
import { goldheartArt } from '../src/client/art/goldheart.ts'
import { COAST_EXTENT } from '../src/shared/goldheart.ts'

test('Potato caps both games on large and high-DPI screens', () => {
  const scale = new PotatoResolution()
  for (const [w, h, dpr] of [[1280, 720, 1], [3840, 2160, 1], [1920, 1080, 2], [390, 844, 3]]) {
    const ratio = scale.pixelRatio(w, h, dpr)
    assert.ok(ratio > 0 && ratio < .6 * Math.min(dpr, 1.6))
    assert.ok(Math.floor(w * ratio) * Math.floor(h * ratio) <= 640 * 360)
  }
})

test('Potato responds to sustained frame drops, stays bounded and recovers gradually', () => {
  const scale = new PotatoResolution()
  const ratio = () => scale.pixelRatio(1280, 720, 1)
  const initial = ratio()
  for (const fps of [20, 60, 52, 58, 55, 30, 48]) assert.equal(scale.sample(fps), false)
  assert.ok(scale.sample(47))
  const reduced = ratio()
  assert.ok(reduced < initial)
  for (let i = 0; i < 30; i++) scale.sample(25)
  const floor = ratio()
  assert.ok(floor < reduced && floor * 1280 >= 352)
  for (let i = 0; i < 5; i++) scale.sample(60)
  assert.equal(ratio(), floor)
  for (let i = 0; i < 60; i++) scale.sample(60)
  assert.equal(ratio(), initial)
})

test('the lightweight ocean survives resizes and can switch back to full waves', () => {
  const sea = new Sea(new T.Scene(), true)
  const grid = sea.ocean.geometry, water = sea.ocean.material.fragmentShader
  let released = 0
  grid.addEventListener('dispose', () => released++)
  sea.setSimple(true)
  assert.equal(sea.ocean.geometry, grid)
  assert.equal(sea.clouds.children.length + sea.gulls.length, 0)
  sea.setSimple(false)
  assert.equal(released, 1)
  assert.ok(sea.clouds.visible && sea.gulls.length && sea.gulls.every(g => g.visible))
  assert.ok(sea.ocean.geometry.index!.count > 10 * grid.index!.count)
  assert.notEqual(sea.ocean.material.fragmentShader, water)
  sea.setSimple(true)
  assert.ok(!sea.clouds.visible && sea.gulls.every(g => !g.visible))
  assert.equal(sea.ocean.geometry.index!.count, grid.index!.count)
  assert.equal(sea.ocean.material.fragmentShader, water)
})

test('Potato restores detailed terrain before reaching the coast', () => {
  const island = goldheartArt(true), camera = new T.PerspectiveCamera()
  const lod = island.children.find(o => o instanceof T.LOD)!
  const vertices = (distance: number) => {
    camera.position.z = distance
    camera.updateMatrixWorld()
    lod.update(camera)
    let count = 0
    island.traverseVisible(o => { if (o instanceof T.Mesh) count += o.geometry.attributes.position.count })
    return count
  }
  const offshore = vertices(COAST_EXTENT + 200)
  assert.ok(offshore > 0 && vertices(COAST_EXTENT + 20) > 2 * offshore)
})
