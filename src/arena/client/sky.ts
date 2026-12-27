import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { flat, noise, scatter } from './volume.ts'

/** The weather over one map. Heights and distances are meters. */
export type Weather = {
  horizon: number; middle: number; zenith: number
  sun: T.Vector3; light: T.Color; shade: T.Color; bounce: T.Color
  cover: number; base: number; top: number; veil: number
  disc: T.Color; glow: number
}

const gradient = `
  uniform vec3 horizon;
  uniform vec3 middle;
  uniform vec3 zenith;
  vec3 air(float y) {
    float k = max(y, 0.);
    return mix(mix(horizon, middle, min(1., k * 3.8)), zenith, min(1., pow(k, 1.2) * 1.65));
  }
`
// The sheet spans the whole horizon by the upper hemisphere, with more rows
// low in the sky, where a player on the ground is looking.
const cloudShader = `
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform vec3 sun;
  uniform vec3 light;
  uniform vec3 shade;
  uniform vec3 bounce;
  uniform float cover;
  uniform float base;
  uniform float top;
  uniform float veil;
  uniform vec2 wind;
  uniform float age;
  varying vec2 vUv;
  ${gradient}
  ${scatter}
  const float R = 160000.;
  float remap(float v, float a, float b) { return clamp((v - a) / (b - a), 0., 1.); }
  float density(vec3 p, bool fine) {
    float h = (length(p + vec3(0., R, 0.)) - R - base) / (top - base);
    if (h <= 0. || h >= 1.) return 0.;
    vec2 q = p.xz + wind;
    // Broad weather decides where the clouds stand and how tall they grow.
    float weather = texture(noise, vec3(q / 21000., .37)).a * .62 + texture(noise, vec3(q / 7600., .71)).a * .38;
    float here = smoothstep(1. - cover, 1.3 - cover, weather);
    if (here <= 0.) return 0.;
    float tall = mix(.3, 1., here), shape = smoothstep(0., .08, h) * (1. - smoothstep(tall * .45, tall, h));
    vec3 w = vec3(q.x, p.y - age * 1.5, q.y);
    float body = (texture(noise, w / 5200.).r * .55 + texture(noise, w / 3300.).g * .6) * shape;
    float d = remap(body, 1. - here * .86, 1.) * here;
    if (d <= 0. || !fine) return d;
    float wisps = texture(noise, w / 1500.).g * .62 + texture(noise, w / 610.).g * .38;
    // Ragged below, cauliflower heads above.
    return remap(d, mix(1. - wisps, wisps, clamp(h * 5., 0., 1.)) * .62 * (1. - d * .6), 1.);
  }
  void main() {
    float turn = vUv.x * 6.2831853, rise = pow(vUv.y, 1.4) * 1.5707963;
    vec3 ray = vec3(cos(turn) * cos(rise), sin(rise), sin(turn) * cos(rise));
    // Chords through the cloud shell of a small planet, so rows sink behind the hills.
    float b = R * ray.y;
    float near = sqrt(b * b + 2. * R * base + base * base) - b, far = sqrt(b * b + 2. * R * top + top * top) - b;
    far = min(far, near + 15000.);
    float mu = dot(ray, sun), phase = scatter(mu) * 5.2;
    float dt = (far - near) / float(STEPS), t = near + dt * grain(gl_FragCoord.xy);
    float through = 1., seen = 0., weight = 0.;
    vec3 sum = vec3(0.);
    for (int i = 0; i < STEPS && through > .01; i++, t += dt) {
      vec3 p = ray * t;
      float d = density(p, true);
      if (d <= 0.) continue;
      float depth = 0., reach = 45.;
      for (int j = 0; j < 6; j++) {
        depth += density(p + sun * reach, j < 3) * reach * .72;
        reach *= 1.75;
      }
      float h = clamp((length(p + vec3(0., R, 0.)) - R - base) / (top - base), 0., 1.);
      // Light bounced many times inside keeps thick cloud from turning black.
      float beer = exp(-depth * .0105), many = exp(-depth * .0024) * .42;
      float powder = 1. - .55 * exp(-d * 9.) * (1. - max(mu, 0.));
      vec3 glow = light * (beer * phase + many) * powder + mix(bounce, shade, smoothstep(0., .55, h)) * mix(.62, 1., h);
      float cut = exp(-d * .021 * dt), part = through * (1. - cut);
      sum += glow * part;
      seen += t * part;
      weight += part;
      through *= cut;
    }
    float alpha = 1. - through;
    if (weight > 0.) {
      // Distant banks sink into the color of the sky behind them.
      float haze = 1. - exp(-max(seen / weight - 2500., 0.) / 9500.);
      sum = mix(sum, air(ray.y) * alpha, haze);
    }
    // High ice drawn out along the wind.
    vec2 q = ray.xz / max(ray.y + .09, .02) * 5200. + wind * .6;
    float ice = texture(noise, vec3(q.x / 26000., .2, q.y / 7000.)).a * texture(noise, vec3(q.y / 21000., .6, q.x / 40000.)).a;
    ice += (texture(noise, vec3(q.x / 5200., .8, q.y / 1500.)).a - .5) * .16;
    ice = smoothstep(.27, .56, ice) * veil * smoothstep(.03, .3, ray.y);
    sum += (light * (.34 + phase * .22) + shade * .5) * ice * through;
    through *= 1. - ice;
    float edge = smoothstep(.0, .035, ray.y);
    gl_FragColor = vec4(sum * edge, mix(1., through, edge));
  }
`
const domeShader = `
  uniform sampler2D a;
  uniform sampler2D b;
  uniform float blend;
  uniform vec2 shiftA;
  uniform vec2 shiftB;
  uniform vec3 sun;
  uniform vec3 disc;
  uniform float glow;
  uniform bool cloudy;
  varying vec3 at;
  ${gradient}
  // Slide a finished sheet along with the wind until the next one is ready.
  vec4 sheet(sampler2D map, vec3 ray, vec2 shift) {
    ray = normalize(vec3(ray.xz + shift * max(ray.y, .05), ray.y).xzy);
    float turn = atan(ray.z, ray.x) / 6.2831853, rise = asin(clamp(ray.y, 0., 1.)) / 1.5707963;
    return texture2D(map, vec2(turn, pow(rise, 1. / 1.4)));
  }
  void main() {
    vec3 ray = normalize(at - cameraPosition);
    vec3 c = air(ray.y);
    float mu = max(dot(ray, sun), 0.), off = acos(min(mu, 1.));
    c += disc * glow * (pow(mu, 9.) * .1 + pow(mu, 90.) * .16);
    vec4 cloud = cloudy ? mix(sheet(a, ray, shiftA), sheet(b, ray, shiftB), blend) : vec4(0., 0., 0., 1.);
    c += disc * ((1. - smoothstep(.03, .034, off)) * 3.2 + exp(-off * 26.) * .5) * smoothstep(.1, 1., cloud.a);
    gl_FragColor = vec4(c * cloud.a + cloud.rgb, 1.);
    #include <colorspace_fragment>
  }
`
type Sheet = { target: T.WebGLRenderTarget; at: number }
const WIND = new T.Vector2(11, 4.5), COLUMNS = 24, ROWS = 6

