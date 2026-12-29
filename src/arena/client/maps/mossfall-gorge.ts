import * as T from 'three'
import { random } from '../../../shared/world.ts'
import { Batch, shaded, type V } from '../batch.ts'
import { clock, type Mirror } from '../pbr.ts'
import { daylight, minimal, sky, tau } from './surfaces.ts'

const bark = 0x583828, spruce = [0x104945, 0x1d6851, 0x418448, 0x76a443]
type Dice = () => number

// Old-growth cedars with staggered boughs, raised roots and bright new tips.
export function cedar(b: Batch, x: number, y: number, z: number, h: number, r: Dice) {
  const radius = h * .038, lean = (r() - .5) * h * .08
  const point = (k: number, a = 0, d = 0): V => [x + lean * k + d * Math.cos(a), y + h * k, z + d * Math.sin(a)]
  b.tube(point(-.29), point(.9), radius * 1.4, bark, 5, radius * .27)
  if (!minimal) for (let j = 0; j < 5; j++) {
    const a = tau * j / 5
    b.tube(point(.14), point(-.11, a, radius * 4), radius * .62, 0x492e24, 4, radius * .26)
  }
  const brightness = .65 + r() * .62
  for (let j = 0; j < 4; j++) {
    const k = .29 + j * .155, d = h * (.21 - .03 * j)
    const n = minimal ? 6 : 10, shade = shaded(spruce[j], brightness)
    const tips = Array.from({ length: n }, (_, i) =>
      point(k + (i % 2 ? -.045 : .043) * r(), i * tau / n + j, d * (.78 + r() * .4)))
    for (let i = 0; i < n; i++) {
      const next = tips[(i + 1) % n]
      b.tri(tips[i], next, point(k + .29), shade)
      b.tri(next, tips[i], point(k + .03), 0x174435)
    }
  }
}

export function ferns(b: Batch, [x, y, z]: V, scale: number, r: Dice) {
  const phase = r() * tau
  for (let i = 0; i < 7; i++) {
    const a = phase + i * 2.4, len = scale * (.58 + r() * .62)
    const p = (u: number, v: number, h: number): V => [
      x + len * (u * Math.cos(a) + v * Math.sin(a)), y + len * h,
      z + len * (u * Math.sin(a) - v * Math.cos(a)),
    ]
    for (const s of [-1, 1]) {
      const middle = p(.36, s * .14, .41)
      b.tri(p(0, 0, 0), middle, p(.36, 0, .5), s > 0 ? 0x548827 : 0x3c701c)
      b.tri(p(.36, 0, .5), middle, p(.81, 0, i % 3 ? .27 : .89), s > 0 ? 0xbfdc4d : 0x8ebf34)
    }
  }
}

