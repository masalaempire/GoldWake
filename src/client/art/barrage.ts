import * as T from 'three'
import { canvasTexture, cached } from './batch.ts'
import { clamp, TAU, type Shot } from '../../shared/world.ts'
import { FIRE, GRAVITY, SCATTER, type salvo } from '../../shared/gunnery.ts'
import type { Effect,Trace } from '../../shared/protocol.ts'

type Kind = 'chip' | 'spark' | 'spray' | 'ring' | 'soot' | 'fire' | 'trace'
type Particle = {
  kind: Kind
  p: T.Vector3
  v: T.Vector3
  scale: T.Vector3
  tint: T.Color
  gravity: number
  life: number
  age: number
  spin: number
}
const up=new T.Vector3(0,1,0), axis=new T.Vector3(), point=new T.Vector3()
const temp=new T.Object3D(), color=new T.Color()
const material=new T.MeshBasicMaterial()
const tile=new T.PlaneGeometry()
const sparkle=new T.IcosahedronGeometry(1,0)
const ring=new T.RingGeometry(.945,1,36)
ring.rotateX(-Math.PI/2)

// Smoke and fire use soft instanced billboards. Opacity lives on each instance,
// so a broadside still needs only one draw call for all its powder smoke.
function clouds(fire:boolean){
  const tex=canvasTexture(96,96,c=>{
    const ramp=c.createRadialGradient(48,48,0,48,48,47)
    ramp.addColorStop(0,'#fff')
    ramp.addColorStop(.32,fire?'#ffffffde':'#ffffffd0')
    ramp.addColorStop(.67,fire?'#ffffff46':'#ffffff8f')
    ramp.addColorStop(1,'#ffffff00')
    c.fillStyle=ramp;c.fillRect(0,0,96,96)
  })
  const g=tile.clone()
  const alpha=new T.InstancedBufferAttribute(new Float32Array(320),1)
  g.setAttribute('opacity',alpha)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:fire?T.AdditiveBlending:T.NormalBlending,
    uniforms:{disc:{value:tex}},
    vertexShader:`
      attribute float opacity;
      varying vec4 paint;
      varying vec2 coords;
      void main(){
        paint=vec4(instanceColor,opacity);
        coords=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D disc;
      varying vec4 paint;
      varying vec2 coords;
      void main(){
        gl_FragColor=vec4(paint.rgb,paint.a*texture2D(disc,coords).a);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.InstancedMesh(g,mat,320)
  mesh.renderOrder=fire?4:3
  return mesh
}
function roundShot(ammo:number){
  const g=new T.Group()
  const hot=ammo===FIRE
  const ball=new T.Mesh(new T.SphereGeometry(.256,14,10),new T.MeshPhongMaterial({
    color:hot?0xff862d:0x131822,specular:0xeff5ff,shininess:16,emissive:hot?0xff4208:0x100807,flatShading:true
  }))
  // Dark iron against sky, a hot heel against the sea. The tapered wake
  // points backward along the current velocity, including on the way down.
  // A gunner looking down the flight path must still see the iron, even
  // when the wake points straight back at the camera.
  const wake=new T.Mesh(new T.ConeGeometry(.21,1,8),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying float strength;
      void main(){
        vec3 axis=normalize(modelViewMatrix[1].xyz);
        float facing=abs(dot(axis,normalize(modelViewMatrix[3].xyz)));
        strength=(1.-smoothstep(.88,.998,facing))*(1.-uv.y*.87);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying float strength;
      void main(){
        gl_FragColor=vec4(1.,.48,.062,strength);
        #include <colorspace_fragment>
      }
    `
  }))
  wake.rotation.x=Math.PI/2
  const rim=new T.Mesh(new T.TorusGeometry(.241,.04,6,16),new T.MeshBasicMaterial({color:hot?0xfff085:0xffce5a}))
  rim.position.z=.119
  g.add(ball,wake,rim)
  return g
}

