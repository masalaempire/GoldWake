import {coastWaves,COAST_EXTENT,GOLDHEART,pool,river} from '../../shared/goldheart.ts'
import * as T from 'three'
import {Batch} from './batch.ts'
import {random,TAU} from '../../shared/world.ts'
import type {Island,Point} from '../../shared/world.ts'

// Stylized ocean. The dense area follows the viewer. Waves are functions of
// world position, so the sea and whitecaps don't slide when the player moves.
// These shaders mix display colors. Hand linear light to the renderer, which
// encodes it again only when drawing straight to the canvas.
const linear=`
  vec3 linear(vec3 c){return mix(c/12.92,pow((max(c,0.)+.055)/1.055,vec3(2.4)),step(.04045,c));}
`
const skyColor=`
  vec3 skyColor(float h){
    vec3 color=mix(vec3(.63,.878,.925),vec3(.14,.69,.905),smoothstep(-.03,.25,h));
    return mix(color,vec3(.034,.332,.684),smoothstep(.16,.76,h));
  }
`
const waterVertex=`
  uniform float time;
  uniform vec2 focus;
  varying vec3 wp;
  varying float rise;
  void main(){
    vec2 p=position.xz+focus;
    float u=time;
    float surf=sin(p.x*.71+p.y*.43+u*1.2)*.084
      +sin(p.y*.84-p.x*.37+u*1.57)*.078
      +sin(p.y*.42-p.x*.16+u*.75)*.093
      +sin(p.y*1.65+p.x*.65-u*1.85)*.037;
    float r=distance(cameraPosition.xz,p);
    wp=vec3(p.x,surf*(.56+.56*smoothstep(6.,80.,r)),p.y);
    rise=surf;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const coastline=coastWaves.map(([size,n,phase])=>
  size.toFixed(2)+'*sin(theta*'+n.toFixed(1)+'+('+phase.toFixed(2)+'))').join('+')
const gl=(n:number)=>n.toFixed(4)
const waterFragment=linear+skyColor+`
  uniform float time;
  uniform vec3 sun;
  uniform vec3 shores[6];
  uniform vec4 trails[4];
  uniform vec4 course;
  uniform float menu;
  varying vec3 wp;
  varying float rise;
  float hash(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float noise(vec2 p){
    vec2 cell=floor(p);
    vec2 f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),f.x),mix(hash(cell+vec2(0.,1.)),hash(cell+1.),f.x),f.y);
  }
  void main(){
    vec3 dir=normalize(cameraPosition-wp);
    vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
    if(n.y<0.)n=-n;
    vec2 p=wp.xz;
    float u=time;
    float d=distance(wp,cameraPosition);
    float a=noise(p*.255+vec2(u*.17,u*.14));
    float b=noise(p*.81-vec2(u*.45,u*.13));
    float r=200.;
    for(int j=0;j<6;j++){
      vec3 i=shores[j];
      r=min(r,distance(p,i.xy)-i.z);
    }
    float flow=0.;
    if(menu<.5 && abs(p.x)<${gl(COAST_EXTENT+25)} && abs(p.y)<${gl(COAST_EXTENT+25)}) {
      float theta=atan(p.x,-p.y);
      float coast=length(p)-${gl(GOLDHEART.radius)}-(${coastline});
      vec2 basin=vec2(${gl(pool.x)},${gl(pool.z)});
      float along=clamp(p.y,basin.y,${gl(river.end)});
      float mid=basin.x+${gl(river.bend)}*sin((along-basin.y)*${gl(river.frequency)});
      float width=${gl(river.halfWidth)}+max(0.,along-${gl(river.widenAt)})*${gl(river.flare)};
      float channel=width-distance(p,vec2(mid,along));
      float pool=${gl(pool.radius)}-distance(p,basin);
      r=min(r,max(coast,max(channel,pool)));
      // Broken glints follow the bends from the waterfall to the open sea.
      if(max(channel,pool)>0.){
        float current=noise(vec2((p.x-mid)*1.65,(p.y-u*2.25)*.49));
        flow=smoothstep(.71,.92,current)*smoothstep(.2,4.,r)*(1.-smoothstep(0.,16.,coast));
        float ripple=length(p-vec2(20.,9.));
        flow+=max(0.,sin(ripple*3.1-time*4.9+b*3.))*(1.-smoothstep(2.,11.,ripple));
      }
    }
    // Wind ripples catch the sky between the broad facets of the swell.
    vec2 q=p*2.1+vec2(u*.55,-u*.38),s=p*5.3-vec2(u*.8,u*.62);
    float near=1.-smoothstep(10.,95.,d);
    vec2 slope=.34*(vec2(noise(q+vec2(.35,0.)),noise(q+vec2(0.,.35)))-noise(q));
    slope+=.2*near*(vec2(noise(s+vec2(.35,0.)),noise(s+vec2(0.,.35)))-noise(s));
    vec3 fine=normalize(vec3(n.x*.8-slope.x*(.35+.65*near),n.y,n.z*.8-slope.y*(.35+.65*near)));
    float foamDist=r+.64*a+.19*sin(time*1.4+p.x*.7+p.y*.95);
    float shallows=1.-smoothstep(.45,23.,r+4.*a-2.);
    float brightness=clamp(.44+rise*.95+n.z*1.39+n.x*1.07+.18*a,0.,1.);
    vec3 deep=mix(vec3(.004,.163,.29),vec3(.013,.455,.58),brightness);
    vec3 bright=mix(vec3(.006,.47,.49),vec3(.043,.78,.68),brightness);
    vec3 surf=mix(deep,bright,min(1.,shallows+menu*.23));
    surf=mix(surf,vec3(.19,.9,.79),1.-smoothstep(.2,7.,r));
    // Sunlight entering the back of a crest leaves its thin top glowing green.
    float toward=max(0.,dot(-dir,normalize(vec3(sun.x,.12,sun.z))));
    float crest=smoothstep(.02,.24,rise+(b-.5)*.09);
    surf+=vec3(.01,.4,.3)*crest*(.2+.8*toward*toward)*(1.-smoothstep(50.,190.,d));
    vec3 bounce=reflect(-dir,fine);
    float fresnel=.02+.98*pow(1.-max(dot(fine,dir),0.),5.);
    surf=mix(surf,skyColor(abs(bounce.y)),min(.55,fresnel*.62));
    float reflectDot=max(0.,dot(bounce,sun));
    float glint=pow(reflectDot,260.)*smoothstep(.3,.7,b)+.12*pow(reflectDot,40.);
    float line=sin(foamDist*2.-u*1.45);
    float foam=(1.-smoothstep(.22,.91,foamDist))*.92+flow*.65;
    foam+=smoothstep(.8,.96,line+a*.26)*(1.-smoothstep(.8,4.,r))*.72;
    float shadow=0.;
    for(int j=0;j<4;j++){
      vec4 t=trails[j];
      vec2 v=p-t.xy;
      vec2 f=vec2(dot(v,vec2(t.w,-t.z)),dot(v,t.zw));
      float l=length(vec2(f.x*2.35,f.y));
      shadow=max(shadow,(1.-smoothstep(4.,12.,l))*.55);
      float outline=3.14-.083*pow(max(0.,abs(f.y)-2.),2.);
      float edge=abs(f.x)-outline;
      float sail=course[j];
      foam+=max(0.,.89-abs(edge-.4+b*.57))*(1.-smoothstep(7.2,9.7,abs(f.y)))*(.48+sail*.9);
      float back=-f.y;
      float ripple=abs(abs(f.x)-2.67-max(0.,back-3.)*.3);
      foam+=sail*max(0.,1.-ripple*.67)*smoothstep(1.,7.,back)*(1.-smoothstep(8.,31.,back))*(.36+b);
      foam+=sail*(1.-smoothstep(1.,4.8,abs(f.x)))*smoothstep(4.,10.,back)*(1.-smoothstep(10.,28.,back))*b;
    }
    surf*=1.-shadow;
    float white=smoothstep(.66,.78,b*.59+a*.25+rise*.96+n.x*.46);
    float mask=clamp(foam*(.59+b)+white*(1.-smoothstep(26.,136.,d)),0.,1.);
    surf=mix(surf,vec3(.76,1.,.95),mask);
    surf+=.057*step(.96,abs(sin(p.y*6.+p.x*2.4+a*5.+u*.8)))*smoothstep(.5,.76,b)*(1.-smoothstep(14.,61.,d));
    float haze=1.-exp(-d*d*.000009);
    surf=mix(surf,vec3(.57,.85,.89),haze);
    surf=linear(surf)+vec3(1.,.74,.4)*glint*3.*(1.-mask)*(1.-shadow)*(1.-haze);
    gl_FragColor=vec4(surf,1.);
    #include <colorspace_fragment>
  }
