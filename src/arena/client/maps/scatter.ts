import * as T from 'three'
import { Batch } from '../../../client/art/batch.ts'
import { LEAF } from '../../../client/art/surface.ts'
import { palm } from '../../../client/art/flora.ts'
import { random } from '../../../shared/world.ts'
import type { ArenaMap } from '../../map.ts'
import { load } from '../graphics.ts'
import { clock, physical } from '../pbr.ts'
import { tau } from './surfaces.ts'

// Procedural scenery drawn with GPU instancing: one draw call per species, with
// position, turn, size and tint varied per copy. None of it is solid. Anything
// inside the arena lies flat on the ground so it can never hide a player.
type Place = { x: number; y: number; z: number; turn: number; size: [number, number, number]; tint?: number }
const at = new T.Object3D(), color = new T.Color()
function scatter(scene: T.Scene, model: Batch, places: Place[], shadows = false, material?: T.Material) {
  if (!places.length) return
  const { geometry, material: own } = model.mesh(material, false)
  const mesh = new T.InstancedMesh(geometry, own as T.Material, places.length)
  places.forEach((p, i) => {
    at.position.set(p.x, p.y, p.z)
    at.rotation.set(0, p.turn, 0)
    at.scale.set(...p.size)
    at.updateMatrix()
    mesh.setMatrixAt(i, at.matrix)
    mesh.setColorAt(i, color.set(p.tint ?? 0xffffff))
  })
  mesh.castShadow = shadows
  mesh.receiveShadow = true
  mesh.computeBoundingSphere()
  scene.add(mesh)
}
const even = (n: number): [number, number, number] => [n, n, n]

export type Hill = { center: [number, number, number]; size: [number, number, number]; turn: number }
/** Points on a faceted hill, found by casting straight down onto it. */
function slopes(hills: Hill[], each: number, r: () => number, steepest = .45) {
  const found: { x: number; y: number; z: number }[] = [], ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0)
  const rock = new T.Mesh(new T.IcosahedronGeometry(1, 0), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  for (const h of hills) {
    rock.position.set(...h.center)
    rock.scale.set(...h.size)
    rock.rotation.y = h.turn
    rock.updateMatrixWorld()
    for (let i = 0; i < each; i++) {
      const a = r() * tau, d = Math.sqrt(r()) * .95
      ray.set(new T.Vector3(h.center[0] + Math.cos(a) * d * h.size[0], 90, h.center[2] + Math.sin(a) * d * h.size[2]), down)
      const hit = ray.intersectObject(rock)[0]
      if (hit?.normal && hit.point.y > -1.5 && Math.abs(hit.normal.y) > steepest) found.push(hit.point)
    }
  }
  return found
}
// Small litter gathers along the foot of walls and crates, clear of the lanes.
function edges(map: ArenaMap, count: number, r: () => number, reach: number) {
  const list: { x: number; z: number }[] = [], ground = map.solids.filter(s => !s.base && s.kind !== 'step')
  while (list.length < count) {
    const s = ground[Math.floor(r() * ground.length)], side = Math.floor(r() * 4), out = r() ** 2.4 * reach + .03, t = r() - .5
    const x = s.x + (side < 2 ? t * s.w : (side === 2 ? 1 : -1) * (s.w / 2 + out))
    const z = s.z + (side < 2 ? (side ? 1 : -1) * (s.d / 2 + out) : t * s.d)
    if (Math.abs(x) > map.width / 2 || Math.abs(z) > map.length / 2) continue
    if (map.solids.some(b => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2)) continue
    list.push({ x, z })
  }
  return list
}

