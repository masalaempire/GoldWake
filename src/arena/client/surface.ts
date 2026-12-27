import * as T from 'three'

// How light behaves on one vertex of a batched mesh, from 0 to 1.
// thin:  leaves and cloth. Sunlight passes through and leaves the far side dyed.
// flesh: skin. Light wraps past the terminator and red travels furthest.
// gloss: metal. Adds a sun highlight and a cheap reflection of sky and ground.
export type Matter=readonly [thin:number,flesh:number,gloss:number]
export const MATTE:Matter=[0,0,0]
export const LEAF:Matter=[.62,0,0]
export const CLOTH:Matter=[.9,0,0]

// The palettes already use one color per material, so plain colors are enough
// to recognize metal and skin. Batch.matter overrides the palette.
const palette=new Map<number,Matter>()
const assign=(m:Matter,...colors:number[])=>colors.forEach(c=>palette.set(c,m))
assign([0,0,.85],0xf7b845,0xe7ab40,0xe4a044,0xffdc88,0xffc259,0xe6a440,0xf4b242,0xffb729)
assign([0,0,.7],0xb47734,0xe39637,0x718692,0xc78736,0xe0b95a,0xf8bd55,0xf7b84d,0xefad44,0xe2ad55,0xb6d8dd,0x84d9d2)
assign([0,0,.55],0x243044,0x35475c,0x41475b,0x27374a,0x162433,0x273747)
assign([.5,0,0],0xe62767,0xff5888)
assign([0,0,.9],0xbaddeb,0xe5faff)
assign([0,1,0],0xb36d44,0xe2a371,0x8f543f,0xd48c54,0xcc7851,0xa85e3b,0xdf9664,0x79432d,0xde995d,0xb36949,
  0xb56541,0xd88c56,0xbc7550,0xbd7553,0xa86644,0x93553a)
assign([.3,0,0],0x185c49,0x00835b,0x317a3e,0x267449,0x52b441,0x37a151,0x88be32,0x26935a)
// Shared palm and sprig painters pass shaded greens as Color objects.
export const matterOf=(tint:number|T.Color)=>typeof tint==='number'?palette.get(tint)??MATTE:
  tint.g>tint.r&&tint.g>tint.b?LEAF:MATTE

const direct=`
  #include <lights_lambert_pars_fragment>
  varying vec3 vMatter;
  void RE_Direct_Matter(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,
      const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
    float facing=dot(geometryNormal,directLight.direction);
    vec3 albedo=material.diffuseColor;
    vec3 bleed=vMatter.y*vec3(.46,.17,.09);
    vec3 lit=clamp((facing+bleed)/((1.+bleed)*(1.+bleed)),0.,1.);
    reflectedLight.directDiffuse+=lit*directLight.color*BRDF_Lambert(albedo)*(1.-.3*vMatter.z);
    if(vMatter.x>0.){
      // Pigment filters the light, so the transmitted color is more saturated.
      vec3 dye=albedo*(.35+.95*albedo/max(max(albedo.r,max(albedo.g,albedo.b)),.05));
      float glow=pow(saturate(dot(geometryViewDir,-normalize(directLight.direction+geometryNormal*.3))),4.);
      reflectedLight.directDiffuse+=vMatter.x*directLight.color*RECIPROCAL_PI*dye*(saturate(-facing)*.8+glow*.7);
    }
    if(vMatter.z>0.){
      vec3 h=normalize(directLight.direction+geometryViewDir);
      float shine=pow(saturate(dot(geometryNormal,h)),mix(14.,64.,vMatter.z))*saturate(facing*4.);
      reflectedLight.directDiffuse+=vMatter.z*shine*directLight.color*(albedo*1.1+.09);
    }
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Matter
`
// Within arm's reach, flat colors look like plastic. Fine streaks along the
// barrel read as wood grain and brushed metal, then fade before they can alias.
const grain=`
  #include <color_fragment>
  float reach=1.-smoothstep(.7,1.5,vViewPosition.z);
  if(reach>0.&&vMatter.y<.5&&vMatter.x<.1){
    vec2 g=vec2(vGrain.x*88.+vGrain.y*113.,vGrain.z*(vMatter.z>.1?5.:11.));
    g.x+=sin(vGrain.z*21.+vGrain.y*17.)*(vMatter.z>.1?.0:1.3);
    float coarse=grainNoise(g),thin=grainNoise(g*vec2(3.7,2.3)+7.);
    diffuseColor.rgb*=1.+reach*(vMatter.z>.1?.2:.34)*(coarse*.6+thin*.4-.5);
  }
`
const noise=`
  varying vec3 vGrain;
  float grainHash(vec2 p){vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
  float grainNoise(vec2 p){
    vec2 c=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(grainHash(c),grainHash(c+vec2(1.,0.)),f.x),mix(grainHash(c+vec2(0.,1.)),grainHash(c+1.),f.x),f.y);
  }
`
const mirror=`
  #include <lights_fragment_end>
  if(vMatter.z>0.){
    vec3 bounce=reflect(-geometryViewDir,normal);
    float height=(vec4(bounce,0.)*viewMatrix).y;
    float rim=pow(1.-saturate(dot(geometryViewDir,normal)),4.);
    vec3 around=mix(vec3(.3,.25,.21),vec3(.72,.9,1.),smoothstep(-.15,.55,height));
    reflectedLight.indirectDiffuse+=vMatter.z*around*(diffuseColor.rgb*.45+.012+rim*.16);
  }
`
// Offset shadow lookups toward the sun on either side of a sheet. The stock
// offset follows the front normal, which puts a backlit leaf in its own shadow.
export const twoSidedShadows=T.ShaderChunk.shadowmap_vertex.replace(
  'shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias',
  'shadowWorldNormal * sign( - dot( shadowWorldNormal, vec3( directionalShadowMatrix[ i ][ 0 ].z, directionalShadowMatrix[ i ][ 1 ].z, directionalShadowMatrix[ i ][ 2 ].z ) ) ) * directionalLightShadows[ i ].shadowNormalBias')

/** Add translucency, skin scattering and metal to a Lambert material. */
export function enrich<M extends T.MeshLambertMaterial>(material:M,all?:Matter){
  const value=all?'vec3('+all.map(n=>n.toFixed(3)).join(',')+')':'matter'
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\n'+(all?'':'attribute vec3 matter;\n')+'varying vec3 vMatter;varying vec3 vGrain;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvMatter='+value+';vGrain=position;')
      .replace('#include <shadowmap_vertex>',twoSidedShadows)
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>',direct+(all?'':noise))
      .replace('#include <color_fragment>',all?'#include <color_fragment>':grain)
      .replace('#include <lights_fragment_end>',mirror)
  }
  material.customProgramCacheKey=()=>'matter:'+value
  return material
}
