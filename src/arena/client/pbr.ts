import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Batch, base } from '../../client/art/batch.ts'
import { load } from './graphics.ts'

// Physically based materials for the arena. Every map is generated from the
// painted atlases and noise, so nothing is downloaded and lettering stays sharp.
export const Kind = { stone: 0, wood: 1, metal: 2, cloth: 3, brick: 4, ceramic: 5, clay: 6, fire: 7 } as const

/** Seconds, shared by every animated surface. */
export const clock = { value: 0 }
export let renderer: T.WebGLRenderer | undefined
/** Decided once per page. Phones and Low keep the light Lambert materials. */
export let physical = false
export function prepare(r: T.WebGLRenderer) {
  renderer = r
  physical = !!load().materials &&
    (r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))
  if (!physical) return
  Batch.fine = true
  base.material = painted()
}
/** Longest side of a painted sheet that this device can hold. */
export const sheet = () => Math.min(load().textures, renderer?.capabilities.maxTextureSize ?? 2048)

// ---------------------------------------------------------------- detail maps

// Four tileable close-up surfaces: mineral grain, wood fibre, brushed metal and
// weave. Red and green hold the slope, blue roughness, alpha brightness.
let details: T.DataArrayTexture | undefined
function detailMaps() {
  if (details) return details
  const n = 512, layers = 4, data = new Uint8Array(n * n * 4 * layers)
  const hash = (x: number, y: number, s: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647 - 58)
    h = Math.imul(h ^ h >>> 13, 1274126177)
    return ((h ^ h >>> 16) >>> 0) / 4294967296
  }
  // Value noise that wraps after px by py cells.
  const noise = (u: number, v: number, px: number, py: number, s: number) => {
    const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y)
    let f = x - i, g = y - j
    f *= f * (3 - 2 * f); g *= g * (3 - 2 * g)
    const a = i % px, b = (i + 1) % px, c = j % py, d = (j + 1) % py
    const top = hash(a, c, s) * (1 - f) + hash(b, c, s) * f, low = hash(a, d, s) * (1 - f) + hash(b, d, s) * f
    return top * (1 - g) + low * g
  }
  const fbm = (u: number, v: number, px: number, py: number, s: number, octaves: number) => {
    let sum = 0, k = .5
    for (let o = 0; o < octaves; o++, k /= 2) sum += k * noise(u, v, px << o, py << o, s + o)
    return sum
  }
  const height = new Float32Array(n * n)
  for (let layer = 0; layer < layers; layer++) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n
      let h: number
      if (layer === 0) {
        const pit = noise(u, v, 90, 90, 7)
        h = fbm(u, v, 12, 12, 1, 5) - Math.max(0, pit - .78) * 1.5
      } else if (layer === 1) {
        const bend = fbm(u, v, 3, 5, 11, 2) * .09
        const ring = Math.sin((v + bend) * Math.PI * 2 * 14) * .5 + .5
        h = fbm(u, (v + bend) % 1, 4, 96, 13, 3) * .75 + ring * .18
      } else if (layer === 2) {
        const scratch = noise(u, v, 5, 210, 19)
        h = fbm(u, v, 3, 128, 17, 2) * .4 + (scratch > .93 ? -.35 : 0) + fbm(u, v, 9, 9, 23, 3) * .35
      } else {
        const a = Math.sin(u * Math.PI * 2 * 64), b = Math.sin(v * Math.PI * 2 * 64)
        h = (((x >> 2) + (y >> 2)) % 2 ? a * a : b * b) * .55 + fbm(u, v, 8, 8, 29, 4) * .5
      }
      height[y * n + x] = h
    }
    let mean = 0
    for (const h of height) mean += h
    mean /= height.length
    const strength = [7, 5, 3.5, 5][layer]
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const at = (dx: number, dy: number) => height[((y + dy + n) % n) * n + (x + dx + n) % n]
      const i = (layer * n * n + y * n + x) * 4, h = at(0, 0) - mean
      const byte = (k: number) => Math.max(0, Math.min(255, Math.round(k * 255)))
      data[i] = byte(.5 - (at(1, 0) - at(-1, 0)) * strength * .5)
      data[i + 1] = byte(.5 - (at(0, 1) - at(0, -1)) * strength * .5)
      data[i + 2] = byte(.5 - h * .8)
      data[i + 3] = byte(.5 + h * .7)
    }
  }
  details = new T.DataArrayTexture(data, n, n, layers)
  details.wrapS = details.wrapT = T.RepeatWrapping
  details.minFilter = T.LinearMipmapLinearFilter
  details.magFilter = T.LinearFilter
  details.generateMipmaps = true
  details.anisotropy = 8
  details.needsUpdate = true
  return details
}

