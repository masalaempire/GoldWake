import * as T from 'three'
import { Batch, canvasTexture, shaded, unlit, type V } from '../batch.ts'
import { HIGHWATER } from '../../parkour.ts'
import { clock, type Mirror } from '../pbr.ts'
import { CLOTH } from '../surface.ts'
import { startup } from '../graphics.ts'
import { palm } from '../../../client/art/flora.ts'
import { random } from '../../../shared/world.ts'
import { cloudy, daylight, minimal, sky, tau } from './surfaces.ts'

const ivory = 0xffefd1, red = 0xe84532, indigo = 0x1b4568, ink = 0x16314b, gold = 0xffbd43, wood = 0x643023
const sun: V = [-38, 56, 31]
const islands = [[-14, -47, 1.3], [-46, 17, 1], [48, -22, 1.22], [13, 51, 1.5], [47, 34, .75], [-41, -38, .71]]
const boats = [
  [-42, -8, .85, 1.14, red], [21, -44, -.56, .85, indigo], [44, 12, 1.4, 1.25, red],
  ...(minimal ? [] : [[-20, 47, .44, 1.13, indigo], [6, -6, .75, .53, red]]),
]

// A shallow shelf around the islands, and contact shade under the piles and
// hulls, even when real-time shadows are off.
function shallows() {
  const size = minimal ? 512 : 1024
  const texture = canvasTexture(size, size, c => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, size, size)
    c.translate(size / 2, size / 2)
    c.scale(size / 144, size / 144)
    function pool(x: number, z: number, w: number, d: number, angle = 0, tint = '#136681') {
      c.save()
      c.translate(x, z)
      c.rotate(-angle)
      c.scale(w, d)
      const g = c.createRadialGradient(0, 0, .3, 0, 0, 1)
      g.addColorStop(0, tint)
      g.addColorStop(1, tint + '00')
      c.fillStyle = g
      c.fillRect(-1, -1, 2, 2)
      c.restore()
    }
    for (const { x, z, w, d } of HIGHWATER.solids) pool(x, z, w * 1.1, d * 1.1)
    for (const [x, z, angle, k] of boats) pool(x, z, k * 10, k * 4.7, angle)
    for (const [x, z, k] of islands) pool(x, z, k * 14, k * 12, 0, '#bfffc7')
  })
  const span = 350 / 144
  texture.repeat.set(span, span)
  texture.offset.setScalar((1 - span) / 2)
  texture.anisotropy = 1
  return texture
}

// Most of the view during a jump is water. Two swells move the surface and
// the ripples bend the same scenery reflection used in the other yards.
function lagoon(scene: T.Scene, mirror: Mirror) {
  const n = minimal ? 24 : 128
  const water = new T.MeshPhongMaterial({ color: 0x0ea4b2, map: shallows(), shininess: 96, specular: 0x97d8db })
  water.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { time: clock, reflected: mirror.map, size: mirror.size, power: mirror.power })
    const common = '#include <common>\nvarying vec2 vLagoon; uniform float time;'
    shader.vertexShader = shader.vertexShader.replace('#include <common>', common)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLagoon=position.xz;
        transformed.y+=.09*sin(position.x*.61+position.z*.21+time)+.06*cos(position.z*.82-time*1.31);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', common + '\nuniform sampler2D reflected; uniform vec2 size; uniform float power;')
      .replace('#include <map_fragment>', '')
      .replace('#include <normal_fragment_maps>', `
        vec2 p=vLagoon;
        vec2 swell=vec2(sin(p.x*.61+p.y*.21+time),cos(p.y*.82-time*1.31));
        vec2 wind=sin(p.yx*vec2(2.4,4.5)+p*vec2(2.,-1.2)+swell*3.+vec2(time,-time)*1.6);
        vec2 ripple=.084*swell+.043*wind+.018*sin(12.*p+3.*wind+time*2.);
        normal=normalize(mat3(viewMatrix)*vec3(ripple.x,1.,ripple.y));
        float foam=smoothstep(2.8,3.6,swell.x+swell.y+wind.x*.9+wind.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.66,.50),.45+.22*(swell.x+swell.y));
        #include <map_fragment>
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.76,.96,.88),foam*.8);`)
      .replace('#include <opaque_fragment>', `
        float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        vec3 skyLight=vec3(.38,.79,.92);
        if(power>0.){
          vec2 uv=gl_FragCoord.xy/size;
          skyLight=texture2D(reflected,vec2(1.-uv.x,uv.y)+ripple*.12).rgb;
        }
        outgoingLight=mix(outgoingLight,skyLight,.065+.53*edge*edge*edge);
        #include <opaque_fragment>`)
  }
  const mesh = new T.Mesh(new T.PlaneGeometry(350, 350, n, n).rotateX(-Math.PI / 2), water)
  mesh.name = 'paving' // Exclude the water itself from the mirror pass.
  mesh.receiveShadow = true
  scene.add(mesh)
}