export class Barrage {
  root=new T.Group()
  private balls=new Map<number,T.Object3D>()
  private launches=new Map<number,T.Vector3>()
  private pending:Shot[]=[]
  private age=0
  private lead=new Map<number,number>()
  private particles:Particle[]=[]
  private batches={
    chip:new T.InstancedMesh(new T.BoxGeometry(1,1,1),material,220),
    spark:new T.InstancedMesh(sparkle,material,420),
    trace:new T.InstancedMesh(sparkle,material,96),
    spray:new T.InstancedMesh(sparkle,material,420),
    ring:new T.InstancedMesh(ring,new T.MeshBasicMaterial({side:T.DoubleSide}),28),
    fire:clouds(true),soot:clouds(false)
  }
  private lamp=new T.PointLight(0xff9031,0,10,1.7)
  constructor(){
    for(const b of Object.values(this.batches)){
      b.setColorAt(0,color)
      b.count=0;b.visible=false
      b.frustumCulled=false
      b.instanceMatrix.setUsage(T.DynamicDrawUsage)
      this.root.add(b)
    }
    this.root.add(this.lamp)
  }
  clear(){
    for(const o of this.balls.values())o.removeFromParent()
    this.balls.clear();this.launches.clear()
    this.pending=[];this.lead.clear()
    this.particles.length=0
    this.lamp.intensity=0
    for(const b of Object.values(this.batches))b.count=0
  }
  private emit(kind:Kind,p:T.Vector3,v:T.Vector3,tint:number,life:number,w:number,h=w,gravity=0){
    if(this.particles.length>=760)this.particles.shift()
    const f={kind,p:p.clone(),v,tint:new T.Color(tint),life,age:0,scale:new T.Vector3(w,h,w),spin:Math.random()*TAU,gravity}
    this.particles.push(f)
    return f
  }
  private flash(p:T.Vector3,power:number){
    this.lamp.position.copy(p)
    this.lamp.intensity=power
  }
  muzzle(p:T.Vector3,dir:T.Vector3,item:number){
    const scale=item===6?1.35:item===5?1.05:.79
    this.flash(p,5*scale)
    for(let j=0;j<9;j++){
      const v=new T.Vector3().randomDirection().multiplyScalar(1.5)
      v.addScaledVector(dir,1+j*.59)
      this.emit('fire',p,v,j<3?0xff8024:0xffdf84,.045+Math.random()*.061,.28*scale,.38*scale)
      this.emit('spark',p,v.clone().multiplyScalar(2.4),0xffb646,.16+Math.random()*.1,.012,.068,5)
      if(j%2===0)this.emit('soot',p,new T.Vector3(.6+Math.random(),.8+Math.random(),0).addScaledVector(dir,1+j*.28),
        0xbfb6a0,.54,.46*scale)
    }
  }
  volley(p:T.Vector3,traces:Trace[],phase:'full'|'preview'|'confirmed'='full'){
    for(const [x,y,z,surface] of traces){
      const end=new T.Vector3(x,y,z), travel=end.clone().sub(p),length=travel.length()
      if(length>1.5&&phase!=='confirmed'){
        this.emit('trace',p,travel,0xffdf88,.095,.014,length*.46)
      }
      // Play the streak immediately. Only confirmed shots get character sparks.
      if(surface==='air'||phase==='preview'&&surface==='pirate'||phase==='confirmed'&&surface!=='pirate')continue
      const color=surface==='water'?0xc4faff:surface==='land'?0xdcb987:surface==='wood'?0xa65b29:0xffbc47
      for(let j=0;j<5;j++){
        const v=new T.Vector3().randomDirection().multiplyScalar(2.6)
        v.y=Math.abs(v.y)+.85
        this.emit('spark',end,v,color,.21+Math.random()*.2,.023,.094,11)
      }
      this.emit('soot',end,new T.Vector3(.2,1.2,.12),color,.36,.74)
    }
  }
  smolder(p:T.Vector3,critical:boolean){
    // Damaged timbers give a readable cue even after the initial burst.
    const v=new T.Vector3(1.2+Math.random(),2+Math.random()*1.3,Math.random()-.5)
    this.emit('soot',p,v,critical?0x312730:0x625552,2+Math.random()*.92,critical?3.6:2.85,3.7,-4.4)
  }
  private plume(p:T.Vector3,d:T.Vector3,fire:boolean){
    for(let k=0;k<19;k++){
      const a=TAU*k/19,r=.55+Math.random()*1.62
      const v=new T.Vector3(Math.sin(a)*r,1.35+Math.random()*1.64,Math.cos(a)*r)
      v.addScaledVector(d,1.6+Math.random()*6.2)
      const offset=point.copy(p).addScaledVector(d,Math.random()*.64)
      const f=this.emit('soot',offset,v,fire?(k%2?0xdfc4a4:0xb39c88):(k%2?0x644333:0x40373a),
        .68+Math.random()*.85,.86+Math.random()*1.21)
      // Leave the center of the gunner's sight clear once the flash dies.
      if(fire)f.v.addScaledVector(new T.Vector3(d.z,0,-d.x),(k%2?1:-1)*(4.2+Math.random()*2.3))
    }
    for(let k=0;k<10;k++){
      const v=new T.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5)
      v.multiplyScalar(4).addScaledVector(d,4+Math.random()*12)
      if(!fire)v.addScaledVector(point.set(d.z,0,-d.x),(k%2?-1:1)*Math.random()*10)
      this.emit('fire',p,v,k%4?0xff4605:0xffce57,(fire?.10:.29)+Math.random()*.17,(fire?1.17:3.7)+Math.random()*1.74)
    }
    for(let k=0;k<27;k++){
      const v=new T.Vector3().randomDirection().multiplyScalar(2+Math.random()*7)
      v.addScaledVector(d,4+Math.random()*14)
      this.emit('spark',p,v,k%2?0xff9924:0xffec89,.22+Math.random()*.33,.026+Math.random()*.037,.22+Math.random()*.28,13)
    }
  }
  private water(p:T.Vector3,size:number){
    for(let k=0;k<(size<.7?12:44);k++){
      const a=k*2.4,off=(.4+Math.random()*4.2)*size
      const v=new T.Vector3(Math.cos(a)*off,(5+Math.random()*8-off*.56)*size,Math.sin(a)*off)
      this.emit('spray',p,v,k%4?0xf7fff6:0x6cdeef,.55+Math.random()*.66,.07+Math.random()*.14,.18+Math.random()*.53,16)
    }
    for(let k=0;k<(size<.7?3:9);k++){
      const v=new T.Vector3().randomDirection()
      v.y=3+Math.random()*6
      this.emit('soot',p,v,0xbff8ff,.46+Math.random()*.47,1.5*size,2.64*size,12)
    }
    for(let k=0;k<2;k++){
      point.copy(p);point.y=.13
      this.emit('ring',point,new T.Vector3(),k?0xb1f5eb:0xeeffff,.94+k*.33,(k?4.5:6.7)*size)
    }
  }
  // Temporary negative IDs are local to this gunner. Ease the leading few
  // metres into the simulation as soon as the real shot IDs arrive.
  predict(rounds:ReturnType<typeof salvo>){
    this.age=0
    this.pending=rounds.map((ball,i)=>({...ball,id:-1-i,team:0,player:0,life:0}))
  }
  confirm(e:Effect,origin:T.Vector3){
    if(this.pending.length&&e.shot!=null){
      for(const id of e.volley??[e.shot])this.lead.set(id,this.previewTime())
    }
    this.pending=[]
    this.markLaunch(e,origin)
  }
  private previewTime(){
    return .095*(1-Math.exp(-this.age/.095))
  }
  private markLaunch(e:Effect,origin:T.Vector3){
    if(e.shot!=null)for(const id of e.volley??[e.shot])this.launches.set(id,origin)
  }
  event(e:Effect,origin:T.Vector3){
    const yaw=e.yaw??0, pitch=e.pitch??0
    const dir=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
    if(e.type==='fire'){
      this.markLaunch(e,origin)
      this.flash(origin,e.ammo===FIRE?90:58)
      this.plume(origin,dir,true)
      return
    }
    if(e.shot!=null){this.launches.delete(e.shot);this.lead.delete(e.shot)}
    const small=e.ammo===SCATTER
    if(e.ammo===FIRE)for(let i=0;i<22;i++){
      const v=new T.Vector3().randomDirection().multiplyScalar(4+Math.random()*5)
      v.y=Math.abs(v.y)+1.6
      this.emit('fire',origin,v,i%2?0xff5a0b:0xffac31,.46+Math.random()*.54,2.5+Math.random()*2)
    }
    if(e.type==='splash'||e.type==='sink'){
      this.water(origin,small?.5:e.type==='splash'?1:1.4)
      if(e.type==='splash')return
    }
    const wood=e.surface==='hull'||e.type==='sink'||e.type==='ram'
    if(wood){
      if(e.type!=='ram'){
        this.flash(origin,small?23:82)
        dir.negate().setY(.38)
        if(!small)this.plume(origin,dir,false)
      }
      // Throw spray from the waterline and an upward fan of dust above the
      // rail. Both stay in world space as the damaged hull rolls away.
      const sea=origin.clone().addScaledVector(dir,.96);sea.y=.03
      this.water(sea,small?.46:.94)
      for(let k=0;k<(small?4:17);k++){
        const v=new T.Vector3().randomDirection().multiplyScalar(4).addScaledVector(dir,3.2)
        v.y=4+Math.random()*9
        this.emit('soot',origin,v,k%3?0x443438:0xde8853,.87+Math.random()*.78,2.8+Math.random()*2.2,3)
      }
    }
    for(let k=0;k<(small?9:wood?32:18);k++){
      const v=new T.Vector3().randomDirection().multiplyScalar(2+Math.random()*6)
      v.y=Math.abs(v.y)+2+Math.random()*(wood?10:2)
      if(wood){
        v.multiplyScalar(1.25).addScaledVector(dir,3.7)
        v.addScaledVector(point.set(dir.z,0,-dir.x),(Math.random()-.5)*18)
      }
      if(e.type==='sink')v.multiplyScalar(1.45)
      const tint=wood?[0xffbb60,0x5b301c,0xab582c,0xe28d45][k%4]:
        e.surface==='ground'?k%2?0xe3bd83:0x876042:0xffcc72
      this.emit(wood?'chip':'spark',origin,v,tint,.54+Math.random()*.85,.084+Math.random()*.15,.21+Math.random()*(wood?1.48:.14),17)
      if(!wood&&k<7)this.emit('soot',origin,v.clone().multiplyScalar(.53),tint,.68,1.34)
    }
  }
  update(shots:Shot[],offset:number,dt:number,camera:T.Camera,spacing:number){
    this.lamp.intensity*=Math.exp(-dt*23)
    const ids=new Set<number>()
    this.age+=dt
    if(this.age>.55)this.pending=[]
    for(const o of this.pending.length?[...shots,...this.pending]:shots){
      if((o.x-camera.position.x)**2+(o.z-camera.position.z)**2>215**2)continue
      ids.add(o.id)
      let ball=this.balls.get(o.id)
      if(!ball){
        ball=cached('roundShot'+o.ammo,()=>roundShot(o.ammo))
        this.balls.set(o.id,ball);this.root.add(ball)
      }
      const muzzle=this.launches.get(o.id)
      const speed=Math.hypot(o.vx,o.vz)
      const age=muzzle?Math.hypot(o.x-muzzle.x,o.z-muzzle.z)/speed:1
      // Hits are broadcast on the newest frame. Keep the ball within one
      // update of that frame while never rewinding past the muzzle.
      let t=o.id<0?this.previewTime():clamp(offset+spacing,-Math.min(.09,age),.045)
      const lead=this.lead.get(o.id)
      if(lead!=null){
        t=Math.max(t,lead-age)
        if(age+t>lead)this.lead.delete(o.id)
      }
      ball.position.set(o.x+o.vx*t,o.y+(o.vy-GRAVITY*t*.5)*t,o.z+o.vz*t)
      if(o.ammo===FIRE){
        this.emit('fire',ball.position,new T.Vector3(0,.5,0),Math.random()<.5?0xff4810:0xff9a1c,.21,1.25)
        this.emit('soot',ball.position,new T.Vector3(.2,1.1,0),0x614039,.41,.67)
      }
      axis.set(o.vx,o.vy-GRAVITY*t,o.vz).normalize()
      ball.quaternion.setFromUnitVectors(point.set(0,0,-1),axis)
      // Keep the iron core legible as it recedes to just a few pixels.
      const size=clamp(camera.position.distanceTo(ball.position)/17,1,3.2)*(o.ammo===SCATTER?.59:o.ammo===FIRE?1.25:1)
      ball.children[0].scale.setScalar(size)
      ball.children[2].scale.setScalar(size);ball.children[2].position.z=.119*size
      const length=clamp((o.id<0?t:age+t)*speed,.001,o.ammo===SCATTER?1.45:3.6)
      ball.children[1].scale.y=length
      ball.children[1].position.z=.12+length*.5
    }
    for(const [id,ball] of this.balls)if(!ids.has(id)){ball.removeFromParent();this.balls.delete(id)}
    for(const id of this.launches.keys())if(!ids.has(id)){this.launches.delete(id);this.lead.delete(id)}
    for(const b of Object.values(this.batches))b.count=0
    for(let j=this.particles.length-1;j>=0;j--){
      const f=this.particles[j],u=f.age/f.life
      if(u>=1){this.particles[j]=this.particles[this.particles.length-1];this.particles.pop();continue}
      const b=this.batches[f.kind]
      f.age+=dt
      if(b.count>=b.instanceMatrix.count)continue
      const i=b.count++
      temp.position.copy(f.p);temp.scale.copy(f.scale);temp.quaternion.identity()
      color.copy(f.tint)
      if(f.kind==='soot'||f.kind==='fire'){
        const smoke=f.kind==='soot'
        temp.quaternion.copy(camera.quaternion)
        temp.scale.multiplyScalar(smoke?.46+u*1.46:.65+u*.74)
        b.geometry.getAttribute('opacity').setX(i,smoke?Math.min(1,u*9)*.54*(1-u)**1.5:.8*(1-u)**2)
        f.v.multiplyScalar(Math.exp(-dt*(smoke?1.93:4)))
      }else if(f.kind==='trace'){
        temp.position.addScaledVector(f.v,.46+.54*u)
        temp.quaternion.setFromUnitVectors(up,axis.copy(f.v).normalize())
        temp.scale.multiplyScalar(1-u)
      }else if(f.kind==='ring'){
        temp.scale.multiplyScalar(.12+u*(1.5-.55*u));temp.position.y=.14-.21*u
      }else{
        if(f.kind==='chip')temp.rotation.set(f.spin+f.age*9,f.spin*3+f.age*6,f.spin*2+f.age*12)
        else temp.quaternion.setFromUnitVectors(up,axis.copy(f.v).normalize())
        temp.scale.multiplyScalar(1-u*u)
        if(f.kind==='spark')color.multiplyScalar(1-u*.6)
      }
      temp.updateMatrix();b.setMatrixAt(i,temp.matrix);b.setColorAt(i,color)
      if(f.kind!=='trace'){f.p.addScaledVector(f.v,dt);f.v.y-=f.gravity*dt}
    }
    for(const b of Object.values(this.batches)){
      b.visible=b.count>0
      if(!b.visible)continue
      b.instanceMatrix.needsUpdate=true
      if(b.instanceColor)b.instanceColor.needsUpdate=true
      const opacity=b.geometry.getAttribute('opacity')
      if(opacity)opacity.needsUpdate=true
    }
  }
}
