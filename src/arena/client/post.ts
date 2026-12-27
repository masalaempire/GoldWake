import * as T from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {FXAAShader} from 'three/examples/jsm/shaders/FXAAShader.js'

const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
const pass=(fragmentShader:string,uniforms:Record<string,T.IUniform>,extra:T.ShaderMaterialParameters={})=>
  new FullScreenQuad(new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false,...extra})) as Quad
type Quad=FullScreenQuad&{material:T.ShaderMaterial}
const input=(value:unknown=null)=>({value})

// Occlusion from the depth buffer alone, at half resolution. The second
// channel keeps view depth so the full-size resolve can respect silhouettes.
const occlusionShader=`
  uniform highp sampler2D depth;
  uniform mat4 inverse;
  uniform float zoom;
  uniform float R;
  uniform vec2 size;
  varying vec2 vUv;
  // At half size, samples would land exactly between two depth pixels and flip
  // from row to row. Pick one and use its true position.
  vec3 view(vec2 uv){
    vec2 full=vec2(textureSize(depth,0));
    uv=(floor(uv*full+.25)+.5)/full;
    vec4 p=inverse*vec4(vec3(uv,texture2D(depth,uv).r)*2.-1.,1.);
    return p.xyz/p.w;
  }
  void main(){
    float raw=texture2D(depth,vUv).r;
    vec3 p=view(vUv);
    if(raw>=1.||-p.z>95.){gl_FragColor=vec4(1.,-p.z,0.,1.);return;}
    vec2 t=1./size;
    vec3 l=p-view(vUv-vec2(t.x,0.)),r=view(vUv+vec2(t.x,0.))-p;
    vec3 d=p-view(vUv-vec2(0.,t.y)),u=view(vUv+vec2(0.,t.y))-p;
    vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
    float reach=min(R*zoom*.5/-p.z,.16);
    // Sixteen rotations repeat every 4x4 pixels, exactly what the resolve averages.
    ivec2 cell=ivec2(gl_FragCoord.xy)&3;
    ivec2 odd=cell&1,half2=cell>>1;
    int order=((odd.x^odd.y)*2+odd.y)*4+(half2.x^half2.y)*2+half2.y;
    float spin=float(order)/16.*6.2831853;
    float sum=0.;
    for(int i=0;i<SAMPLES;i++){
      float k=(float(i)+.5)/float(SAMPLES),a=spin+k*6.2831853*3.;
      vec3 v=view(vUv+vec2(cos(a)*size.y/size.x,sin(a))*reach*k)-p;
      float vv=dot(v,v),f=max(R*R-vv,0.)/(R*R);
      sum+=f*f*f*max(dot(v,n)-R*.018+p.z*.0015,0.)/(vv+R*R*.028);
    }
    float ao=clamp(1.-sum*2.5*R/.85/float(SAMPLES),0.,1.);
    gl_FragColor=vec4(mix(ao,1.,smoothstep(45.,95.,-p.z)),-p.z,0.,1.);
  }
`
const resolveShader=`
  uniform sampler2D occlusion;
  uniform highp sampler2D depth;
  uniform mat4 inverse;
  uniform vec2 size;
  varying vec2 vUv;
  void main(){
    float raw=texture2D(depth,vUv).r;
    if(raw>=1.){gl_FragColor=vec4(1.);return;}
    vec4 p=inverse*vec4(vec3(vUv,raw)*2.-1.,1.);
    float z=-p.z/p.w,sum=0.,total=.0001;
    for(int x=0;x<4;x++)for(int y=0;y<4;y++){
      vec2 s=texture2D(occlusion,vUv+(vec2(x,y)-1.5)/size).rg;
      float w=1./(.02+abs(s.g-z)/(.02*z+.04));
      sum+=s.r*w;total+=w;
    }
    gl_FragColor=vec4(vec3(sum/total),1.);
  }
`
// Occluded corners keep a little cool bounce light instead of going gray.
const shadeShader=`
  uniform sampler2D occlusion;
  varying vec2 vUv;
  void main(){gl_FragColor=vec4(mix(vec3(.26,.27,.36),vec3(1.),texture2D(occlusion,vUv).r),1.);}
`
const brightShader=`
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float threshold;
  varying vec2 vUv;
  vec3 tap(vec2 o){
    vec3 c=min(texture2D(source,vUv+o*texel).rgb,vec3(12.));
    if(threshold<=0.)return c;
    float l=max(c.r,max(c.g,c.b)),k=clamp(l-threshold+.2,0.,.4);
    return c*max(l-threshold,k*k/.8)/max(l,.0001);
  }
  void main(){
    vec3 c=tap(vec2(0.))*4.+tap(vec2(1.,1.))+tap(vec2(-1.,1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,-1.));
    gl_FragColor=vec4(c/8.,1.);
  }
`
const spreadShader=`
  uniform sampler2D source;
  uniform vec2 texel;
  varying vec2 vUv;
  vec3 tap(float x,float y){return texture2D(source,vUv+vec2(x,y)*texel).rgb;}
  void main(){
    vec3 c=tap(-2.,0.)+tap(2.,0.)+tap(0.,2.)+tap(0.,-2.);
    c+=2.*(tap(-1.,1.)+tap(1.,1.)+tap(1.,-1.)+tap(-1.,-1.));
    gl_FragColor=vec4(c/12.,1.);
  }
`
// Leave the painted palette alone up to a bright midtone. Only highlights that
// used to clip roll off. A filmic curve would wash out the whole picture.
const finishShader=`
  uniform sampler2D scene;
  uniform bool forFXAA;
  uniform sampler2D bloom;
  uniform float strength;
  uniform vec2 texel;
  uniform vec3 shade;
  uniform vec3 gleam;
  uniform vec3 mood;
  varying vec2 vUv;
  void main(){
    vec3 c=max(texture2D(scene,vUv).rgb,0.);
    // Counter the slight softness of the antialiasing. Bounded by the local range.
    vec3 n=texture2D(scene,vUv+vec2(0.,texel.y)).rgb,s=texture2D(scene,vUv-vec2(0.,texel.y)).rgb;
    vec3 e=texture2D(scene,vUv+vec2(texel.x,0.)).rgb,w=texture2D(scene,vUv-vec2(texel.x,0.)).rgb;
    c=clamp(c+(c*4.-n-s-e-w)*.11,min(c,min(min(n,s),min(e,w))),max(c,max(max(n,s),max(e,w))));
    if(strength>0.)c+=texture2D(bloom,vUv).rgb*strength;
    const float a=.8;
    // Grade in linear light: exposure, split toning, then contrast around mid gray.
    c*=mood.x;
    c*=mix(shade,gleam,smoothstep(.02,.62,dot(c,vec3(.2126,.7152,.0722))));
    c=.18*pow(max(c,0.)/.18,vec3(mood.y));
    c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,mood.z),0.);
    // Haze is blended in linear light now. Restore the depth of the shadows.
    float level0=dot(c,vec3(.2126,.7152,.0722));
    c=max(mix(vec3(level0),c,1.03),0.)*mix(.84,1.,smoothstep(0.,.3,level0));
    // Compress mostly by the brightest channel, so an orange lamp stays orange.
    float peak=max(c.r,max(c.g,c.b)),level=peak<a?peak:a+(1.-a)*(1.-exp((a-peak)/(1.-a)));
    vec3 each=mix(c,a+(1.-a)*(1.-exp((a-c)/(1.-a))),step(a,c));
    c=mix(each,c*level/max(peak,.0001),.75);
    vec2 v=vUv-.5;
    c*=1.-.11*smoothstep(.2,.62,dot(v,v)*1.25);
    // FXAA estimates contrast in display space. The direct path goes straight
    // to the canvas using the renderer's selected output color space.
    gl_FragColor=vec4(c,1.);
    if(forFXAA){
      gl_FragColor=sRGBTransferOETF(gl_FragColor);
    }else{
      #include <colorspace_fragment>
    }
    gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  }
`