/** A living sea: swell, ripples and sun glitter from the shared lighting. */
export function sea(scene: T.Scene, size: number, y: number) {
  const m = new T.MeshStandardMaterial({ color: 0x0b7f97, roughness: .11, metalness: 0 })
  m.onBeforeCompile = shader => {
    shader.uniforms.time = clock
    const swell = `
      uniform float time;
      float swell(vec2 p){return sin(p.x*.31+p.y*.17+time*.9)*.16+sin(p.y*.42-p.x*.21+time*1.15)*.12+sin(p.x*.93+p.y*.71-time*1.7)*.05;}`
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;' + swell)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea=vec2(position.x,-position.y);transformed.z+=swell(vSea);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;uniform mat3 normalMatrix;' + swell + `
      float seaHash(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
      float seaNoise(vec2 p){vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(seaHash(c),seaHash(c+vec2(1.,0.)),f.x),mix(seaHash(c+vec2(0.,1.)),seaHash(c+1.),f.x),f.y);}
      float chop(vec2 p){return swell(p)+seaNoise(p*1.3+time*.5)*.16+seaNoise(p*3.1-time*.8)*.07+seaNoise(p*7.7+time*1.3)*.025;}`)
      .replace('#include <normal_fragment_maps>', `
        float h=chop(vSea);
        vec2 g=vec2(chop(vSea+vec2(.06,0.)),chop(vSea+vec2(0.,.06)))-h;
        normal=normalize(normalMatrix*normalize(vec3(-g.x/.06,g.y/.06,1.)));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float top=chop(vSea);
        // Light passing through thin crests turns them green, then they break white.
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.62,.52),smoothstep(.12,.42,top)*.7);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.97,.95),smoothstep(.4,.52,top+seaNoise(vSea*2.4+time*.3)*.1)*.75);`)
  }
  const mesh = new T.Mesh(new T.PlaneGeometry(size, size, 150, 150), m)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  mesh.receiveShadow = true
  scene.add(mesh)
}

