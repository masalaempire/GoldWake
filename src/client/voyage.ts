import {Barrage} from './art/barrage.ts'
import {guns,isGun,type Gun} from '../shared/firearms.ts'
import {volley} from '../shared/ballistics.ts'
import {BARREL,FIRE,GUN_HEIGHT,hasRound,mount,salvo,SCATTER} from '../shared/gunnery.ts'
import {goldheartArt,updateFalls} from './art/goldheart.ts'
import * as T from 'three'
import {HullTrack,Pilot,Playback,Track} from './motion.ts'
import {Boat} from './art/ship.ts'
import {barrelTip,hands,PirateArt} from './art/pirate.ts'
import {chest,islandArt} from './art/island.ts'
import {cached,canvasTexture} from './art/batch.ts'
import type {Stage} from './stage.ts'
import {absPos,angle,clamp,DECK,dist2,eyeHeight,floorAt,home,HULL_HP,ISLANDS,lerp,MYTHIC,sprinting,STATIONS} from '../shared/world.ts'
import type {Input,Island,Pirate,Point,Ship,Treasure} from '../shared/world.ts'
import type {Frame,Effect} from '../shared/protocol.ts'

type Sailor={obj:PirateArt;pose:Pirate;phase:number;motion:number;track:Track<Pirate>}
type Vessel={obj:Boat;pose:Ship;track:HullTrack;smokeAt:number}
type Particle={scan:boolean;mesh:T.Mesh;speed:T.Vector3;age:number;ttl:number;radius:number}
const blankInput:Input={forward:0,right:0,yaw:0,pitch:0,seq:0,run:false}
const tmp=new T.Vector3()
const foam=new T.IcosahedronGeometry(1,0)
const sparkle=()=>{
  const dot=canvasTexture(96,96,c=>{
    const g=c.createRadialGradient(48,48,1,48,48,46)
    g.addColorStop(0,'#ffffff');g.addColorStop(.25,'#fff8');g.addColorStop(1,'#fff0')
    c.fillStyle=g;c.fillRect(0,0,96,96)
    c.beginPath();c.moveTo(48,0);c.lineTo(53,42);c.lineTo(93,48);c.lineTo(53,54);c.lineTo(48,96);c.lineTo(42,54);c.lineTo(4,48);c.lineTo(42,42);c.fillStyle='white';c.fill()
  })
  return dot
}
function clearMissing<K,V>(store:Map<K,V>,keep:Set<K>,obj:(v:V)=>T.Object3D){
  for(const [id,value] of store)if(!keep.has(id)){obj(value).removeFromParent();store.delete(id)}
}