// Sunlight in the air. Each step asks the shadow map whether the sun reaches
// that point, which carves shafts between roofs, cranes and awnings.
const airShader=`
  precision highp sampler2DShadow;
  uniform highp sampler2D depth;
  uniform sampler2DShadow shadow;
  uniform mat4 shadowMatrix;
  uniform mat4 inverse;
  uniform mat4 world;
  uniform vec3 toSun;
  uniform vec3 sunlight;
  uniform vec3 ambient;
  uniform float density;
  uniform float falloff;
  uniform float time;
  varying vec2 vUv;
  float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
  float noise(vec3 p){
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
  }
  void main(){
    float raw=texture2D(depth,vUv).r;
    vec4 p=inverse*vec4(vec3(vUv,raw)*2.-1.,1.);
    vec3 view=p.xyz/p.w;
    float far=min(length(view),72.);
    vec3 eye=world[3].xyz,ray=normalize(mat3(world)*view);
    ivec2 cell=ivec2(gl_FragCoord.xy)&3,odd=cell&1,high=cell>>1;
    float jitter=(float(((odd.x^odd.y)*2+odd.y)*4+(high.x^high.y)*2+high.y)+.5)/16.;
    float mu=dot(ray,toSun),g=.72;
    float phase=.22+.78*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.32;
    vec3 light=vec3(0.);
    float through=1.,before=0.;
    for(int i=0;i<STEPS;i++){
      float k=(float(i)+jitter)/float(STEPS),t=far*k*k,dt=max(t-before,0.);
      before=t;
      vec3 at=eye+ray*t;
      float thick=density*exp(-max(at.y,0.)*falloff)*(.45+1.1*noise(at*.23+vec3(time*.11,time*.02,time*.07)));
      vec4 s=shadowMatrix*vec4(at,1.);
      vec3 q=s.xyz/s.w;
      float lit=all(greaterThan(q.xy,vec2(0.)))&&all(lessThan(q.xy,vec2(1.)))&&q.z<1.?texture(shadow,vec3(q.xy,q.z-.0008)):1.;
      light+=through*thick*dt*(sunlight*phase*lit+ambient);
      through*=exp(-thick*dt);
    }
    gl_FragColor=vec4(light,through);
  }
`
const airResolve=`
  uniform sampler2D air;
  uniform highp sampler2D depth;
  uniform mat4 inverse;
  uniform vec2 size;
  varying vec2 vUv;
  float far(vec2 uv){vec4 p=inverse*vec4(vec3(uv,texture2D(depth,uv).r)*2.-1.,1.);return -p.z/p.w;}
  void main(){
    float z=far(vUv),total=.0001;
    vec4 sum=vec4(0.);
    for(int x=0;x<4;x++)for(int y=0;y<4;y++){
      vec2 uv=(floor(vUv*size-1.5)+vec2(x,y)+.5)/size;
      float w=1./(.03+abs(far(uv)-z)/(.05*z+.1));
      sum+=texture2D(air,uv)*w;total+=w;
    }
    gl_FragColor=sum/total;
  }
`
const layShader='uniform sampler2D air;varying vec2 vUv;void main(){gl_FragColor=texture2D(air,vUv);}'