/**
 * Ray-marched clouds behind the whole map. A full sheet is far too much for one
 * frame, so a new one is drawn tile by tile while the last two crossfade.
 */
export class Sky {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  private renderer: T.WebGLRenderer
  private quad: FullScreenQuad
  private width: number
  private first: Sheet
  private from: Sheet
  private to: Sheet
  private next?: Sheet
  private spare: Sheet[] = []
  private tile = 0
  constructor(renderer: T.WebGLRenderer, w: Weather, width: number, steps: number) {
    this.renderer = renderer
    this.width = Math.min(width, renderer.capabilities.maxTextureSize)
    const color = (hex: number) => ({ value: new T.Color(hex) })
    const shared = { horizon: color(w.horizon), middle: color(w.middle), zenith: color(w.zenith), sun: { value: w.sun.clone().normalize() } }
    this.quad = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: flat, fragmentShader: cloudShader,
      depthTest: false, depthWrite: false, defines: { STEPS: steps }, uniforms: { ...shared, noise: { value: noise(renderer) },
        light: { value: w.light }, shade: { value: w.shade }, bounce: { value: w.bounce }, cover: { value: w.cover },
        base: { value: w.base }, top: { value: w.top }, veil: { value: w.veil }, wind: { value: new T.Vector2() }, age: { value: 0 } } }))
    const material = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fragmentShader: domeShader,
      vertexShader: 'varying vec3 at; void main() { vec4 p = modelMatrix * vec4(position, 1.); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      uniforms: { ...shared, a: { value: null }, b: { value: null }, blend: { value: 0 }, shiftA: { value: new T.Vector2() },
        shiftB: { value: new T.Vector2() }, disc: { value: w.disc }, glow: { value: w.glow }, cloudy: { value: true } } })
    this.mesh = new T.Mesh(new T.SphereGeometry(172, 48, 40), material)
    this.mesh.renderOrder = -1
    this.base = w.base
    // Start with a small sheet so the map appears without a long wait.
    this.from = this.to = this.first = this.sheet(Math.min(1024, this.width))
    this.first.at = this.now()
    this.draw(this.first)
    this.show(0)
  }
  private base: number
  private now() { return performance.now() / 1000 + 900 }
  private sheet(width: number): Sheet {
    const target = new T.WebGLRenderTarget(width, width / 4, { type: T.HalfFloatType, depthBuffer: false })
    target.texture.wrapS = T.RepeatWrapping
    return { target, at: 0 }
  }
  private draw(sheet: Sheet, tile?: number) {
    const r = this.renderer, { target } = sheet, u = (this.quad.material as T.ShaderMaterial).uniforms
    const before = r.getRenderTarget(), clear = r.autoClear
    u.wind.value.copy(WIND).multiplyScalar(sheet.at)
    u.age.value = sheet.at
    target.scissorTest = tile !== undefined
    if (tile !== undefined) {
      const w = target.width / COLUMNS, h = target.height / ROWS, x = Math.floor(tile % COLUMNS * w), y = Math.floor(Math.floor(tile / COLUMNS) * h)
      target.scissor.set(x, y, Math.ceil(w) + 1, Math.ceil(h) + 1)
    }
    r.autoClear = false
    r.setRenderTarget(target)
    this.quad.render(r)
    r.setRenderTarget(before)
    r.autoClear = clear
  }
  private show(blend: number) {
    const u = this.mesh.material.uniforms, now = this.now()
    u.a.value = this.from.target.texture
    u.b.value = this.to.target.texture
    u.blend.value = blend
    // The sheet was drawn with the wind at its own time. Clouds move against
    // the sample offset, at a rate set by the height of their base.
    u.shiftA.value.copy(WIND).multiplyScalar((now - this.from.at) / this.base)
    u.shiftB.value.copy(WIND).multiplyScalar((now - this.to.at) / this.base)
  }
  /** Draw the next tile. Call once per frame, before the scene. */
  tick() {
    if (!this.next) {
      this.next = this.spare.pop() ?? this.sheet(this.width)
      this.next.at = this.now()
    }
    this.draw(this.next, this.tile++)
    const count = COLUMNS * ROWS
    if (this.tile >= count) {
      if (this.from !== this.to && this.from !== this.first) this.spare.push(this.from)
      this.from = this.to
      this.to = this.next
      this.next = undefined
      this.tile = 0
    }
    this.show(this.tile / count)
  }
  /** Release the large sheets while another map is on screen. */
  rest() {
    for (const s of new Set([this.from, this.to, this.next, ...this.spare])) if (s && s !== this.first) s.target.dispose()
    this.from = this.to = this.first
    this.next = undefined
    this.spare = []
    this.tile = 0
    this.show(0)
  }
  dispose() {
    this.rest()
    this.first.target.dispose()
    this.quad.material.dispose()
    this.quad.dispose()
  }
}