// ---------------------------------------------------------------- materials

const detailPars = `
  uniform mediump sampler2DArray detailMap;
  uniform mat3 normalMatrix;
  varying vec3 vSpot;
  varying vec3 vFacet;
  vec4 closeUp(vec3 p,vec3 dx,vec3 dy,vec3 axis,float layer){
    if(axis.y>.5)return textureGrad(detailMap,vec3(p.zx,layer),dx.zx,dy.zx);
    if(axis.x>.5)return textureGrad(detailMap,vec3(p.zy,layer),dx.zy,dy.zy);
    return textureGrad(detailMap,vec3(p.xy,layer),dx.xy,dy.xy);
  }
`
// Project the detail along the dominant axis. One layer reads at a few metres,
// and a finer one takes over within arm's reach for weapons and nearby walls.
const detailBody = (layer: string) => `
  vec3 facet=abs(vFacet);
  vec3 axis=step(facet.yzx,facet)*step(facet.zxy,facet);
  vec3 spotX=dFdx(vSpot),spotY=dFdy(vSpot);
  float layer=${layer};
  float reach=1.-smoothstep(.9,2.6,vViewPosition.z);
  vec4 broad=closeUp(vSpot*1.15,spotX*1.15,spotY*1.15,axis,layer)-.5;
  vec4 close=closeUp(vSpot*5.3,spotX*5.3,spotY*5.3,axis,layer)-.5;
  vec4 micro=broad*(1.-reach*.6)+close*(.55+reach*.7);
  diffuseColor.rgb*=1.+micro.a*detailAmount;
`
const detailNormal = `
  vec3 bend=axis.y>.5?vec3(micro.g,0.,micro.r):axis.x>.5?vec3(0.,micro.g,micro.r):vec3(micro.r,micro.g,0.);
  normal=normalize(normal+normalMatrix*bend*detailDepth);
`
type Shader = Parameters<T.Material['onBeforeCompile']>[0]
function addDetail(shader: Shader, layer: string, amount: number, depth: number, attributes = '') {
  shader.uniforms.detailMap = { value: detailMaps() }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;varying vec3 vFacet;' + attributes)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot=position;vFacet=normal;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      #define detailAmount ${amount.toFixed(3)}
      #define detailDepth ${depth.toFixed(3)}` + detailPars)
    .replace('#include <color_fragment>', '#include <color_fragment>' + detailBody(layer))
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+micro.b*.3,.04,1.);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + detailNormal)
}