/** Per-feature control for the arena menu. */
export type Effects={samples:number;fxaa:boolean;occlusion:number;bloom:number;fog:number;simple?:boolean}
/** Shadow tint, highlight tint and exposure, contrast, saturation. */
export type Grade={shade:T.Vector3;gleam:T.Vector3;mood:T.Vector3;bloom:number}
export const neutral:Grade={shade:new T.Vector3(1,1,1),gleam:new T.Vector3(1,1,1),mood:new T.Vector3(1,1,1),bloom:.16}
export type Air={sun:T.DirectionalLight;ambient:T.Color;density:number;falloff:number}

/** Draw into a linear HDR frame, then resolve it to the canvas. */
export class Post{
  private renderer:T.WebGLRenderer
  readonly hdr:boolean
  private frame?:T.WebGLRenderTarget
  private ldr?:T.WebGLRenderTarget
  private ao?:T.WebGLRenderTarget
  private smooth?:T.WebGLRenderTarget
  private fogs:T.WebGLRenderTarget[]=[]
  private vapor?:T.WebGLRenderTarget
  private key=''
  air?:Air
  grade:Grade=neutral
  private chain:T.WebGLRenderTarget[]=[]
  private simple=false
  private copy=pass(`uniform sampler2D scene;varying vec2 vUv;
    void main(){
      gl_FragColor=vec4(texture2D(scene,vUv).rgb,1.);
      #include <colorspace_fragment>
    }`,{scene:input()})
  private occlusion=pass(occlusionShader,{depth:input(),inverse:input(new T.Matrix4()),zoom:input(1),R:input(1),size:input(new T.Vector2())},{defines:{SAMPLES:12}})
  private resolve=pass(resolveShader,{occlusion:input(),depth:input(),inverse:input(new T.Matrix4()),size:input(new T.Vector2())})
  private shade=pass(shadeShader,{occlusion:input()},
    {transparent:true,blending:T.CustomBlending,blendSrc:T.DstColorFactor,blendDst:T.ZeroFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
  private march=pass(airShader,{depth:input(),shadow:input(),shadowMatrix:input(new T.Matrix4()),inverse:input(new T.Matrix4()),
    world:input(new T.Matrix4()),toSun:input(new T.Vector3()),sunlight:input(new T.Color()),ambient:input(new T.Color()),
    density:input(0),falloff:input(0),time:input(0)},{defines:{STEPS:32}})
  private clearAir=pass(airResolve,{air:input(),depth:input(),inverse:input(new T.Matrix4()),size:input(new T.Vector2())})
  private lay=pass(layShader,{air:input()},{transparent:true,blending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.SrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
  private bright=pass(brightShader,{source:input(),texel:input(new T.Vector2()),threshold:input(0)})
  private spread=pass(spreadShader,{source:input(),texel:input(new T.Vector2())},{transparent:true,blending:T.AdditiveBlending})
  private composite=pass(finishShader,{forFXAA:input(false),scene:input(),bloom:input(),strength:input(0),texel:input(new T.Vector2()),shade:input(neutral.shade),gleam:input(neutral.gleam),mood:input(neutral.mood)})
  private fxaa=pass(FXAAShader.fragmentShader.replace('_SubpixelBlending = 1.0','_SubpixelBlending = 0.4')
    .replace('gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );',
      'gl_FragColor = sRGBTransferEOTF(ApplyFXAA(tDiffuse, resolution.xy, vUv));\n#include <colorspace_fragment>\n'),
    {tDiffuse:input(),resolution:input(new T.Vector2())})
  constructor(renderer:T.WebGLRenderer){
    this.renderer=renderer
    this.hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
  }
  /** Match the canvas after its size, pixel ratio or quality changes. */
  resize(effects:Effects){
    const {x:w,y:h}=this.renderer.getDrawingBufferSize(new T.Vector2())
    const key=[w,h,JSON.stringify(effects)].join()
    if(this.key===key)return
    this.key=key
    this.frame?.depthTexture?.dispose()
    for(const t of [this.frame,this.ldr,this.ao,this.smooth,...this.fogs,...this.chain])t?.dispose()
    const half={type:T.HalfFloatType,depthBuffer:false}
    const taps=this.hdr?effects.occlusion:0,fog=this.hdr?effects.fog:0
    const shaded=taps>0,levels=this.hdr&&effects.bloom?6:0
    // Smoke needs scene depth even on WebGL 2 devices without HDR targets.
    this.simple=!!effects.simple
    this.frame=new T.WebGLRenderTarget(w,h,{type:this.hdr&&!this.simple?T.HalfFloatType:T.UnsignedByteType,
      samples:effects.samples,depthTexture:new T.DepthTexture(w,h)})
    this.vapor?.dispose()
    this.vapor=undefined
    this.ldr=effects.fxaa?new T.WebGLRenderTarget(w,h,{depthBuffer:false}):undefined
    const size=(k:number)=>[Math.max(1,Math.ceil(w/k)),Math.max(1,Math.ceil(h/k))] as const
    this.ao=shaded?new T.WebGLRenderTarget(...size(taps>16?1:2),{...half,minFilter:T.NearestFilter,magFilter:T.NearestFilter}):undefined
    this.smooth=shaded?new T.WebGLRenderTarget(w,h,{depthBuffer:false}):undefined
    this.fogs=fog?[new T.WebGLRenderTarget(...size(fog>32?1:2),{...half,minFilter:T.NearestFilter,magFilter:T.NearestFilter}),new T.WebGLRenderTarget(w,h,half)]:[]
    this.chain=[2,4,8,16,32,64].slice(0,levels).map(k=>new T.WebGLRenderTarget(...size(k),half))
    const define=(quad:Quad,name:string,value:number)=>{
      if(!value||quad.material.defines![name]===value)return
      quad.material.defines![name]=value
      quad.material.needsUpdate=true
    }
    define(this.occlusion,'SAMPLES',taps)
    define(this.march,'STEPS',fog)
  }
  private run(quad:Quad,target:T.WebGLRenderTarget|null,values:Record<string,unknown>){
    for(const [key,value] of Object.entries(values))quad.material.uniforms[key].value=value
    this.renderer.setRenderTarget(target)
    const clear=this.renderer.autoClear
    this.renderer.autoClear=false
    quad.render(this.renderer)
    this.renderer.autoClear=clear
  }
  /** Render the world. Anything drawn afterwards, such as a held weapon, goes on top. */
  world(scene:T.Scene,camera:T.PerspectiveCamera){
    const r=this.renderer
    r.setRenderTarget(this.frame??null)
    r.clear()
    r.render(scene,camera)
    this.occlude(camera,.85)
    this.haze(camera)
  }
  private haze(camera:T.PerspectiveCamera){
    const air=this.air,map=air?.sun.shadow.map?.depthTexture
    if(!this.frame||!air||!map||!this.fogs.length)return
    const [raw,clean]=this.fogs,{sun}=air,depth=this.frame.depthTexture,inverse=camera.projectionMatrixInverse
    this.run(this.march,raw,{depth,inverse,shadow:map,shadowMatrix:sun.shadow.matrix,world:camera.matrixWorld,
      toSun:sun.position.clone().sub(sun.target.position).normalize(),sunlight:sun.color.clone().multiplyScalar(sun.intensity),
      ambient:air.ambient,density:air.density,falloff:air.falloff,time:performance.now()/1000%3600})
    this.run(this.clearAir,clean,{air:raw.texture,depth,inverse,size:new T.Vector2(raw.width,raw.height)})
    this.run(this.lay,this.frame,{air:clean.texture})
  }
  /** Lay a full-screen volume over the world. It reads depth and returns light and transparency. */
  overlay(quad:FullScreenQuad,camera:T.PerspectiveCamera){
    const frame=this.frame
    if(!frame?.depthTexture)return false
    this.vapor??=new T.WebGLRenderTarget(frame.width,frame.height,{type:frame.texture.type,depthBuffer:false})
    this.run(quad as Quad,this.vapor,{depth:frame.depthTexture,inverse:camera.projectionMatrixInverse,world:camera.matrixWorld})
    this.run(this.lay,frame,{air:this.vapor.texture})
    return true
  }
  /** Shade the crevices of whatever was drawn since the depth was last cleared. */
  occlude(camera:T.PerspectiveCamera,radius:number){
    if(!this.frame||!this.ao||!this.smooth)return
    const depth=this.frame.depthTexture,inverse=camera.projectionMatrixInverse
    this.run(this.occlusion,this.ao,{depth,inverse,R:radius,zoom:camera.projectionMatrix.elements[5],size:new T.Vector2(this.ao.width,this.ao.height)})
    // The frame owns this depth texture. Read it into a separate target first,
    // because sampling an attached texture while drawing is undefined.
    this.run(this.resolve,this.smooth,{occlusion:this.ao.texture,depth,inverse,size:new T.Vector2(this.ao.width,this.ao.height)})
    this.run(this.shade,this.frame,{occlusion:this.smooth.texture})
  }
  finish(){
    if(!this.frame)return
    if(this.simple)return this.run(this.copy,null,{scene:this.frame.texture})
    let source=this.frame
    for(const [i,target] of this.chain.entries()){
      this.run(this.bright,target,{source:source.texture,texel:new T.Vector2(1/source.width,1/source.height),threshold:i?0:1.02})
      source=target
    }
    for(let i=this.chain.length-1;i>0;i--){
      const from=this.chain[i]
      this.run(this.spread,this.chain[i-1],{source:from.texture,texel:new T.Vector2(.5/from.width,.5/from.height)})
    }
    const texel=new T.Vector2(1/this.frame.width,1/this.frame.height)
    this.run(this.composite,this.ldr??null,{forFXAA:!!this.ldr,scene:this.frame.texture,bloom:this.chain[0]?.texture??null,
      strength:this.chain.length?this.grade.bloom:0,shade:this.grade.shade,gleam:this.grade.gleam,mood:this.grade.mood,texel})
    if(this.ldr)this.run(this.fxaa,null,{tDiffuse:this.ldr.texture,resolution:texel})
  }
}
