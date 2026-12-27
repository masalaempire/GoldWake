import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

// One tiling block of noise shapes the clouds, the flasks and the chimneys.
// Red holds billows, green and blue finer cells, alpha soft drifting noise.
const noiseShader = `
  precision highp int;
  uniform float slice;
  varying vec2 vUv;
  vec3 hash(ivec3 cell, int wrap) {
    uvec3 v = uvec3((cell % wrap + wrap) % wrap) * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return vec3(v & 0xffffu) / 65535.;
  }
  float cells(vec3 p, int wrap) {
    p *= float(wrap);
    ivec3 base = ivec3(floor(p));
    vec3 f = fract(p);
    float near = 1.;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      ivec3 o = ivec3(x, y, z);
      vec3 d = vec3(o) + hash(base + o, wrap) - f;
      near = min(near, dot(d, d));
    }
    return 1. - sqrt(near);
  }
  float slope(ivec3 cell, vec3 d, int wrap) { return dot(hash(cell, wrap) * 2. - 1., d); }
  float drift(vec3 p, int wrap) {
    p *= float(wrap);
    ivec3 i = ivec3(floor(p));
    vec3 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
    vec2 o = vec2(0., 1.);
    return mix(
      mix(mix(slope(i, f, wrap), slope(i + ivec3(1, 0, 0), f - o.yxx, wrap), u.x),
        mix(slope(i + ivec3(0, 1, 0), f - o.xyx, wrap), slope(i + ivec3(1, 1, 0), f - o.yyx, wrap), u.x), u.y),
      mix(mix(slope(i + ivec3(0, 0, 1), f - o.xxy, wrap), slope(i + ivec3(1, 0, 1), f - o.yxy, wrap), u.x),
        mix(slope(i + ivec3(0, 1, 1), f - o.xyy, wrap), slope(i + ivec3(1, 1, 1), f - 1., wrap), u.x), u.y), u.z);
  }
  void main() {
    vec3 p = vec3(vUv, slice);
    float soft = 0., gain = 1., sum = 0.;
    for (int i = 0; i < 5; i++) { soft += drift(p, 4 << i) * gain; sum += gain; gain *= .55; }
    soft = clamp(soft / sum * 1.5 + .5, 0., 1.);
    float a = cells(p, 4), b = cells(p, 8), c = cells(p, 16), d = cells(p, 32);
    float billow = a * .625 + b * .25 + c * .125;
    gl_FragColor = vec4(clamp((soft - billow + 1.) / (2. - billow) * .55 + billow * .55, 0., 1.),
      b * .625 + c * .25 + d * .125, c * .7 + d * .3, soft);
  }
`
const made = new WeakMap<T.WebGLRenderer, T.Data3DTexture>()
/** The shared noise block. It is drawn once per page, one slice at a time. */
export function noise(r: T.WebGLRenderer) {
  let texture = made.get(r)
  if (texture) return texture
  const size = 128
  const target = new T.WebGL3DRenderTarget(size, size, size, { depthBuffer: false })
  texture = target.texture as T.Data3DTexture
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping
  const material = new T.ShaderMaterial({ vertexShader: flat, fragmentShader: noiseShader,
    uniforms: { slice: { value: 0 } }, depthTest: false, depthWrite: false })
  const quad = new FullScreenQuad(material), before = r.getRenderTarget()
  for (let i = 0; i < size; i++) {
    material.uniforms.slice.value = (i + .5) / size
    r.setRenderTarget(target, i)
    quad.render(r)
  }
  r.setRenderTarget(before)
  quad.dispose()
  material.dispose()
  made.set(r, texture)
  return texture
}
export const flat = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'
/** Forward scattering for sunlight, with a weaker lobe back toward the sun. */
export const scatter = `
  float lobe(float mu, float g) { return (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5) * .0796; }
  float scatter(float mu) { return mix(lobe(mu, .62), lobe(mu, -.22), .45); }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`