function beacon(b: Batch, lit: Batch, x: number, z: number) {
  const p = (y: number, a = 0, r = 0): V => [x + r * Math.sin(a), y, z + r * Math.cos(a)]
  for (let i = 0; i < 7; i++) {
    const h = 2 + i * 3.5, r = 4.34 - .3 * i
    b.tube(p(h), p(h + 3.5), r, i % 2 ? red : ivory, 18, r - .3)
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + i * .23
      b.box(p(h + 1.65, a, r - .12), [.76, 1.55, .24], ink, [0, a, 0])
      b.box(p(h + 2.49, a, r - .16), [1.12, .18, .4], gold, [0, a, 0])
    }
  }
  b.tube(p(26.5), p(27.35), 2.35, ink, 18, 3.53)
  b.tube(p(27.35), p(27.6), 3.53, ivory, 18)
  b.hoop(p(28.78), 3.32, .081, ink, [Math.PI / 2, 0, 0], 24)
  lit.tube(p(27.6), p(30.66), 1.86, 0xffdb69, 12)
  for (let j = 0; j < 12; j++) {
    const a = tau * j / 12
    b.tube(p(27.5, a, 3.32), p(28.8, a, 3.32), .065, ink, 5)
    b.tube(p(27.5, a, 1.88), p(30.71, a, 1.88), .113, ink, 5)
  }
  b.tube(p(30.66), p(30.98), 2.54, ink, 18)
  b.tube(p(30.98), p(33.82), 2.66, red, 18, .22)
  b.tube(p(33.7), p(37), .11, ink)
  b.gem(p(34.2), [.56, .75, .56], gold)
  b.tri(p(37), [x + 4.6, 36.32, z + .8], p(35), red)
}

// A small fleet moored outside the playable span. Curved spinnakers, gilt
// gunwales, rigging and flags distinguish their silhouettes from the spars.
function sloop(b: Batch, x: number, z: number, angle: number, k: number, color: number) {
  const c = k * Math.cos(angle), s = k * Math.sin(angle)
  const p = (u: number, y: number, v = 0): V => [x + u * c + v * s, y * k, z + v * c - u * s]
  const ends = [-8, -6.5, -4, 0, 4, 6, 7]
  for (const side of [-1, 1]) {
    const plank = (i: number, y: number, wide: number) =>
      p(ends[i], y + (Math.abs(ends[i]) / 7) ** 4 * 1.09, [0, 1.3, 2, 2.5, 2.1, 1.8, 0][i] * side * wide)
    for (let i = 0; i < ends.length - 1; i++) {
      b.quad(plank(i, -1.8, .62), plank(i + 1, -1.8, .62), plank(i + 1, 1.55, 1), plank(i, 1.55, 1), ink)
      b.quad(plank(i, 1.55, 1), plank(i + 1, 1.55, 1), plank(i + 1, 2, 1.04), plank(i, 2, 1.04), color)
      b.quad(plank(i, 1.95, 1.04), plank(i + 1, 1.95, 1.04), plank(i + 1, 1.95, 0), plank(i, 1.95, 0), wood)
      b.tube(plank(i, 2, 1.04), plank(i + 1, 2, 1.04), .115 * k, gold, 5)
    }
    b.tube(p(0, 16), p(side * 7, 2.8), k * .044, wood, 4)
    b.tube(p(0, 14), p(.47, 2, side * 2.4), k * .044, wood, 4)
    const h = side < 0 ? 12.6 : 15
    const cloth = (j: number, u: number) =>
      p(side * (.15 + u * (6.65 - j * .74)), 3.38 + (h - 3.38) * j / 9, Math.sin(Math.PI * j / 9) * 1.1)
    b.matter(CLOTH)
    for (let j = 0; j < 9; j++)
      b.quad(cloth(j, 0), cloth(j, 1), cloth(j + 1, 1), cloth(j + 1, 0), j === 1 || (side < 0 && j === 4) ? color : ivory)
    b.matter()
  }
  b.tube(p(0, 1.4), p(0, 16.8), .19 * k, wood, 6, .096 * k)
  b.tube(p(-7, 3.4), p(6.9, 3.4), .094 * k, wood, 5)
  b.tri(p(0, 16.74), p(3.6, 16.24, .5), p(0, 15.6), color)
}