export class Voyage{
  stage:Stage
  root=new T.Group()
  boats=new Map<number,Vessel>()
  ships=new Map<number,Ship>()
  crew=new Map<number,Sailor>()
  ground=new Map<number,{key:string;obj:T.Object3D}>()
  items=new Map<number,T.Object3D>()
  barrage=new Barrage()
  private blast=0
  private ignition?:{at:number;gun:number;ship:number}
  private fired?:{at:number;item:Gun;muzzle:T.Vector3;seq:number}
  private reloadUntil=0
  private loaded?:{until:number;seq:number;ammo:number}
  private climb?:{from:T.Vector3;age:number}
  private selected?:{until:number;seq:number;item:number}
  aim=0
  running=false
  private sprint=0
  private stride=0
  onFootstep?:(deck:boolean,volume:number)=>void
  private shake=0
  islands:Island[]=ISLANDS.slice()
  sprites?:T.Texture
  particles:Particle[]=[]
  held=new T.Group()
  handScene=new T.Scene()
  handView=new T.PerspectiveCamera(62,1,.01,8)
  handSlot=0
  bob=0;recoil=0
  frame?:Frame
  player?:Pirate
  lastLand=''
  time=0
  lookYaw=0
  lookPitch=0
  pilot=new Pilot()
  playback=new Playback()
  sway=1
  constructor(stage:Stage){
    this.stage=stage
    this.root.add(this.barrage.root)
    this.stage.scene.add(this.root)
    const l=new T.DirectionalLight(0xffdfaa,2);l.position.set(-1,2,2)
    this.handScene.add(this.held,new T.HemisphereLight(0xfffaff,0x86cfdd,2.3),l)
  }
  clear(){
    this.frame=undefined;this.player=undefined;this.lastLand=''
    this.pilot=new Pilot();this.playback=new Playback()
    this.root.clear();this.crew.clear();this.boats.clear();this.ships.clear();this.items.clear()
    this.ignition=this.fired=undefined;this.aim=this.sprint=this.stride=0
    this.selected=this.loaded=this.climb=undefined;this.reloadUntil=0
    this.barrage.clear();this.root.add(this.barrage.root);this.shake=this.blast=this.recoil=0
    this.ground.clear()
    this.particles.forEach(p=>(p.mesh.material as T.Material).dispose());this.particles=[]
    this.stage.lobby.visible=true
  }
  // Switch the displayed gear on the input frame. Even rapid scrolls use
  // the last requested slot. The confirmed reload and hits remain server-owned.
  select(item:number,seq:number){
    const p=this.player
    if(!p||p.station||p.dead||p.held||this.frame?.win)return
    this.selected={until:performance.now()/1000+.65,item,seq}
    this.player={...p,item}
  }
  load(ammo:number,seq:number){
    const p=this.player,s=this.frame?.ships.find(s=>s.id===p?.team)
    if(!p||!s||p.station<4||p.dead||this.frame?.win||!hasRound(s,ammo))return
    this.loaded={until:performance.now()/1000+.65,ammo,seq}
    this.player={...p,ammo}
  }
  accept(f:Frame,replayMs=0){
    const now=performance.now()/1000
    const me=f.players.find(p=>p.id===f.self)
    if(!me)return
    if(!this.frame)this.stage.play()
    const old=this.player
    const snap=this.playback.receive(f.t,now)||this.frame?.epoch!==f.epoch
    const reset=snap||!old||old.team!==me.team||old.deck!==me.deck||old.station!==me.station||!!old.dead!==!!me.dead||this.frame?.epoch!==f.epoch
    if(snap){this.barrage.clear();this.ignition=this.fired=undefined}
    if(snap||me.dead||old?.team!==me.team){this.reloadUntil=0;this.fired=undefined}
    if(this.fired&&f.ack>=this.fired.seq&&!me.toolReady&&now*1000-this.fired.at>220){
      this.fired=undefined;this.reloadUntil=0
    }
    if(reset||me.held||f.win||this.selected&&(now>=this.selected.until||f.ack>=this.selected.seq))this.selected=undefined
    if(reset||f.win||this.loaded&&(now>=this.loaded.until||f.ack>=this.loaded.seq))this.loaded=undefined
    this.frame=f;this.player=this.selected?{...me,item:this.selected.item}:me
    if(this.loaded)this.player={...me,ammo:this.loaded.ammo}
    if(reset){
      this.climb=undefined
      const aboard=!snap&&old&&!old.dead&&!me.dead&&old.team===me.team&&!old.deck&&me.deck&&!me.station
      const deck=aboard&&f.ships.find(s=>s.id===me.deck)
      if(deck&&dist2(this.stage.camera.position,deck)<15**2){
        this.climb={from:this.stage.camera.position.clone(),age:0}
        this.lookYaw=angle(this.lookYaw-deck.yaw)
      }else{this.lookYaw=me.yaw;this.lookPitch=me.pitch}
    }
    const ships=new Set<number>()
    for(const s of f.ships){
      ships.add(s.id)
      let vessel=this.boats.get(s.id)
      if(!vessel){
        const obj=new Boat(s.flag)
        this.root.add(obj.root);vessel={obj,pose:{...s},track:new HullTrack(),smokeAt:0}
        this.boats.set(s.id,vessel);this.ships.set(s.id,vessel.pose)
      }
      const placed=snap||dist2(s,vessel.pose)>36**2||!!s.sunk!==!!vessel.pose.sunk
      if(placed)Object.assign(vessel.pose,s)
      vessel.track.add(f.t,s,placed)
    }
    clearMissing(this.boats,ships,v=>v.obj.root)
    for(const k of this.ships.keys())if(!ships.has(k))this.ships.delete(k)
    const sig=[...ships].join(',')
    if(sig!==this.lastLand){
      this.lastLand=sig
      this.islands=ISLANDS.concat(f.ships.map(s=>home(s.slot,s.id)))
    }
    this.pilot.reconcile(this.player,f.ships.find(s=>s.id===me.team),this.ships,this.islands,f.ack,now,replayMs,reset,!!f.win)
    const ids=new Set<number>()
    for(const p of f.players){
      ids.add(p.id)
      let pirate=this.crew.get(p.id)
      if(!pirate||pirate.pose.team!==p.team){
        if(pirate)pirate.obj.root.removeFromParent()
        const obj=new PirateArt(p.id,this.ships.get(p.team)?.flag??0)
        pirate={obj,phase:0,motion:0,pose:{...p},track:new Track<Pirate>()}
        this.root.add(obj.root);this.crew.set(p.id,pirate)
      }
      const placed=snap||(p.id===f.self&&reset)||pirate.pose.deck!==p.deck||!!p.dead!==!!pirate.pose.dead||p.station!==pirate.pose.station||dist2(p,pirate.pose)>8**2
      if(placed)Object.assign(pirate.pose,p)
      pirate.track.add(f.t,p,placed)
    }
    clearMissing(this.crew,ids,u=>u.obj.root)
  }
  private terrain(origin:Point){
    const keep=new Set<number>()
    for(const i of this.islands){
      const sq=dist2(i,origin)
      if(sq>620**2)continue
      const flag=this.ships.get(i.home)?.flag??0
      const prev=this.ground.get(i.id)
      const near=!this.stage.potato&&!!i.home&&sq<((prev?.key.endsWith('near')?122:94)**2)
      const key=this.stage.potato&&!i.home?'simple':flag+(near?'near':'far')
      keep.add(i.id)
      if(prev?.key===key)continue
      prev?.obj.removeFromParent()
      const g=i.home?islandArt(i,flag,near):goldheartArt(this.stage.potato)
      g.position.set(i.x,0,i.z)
      this.root.add(g);this.ground.set(i.id,{key,obj:g})
    }
    clearMissing(this.ground,keep,x=>x.obj)
  }
  private treasure(t:number,origin:Point,loot:Treasure[],self:number){
    const keep=new Set<number>()
    for(const item of loot){
      if(item.owner===self)continue
      const carrier=this.crew.get(item.owner)
      const owner=carrier?.pose
      const boat=this.boats.get(item.deck)
      let x=item.x,y=0,z=item.z,r=0
      if(owner){
        const pos=absPos(owner,this.ships)
        r=owner.yaw+(this.ships.get(owner.deck)?.yaw??0)
        x=pos.x+Math.sin(r)*.76;z=pos.z-Math.cos(r)*.76;y=owner.y+.62
      }else if(boat){
        tmp.set(x,.044,z)
        boat.obj.body.localToWorld(tmp)
        x=tmp.x;z=tmp.z;y=tmp.y;r=boat.pose.yaw
      }else{
        if(item.deck||item.owner||dist2(origin,item)>113**2)continue
        y=Math.max(-.07+.085*Math.sin(t*2+item.id),floorAt(this.islands,item)+.03)
        r=item.id*1.3
      }
      const d=Math.hypot(x-origin.x,z-origin.z)
      if(d>114)continue
      let obj=this.items.get(item.id)
      if(!obj){
        obj=chest(item.value===MYTHIC)
        const spr=cached('shine'+item.value,()=>new T.Sprite(new T.SpriteMaterial({map:this.sprites??=sparkle(),transparent:true,depthWrite:false,color:item.value===MYTHIC?0x65ffff:0xffe385,blending:T.AdditiveBlending})))
        spr.position.y=1.12;obj.add(spr)
        this.root.add(obj);this.items.set(item.id,obj)
      }
      keep.add(item.id)
      obj.position.set(x,y,z);obj.rotation.y=-r
      obj.scale.setScalar(owner?.76:1)
      obj.children.at(-1)!.scale.setScalar((.83+.45*Math.sin(t*3+item.id))*(1+d*.026))
    }
    clearMissing(this.items,keep,o=>o)
  }
  private muzzle(item:Gun){
    // Project the hand model's muzzle through its own lens, then back into
    // the main camera. This keeps flash and tracer aligned while zooming.
    const cam=this.stage.camera
    const v=this.held.localToWorld(new T.Vector3(...barrelTip(item)))
    v.project(this.handView).unproject(cam).sub(cam.position).normalize()
    return v.multiplyScalar(item===5?1.42:.99).add(cam.position)
  }
  gunDelay(p:Pirate){
    const remaining=(this.reloadUntil-performance.now())/1000
    return remaining>-.36&&p.toolReady<remaining+.45?Math.max(0,remaining):p.toolReady
  }
  fireGun(seq:number,aim:boolean){
    const p=this.player,now=performance.now()
    if(!p||p.station||p.held||p.dead||this.frame?.win||!isGun(p.item)||this.gunDelay(p)||
      this.fired&&now-this.fired.at<1000)return
    const muzzle=this.muzzle(p.item)
    this.fired={at:now,item:p.item,muzzle,seq}
    this.reloadUntil=now+guns[p.item].reload*1000
    this.recoil=1
    this.barrage.muzzle(muzzle,this.stage.camera.getWorldDirection(tmp),p.item)
    const shooter={...this.crew.get(p.id)!.pose,pitch:this.lookPitch}
    const yaw=this.lookYaw+(this.ships.get(p.deck)?.yaw??0)
    const players=Array.from(this.crew.values(),a=>a.pose)
    const {traces}=volley({players,ships:this.ships,islands:this.islands},shooter,p.item,yaw,aim)
    this.barrage.volley(muzzle,traces,'preview')
    return guns[p.item].sound
  }
  confirmedGun(e:Effect){
    const fired=this.fired
    if(!fired||e.type!=='fire'||e.n!==fired.item||e.who!==this.player?.id)return false
    this.fired=undefined
    if(e.traces)this.barrage.volley(fired.muzzle,e.traces,'confirmed')
    return true
  }
  // Reveal the discharge on input. The next server sample owns its flight.
  ignite(){
    const p=this.player,f=this.frame
    if(!p||!f||p.dead||f.win||p.station<4)return false
    const s=f.ships.find(o=>o.id===p.team),gun=p.station-4,now=performance.now()
    if(!s||s.sunk||s.cannons[gun]||this.ignition&&now-this.ignition.at<950&&this.ignition.gun===gun)return false
    this.ignition={at:now,gun,ship:s.id}
    const ammo=p.ammo
    const rounds=salvo(s,gun,this.lookYaw,this.lookPitch,ammo)
    const {x,y,z}=rounds[0]
    this.barrage.predict(rounds)
    this.fx({type:'fire',who:p.id,team:p.team,gun,n:0,x,y,z,yaw:s.yaw+this.lookYaw,pitch:this.lookPitch,ammo})
    return true
  }
  confirmedIgnition(e:Effect){
    const shot=this.ignition
    if(!shot||e.type!=='fire'||e.n!==0||e.who!==this.player?.id||e.gun!==shot.gun||e.team!==shot.ship)return false
    this.ignition=undefined
    if(performance.now()-shot.at>1100)return false
    this.barrage.confirm(e,new T.Vector3(e.x,e.y,e.z))
    return true
  }
  fx(e:Effect){
    if(!this.player)return
    const fire=e.type==='fire',cannon=fire&&e.n===0
    if((fire&&!cannon||e.type==='scan')&&e.who===this.player.id)this.recoil=1
    if(e.x==null||e.y==null||e.z==null||dist2({x:e.x,z:e.z},this.stage.camera.position)>215**2)return
    if(fire&&e.n!=null&&isGun(e.n)){
      const yaw=e.yaw??0,pitch=e.pitch??0
      const dir=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch))
      const pos=e.who===this.player.id?this.muzzle(e.n):
        new T.Vector3(e.x+.33*Math.cos(yaw),e.y-.29,e.z+.33*Math.sin(yaw)).addScaledVector(dir,e.n===5?1.86:1.2)
      this.barrage.muzzle(pos,dir,e.n)
      if(e.traces)this.barrage.volley(pos,e.traces)
      return
    }
    if(cannon||e.type==='impact'||e.type==='splash'||e.type==='sink'||e.type==='ram'){
      const origin=new T.Vector3(e.x,e.y,e.z)
      const ship=this.boats.get(e.team??0)
      if(e.type==='ram'){
        const other=this.boats.get(e.other??0),yaw=e.yaw??0
        if(ship)ship.obj.jolt(1.7,yaw-ship.pose.yaw)
        if(other)other.obj.jolt(1.7,yaw+Math.PI-other.pose.yaw)
      }
      if(ship&&(cannon||e.surface==='hull')){
        const yaw=(e.yaw??0)-ship.pose.yaw
        if(cannon&&e.gun!=null){
          const pivot=mount(e.gun),pitch=e.pitch??0,len=BARREL*Math.cos(pitch)
          ship.obj.body.localToWorld(origin.set(pivot.x+Math.sin(yaw)*len,GUN_HEIGHT+BARREL*Math.sin(pitch),pivot.z-Math.cos(yaw)*len))
          ship.obj.jolt(e.ammo===FIRE?-.84:-.55,yaw,e.gun)
          if(e.who===this.player.id)this.blast=e.ammo===FIRE?1.4:1
        }else ship.obj.jolt(e.ammo===SCATTER?.36:e.ammo===FIRE?1.9:1.4,yaw)
      }
      const d=origin.distanceTo(this.stage.camera.position)
      const force=(e.type==='splash'?.21:cannon?.56:1)*Math.max(0,1-d/23)
      this.shake=Math.max(this.shake,force)
      this.barrage.event(e,origin)
      return
    }
    if(e.type!=='burst'&&e.type!=='scan')return
    const pulse=e.type==='scan',base=.29
    for(let i=0;i<(pulse?30:13);i++){
      const color=pulse?0x69ffe1:i%4<2?0xffc951:0xff7445
      const mesh=new T.Mesh(foam,new T.MeshBasicMaterial({color,transparent:true,depthWrite:false}))
      mesh.position.set(e.x,e.y,e.z)
      const a=i*2.4
      const vel=pulse?(e.n??1)/.83:Math.random()*4.1
      const speed=new T.Vector3(Math.cos(a)*vel,pulse?.84:Math.random()*5+.52,Math.sin(a)*vel)
      this.particles.push({scan:pulse,mesh,speed,age:0,ttl:pulse?.83:.48+Math.random()*.69,radius:base*(.41+Math.random())})
      this.root.add(mesh)
    }
  }
  private effects(dt:number,at:number){
    this.barrage.update(this.frame!.shots,at-this.frame!.t,dt,this.stage.camera,this.playback.spacing)
    for(let j=this.particles.length-1;j>=0;j--){
      const o=this.particles[j],mat=o.mesh.material as T.MeshBasicMaterial
      o.age+=dt
      if(o.age>=o.ttl){o.mesh.removeFromParent();mat.dispose();this.particles.splice(j,1);continue}
      mat.opacity=1-o.age/o.ttl
      o.mesh.scale.setScalar(o.radius*(.4+mat.opacity));o.mesh.position.addScaledVector(o.speed,dt)
      if(o.scan)o.mesh.position.y=Math.max(.18,floorAt(this.islands,o.mesh.position)+.24)
      else o.speed.y-=5.1*dt
    }
  }
  render(t:number,dt:number,input:Input=blankInput){
    const f=this.frame,p=this.player
    if(!p||!f)return
    const {camera,renderer,sea,scene}=this.stage
    const settle=1-Math.exp(-dt*15)
    this.time=t
    const now=performance.now()/1000
    const at=this.playback.step(dt,now)
    this.pilot.advance(input,now)
    const raw=absPos(p,this.ships)
    for(const s of f.ships){
      const vessel=this.boats.get(s.id)!
      const {obj,pose:v,track}=vessel
      track.display(at,v,this.pilot)
      obj.root.position.x=v.x;obj.root.position.z=v.z;obj.root.rotation.y=-v.yaw
      obj.update(t+s.id,v,dist2(v,raw)<(this.stage.potato?36:96)**2,p.deck===s.id,dt,this.sway)
      if(!s.sunk&&s.hp<=HULL_HP*.5&&t>=vessel.smokeAt&&dist2(v,raw)<155**2){
        const critical=s.hp<=HULL_HP*.25
        vessel.smokeAt=t+(critical?.12:.22)
        obj.body.localToWorld(tmp.set(1.79,.32,6.65))
        this.barrage.smolder(tmp,critical)
      }
      if(obj.lines)obj.lines.visible=!(p.deck===s.id&&(p.station>=4||p.item===4&&this.aim>.3))
      if(dist2(v,raw)>600**2)obj.root.visible=false
      for(let j=0;j<obj.guns.length;j++){
        const op=f.players.find(q=>q.team===s.id&&q.station===j+4)
        obj.aim(j,op?.id===p.id?this.lookYaw:op?.yaw??STATIONS[j+3].angle,
          op?.id===p.id?this.lookPitch:op?.pitch??0,dt)
      }
    }
    const actor=this.crew.get(p.id)!.pose,prevX=actor.x,prevZ=actor.z
    this.pilot.renderPlayer(actor);actor.yaw=this.lookYaw
    for(const q of f.players){
      const a=this.crew.get(q.id)!,u=a.pose,self=q.id===p.id
      const sq=dist2(raw,absPos(q,this.ships))
      const k=sq>180**2?1-Math.exp(-dt*4.6):settle
      const movement=!u.station&&dist2(u,q)>.0025
      a.motion=lerp(a.motion,movement?1:0,k)
      a.phase+=a.motion*dt*11
      if(self){a.obj.root.visible=false;continue}
      a.track.sample(at,u)
      const loc=absPos(u,this.ships),turn=u.yaw+(this.ships.get(u.deck)?.yaw??0)
      const inCamera=p.deck===u.deck&&u.team===p.team&&Math.abs(u.y-actor.y)<1.96&&dist2(actor,u)<.78**2
      a.obj.root.visible=!q.dead&&!inCamera&&sq<185**2
      if(a.obj.root.visible){
        const boat=this.boats.get(u.deck)
        const dst=a.obj.root.position
        if(boat)boat.obj.body.localToWorld(dst.set(u.x,u.y-DECK,u.z))
        else dst.set(loc.x,u.y,loc.z)
        a.obj.root.rotation.y=-turn
        a.obj.animate(a.phase,a.motion,!!q.held,q.station?0:q.item,q.action,q.pitch)
      }
    }
    const loc=absPos(actor,this.ships),deck=this.boats.get(p.deck),viewYaw=this.lookYaw+(deck?.pose.yaw??0)
    const walking=(!p.dead&&!p.station&&Math.hypot(input.right,input.forward)>.2)
    this.bob=lerp(this.bob,walking?1:0,settle)
    const gun=!p.station&&!p.held&&!p.dead&&isGun(p.item)?guns[p.item]:undefined
    const optics=p.item===4&&!p.station&&!p.held&&!p.dead
    this.aim=lerp(this.aim,(gun||optics)&&input.aim?1:0,settle)
    if(this.aim<.001)this.aim=0
    this.running=sprinting(p,input)
    this.sprint=lerp(this.sprint,this.running&&actor.y>=0&&!input.aim?1:0,settle)
    // Use movement in deck or island coordinates so a moving ship, a
    // blocked step or an airborne player cannot set off walking sounds.
    if(walking&&actor.y>=0&&actor.vy===0){
      const moved=Math.min(dt*8,Math.hypot(actor.x-prevX,actor.z-prevZ))
      const before=Math.floor(this.stride)
      this.stride+=moved/(2.06+.18*this.sprint)
      if(Math.floor(this.stride)!==before)this.onFootstep?.(!!p.deck,.61+.28*this.sprint-.25*this.aim)
    }
    const fov=lerp(74,optics?21.34:gun?.fov??74,this.aim)+this.sprint*4*this.sway
    if(Math.abs(camera.fov-fov)>.01){camera.fov=fov;camera.updateProjectionMatrix()}
    const bob=-Math.cos(this.stride*Math.PI*2)*this.bob*.027*this.sway*(1-.88*this.aim)
    if(deck)deck.obj.body.localToWorld(camera.position.set(actor.x,eyeHeight(actor)-DECK+bob,actor.z))
    else camera.position.set(loc.x,eyeHeight(actor)+bob,loc.z)
    if(this.climb){
      const t=clamp((this.climb.age+=dt)/.32,0,1),u=t*t*(3-2*t)
      const y=camera.position.y,from=this.climb.from
      camera.position.lerp(from,1-u)
      camera.position.y=lerp(from.y,y,1-(1-t)**3)+.21*Math.sin(t*Math.PI)
      if(t>=1)this.climb=undefined
    }
    if(p.dead){
      const ship=this.ships.get(p.team)!
      camera.position.set(ship.x+15,12,ship.z+17);camera.lookAt(ship.x,2,ship.z)
    }else{
      const jolt=this.shake*this.sway, gunKick=this.blast*this.sway
      const pitch=this.lookPitch-(p.station>=4?.145:0)+this.recoil*(gun?.kick??.023)*this.sway+gunKick*.072+jolt*.023*Math.sin(t*72)
      const roll=(deck?deck.obj.root.rotation.z*.62:Math.sin(t)*.008*(1-this.aim))*this.sway+jolt*.017*Math.cos(t*56)
      camera.rotation.set(pitch,-viewYaw+jolt*.012*Math.cos(t*81),roll,'YXZ')
      if(p.station>=4&&deck){
        // Orbit the actual trunnion. Traversing a gun keeps the barrel in
        // view instead of steering a camera through the breech.
        const pivot=mount(p.station-4)
        const back=(1.43+.18*gunKick)*Math.cos(this.lookPitch)
        deck.obj.body.localToWorld(camera.position.set(pivot.x-Math.sin(this.lookYaw)*back,
          GUN_HEIGHT+1.02-1.43*Math.sin(this.lookPitch),pivot.z+Math.cos(this.lookYaw)*back))
      }
      camera.position.y+=.048*jolt*Math.cos(t*63)
    }
    this.shake*=Math.exp(-dt*6.1);this.blast*=Math.exp(-dt*9)
    this.terrain(loc)
    updateFalls(t)
    this.treasure(t,loc,f.loot??[],p.id)
    this.effects(dt,at)
    sea.update(camera,t,this.islands,[...this.ships.values()].filter(sh=>!sh.sunk),false,loc)
    renderer.render(scene,camera)
    if(!p.dead&&!p.station&&!(optics&&this.aim>.42)){
      const carry=!!p.held
      const slot=carry?(f.loot?.find(i=>i.id===p.held)?.value===MYTHIC?-2:-1):p.item
      if(slot!==this.handSlot){
        this.held.clear()
        const obj=carry?chest(slot===-2):hands(slot)
        this.held.add(obj)
        this.handSlot=slot
      }
      if(slot===3){
        const face=this.held.children[0].children
        face[2].rotation.z-=dt*(p.toolReady>3?10:1.9)
        for(let j=0;j<3;j++)face[3+j].visible=f.hint>j
      }
      this.handView.aspect=camera.aspect;this.handView.updateProjectionMatrix()
      const width=clamp(camera.aspect,0.51,1.96)
      const size=Math.min(width*.29,.49)
      this.held.scale.setScalar(carry?size:.76)
      const shift=Math.cos(this.stride*Math.PI)*this.bob*this.sway*.02
      this.held.position.set(carry?0:width*.207+shift,(carry?-.55:-.234)+bob*.63,-.745+this.recoil*.084)
      this.held.rotation.set(carry?.055:slot===2?.28-this.recoil*.97:this.recoil*.34,
        carry?0:.21,carry?0:slot===1?-.095:-.27)
      if(optics){
        const raise=this.aim/.42
        this.held.position.set((width*.115+shift)*(1-raise),-.31+.195*raise+bob*.61,-.74+.22*raise)
        this.held.rotation.set(.31*(1-raise),.17*(1-raise),-.075)
      }
      if(gun){
        const progress=clamp(1-this.gunDelay(p)/gun.reload,0,1)
        const load=Math.sin(Math.PI*clamp((progress-.1)/.9,0,1))**2
        const sight=this.aim*(1-load),down=this.sprint*(1-sight)
        const eye=slot===1?-.101:slot===5?-.148:-.227
        this.held.position.set((Math.min(width*.206,.336)+shift)*(1-sight),lerp(-.229,eye,sight)+bob*.51-.1*load-.071*down,
          -.735+this.recoil*.115+.09*sight)
        this.held.rotation.set(.05*(1-sight)+this.recoil*.24+.44*load-.21*down,
          .221*(1-sight)+.35*down,-.09*(1-sight)-load*.58-.18*down)
      }
      renderer.autoClear=false;renderer.clearDepth()
      renderer.render(this.handScene,this.handView)
      renderer.autoClear=true
    }
    this.recoil*=Math.exp(-dt*9)
  }
}
