import { COAST_MARGIN, CRAG, GOLDHEART, groundHeight, obstacles, shoreDistance } from './goldheart.ts'
import { isGun } from './firearms.ts'

/** Heading zero points north (-Z). Positive bearings turn to starboard.
 * Ground and deck coordinates here are also used by the renderer. */
export type Point = { x: number; z: number }
export type Pose = Point & { yaw: number }
export type Island = Point & { id:number; radius:number; name:string; seed:number; home:number }
export const TAU = Math.PI*2
export const TICK = 1/30
export const HOME_RADIUS = 414
export const SEA_LIMIT = HOME_RADIUS+72
export const BANK_RADIUS = 46
export const CAPACITY = 50
export const TARGET = 30_000
export const RACE_DURATION = 40 * 60
export const raceSecondsLeft=(now:number,start:number)=>
  start<0?RACE_DURATION:Math.max(0,Math.ceil(RACE_DURATION-(now-start)-1e-7))
export const raceClock=(seconds:number)=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
export const GOLD = 500
export const MYTHIC = GOLD*4
export const HULL_HP = 180
export const RESPAWN = 10
export const DECK = 2.28
export const EYE = 1.73
export const WALK = 5.8
export const HELM = 1
export const SWITCH_DELAY = 30
export const DEFAULT_SAIL = 0.68
export const STATIONS = [
  {name:'Helm', x:.61,z:5.82, angle:0,kind:'helm',postZ:4.52},
  {name:'Port sails',x:-1.64,z:0.57, angle:-Math.PI/2,kind:'sail',postZ:0.57},
  {name:'Starboard sails',x:1.64,z:0.57, angle:Math.PI/2,kind:'sail',postZ:0.57},
  ...[-2.9,2.65].flatMap((z,i)=>[-1,1].map(side=>({name:(side<0?'Port':'Starboard')+' cannon '+(i+1),
    x:side*1.54,z,angle:side*Math.PI/2,kind:'cannon', postZ:z})))
] as const
export const ROLES=['','Flintlock','Knife','Scanner','Binoculars','Long rifle','Blunderbuss']
// Stable item IDs are also stored in running games and weapon effects. Only
// the belt order changes. Cannon selection uses its own three keys.
export const BELT:readonly number[]=[1,5,6,2,3,4]
export const CRESTS = [
  {name:'Coral',color:0xe84a37,ink:0x8b241e},
  {name:'Lagoon',color:0x16bdae,ink:0x075d60},
  {name:'Marigold',color:0xffb338,ink:0x994214},
  {name:'Iris',color:0xa484ef,ink:0x55238b},
  {name:'Cobalt',color:0x388ae3,ink:0x163e8e},
  {name:'Rose',color:0xf16c99,ink:0x9a1758},
  {name:'Fern',color:0x73c950,ink:0x326727},
  {name:'Ivory',color:0xfff1cc,ink:0x987556}
]
export const SHIPS = ['Sundancer','Osprey','Kestrel','Seastar','Minnow','Mistral','Cutwater','Sunfish','Petrel','Orion','Sea Witch','Kite','Porpoise','Starling','Gannet','Resolute','Silverfin','Seahorse','Tern','Banshee','Lark','Barracuda','Cuttlefish','Brigand','Typhoon','Albatross','Gale','Samphire','Squall','Limpet','Cormorant','Heron','Ariel','Wayfarer','Tiger Shark','Cyclone','Harrier','Fortune','Dreamer','Razorbill','Seadragon','Azimuth','Puffin','Kingfisher','Manatee','Voyager','Crosswind','Swift','Barnacle','Windward']
export const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
export const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
export const lerp=(x:number,y:number,t:number)=>x+(y-x)*t
export const mixAngle=(x:number,y:number,t:number)=>x+angle(y-x)*t
export const dist2=(a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2
export const dist=(a:Point,b:Point)=>Math.sqrt(dist2(a,b))
export const bearing=(a:Point,b:Point)=>Math.atan2(b.x-a.x,a.z-b.z)
export const ahead=(p:Point,yaw:number,d:number)=>({x:p.x+Math.sin(yaw)*d,z:p.z-Math.cos(yaw)*d})
export function toWorld(s:Pose,p:Point){
  const c=Math.cos(s.yaw),t=Math.sin(s.yaw)
  return {x:s.x+c*p.x-t*p.z,z:s.z+t*p.x+c*p.z}
}
export function toLocal(s:Pose,p:Point){
  const c=Math.cos(s.yaw),t=Math.sin(s.yaw),x=p.x-s.x,z=p.z-s.z
  return {x:c*x+t*z,z:-t*x+c*z}
}
export function random(seed:number){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
export function deckWidth(z:number){
  return 3.16-Math.max(0,-z-3)**2*0.093-Math.max(0,z-3)**2*0.036
}
export function onDeck(p:Point,pad=0){
  return p.z>=-8.45-pad&&p.z<=7.8+pad&&Math.abs(p.x)<deckWidth(clamp(p.z,-8.45,7.8))+pad
}
// Keep ship names and crew IDs stable. Exchange pairs of lighthouse sites
// so the five starting crews and the first player divide the coast evenly.
const berths=Array.from({length:CAPACITY},(_,i)=>i)
for(const [slot,site] of [[1,8],[3,17],[18,33],[47,42],[44,25]]){
  berths[slot]=site
  berths[site]=slot
}
export function home(slot:number,id:number):Island {
  const a=berths[slot]*TAU/CAPACITY
  return {id:slot+100,x:Math.sin(a)*HOME_RADIUS,z:Math.cos(a)*HOME_RADIUS,seed:slot+50,radius:14,name:SHIPS[slot]+' Cay',home:id}
}
export const ISLANDS = [GOLDHEART]
export function nearestIsland(_p:Point){ return GOLDHEART }
export function shoreHeight(i:Island,x:number,z:number){
  if(i.id===GOLDHEART.id)return groundHeight(x,z)
  const dx=x-i.x,dz=z-i.z,r=Math.sqrt(dx*dx+dz*dz)/i.radius
  if(r>1.12)return -3
  const swell=Math.sin(dx*0.21+i.seed)*Math.cos(dz*0.26+i.seed*2)
  const h=(1-r)
  return h*(i.home?3.3:5.3)+Math.min(1,Math.max(0,h*5))*swell*0.32
}
// One round footprint for the central crags or a home lighthouse. The same
// obstacle is used for movement, projectile cover, loot and route planning.
export const coreRadius=(i:Island)=>i.home?3.85:CRAG
export function outsideCore(p:Point,isles:Iterable<Island>,pad=.43){
  const push=(center:Point,r:number)=>{
    if(dist2(center,p)>=r*r)return
    const a=bearing(center,p)
    p.x=center.x+r*Math.sin(a);p.z=center.z-r*Math.cos(a)
  }
  for(const i of isles){
    push(i,coreRadius(i)+pad)
    if(i.id===GOLDHEART.id)for(const o of obstacles(p))push(o,o.radius+pad)
  }
}
export function inCover(isles:Iterable<Island>,p:Point,height:number){
  for(const i of isles){
    const d=dist2(i,p)
    if(d>(i.radius+COAST_MARGIN)**2)continue
    const ground=shoreHeight(i,p.x,p.z)
    if(height<ground||d<coreRadius(i)**2&&height<(i.home?16:43))return true
    if(i.id===GOLDHEART.id)for(const o of obstacles(p)){
      if(height<ground+o.height&&dist2(o,p)<o.radius**2)return true
    }
  }
  return false
}
export function floorAt(isles:Iterable<Island>,p:Point){
  for(const i of isles)if(Math.abs(p.x-i.x)<i.radius+COAST_MARGIN+3&&Math.abs(p.z-i.z)<i.radius+COAST_MARGIN+3){
    const h=shoreHeight(i,p.x,p.z)
    if(h>-.58)return h
  }
  return -.68
}
export type Ship = Pose & {
  // Server-side crew policy survives a round reset and a Worker restart.
  fleet?:number;helpers?:boolean
  id:number; slot:number; flag:number; speed:number; throttle:number; sail:number; turn:number
  power:number; powder:number; reload:number; pushX:number; pushZ:number; arsenal:number
  hp:number; score:number; sunk:number; rig:number; trips:number; arrived:boolean; cannons:number[]
}
export type Pirate = Pose & {
  id:number;name:string;guest?:true;team:number;deck:number;pitch:number;y:number;vy:number
  station:number;item:number;ammo:number;held:number;hp:number;dead:number;wallet:number;swim:number
  toolReady:number;action:number;switchAt:number;bot:boolean; safe:number
}
export type Treasure = Point & {id:number;value:number;deck:number;owner:number}
// Count only what would bank on arrival. A chest leaves a ship's total
// the moment a thief picks it up, even while still on the victim's deck.
export function cargoByShip(loot:Treasure[],players:Pirate[]){
  const totals=new Map<number,number>()
  const carriers=new Map<number,number>()
  for(const p of players)if(!p.dead&&p.deck===p.team&&p.held)carriers.set(p.id,p.deck)
  for(const item of loot){
    const id=item.owner?carriers.get(item.owner):item.deck
    if(id)totals.set(id,(totals.get(id)??0)+item.value)
  }
  return totals
}
export type Shot = Point & {id:number;y:number;vx:number;vz:number;vy:number;player:number;team:number;life:number;damage:number;ammo:number}
export type Input = {deck?:number;station?:number;forward:number;right:number;yaw:number;pitch:number;run:boolean;aim?:boolean;seq:number;viewTime?:number}
export const neutral = ():Input=>({forward:0,right:0,yaw:0,pitch:0,run:false,seq:0})
export const freshGear=()=>({rig:0,power:0,powder:0,reload:0,pushX:0,pushZ:0,arsenal:0})
export const upgrades=[
  {id:1,key:'swim',name:'Swift swim'},
  {id:2,key:'rig',name:'Fair wind'},
  {id:3,key:'power',name:'Heavy shot'},
  {id:4,key:'powder',name:'Fine powder'},
  {id:5,key:'reload',name:'Quick rammer'}
] as const
export function atBase(p:Pirate,s:Ship){
  if(p.dead||s.sunk||p.team!==s.id)return false
  const port=home(s.slot,s.id)
  return dist2(s,port)<=BANK_RADIUS**2 && (p.deck===s.id || (!p.deck&&dist2(p,port)<=BANK_RADIUS**2))
}
export const upgradeCost=(tier:number)=>[250,500,850][tier]??0
export function absPos(p:Point & {deck:number},ships:Map<number,Ship>):Point{
  const s=ships.get(p.deck)
  return s?toWorld(s,p):{x:p.x,z:p.z}
}
export function eyeHeight(p:Pirate){
  return p.y+(p.station===HELM?2.36:p.station>=4?1.3:EYE)
}
export function allowedLook(p:Pirate,yaw:number,pitch:number){
  const st=STATIONS[p.station-1]
  if(st?.kind==='cannon'){
    return {yaw:st.angle+clamp(angle(yaw-st.angle),-1.15,1.15),pitch:clamp(pitch,-0.24,0.68)}
  }
  return {yaw:angle(yaw),pitch:clamp(pitch,-1.46,1.46)}
}
export function sailSpeed(s:Ship){
  return (2.2+4.15*s.sail)*(1+.085*s.rig)
}
export function sailStep(s:Ship,steer:number,dt:number){
  s.turn=lerp(s.turn,steer*0.77,1-Math.exp(-dt*4))
  s.yaw=angle(s.yaw+s.turn*dt)
  s.speed=lerp(s.speed,s.throttle*sailSpeed(s),1-Math.exp(-dt*(s.throttle===0?2.7:0.92)))
  if(Math.abs(s.speed)<0.01)s.speed=0
  // A short shove acts independently of sail speed and steering. Integrate
  // linear drag exactly so prediction and the fixed-step server agree.
  const decay=Math.exp(-2.6*dt),drift=(1-decay)/2.6
  s.x+=Math.sin(s.yaw)*s.speed*dt+s.pushX*drift
  s.z-=Math.cos(s.yaw)*s.speed*dt-s.pushZ*drift
  s.pushX=Math.abs(s.pushX)<.01?0:s.pushX*decay
  s.pushZ=Math.abs(s.pushZ)<.01?0:s.pushZ*decay
}
export function sprinting(p:Pirate,i:Input){
  return i.run&&!p.dead&&!p.station&&(i.forward!==0||i.right!==0)&&
    (!!p.held||!i.aim||!isGun(p.item))
}
export function walkDelta(p:Pirate,i:Input,dt:number){
  const d=Math.max(1,Math.hypot(i.forward,i.right)),c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const swimming=p.y<-.14 && !p.deck
  const speed=swimming?3.85*(1+.18*p.swim):WALK
  // A chest weighs down both paces. Aiming a gun still takes priority over running.
  const pace=p.held?.84:i.aim&&isGun(p.item)?.72:1
  const k=speed*pace*(sprinting(p,i)?1.36:1)*dt/d
  return {x:(i.right*c+i.forward*s)*k,z:(i.right*s-i.forward*c)*k}
}
export function stationNear(p:Pirate){
  let best=2.16**2,slot=0
  for(let n=0;n<STATIONS.length;n++){
    const s=STATIONS[n],point={x:s.x+(s.kind==='cannon'?Math.sign(s.x)*.61:0),z:s.postZ}
    const delta=angle(bearing(p,point)-p.yaw), d=dist2(p,point)
    if(d<.72||(Math.abs(delta)<1.32&&d<4.68)){
      const score=d*.68+Math.abs(delta)*.24
      if(score<best){best=score;slot=n+1}
    }
  }
  return slot
}
export function itemNear(p:Pirate,items:Iterable<Treasure>,ships:Map<number,Ship>){
  const pos=absPos(p,ships),yaw=p.yaw+(ships.get(p.deck)?.yaw??0)
  let best=3.15,id=0
  for(const item of items){
    if(item.owner || (item.deck!==p.deck && (!!p.deck || !!item.deck)))continue
    const loc=item.deck?toWorld(ships.get(item.deck)!,item):item
    const d=dist(pos,loc)
    if(d>2.9)continue
    const a=Math.abs(angle(bearing(pos,loc)-yaw))
    if(a>1.18&&d>1)continue
    const score=d+a*.58
    if(score<best){best=score;id=item.id}
  }
  return id
}
export function boardable(p:Point,ships:Iterable<Ship>){
  for(const ship of ships){
    if(ship.sunk>0||dist2(ship,p)>154)continue
    if(onDeck(toLocal(ship,p),2.5))return ship
  }
  return undefined
}
// Check motion across the rail, not just proximity. Passing alongside a hull,
// standing still and swimming away after disembarking must all stay possible.
export function approachingHull(p:Point,delta:Point,ships:Iterable<Ship>){
  const len=Math.hypot(delta.x,delta.z)
  if(len<1e-6)return
  const dx=delta.x/len,dz=delta.z/len
  for(const s of ships){
    if(s.sunk||dist2(p,s)>110||!onDeck(toLocal(s,p),.92))continue
    if(onDeck(toLocal(s,{x:p.x-dx*.5,z:p.z-dz*.5})))continue
    if(onDeck(toLocal(s,{x:p.x+dx,z:p.z+dz})))return s
  }
}
export function interact(p:Pirate,ships:Map<number,Ship>,items:Iterable<Treasure>){
  if(p.station)return {kind:'release',target:p.station} as const
  const id=p.held?0:itemNear(p,items,ships)
  if(!p.deck){
    if(id)return {kind:'pickup',target:id} as const
    const ship=boardable(p,ships.values())
    if(ship)return {kind:'board',target:ship.id} as const
  }
  if(p.held)return {kind:'drop',target:p.held} as const
  const slot=p.deck===p.team?stationNear(p):0
  // Aiming down toward cargo lets the player choose a chest next to a post.
  if(slot&&(!id||(p.pitch>-.32&&(slot===HELM||Math.abs(angle(STATIONS[slot-1].angle-p.yaw))<.68))))return {kind:'station',target:slot} as const
  if(id)return {kind:'pickup',target:id} as const
  return null
}

/** The server and local visual predictor share the same integration rules.
 * No predicted positions, hits, item ownership or scores are sent upstream. */
export function walkStep(p:Pirate,input:Input,dt:number,islands:Island[],ships:Map<number,Ship>,cross?:(p:Pirate,s:Ship)=>void){
    const d=walkDelta(p,input,dt)
    p.x+=d.x;p.z+=d.z
    if(p.deck){
      if(!onDeck(p)){
        // The server owns the deck transition. Prediction stays at the rail
        // until it knows the ship orientation used for the hand-off.
        if(cross)cross(p,ships.get(p.deck)!)
        else {p.x-=d.x;p.z-=d.z}
      }
      else if(Math.abs(p.x)<.48 && Math.abs(p.z+.96)<.46){
        // The mast is solid. Slide off its center instead of trapping the camera.
        p.x=(p.x<0?-1:1)*.48
      }
    }
    if(!p.deck){
      outsideCore(p,islands)
      const radius=Math.hypot(p.x,p.z)
      if(radius>SEA_LIMIT){p.x*=SEA_LIMIT/radius;p.z*=SEA_LIMIT/radius}
      // Keep swimmers out of the hull while allowing boarding from all sides.
      if(p.y<DECK-.25)for(const s of ships.values()){
        if(s.sunk||dist2(p,s)>100)continue
        const l=toLocal(s,p)
        if(!onDeck(l,.25))continue
        if(l.z>7.3)l.z=8.08
        else if(l.z<-7.5)l.z=-8.74
        else l.x=Math.sign(l.x||1)*(deckWidth(l.z)+.27)
        Object.assign(p,toWorld(s,l))
      }
    }
    const floor=p.deck?DECK:floorAt(islands,p)
    p.vy-=18*dt;p.y+=p.vy*dt
    if(p.y<=floor){p.y=floor;p.vy=0}
  }

export function setThrottle(s:Ship,forward:number){
  if(forward>.1)s.throttle=1
  else if(forward<-.1)s.throttle=-.42
}
export function helmStep(s:Ship,input:Input|undefined,dt:number,islands:Island[]){
  let notice=''
  if(input)setThrottle(s,input.forward)
  sailStep(s,input?.right??0,dt)
  for(const i of islands){
    if(dist2(i,s)>(i.radius+11+COAST_MARGIN)**2)continue
    // A line of hull cross-sections works on both sides of a concave shore.
    // Push along the local shoreline normal, including when backing up.
    for(const z of [-5.4,0,4.7]){
      const pt=toWorld(s,{x:0,z}),d=shoreDistance(i,pt)
      if(d>=3.12)continue
      const dx=(shoreDistance(i,{x:pt.x+.1,z:pt.z})-d)*10
      const dz=(shoreDistance(i,{x:pt.x,z:pt.z+.1})-d)*10
      const k=(3.14-d)/Math.max(dx*dx+dz*dz,.35)
      s.x+=dx*k;s.z+=dz*k
      if((Math.sin(s.yaw)*dx-Math.cos(s.yaw)*dz)*s.speed<0){
        if(Math.abs(s.speed)>1.5)notice='Landfall  ·  E to leave the helm'
        s.speed=0;s.throttle=0
      }
    }
  }
  const radius=Math.hypot(s.x,s.z)
  if(radius>SEA_LIMIT-10){
    s.x*=(SEA_LIMIT-10)/radius;s.z*=(SEA_LIMIT-10)/radius
    if(Math.abs(s.speed)>1)notice='Edge of the sea  ·  Turn back'
    s.speed=s.throttle=0
  }
  return notice
}
