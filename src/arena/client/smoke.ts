import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { Air } from '../../client/post.ts'
import { CLOUD_RADIUS } from '../utility.ts'
import type { Hazard } from '../protocol.ts'
import { flat, noise, scatter } from './volume.ts'

const MOST = 10, GROW = .32, LINGER = 850
// Smoke decides who can see whom, so its cover must not depend on the settings.
// Opacity comes from the same rule the game uses: how close the line of sight
// passes to the middle of the cloud. Marching only adds light, shape and wisps.
const smokeShader = `
  precision highp sampler3D;
  precision highp sampler2DShadow;
  uniform sampler3D noise;
  uniform highp sampler2D depth;
  uniform mat4 inverse;
  uniform mat4 world;
  uniform vec4 clouds[${MOST}];
  uniform vec2 states[${MOST}];
  uniform int count;
  uniform float time;
  uniform vec3 toSun;
  uniform vec3 sunlight;
  uniform vec3 ambient;
  uniform vec3 blastAt;
  uniform vec3 blast;
  #ifdef SHADOWED
    uniform sampler2DShadow shadow;
    uniform mat4 shadowMatrix;
  #endif
  varying vec2 vUv;
  ${scatter}
  const float R = ${CLOUD_RADIUS.toFixed(2)}, EDGE = R + .75;
  vec3 stir(vec3 p, float id) {
    float a = time * .16 + p.y * .13;
    p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
    return p / 8.6 + vec3(id * .37, -time * .021, id * .61);
  }
  float density(vec3 p, float id, float size, bool fine) {
    float r = length(p) / size;
    if (r > EDGE) return 0.;
    vec3 q = stir(p, id);
    // Round billows on round billows, with finer curls where light catches them.
    float n = texture(noise, q * .8).g * .55 + texture(noise, q * 2.1).g * .3;
    n += fine ? texture(noise, q * 4.7).g * .15 : .07;
    return 1. - smoothstep(R - .75, R + .1, r + (.47 - n) * 3.6);
  }
  void main() {
    vec4 v = inverse * vec4(vec3(vUv, texture2D(depth, vUv).r) * 2. - 1., 1.);
    vec3 view = v.xyz / v.w, eye = world[3].xyz, ray = normalize(mat3(world) * view);
    float reach = length(view), through = 1.;
    float phase = scatter(dot(ray, toSun)) * 3.4, speck = grain(gl_FragCoord.xy);
    vec3 sum = vec3(0.);
    // Nearest first. The caller sorts them.
    for (int i = 0; i < count && through > .004; i++) {
      vec3 c = clouds[i].xyz - eye;
      float id = clouds[i].w, size = states[i].x, fade = states[i].y;
      float mid = dot(c, ray), close = length(c - ray * clamp(mid, 0., reach));
      float span = EDGE * size, off = dot(c, c) - mid * mid;
      if (off > span * span) continue;
      float half_ = sqrt(span * span - off), t0 = max(mid - half_, 0.), t1 = min(mid + half_, reach);
      if (t1 <= t0) continue;
      float dt = (t1 - t0) / float(STEPS), t = t0 + dt * speck, local = 1.;
      vec3 lit = vec3(0.);
      for (int j = 0; j < STEPS && local > .015; j++, t += dt) {
        vec3 at = eye + ray * t, p = at - clouds[i].xyz;
        float d = density(p, id, size, true) * fade;
        if (d <= .002) continue;
        float deep = 0.;
        for (int k = 1; k <= 4; k++) deep += density(p + toSun * float(k) * .62, id, size, k < 3) * .62;
        float over = density(p + vec3(0., 1.1, 0.), id, size, false), open = 1.;
        #ifdef SHADOWED
          vec4 s = shadowMatrix * vec4(at, 1.);
          vec3 q = s.xyz / s.w;
          if (all(greaterThan(q.xy, vec2(0.))) && all(lessThan(q.xy, vec2(1.))) && q.z < 1.) open = texture(shadow, vec3(q.xy, q.z - .0008));
        #endif
        float up = clamp(p.y / size / R * .5 + .5, 0., 1.);
        vec3 glow = sunlight * open * (exp(-deep * 1.7) * phase * 1.25 + exp(-deep * .45) * .2) + ambient * mix(.42, 1.15, up) * (1. - over * .42);
        vec3 away = blastAt - at;
        glow += blast / (1.2 + dot(away, away));
        float cut = exp(-d * dt * 4.5);
        lit += glow * local * (1. - cut);
        local *= cut;
      }
      float alpha = 1. - local;
      vec3 nearest = eye + ray * clamp(mid, 0., reach) - clouds[i].xyz;
      float ragged = (texture(noise, stir(nearest, id)).r - .52) * .8;
      float block = fade < 1. ? 0. : 1. - smoothstep(R - .32, R + .08, close / size - ragged);
      if (alpha > .001) lit /= alpha; else lit = sunlight * .1 + ambient;
      alpha = max(alpha, block);
      sum += lit * alpha * through;
      through *= 1. - alpha;
    }
    gl_FragColor = vec4(sum, through);
  }
`
type Cloud = { at: T.Vector3; id: number; born: number; gone?: number }
/** Every flask cloud in view, drawn together over the finished world. */
export class Smoke {
  readonly quad: FullScreenQuad & { material: T.ShaderMaterial }
  private clouds = new Map<number, Cloud>()
  constructor(renderer: T.WebGLRenderer) {
    const list = <V>(make: () => V) => ({ value: Array.from({ length: MOST }, make) }), of = (value: unknown = null) => ({ value })
    this.quad = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: flat, fragmentShader: smokeShader,
      depthTest: false, depthWrite: false, defines: { STEPS: 24 }, uniforms: {
        noise: of(noise(renderer)), depth: of(), inverse: of(), world: of(), clouds: list(() => new T.Vector4()), states: list(() => new T.Vector2()),
        count: of(0), time: of(0), toSun: of(new T.Vector3()), sunlight: of(new T.Color()), ambient: of(new T.Color()),
        blastAt: of(new T.Vector3()), blast: of(new T.Color()), shadow: of(), shadowMatrix: of(new T.Matrix4()) } })) as Smoke['quad']
  }
  clear() { this.clouds.clear() }
  /** Follow the match. `at` is its clock, so a late joiner sees a grown cloud. */
  update(now: number, at: number, hazards: Hazard[]) {
    for (const h of hazards) if (h.kind === 'cloud' && !this.clouds.has(h.id))
      this.clouds.set(h.id, { at: new T.Vector3(h.x, h.y, h.z), id: h.id % 97, born: now - Math.max(0, 10000 - (h.until - at)) })
    for (const [id, c] of this.clouds) {
      if (!hazards.some(h => h.id === id && h.kind === 'cloud')) c.gone ??= now
      if (c.gone !== undefined && now - c.gone > LINGER) this.clouds.delete(id)
    }
  }
  /** Fill in the shader. Returns false when there is nothing to draw. */
  aim(now: number, eye: T.Vector3, air: Air | undefined, steps: number, light?: T.PointLight) {
    if (!this.clouds.size) return false
    const m = this.quad.material, u = m.uniforms
    // If there are somehow more than fit, drop the farthest, and leftovers first.
    const near = [...this.clouds.values()].sort((a, b) => Number(!!a.gone) - Number(!!b.gone) || a.at.distanceTo(eye) - b.at.distanceTo(eye))
      .slice(0, MOST).sort((a, b) => a.at.distanceTo(eye) - b.at.distanceTo(eye))
    near.forEach((c, i) => {
      const age = (now - c.born) / 1000, left = c.gone === undefined ? 1 : Math.max(0, 1 - (now - c.gone) / LINGER)
      u.clouds.value[i].set(c.at.x, c.at.y, c.at.z, c.id)
      u.states.value[i].set(Math.min(1, .2 + .8 * (1 - (1 - Math.min(1, age / GROW)) ** 3)) + (1 - left) * .18, c.gone === undefined ? 1 : left * left * .3)
    })
    u.count.value = near.length
    u.time.value = now / 1000 % 3600
    const shadow = air?.sun.shadow.map?.depthTexture ?? null, on = !!shadow
    if (air) {
      const sun = air.sun
      u.toSun.value.copy(sun.position).sub(sun.target.position).normalize()
      u.sunlight.value.copy(sun.color).multiplyScalar(air.ambient.b > .3 ? 1.15 : .7)
      u.ambient.value.copy(air.ambient).multiplyScalar(air.ambient.b > .3 ? .95 : 1.5)
      u.shadowMatrix.value = sun.shadow.matrix
    }
    u.shadow.value = shadow
    u.blastAt.value.set(0, -99, 0)
    u.blast.value.setScalar(0)
    if (light?.intensity) {
      light.getWorldPosition(u.blastAt.value)
      u.blast.value.copy(light.color).multiplyScalar(light.intensity * .07)
    }
    if (m.defines!.STEPS !== steps || ('SHADOWED' in m.defines!) !== on) {
      m.defines = { STEPS: steps, ...(on && { SHADOWED: 1 }) }
      m.needsUpdate = true
    }
    return true
  }
}