`
const skyVertex=`
  varying vec3 d;
  void main(){
    d=position;
    vec4 p=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
    gl_Position=p.xyww;
  }
`
const skyFragment=linear+skyColor+`
  uniform vec3 sun; varying vec3 d;
  void main(){
    vec3 dir=normalize(d);
    float h=max(dir.y,0.);
    float f=max(0.,dot(sun,dir));
    vec3 color=skyColor(h);
    color+=vec3(.67,.34,.11)*pow(f,9.)*.86;
    color+=vec3(1.,.63,.12)*pow(f,84.)*.63;
    color=linear(color)+vec3(5.,4.1,2.4)*smoothstep(.9987,.9992,f);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }
`
function oceanGrid(){
  const g=new T.BufferGeometry(),vertices=[],indices=[]
  const n=182
  const spread=(v:number)=>{
    const u=v/n
    return Math.sign(u)*(Math.abs(u)*76+Math.pow(Math.abs(u),4)*220+Math.pow(Math.abs(u),12)*710)
  }
  const width=n*2+1
  const r=random(84)
  for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
    const k=(i+n)*width+j+n
    vertices.push(spread(j+r()*.38),0,spread(i+r()*.38))
    if(j<n&&i<n){
      if((i+j)%2)indices.push(k,k+width,k+1,k+1,k+width,k+width+1)
      else indices.push(k,k+width,k+width+1,k,k+width+1,k+1)
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices)
  return g
}
const cloudShader=new T.ShaderMaterial({
  uniforms:{sun:{value:new T.Vector3()}},
  vertexShader:`varying float lightness;varying float high;varying vec3 ray;
  void main(){
    high=position.y;
    ray=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
    lightness=dot(normalize(normal),normalize(vec3(-.4,.85,.32)));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:linear+`uniform vec3 sun;varying float lightness;varying float high;varying vec3 ray;
  void main(){
    float k=smoothstep(.19,.86,lightness*.45+smoothstep(20.,58.,high)*.76);
    vec3 color=linear(mix(vec3(.68,.84,.91),vec3(1.,.985,.902),k));
    // Thin cloud near the sun scatters light forward toward the viewer.
    color+=vec3(.5,.34,.16)*pow(max(0.,dot(normalize(ray),sun)),7.);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`,
  side:T.DoubleSide
})
const snap=new T.Vector3(),turn=new T.Quaternion()
type Trail=Point&{yaw:number;speed:number}
export class Sea {
  root=new T.Group()
  sun=new T.Vector3(-.51,.69,-.51).normalize()
  ocean:T.Mesh
  clouds=new T.Group()
  gulls:T.Group[]=[]
  light=new T.DirectionalLight(0xffecd0,2.28)
  private uniforms={
    time:{value:0},focus:{value:new T.Vector2()},sun:{value:this.sun},
    shores:{value:Array.from({length:6},()=>new T.Vector3(0,0,-1000))},
    trails:{value:Array.from({length:4},()=>new T.Vector4(2000,2000,0,1))},
    course:{value:new T.Vector4()},menu:{value:0}
  }
  constructor(scene:T.Scene){
    scene.add(this.root)
    scene.fog=new T.FogExp2(0xa7dfe8,.0023)
    const sky=new T.Mesh(new T.SphereGeometry(750,22,14),new T.ShaderMaterial({
      side:T.BackSide,uniforms:{sun:this.uniforms.sun},vertexShader:skyVertex,fragmentShader:skyFragment,depthWrite:false}))
    sky.frustumCulled=false;sky.renderOrder=-1000
    this.ocean=new T.Mesh(oceanGrid(),new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:waterVertex,fragmentShader:waterFragment,side:T.DoubleSide}))
    this.ocean.frustumCulled=false
    cloudShader.uniforms.sun.value=this.sun
    this.root.add(this.ocean,sky,this.clouds,new T.HemisphereLight(0xfff7eb,0x92cdd1,1.62),this.light,this.light.target)
    const fill=new T.DirectionalLight(0xffcf87,.62)
    fill.position.set(7,4,3);this.root.add(fill)
    this.light.castShadow=true
    this.light.shadow.mapSize.set(1536,1536)
    Object.assign(this.light.shadow.camera,{top:34,bottom:-34,left:-34,right:34,near:.5,far:160})
    this.light.shadow.normalBias=.045;this.light.shadow.bias=-.00028
    this.light.shadow.camera.updateProjectionMatrix()
    const r=random(512)
    for(let j=0;j<23;j++){
      const b=new Batch(),a=TAU*j/23,length=195+r()*167
      const p=Math.cos(a)*length,q=Math.sin(a)*length,y=20+r()*39
      for(let n=0;n<11;n++){
        const shift=(n-5)*6,sz=(1-Math.abs(n-5)/7)*(.48+r()*.81)
        b.rock([p+Math.sin(a)*shift,y+sz*6,q-Math.cos(a)*shift],[sz*28,sz*(8+r()*14),sz*21],0xffffff,[.08,r()*TAU,.08],1)
      }
      const cloud=b.mesh(cloudShader,false);cloud.receiveShadow=false
      this.clouds.add(cloud)
    }
    const wing=new Batch()
    wing.tri([0,0,0],[.41,.15,0],[0,0,.17],0xfff8df).tri([.41,.15,0],[.82,.095,.16],[0,0,.17],0x4a5361)
    const mesh=wing.mesh(undefined,false)
    for(let j=0;j<14;j++){
      const obj=new T.Group(),a=mesh.clone(),b=mesh.clone()
      b.scale.x=-1
      obj.add(a,b);this.gulls.push(obj);this.root.add(obj)
    }
  }
  detail(size:number){
    const {shadow}=this.light
    if(shadow.mapSize.x===size)return
    shadow.mapSize.set(size,size)
    shadow.map?.dispose();shadow.map=null
  }
  update(cam:T.Camera,t:number,shores:Island[],boats:Trail[],menu:boolean,focus:Point){
    const pos=cam.position
    this.uniforms.time.value=t
    this.uniforms.menu.value=menu?1:0
    this.uniforms.focus.value.set(Math.round(pos.x/4)*4,Math.round(pos.z/4)*4)
    this.clouds.position.copy(pos);this.clouds.rotation.y=t*.0025
    const lightTarget=this.light.target.position
    lightTarget.set(focus.x,1,focus.z)
    this.light.position.copy(lightTarget).addScaledVector(this.sun,76)
    // Move the shadow map in whole texels so edges stay still as you walk.
    this.light.updateMatrixWorld();this.light.target.updateMatrixWorld()
    const view=this.light.shadow.camera
    view.position.copy(this.light.position);view.lookAt(lightTarget);view.updateMatrixWorld()
    const step=68/this.light.shadow.mapSize.x
    snap.copy(lightTarget).applyQuaternion(turn.copy(view.quaternion).invert())
    snap.set(Math.round(snap.x/step)*step-snap.x,Math.round(snap.y/step)*step-snap.y,0).applyQuaternion(view.quaternion)
    lightTarget.add(snap);this.light.position.add(snap)
    const ds=(a:Point)=>(a.x-pos.x)**2+(a.z-pos.z)**2
    const sorted=shores.filter(i=>menu||i.home).sort((a,b)=>ds(a)-ds(b))
    this.uniforms.shores.value.forEach((o,k)=>{
      const i=sorted[k]
      if(i)o.set(i.x,i.z,i.radius);else o.set(1000,1000,-1000)
    })
    const wakes=boats.slice().sort((a,b)=>ds(a)-ds(b))
    this.uniforms.trails.value.forEach((v,k)=>{
      const ship=wakes[k]
      if(ship)v.set(ship.x,ship.z,Math.sin(ship.yaw),-Math.cos(ship.yaw))
      else v.set(2000,2000,0,1)
      this.uniforms.course.value.setComponent(k,ship?Math.min(1,Math.abs(ship.speed)*.205):0)
    })
    this.gulls.forEach((g,j)=>{
      const i=menu?{x:8,z:10,home:1}:shores[j%shores.length]
      if(!i)return
      const a=j*1.81+t*(.148+j*.0021),r=(menu||i.home?19:84)+j%6*6
      g.position.set(i.x+r*Math.cos(a),12+Math.sin(a*2.63)*1.8+(j%7)*1.63,i.z+r*Math.sin(a))
      g.rotation.y=-a;g.rotation.z=.25*Math.sin(a)
      g.children[0].rotation.z=.5*Math.sin(t*4+j)*Math.max(0,Math.cos(t+j))
      g.children[1].rotation.z=-g.children[0].rotation.z
    })
  }
}