export function harborScenery(scene: T.Scene, map: ArenaMap, hills: Hill[]) {
  if (!physical || !load().scenery) return
  const r = random(60217)
  const woods = slopes(hills, 95, r)
  const tree = new Batch()
  tree.chamfer = false
  tree.tube([0, -.6, 0], [0, 1.4, 0], .14, 0x5f4a30, 6, .09)
  for (const [y, k] of [[1.5, .95], [2.15, .8], [2.75, .5]]) tree.matter([.35, 0, 0]).rock([(k - .8) * .4, y, 0], [k, k * .72, k], 0xffffff, [0, k * 5, 0])
  const pine = new Batch()
  pine.chamfer = false
  pine.tube([0, -.6, 0], [0, 1, 0], .12, 0x4d3a28, 6)
  for (let i = 0; i < 4; i++) pine.matter([.25, 0, 0]).tube([0, .5 + i * .72, 0], [0, 1.6 + i * .72, 0], 1 - i * .2, 0xffffff, 7, .06)
  const greens = [0x4b8f4a, 0x62a04c, 0x3c7f4f, 0x7fae4e, 0x55935e]
  const grown = (p: { x: number; y: number; z: number }, low: number, high: number): Place => {
    const s = low + r() * (high - low)
    return { ...p, turn: r() * tau, size: [s, s * (.85 + r() * .4), s], tint: greens[Math.floor(r() * 5)] }
  }
  scatter(scene, tree, woods.filter((_, i) => i % 3).map(p => grown(p, .7, 1.5)))
  scatter(scene, pine, woods.filter((_, i) => i % 3 === 0).map(p => grown(p, .8, 1.7)))
  // A white village climbs the slopes behind the harbor.
  const villa = new Batch()
  villa.box([0, .7, 0], [2, 2.6, 2.4], 0xffffff)
  villa.box([0, 2.06, 0], [2.2, .14, 2.6], 0xc0573a)
  for (const s of [-1, 1]) {
    villa.quad([s * 1.1, 2.1, -1.3], [s * 1.1, 2.1, 1.3], [0, 2.85, 1.3], [0, 2.85, -1.3], 0xc9532f)
    villa.tri([-1.02, 2.1, s * 1.2], [1.02, 2.1, s * 1.2], [0, 2.8, s * 1.2], 0xf3e2c4)
    for (const z of [-.6, .6]) villa.box([s * 1.01, 1.1, z], [.05, .7, .44], 0x2a5a78)
    for (const x of [-.5, .5]) villa.box([x, 1.1, s * 1.21], [.44, .7, .05], 0x2a5a78)
  }
  scatter(scene, villa, slopes(hills, 7, r, .62).map(p => ({ ...p, turn: Math.atan2(p.x, p.z) + (r() - .5), size: even(.8 + r() * .7),
    tint: [0xfff6e4, 0xffe2b8, 0xf7c9a4, 0xffffff][Math.floor(r() * 4)] })))
  const boat = new Batch()
  boat.rock([0, .1, 0], [.8, .55, 2.6], 0xffffff, [0, 0, 0], 1).tube([0, 0, -.2], [0, 5.4, -.2], .06, 0x82492c, 8)
  boat.matter([.9, 0, 0]).tri([0, .9, 0], [0, 5.2, -.15], [0, .9, 2.3], 0xfff6e0).tri([0, 1, -.45], [0, 4.5, -.3], [0, 1, -2.1], 0xffe7bd)
  scatter(scene, boat, Array.from({ length: 34 }, () => {
    const a = r() * tau, d = 31 + r() * 27
    return { x: Math.cos(a) * d, y: -2.05, z: Math.sin(a) * d, turn: r() * tau, size: even(.6 + r() * .7), tint: [0xffffff, 0x3d83a3, 0xd9603e, 0xf0c05a][Math.floor(r() * 4)] }
  }))
  const fan = new Batch()
  palm(fan, [0, 0, 0], 6, random(9), true)
  scatter(scene, fan, Array.from({ length: 46 }, (_, i) => {
    const a = i / 46 * tau + r() * .1, d = 47 + r() * 9
    return { x: Math.cos(a) * d, y: -2.2, z: Math.sin(a) * d, turn: r() * tau, size: even(.8 + r() * .8) }
  }))
  // Weeds, pebbles and blossom swept against the stonework.
  const weed = new Batch()
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, l = .5 + i % 3 * .3
    weed.matter(LEAF).tri([Math.cos(a) * .12, 0, Math.sin(a) * .12], [-Math.cos(a) * .12, 0, -Math.sin(a) * .12], [Math.cos(a + 1) * l, 1 - l * .4, Math.sin(a + 1) * l], 0xffffff)
  }
  scatter(scene, weed, edges(map, 900, r, .07).map(p => ({ ...p, y: 0, turn: r() * tau, size: even(.05 + r() * .06), tint: greens[Math.floor(r() * 5)] })), true)
  const pebble = new Batch().rock([0, .15, 0], [1, .5, .8], 0xffffff)
  scatter(scene, pebble, edges(map, 1300, r, .5).map(p => ({ ...p, y: 0, turn: r() * tau, size: even(.008 + r() * .016), tint: [0xb79c7c, 0xd8c3a0, 0x8f7c66][Math.floor(r() * 3)] })), true)
  const petal = new Batch().matter(LEAF).quad([-1, .12, -.6], [1, .02, -.6], [1, .14, .6], [-1, .03, .6], 0xffffff)
  scatter(scene, petal, edges(map, 1100, r, 1.1).map(p => ({ ...p, y: .004, turn: r() * tau, size: even(.018 + r() * .016), tint: [0xf4668c, 0xe23c67, 0x7fae4e, 0xc9963f][Math.floor(r() * 4)] })))
}

