import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { Post } from './post.ts'
import { CLOUD_RADIUS } from '../utility.ts'
import type { Hazard } from '../protocol.ts'
import { flat, scatter } from './volume.ts'

const BATCH = 10, GROW = 320, LINGER = 850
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
  uniform vec4 clouds[${BATCH}];
  uniform vec2 states[${BATCH}];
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
    vec3 view = v.xyz / v.w, eye = world[3].xyz;
    vec3 ray = normalize(mat3(world) * (inverse * vec4(vUv * 2. - 1., 1., 1.)).xyz);
    float reach = length(view), through = 1.;
    float phase = scatter(dot(ray, toSun)) * 3.4, speck = grain(gl_FragCoord.xy);
    vec3 sum = vec3(0.);
    // Nearest first. The caller sorts them.
    for (int i = 0; i < count && through > .004; i++) {
      vec3 c = clouds[i].xyz - eye;
      float id = clouds[i].w, size = states[i].x, fade = states[i].y;
      float mid = dot(c, ray), close = length(c - ray * clamp(mid, 0., reach));
      // Match cloudBetween for the entire active lifetime, including the first
      // frame. Only the billows grow. Noise can soften the outside of the rim.
      if (close >= EDGE) continue;
      bool covered = fade == 1. && close < R;
      float alpha = 1.;
      if (!covered) {
        vec3 nearest = ray * clamp(mid, 0., reach) - c;
        float drift = texture(noise, stir(nearest, id)).r;
        alpha = fade * (1. - smoothstep(R, R + .08 + .6 * drift, close));
        if (fade < 1.) alpha *= smoothstep(.3, .78, drift);
        if (alpha <= 0.) continue;
      }
      #if STEPS == 0
      // Skip the lighting march only. Use the same depth, noisy rim and fade.
      vec3 lit = ambient + sunlight * .1;
      #else
      // Never use a hidden player's depth to shade the cloud. Otherwise their
      // silhouette can show up in its lighting even with zero transmission.
      float off = max(0., dot(c, c) - mid * mid);
      float half_ = sqrt(max(0., EDGE * EDGE - off)), t0 = max(mid - half_, 0.), t1 = mid + half_;
      if (!covered) t1 = min(t1, reach);
      if (t1 <= t0) continue;
      float dt = (t1 - t0) / float(STEPS), t = t0 + dt * speck, local = 1.;
      vec3 lit = vec3(0.);
      for (int j = 0; j < STEPS && local > .015; j++, t += dt) {
        vec3 at = eye + ray * t, p = at - clouds[i].xyz;
        float d = density(p, id, size, true);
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
      if (local < .999) lit /= 1. - local; else lit = sunlight * .1 + ambient;
      #endif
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
  constructor(volume: T.Data3DTexture) {
    const list = <V>(make: () => V) => ({ value: Array.from({ length: BATCH }, make) }), of = (value: unknown = null) => ({ value })
    this.quad = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: flat, fragmentShader: smokeShader,
      depthTest: false, depthWrite: false, defines: { STEPS: 24 }, uniforms: {
        noise: of(volume), depth: of(), inverse: of(), world: of(), clouds: list(() => new T.Vector4()), states: list(() => new T.Vector2()),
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
      if (c.gone !== undefined && now - c.gone >= LINGER) this.clouds.delete(id)
    }
  }
  render(now: number, camera: T.PerspectiveCamera, post: Pick<Post, 'air' | 'overlay'>, steps: number, light?: T.PointLight) {
    if (!this.clouds.size) return
    const m = this.quad.material, u = m.uniforms
    const { air } = post, eye = camera.position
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
    // Warm-up allows repeat purchases. Composite distant groups first, with
    // front-to-back accumulation inside each fixed-size uniform array.
    const clouds = [...this.clouds.values()].sort((a, b) => a.at.distanceToSquared(eye) - b.at.distanceToSquared(eye))
    for (let start = Math.floor((clouds.length - 1) / BATCH) * BATCH; start >= 0; start -= BATCH) {
      const count = u.count.value = Math.min(BATCH, clouds.length - start)
      for (let i = 0; i < count; i++) {
        const c = clouds[start + i]
        const t = T.MathUtils.clamp((now - c.born) / GROW, 0, 1)
        const left = c.gone === undefined ? 1 : 1 - (now - c.gone) / LINGER
        u.clouds.value[i].set(c.at.x, c.at.y, c.at.z, c.id)
        u.states.value[i].set(1 - .65 * (1 - t) ** 3 + (1 - left) * .18, c.gone === undefined ? 1 : .16 * left * left)
      }
      post.overlay(this.quad, camera)
    }
  }
}