// Vertex-colored models: weapons, fighters, trim, foliage and distant scenery.
function painted() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 1, metalness: 0 })
  m.onBeforeCompile = shader => {
    addDetail(shader, 'vSurface.w>3.5?0.:vSurface.w>2.5?3.:vSurface.w>1.5?2.:vSurface.w>.5?1.:0.', .5, .32,
      'attribute vec4 matter;varying vec4 vSurface;')
    shader.vertexShader = shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface=vec4(matter.xyz,floor(matter.w*255.+.5));')
      .replace('#include <shadowmap_vertex>', T.ShaderChunk.shadowmap_vertex.replace(
        'shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias',
        'shadowWorldNormal * sign( - dot( shadowWorldNormal, vec3( directionalShadowMatrix[ i ][ 0 ].z, directionalShadowMatrix[ i ][ 1 ].z, directionalShadowMatrix[ i ][ 2 ].z ) ) ) * directionalLightShadows[ i ].shadowNormalBias'))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurface;')
      // Skin and leaves are smooth. Metal gets its shape from the reflection.
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(vSurface.w>.5&&vSurface.w<1.5?.62:.84,.27,vSurface.z);
        roughnessFactor=mix(roughnessFactor,.52,max(vSurface.y,vSurface.x));`)
      // Inlaid gems and indicator lights give off their own light.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(vSurface.w>3.5)totalEmissiveRadiance+=diffuseColor.rgb*2.6;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=smoothstep(.2,.6,vSurface.z)*.88;')
      .replace('#include <lights_physical_pars_fragment>', `
        #include <lights_physical_pars_fragment>
        void RE_Direct_Goldwake(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,
            const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
          RE_Direct_Physical(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
          float facing=dot(geometryNormal,directLight.direction);
          vec3 albedo=material.diffuseColor;
          if(vSurface.y>0.){
            // Subsurface light carries past the terminator, red the furthest.
            vec3 w=vSurface.y*vec3(.5,.19,.1);
            vec3 wrapped=max(clamp((facing+w)/((1.+w)*(1.+w)),0.,1.)-saturate(facing),0.);
            reflectedLight.directDiffuse+=wrapped*directLight.color*BRDF_Lambert(albedo);
          }
          if(vSurface.x>0.){
            vec3 dye=albedo*(.35+.95*albedo/max(max(albedo.r,max(albedo.g,albedo.b)),.05));
            float glow=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+geometryNormal*.3))),4.);
            reflectedLight.directDiffuse+=vSurface.x*directLight.color*RECIPROCAL_PI*dye*(saturate(-facing)*.8+glow*.7);
          }
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Goldwake`)
  }
  m.customProgramCacheKey = () => 'arena-painted'
  return m
}

export type Maps = { map: T.Texture; normalMap: T.Texture; surface: T.Texture }
/** Walls, doors, signs and roofs. The surface alpha marks lit windows and fire. */
export function architecture({ map, normalMap, surface }: Maps) {
  const m = new T.MeshStandardMaterial({ map, normalMap, roughnessMap: surface, metalnessMap: surface, aoMap: surface,
    roughness: 1, metalness: 1, normalScale: new T.Vector2(1, 1) })
  m.onBeforeCompile = shader => {
    addDetail(shader, 'vKind', .34, .2, 'attribute float kind;varying float vKind;')
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind=kind;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKind;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*texelRoughness.a*2.6;')
  }
  m.customProgramCacheKey = () => 'arena-architecture'
  return m
}

export type Mirror = { map: { value: T.Texture | null }; size: { value: T.Vector2 }; power: { value: number } }
/** Paving. The surface alpha marks standing water, which shows the planar reflection. */
export function ground({ map, normalMap, surface }: Maps, mirror: Mirror) {
  const m = new T.MeshStandardMaterial({ map, normalMap, roughnessMap: surface, metalnessMap: surface, aoMap: surface,
    roughness: 1, metalness: 1 })
  m.onBeforeCompile = shader => {
    addDetail(shader, '0.', .42, .3)
    Object.assign(shader.uniforms, { mirrorMap: mirror.map, mirrorSize: mirror.size, mirrorPower: mirror.power })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D mirrorMap;uniform vec2 mirrorSize;uniform float mirrorPower;')
      // Water lies flat over the grain of the stone beneath it.
      .replace('normal=normalize(normal+normalMatrix*bend*detailDepth);',
        'float wet=texelRoughness.a;normal=normalize(normal+normalMatrix*bend*detailDepth*(1.-wet*.94));')
      .replace('roughnessFactor=clamp(roughnessFactor+micro.b*.3,.04,1.);',
        'roughnessFactor=clamp(roughnessFactor+micro.b*.3*(1.-texelRoughness.a),.04,1.);')
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `
        float mirrored=wet*mirrorPower;
        if(mirrored>0.){
          float grazing=1.-saturate(dot(geometryViewDir,normal));
          float fresnel=.05+.95*pow(grazing,4.);
          vec2 uv=gl_FragCoord.xy/mirrorSize;
          vec3 ripple=(vec4(normal,0.)*viewMatrix).xyz;
          vec3 image=texture2D(mirrorMap,vec2(1.-uv.x,uv.y)+ripple.xz*vec2(-.05,.05)).rgb;
          totalSpecular=mix(totalSpecular,image*fresnel,mirrored);
        }
        vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;`)
  }
  m.customProgramCacheKey = () => 'arena-ground'
  return m
}

/** 1 at the moment you fire, falling to 0. Sends a surge along glowing finishes. */
export const charge = { value: 0 }
/** Lacquered artwork on collectible finishes. Power above 0 lights the artwork. */
export function lacquer(power = 0, pearl = false) {
  const m = new T.MeshPhysicalMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .42, metalness: .3,
    clearcoat: .8, clearcoatRoughness: .12,
    ...(pearl && { iridescence: .9, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 160, iridescenceThicknessMaximum: 540 }) })
  if (!power) return m
  m.emissive.set(0xffffff)
  m.emissiveIntensity = power
  m.onBeforeCompile = shader => {
    shader.uniforms.time = clock
    shader.uniforms.charge = charge
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float time;uniform float charge;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 along=vEmissiveMapUv;
        float tide=.5+.5*sin(along.x*15.-time*2.9+sin(along.y*10.+time*.7)*1.3);
        // A shot pushes a bright front from the grip out to the muzzle.
        float front=charge*exp(-pow((along.x-(1.-charge)*1.25)*4.,2.));
        totalEmissiveRadiance*=.42+.75*tide*tide+charge*.7+front*4.;`)
  }
  m.customProgramCacheKey = () => 'arena-glow' + pearl
  return m
}