// The same material draws the creek and the descending water. Vertical
// ribbons have much faster flow and turn to white foam as they hit the pool.
function current(scene: T.Scene, falls: Batch, mirror: Mirror) {
  falls.quad([-92, 0, 92], [92, 0, 92], [92, 0, -92], [-92, 0, -92], 0x168f90)
  const water = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  water.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { time: clock, reflection: mirror.map, size: mirror.size, power: mirror.power })
    shader.vertexShader = 'varying vec3 channel;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nchannel=position;')
    shader.fragmentShader = 'varying vec3 channel; uniform float time, power; uniform vec2 size; uniform sampler2D reflection;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=channel.xz;
        if(channel.y>.001) {
          float streak=sin(dot(p,vec2(18.,17.))+sin(channel.y*.6+time*4.));
          float flow=sin(channel.y*2.7+time*11.+streak*2.);
          float froth=1.-smoothstep(.5,3.,channel.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.89,1.,.94),max(froth,smoothstep(1.,1.88,streak+flow)));
        } else {
          vec2 ripple=sin(p*vec2(4.,5.)+sin(p.yx*2.+time)+time*1.6);
          float sun=sin(p.y*8.+ripple.x*2.+time)+ripple.y;
          diffuseColor.rgb*=.93+.16*sun+.13*sin(p.x+time);
          if(power>0.) {
            vec2 st=gl_FragCoord.xy/size;
            diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(reflection,vec2(1.-st.x,st.y)+ripple*.009).rgb,.31);
          }
          diffuseColor.rgb+=vec3(.23,.46,.42)*smoothstep(1.76,1.95,sun);
        }`)
  }
  const mesh = falls.mesh(water, false)
  mesh.name = 'paving'
  scene.add(mesh)
}

function cascade(b: Batch, falls: Batch, x: number, z: number, h: number, w: number, angle: number, r: Dice) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const p = (u: number, y: number, v: number): V => [x + u * c + v * s, y, z + v * c - u * s]
  b.box(p(0, h / 2 - 1, -5.2), [w + 1.4, h + 1.6, 10], 0x425651, [0, angle, 0])
  for (const side of [-1, 1]) {
    b.rock(p(side * (w / 2 + 2.3), 2, -3), [3.75, h * 1.29, 5], 0x43565a, [0, angle, 0])
    b.rock(p(side * (w / 2 + 1.9), h, -2.9), [3.5, 1.1, 4.8], 0x55833b, [0, angle, 0])
  }
  const n = Math.ceil(w * 4), lip = Array.from({ length: n + 1 }, () => 1.2 + r() * .39)
  for (let i = 0; i < n; i++) {
    const l = (i / n - .5) * w, u = l + w / n, reach = lip[i], next = lip[i + 1]
    const tint = shaded(0x81dfdd, .64 + r() * .62)
    falls.quad(p(l, h, -3), p(u, h, -3), p(u, h, 0), p(l, h, 0), tint)
    falls.quad(p(l, h, 0), p(u, h, 0), p(u, h - 1, next), p(l, h - 1, reach), tint)
    falls.quad(p(l, h - 1, reach), p(u, h - 1, next), p(u, -.1, next + 1), p(l, -.1, reach + 1), tint)
    b.rock(p(l, .25, reach + 1), [1.2, .55 + r(), 1.1], 0xcdffef, [0, angle, 0])
    if (!minimal) b.rock(p(l, .02, reach + 2 + r()), [.75, .15, .82], 0x89e5d2)
  }
}

export function gorge(scene: T.Scene, mirror: Mirror) {
  const sun: V = [-33, 85, 35]
  scene.background = new T.Color(0xc2eee4)
  scene.fog = new T.FogExp2(0xaddecf, .0205)
  daylight(scene, sun, 63, 0xffedbb, 0xe3fff7, 0x93b8b4)
  sky(scene, {
    horizon: 0xffefc0, middle: 0x89dcdb, zenith: 0x317cb4, sun: new T.Vector3(...sun),
    light: new T.Color(1.15, 1, .8), shade: new T.Color(.32, .58, .6), bounce: new T.Color(.4, .55, .51),
    cover: .35, base: 1200, top: 2980, veil: .38, disc: new T.Color(1, .91, .65), glow: .93,
  })
  const b = new Batch(), falls = new Batch(), r = random(893013)
  b.chamfer = false
  // The central ridge divides two channels. As the player travels upstream
  // the shoulders of the valley rise to meet the crossing at the head.
  function bank(x: number, z: number, height: number, width: number) {
    b.rock([x, -2, z], [width, height + 3, width], shaded(0x405759, .74 + r() * .56), [0, r(), 0], minimal ? 0 : 1)
    b.rock([x, height * .71, z], [width * .8, height * .32, width * .8], shaded(0x4a7f39, .72 + r() * .66), [0, r(), 0])
    for (let j = 0; j < (minimal ? 1 : 3); j++) {
      const a = tau * r(), d = width * .45 * r()
      cedar(b, x + d * Math.sin(a), height * .84, z + d * Math.cos(a), 7 + r() * 14, r)
    }
  }
  for (let i = 0; i < 14; i++) {
    const z = -21 + 5.6 * i
    bank(r() * 2 - 1, z, 10 + r() * 11, 10)
    for (const s of [-1, 1]) bank(s * (41 + r() * 4), z - 19, 9 + r() * 18, 13)
  }
  for (let i = -5; i <= 5; i++) {
    bank(i * 8, Math.abs(i) < 2 ? -60 : -53, 12 + r() * 13, 12)
    bank(i * 8, 63, 6 + r() * 11, 12)
  }
  for (let i = 0; i < 35; i++) {
    const a = tau * i / 35
    b.rock([Math.sin(a) * 77, -4, Math.cos(a) * 84], [20, 26 + r() * 35, 22], 0x376565, [0, a, 0])
  }
  cascade(b, falls, -12, 10, 18, 6.5, -.68, r)
  cascade(b, falls, -35, -8, 12, 5, 1.2, r)
  cascade(b, falls, 1, -47, 24, 12, 0, r)
  cascade(b, falls, 34, -10, 16, 6, -1.3, r)
  cascade(b, falls, 22, 31, 26, 10, Math.PI, r)
  scene.add(b.mesh())
  current(scene, falls, mirror)
}