export function bay(scene: T.Scene, mirror: Mirror) {
  scene.background = new T.Color(0xade7ef)
  scene.fog = new T.FogExp2(0xbadfea, .0107)
  daylight(scene, sun, 48, 0xffe4bf, 0xfff5e3, 0x97cfed)
  sky(scene, {
    horizon: 0xffedde, middle: 0x64d8ec, zenith: 0x2767bf, sun: new T.Vector3(...sun),
    light: new T.Color(1.12, .99, .84), shade: new T.Color(.33, .51, .74), bounce: new T.Color(.42, .52, .62),
    cover: .52, base: 1180, top: 3050, veil: .36, disc: new T.Color(1, .86, .64), glow: .88,
  })
  lagoon(scene, mirror)
  const b = new Batch(), lit = new Batch(), r = random(59314)
  b.chamfer = false
  // Layered, green volcanic headlands leave a few lanes of open water.
  for (let i = 0; i < 42; i++) {
    const a = i * tau / 42, range = 79 + r() * 33, x = Math.cos(a) * range, z = Math.sin(a) * range
    const h = 10 + (Math.cos(a * 6) * .5 + .5) * r() * 34
    b.rock([x, -6, z], [14, h, 13], 0x547e8e, [0, a, 0])
    b.rock([x, h * .46 - 5, z], [11, h * .59, 10], shaded(0x49915e, .77 + r() * .45), [0, a, 0])
  }
  for (const [x, z, k] of islands) {
    b.rock([x, -.8, z], [10 * k, 3.4 * k, 8 * k], 0xf9dc9d, [0, r(), 0], 1)
    b.rock([x, -.7, z], [8 * k, 4.07 * k, 7 * k], 0x63a648, [0, r(), 0], 1)
    if (!minimal) for (let i = 0; i < 9; i++) {
      const a = i * tau / 9, u = x + k * 7 * Math.cos(a), v = z + k * 6 * Math.sin(a)
      b.rock([u, 0, v], [2.1 * k, 1 + r() * 3, 2.1 * k], i % 2 ? 0x6c787c : 0x948673, [r(), a, 0])
      if (i % 2) palm(b, [u, 1, v], (6 + 5 * r()) * k, r, false)
    }
  }
  beacon(b, lit, -14, -47)
  for (const [x, z, angle, k, color] of boats) sloop(b, x, z, angle, k, color)
  for (let j = 0; j < 12; j++) {
    const a = j * tau / 12, x = 104 * Math.cos(a), z = 104 * Math.sin(a), y = 20 + r() * 21
    if (!cloudy() && !minimal) for (let k = -2; k <= 2; k++)
      lit.rock([x - k * 5 * Math.sin(a), y + r(), z + k * 5 * Math.cos(a)], [8, 8 - 2.7 * Math.abs(k), 7],
        k % 2 ? 0xfff7de : 0xe3f2fb, [0, a, 0], 1)
    if (startup.scenery === 1) for (let k = 0; k < 3; k++) {
      const u = x * .5 + k * 1.92, v = z * .5 + k * 1.54, h = y * .62 + k * .72
      for (const side of [-1, 1]) lit.tri([u, h, v], [u + side * .55, h + .3, v + .27],
        [u + side * .97, h + .21, v + .47], ink)
    }
  }
  scene.add(b.mesh(undefined, false), lit.mesh(unlit, false))
}