// ---------------------------------------------------------------- baking

const bakeVertex = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
const bakePars = `
  precision highp float;
  uniform sampler2D paint;
  uniform sampler2D relief;
  uniform vec2 grid;
  uniform vec2 texel;
  uniform vec2 span;
  uniform float kinds[36];
  uniform float puddles;
  varying vec2 vUv;
  float hash(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
  float noise(vec2 p){
    vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(c),hash(c+vec2(1.,0.)),f.x),mix(hash(c+vec2(0.,1.)),hash(c+1.),f.x),f.y);
  }
  float fbm(vec2 p){float s=0.,k=.5;for(int i=0;i<5;i++){s+=k*noise(p);p=p*2.03+17.;k*=.5;}return s;}
  vec2 cell(){return floor(vec2(vUv.x,1.-vUv.y)*grid);}
  float kindAt(){vec2 c=min(cell(),grid-1.);return kinds[int(c.y*grid.x+c.x+.5)];}
  // The relief canvas repeats the painting without glints, grime or lettering.
  // Dark paint there is always a gap, louvre or opening, so it sits lower.
  float raised(vec2 uv){
    vec2 lo=floor(vUv*grid)/grid+texel,hi=lo+1./grid-2.*texel;
    vec3 c=texture2D(relief,clamp(uv,lo,hi)).rgb;
    float l=dot(c,vec3(.3,.59,.11));
    return l<.3?l*1.6:.48+(l-.3)*.32;
  }
  float cavity(float r,float h){
    float sum=0.;
    for(int i=0;i<12;i++){float a=float(i)*2.4;sum+=raised(vUv+vec2(cos(a),sin(a))*texel*r*sqrt((float(i)+.5)/12.));}
    return sum/12.-h;
  }
  vec2 place(){return vUv*span;}
  float water(float h){
    if(puddles<=0.)return 0.;
    vec2 p=place();
    float low=fbm(p*.21+3.7)*.75+fbm(p*.9)*.25;
    return smoothstep(puddles,puddles+.045,low-h*.05);
  }
  float saturation(vec3 c){float m=max(c.r,max(c.g,c.b));return m<=0.?0.:1.-min(c.r,min(c.g,c.b))/m;}
`
const bakeColor = bakePars + `
  void main(){
    vec3 c=texture2D(paint,vUv).rgb;
    float kind=kindAt(),h=raised(vUv),hollow=cavity(9.,h),edge=max(0.,-cavity(4.,h));
    vec2 p=place();
    // Broad discoloration, dirt in the gaps and wear along raised edges.
    c*=1.+(fbm(p*1.7)-.48)*.26+(fbm(p*9.)-.48)*.14;
    c*=1.-.55*clamp(hollow*2.4,0.,1.);
    float worn=smoothstep(.5,.68,fbm(p*5.+40.))*smoothstep(.03,.13,edge);
    vec3 under=kind>1.5&&kind<2.5?vec3(.34,.33,.32):c*1.45+.03;
    c=mix(c,under,worn*.6);
    if(kind>1.5&&kind<2.5){
      float run=smoothstep(.62,.8,noise(vec2(p.x*13.,p.y*1.1)))*smoothstep(.45,.75,fbm(p*2.3+9.));
      c=mix(c,vec3(.2,.075,.026),run*.38);
    }
    c*=1.-.42*water(h);
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }
`
const bakeNormal = bakePars + `
  float surface(vec2 uv){
    float kind=kindAt();
    vec2 p=uv*span;
    float grain=kind>.5&&kind<1.5?fbm(vec2(p.x*4.,p.y*60.))*.5:kind>4.5&&kind<5.5?0.:fbm(p*26.)*(kind>1.5&&kind<2.5?.12:.5);
    return raised(uv)+grain*.12;
  }
  void main(){
    vec2 fine=vec2(0.),wide=vec2(0.),a=texel*1.25,b=texel*3.5;
    fine=vec2(surface(vUv+vec2(a.x,0.))-surface(vUv-vec2(a.x,0.)),surface(vUv+vec2(0.,a.y))-surface(vUv-vec2(0.,a.y)));
    wide=vec2(raised(vUv+vec2(b.x,0.))-raised(vUv-vec2(b.x,0.)),raised(vUv+vec2(0.,b.y))-raised(vUv-vec2(0.,b.y)));
    vec2 slope=(fine*1.5+wide*1.1)*(1.-water(raised(vUv)));
    gl_FragColor=vec4(normalize(vec3(-slope,1.))*.5+.5,1.);
  }
`
const bakeSurface = bakePars + `
  float near(vec3 a,vec3 b){return 1.-smoothstep(.05,.13,distance(a,b));}
  void main(){
    vec3 c=sRGBTransferOETF(vec4(texture2D(paint,vUv).rgb,1.)).rgb,clean=texture2D(relief,vUv).rgb;
    float kind=kindAt(),h=raised(vUv),hollow=cavity(11.,h);
    vec2 p=place();
    float rough=kind<.5?.86:kind<1.5?.66:kind<2.5?.46:kind<3.5?.9:kind<4.5?.9:kind<5.5?.17:kind<6.5?.7:.9;
    float metal=0.,glow=0.;
    if(kind>1.5&&kind<2.5||kind>3.5&&kind<4.5||kind>6.5){
      // Bare gray fittings are metal. Colored panels are paint over metal.
      float bare=(1.-smoothstep(.2,.34,saturation(clean)))*smoothstep(.1,.2,max(clean.r,max(clean.g,clean.b)));
      metal=bare*.72;
      rough=mix(rough,.36,bare);
      float heat=smoothstep(.75,.92,clean.r)*smoothstep(.3,.55,saturation(clean))*step(clean.b,.62)*step(6.5,kind);
      glow=heat*smoothstep(.22,.4,clean.g);
      glow=max(glow,max(near(clean,vec3(1.,.851,.51)),near(clean,vec3(1.,.722,.416))));
      glow=max(glow,max(near(clean,vec3(.706,.969,.957)),near(clean,vec3(.486,.816,.847)))*.8);
    }
    float pane=max(max(near(clean,vec3(.216,.467,.537)),near(clean,vec3(.192,.471,.545))),max(near(clean,vec3(.31,.525,.604)),near(clean,vec3(.569,.784,.82))));
    rough=mix(rough,.07,pane*step(kind,4.5));
    rough+=(fbm(p*6.)-.48)*.3*(1.-pane)+clamp(hollow,0.,.3)*.6;
    float wet=water(h);
    rough=mix(rough*mix(1.,.62,smoothstep(puddlesSoft,puddlesSoft+.12,fbm(p*.21+3.7)*.75+fbm(p*.9)*.25)*step(.001,puddles)),.045,wet);
    gl_FragColor=vec4(1.-.75*clamp(hollow*2.6,0.,1.),clamp(rough,.04,1.),metal*(1.-wet),puddles>0.?wet:glow);
  }
`.replaceAll('puddlesSoft', '(puddles-.12)')