export function foundryScenery(scene: T.Scene, map: ArenaMap, lights: Batch) {
  if (!physical || !load().scenery) return
  const r = random(7741)
  // An endless works: sheds, tanks, stacks and container rows out to the haze.
  const ring = (count: number, near: number, far: number, size: (d: number) => [number, number, number], tints: number[], y = -.2) =>
    Array.from({ length: count }, (): Place => {
      const a = r() * tau, d = near + Math.sqrt(r()) * (far - near)
      return { x: Math.cos(a) * d * .92, y, z: Math.sin(a) * d, turn: Math.floor(r() * 4) * Math.PI / 2, size: size(d), tint: tints[Math.floor(r() * tints.length)] }
    })
  const shed = new Batch()
  shed.box([0, .5, 0], [1, 1, 1.5], 0xffffff)
  shed.box([0, 1.01, 0], [1.05, .05, 1.55], 0x374254)
  for (let i = 0; i < 3; i++) shed.box([0, 1.1, -.5 + i * .5], [.9, .16, .13], 0x4f6171, [.5, 0, 0])
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) shed.box([s * .505, .62, -.6 + i * .24], [.02, .24, .15], i % 3 ? 0x2b3a4c : 0xffc574)
  scatter(scene, shed, ring(150, 66, 104, () => [8 + r() * 9, 5 + r() * 9, 8 + r() * 6], [0x8e7a78, 0x77808c, 0x9c6b5c, 0x66707e]))
  const stack = new Batch()
  stack.tube([0, 0, 0], [0, 1, 0], .062, 0xffffff, 14, .038)
  for (const y of [.55, .78, .97]) stack.tube([0, y, 0], [0, y + .035, 0], .062, 0xc34c34, 14)
  scatter(scene, stack, ring(38, 70, 106, () => { const h = 18 + r() * 20; return [h * .9, h, h * .9] }, [0xd8b59a, 0xa88a80, 0xc9a68e]))
  const tank = new Batch()
  tank.tube([0, 0, 0], [0, .8, 0], .5, 0xffffff, 24).tube([0, .8, 0], [0, .95, 0], .5, 0xffffff, 24, .1)
  for (const y of [.25, .55, .8]) tank.hoop([0, y, 0], .505, .012, 0x4f6171, [Math.PI / 2, 0, 0], 24)
  scatter(scene, tank, ring(56, 60, 96, () => { const s = 6 + r() * 6; return [s, s * (.7 + r() * .6), s] }, [0xaab8bd, 0xc7bba7, 0x8fa3ad]))
  const box = new Batch()
  box.box([0, .5, 0], [1, 1, 1], 0xffffff)
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) box.box([s * .502, .5, -.46 + i * .0836], [.02, .86, .035], 0xe2e2e2)
  const freight: Place[] = []
  for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 13; i++) {
    const high = Math.floor(r() * 4)
    for (let k = 0; k < high; k++) freight.push({ x: s * (57 + row * 3.1), y: -.13 + k * 2.6, z: -46 + i * 7.1, turn: 0, size: [2.5, 2.6, 6.2],
      tint: [0xb14d2b, 0x1d6f87, 0xc99a3c, 0x5d6b78, 0x7d8a5b, 0x9a3a34][Math.floor(r() * 6)] })
  }
  scatter(scene, box, freight)
  for (let i = 0; i < 90; i++) {
    const a = r() * tau, d = 62 + r() * 40
    lights.box([Math.cos(a) * d, 6 + r() * 12, Math.sin(a) * d], [.3, .3, .3], i % 4 ? 0xffd890 : 0xff5f3a)
  }
  const chip = new Batch().rock([0, .2, 0], [1, .55, .8], 0xffffff)
  scatter(scene, chip, edges(map, 2600, r, .8).map(p => ({ ...p, y: 0, turn: r() * tau, size: even(.008 + r() * .02), tint: [0x6b6a70, 0x8d8883, 0x4c4b52, 0x8a4c30][Math.floor(r() * 4)] })), true)
  const bolt = new Batch()
  bolt.tube([-1.6, .4, 0], [1.2, .4, 0], .32, 0x718692, 8).tube([1.2, .4, 0], [1.9, .4, 0], .7, 0x718692, 6)
  scatter(scene, bolt, edges(map, 260, r, 1).map(p => ({ ...p, y: 0, turn: r() * tau, size: even(.011 + r() * .008) })), true)
  const grass = new Batch()
  for (let i = 0; i < 7; i++) grass.matter(LEAF).tri([Math.cos(i * 2.4) * .1, 0, Math.sin(i * 2.4) * .1], [-Math.cos(i * 2.4) * .1, 0, -Math.sin(i * 2.4) * .1],
    [Math.cos(i * 1.7) * .6, .6 + i % 3 * .3, Math.sin(i * 1.7) * .6], 0xffffff)
  scatter(scene, grass, edges(map, 700, r, .06).map(p => ({ ...p, y: 0, turn: r() * tau, size: even(.06 + r() * .07), tint: [0x8d8a4a, 0x6f7a42, 0xa58d4e][Math.floor(r() * 3)] })), true)
}