const plumeShader = `
  precision highp sampler3D;
  uniform sampler3D noise;
  uniform float time;
  uniform float height;
  uniform float seed;
  uniform vec3 sun;
  uniform vec3 light;
  uniform vec3 shade;
  uniform vec3 tint;
  uniform vec3 low;
  uniform vec3 high;
  varying vec3 at;
  varying vec3 eye;
  ${scatter}
  float density(vec3 p) {
    float k = p.y / height;
    if (k <= 0. || k >= 1.) return 0.;
    // The column leans downwind and widens as it climbs.
    vec2 c = p.xz - vec2(k * k * height * .62, sin(k * 5. + seed) * k * 1.3);
    float wide = 1.05 + 5.2 * pow(k, .8);
    vec3 q = vec3(c.x, p.y - time * 2.5, c.y) + seed * 7.;
    float n = texture(noise, q / 24.).g * .6 + texture(noise, q / 9.3 + .3).g * .4;
    float r = length(c) / wide;
    return clamp((n * 2.1 + .02 - r) * 3.2 - k * .5, 0., 1.) * smoothstep(0., .03, k) * (1. - smoothstep(.55, 1., k));
  }
  void main() {
    vec3 ray = normalize(at - eye), a = (low - eye) / ray, b = (high - eye) / ray;
    vec3 lo = min(a, b), hi = max(a, b);
    float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.), t1 = min(hi.x, min(hi.y, hi.z));
    if (t1 <= t0) discard;
    float dt = (t1 - t0) / float(STEPS), t = t0 + dt * grain(gl_FragCoord.xy), through = 1.;
    float phase = scatter(dot(ray, sun)) * 5.;
    vec3 sum = vec3(0.);
    for (int i = 0; i < STEPS && through > .02; i++, t += dt) {
      vec3 p = eye + ray * t;
      float d = density(p);
      if (d <= 0.) continue;
      float depth = 0.;
      for (int j = 1; j <= 4; j++) depth += density(p + sun * float(j) * .9) * .9;
      float cut = exp(-d * dt * .62);
      sum += tint * (light * (exp(-depth * .75) * phase + exp(-depth * .2) * .3) + shade) * through * (1. - cut);
      through *= cut;
    }
    gl_FragColor = vec4(sum, 1. - through);
    #include <colorspace_fragment>
  }
`
/** A column of smoke that stands in the scene, for chimneys behind the map. */
export function plume(renderer: T.WebGLRenderer, w: Weather, clock: { value: number }, at: [number, number, number], height: number, steps: number, tint: number) {
  const low = new T.Vector3(-7, 0, -8), high = new T.Vector3(height * .62 + 8, height, 8)
  const size = high.clone().sub(low), geometry = new T.BoxGeometry(size.x, size.y, size.z)
  geometry.translate(low.x + size.x / 2, size.y / 2, 0)
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.BackSide,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    defines: { STEPS: steps }, fragmentShader: plumeShader,
    vertexShader: 'varying vec3 at; varying vec3 eye; void main() { at = position; eye = cameraPosition - modelMatrix[3].xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    uniforms: { noise: { value: noise(renderer) }, time: clock, height: { value: height }, seed: { value: Math.abs(at[0] * .37 + at[2] * .11) % 9 },
      sun: { value: w.sun.clone().normalize() }, light: { value: w.light }, shade: { value: w.shade }, tint: { value: new T.Color(tint) },
      low: { value: low }, high: { value: high } } }))
  mesh.position.set(...at)
  return mesh
}