export type Sheet = { canvas: HTMLCanvasElement; relief: HTMLCanvasElement; cols: number; rows: number; kinds: number[]; span: [number, number]; puddles?: number }
/** Turn a painted sheet into color, normal and occlusion-roughness-metal maps. */
export function bake({ canvas, relief, cols, rows, kinds, span, puddles = 0 }: Sheet): Maps {
  const r = renderer!, w = canvas.width, h = canvas.height
  const source = (c: HTMLCanvasElement, color: boolean) => {
    const t = new T.CanvasTexture(c)
    if (color) t.colorSpace = T.SRGBColorSpace
    t.generateMipmaps = false
    t.minFilter = T.LinearFilter
    return t
  }
  const paint = source(canvas, true), heights = source(relief, false)
  const uniforms = {
    paint: { value: paint }, relief: { value: heights }, grid: { value: new T.Vector2(cols, rows) },
    texel: { value: new T.Vector2(1 / relief.width, 1 / relief.height) }, span: { value: new T.Vector2(...span) },
    kinds: { value: Array.from({ length: 36 }, (_, i) => kinds[i] ?? 0) }, puddles: { value: puddles },
  }
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), plane = new T.PlaneGeometry(2, 2)
  const old = r.getRenderTarget()
  const run = (fragmentShader: string, scale: number, color = false) => {
    const target = new T.WebGLRenderTarget(Math.round(w * scale), Math.round(h * scale), {
      depthBuffer: false, generateMipmaps: true, colorSpace: color ? T.SRGBColorSpace : T.NoColorSpace, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: 16,
    })
    const material = new T.ShaderMaterial({ vertexShader: bakeVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    r.setRenderTarget(target)
    r.render(new T.Mesh(plane, material), camera)
    material.dispose()
    return target.texture
  }
  const maps = { map: run(bakeColor, 1, true), normalMap: run(bakeNormal, .5), surface: run(bakeSurface, .5) }
  r.setRenderTarget(old)
  plane.dispose()
  paint.dispose()
  heights.dispose()
  canvas.width = relief.width = 0
  return maps
}

// ---------------------------------------------------------------- lighting

/** Capture a finished map as image-based light. */
export function surroundings(scene: T.Scene, eye: T.Vector3) {
  const generator = new T.PMREMGenerator(renderer!)
  const target = generator.fromScene(scene, 0, .1, 240, { size: load().textures > 2048 ? 512 : 256, position: eye })
  generator.dispose()
  return target.texture
}
const studios = new WeakMap<T.WebGLRenderer, T.Texture>()
/** Neutral reflections for armory pictures and the locker. */
export function studioLight(r: T.WebGLRenderer) {
  let env = studios.get(r)
  if (!env) {
    const generator = new T.PMREMGenerator(r)
    studios.set(r, env = generator.fromScene(new RoomEnvironment(), .03).texture)
    generator.dispose()
  }
  return env
}
