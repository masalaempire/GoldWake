import { guns, scatterAngle, type Gun } from './firearms.ts'
import { absPos, DECK, eyeHeight, inCover, onDeck, TAU, toLocal } from './world.ts'
import type { Island, Pirate, Point, Ship } from './world.ts'
import type { Trace } from './protocol.ts'

export type Sight = {players:Iterable<Pirate>;ships:Map<number,Ship>;islands:Island[]}

type Vector = Point & { y: number }
type Hit = { damage: number; head: boolean }
const round = (x:number) => Math.round(x * 100) / 100

// Intersect the ray with a vertical hit volume, including shots down onto
// boarders and up from the water. Distances are along the ray in metres.
function cylinder(from:Vector, ray:Vector, center:Point, low:number, high:number, radius:number) {
  const dx=center.x-from.x, dz=center.z-from.z
  const h2=Math.max(1e-10,ray.x*ray.x+ray.z*ray.z)
  const dot=dx*ray.x+dz*ray.z
  const disc=h2*radius*radius-(dx*ray.z-dz*ray.x)**2
  if(disc<0)return Infinity
  const span=Math.sqrt(disc)
  let near=Math.max(0,(dot-span)/h2),far=(dot+span)/h2
  if(Math.abs(ray.y)<1e-7){
    if(from.y<low||from.y>high)return Infinity
  }else{
    const top=(high-from.y)/ray.y,bottom=(low-from.y)/ray.y
    near=Math.max(near,Math.min(top,bottom))
    far=Math.min(far,Math.max(top,bottom))
  }
  return near<=far ? near : Infinity
}

function stop(m:Sight, ships:Ship[], from:Vector, ray:Vector, limit:number, target:boolean):Trace {
  const pt={...from}
  const at=(d:number)=>{
    pt.x=from.x+ray.x*d;pt.y=from.y+ray.y*d;pt.z=from.z+ray.z*d
  }
  const trace=(surface:Trace[3]):Trace=>[round(pt.x),round(pt.y),round(pt.z),surface]
  // Smaller than a palm trunk. Only test the portion up to the nearest
  // pirate so a wall or hull can absorb a shot even at point-blank range.
  for(let d=.22;d<limit+.22;d+=.22){
    at(Math.min(d,limit))
    if(pt.y<=0)return trace('water')
    if(inCover(m.islands,pt,pt.y))return trace('land')
    if(pt.y<=DECK)for(const s of ships){
      if(Math.abs(s.x-pt.x)<10 && Math.abs(s.z-pt.z)<10 && onDeck(toLocal(s,pt)))return trace('wood')
    }
  }
  return trace(target?'pirate':'air')
}

// Resolve the entire spread against one world state. One trigger pull can
// hit multiple people, with one damage / kill award per victim.
export function volley(m:Sight, p:Pirate, item:Gun, yaw:number, aim:boolean) {
  const gun=guns[item], from={...absPos(p,m.ships),y:eyeHeight(p)}
  const ships=[...m.ships.values()].filter(s=>!s.sunk)
  const targets=[...m.players].filter(q=>q.team!==p.team&&!q.dead)
    .map(q=>({q,center:absPos(q,m.ships)}))
  const hits=new Map<Pirate,Hit>(),traces:Trace[]=[]
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(p.pitch),cp=Math.cos(p.pitch)
  for(let j=0;j<(item===6?9:1);j++){
    const ring=j===0?0:Math.tan(scatterAngle(aim))*(j<=4?.54:1)
    const a=j*TAU/4+(j>4?TAU/8:0)
    const right=ring*Math.cos(a), up=ring*Math.sin(a),k=1/Math.hypot(1,ring)
    const ray={x:((cp-sp*up)*sy+right*cy)*k,z:((sp*up-cp)*cy+right*sy)*k,y:(sp+cp*up)*k}
    let victim:Pirate|undefined, head=false, distance:number=gun.range
    for(const {q,center} of targets){
      const body=cylinder(from,ray,center,q.y,q.y+1.46,item===1?.52:.43)
      const skull=cylinder(from,ray,center,q.y+1.46,q.y+2.02,.32)
      if(Math.min(body,skull)>=distance)continue
      distance=Math.min(body,skull);victim=q;head=skull<body && item!==6
    }
    const trace=stop(m,ships,from,ray,distance,!!victim)
    traces.push(trace)
    if(!victim||trace[3]!=='pirate')continue
    const hit=hits.get(victim)??{damage:0,head:false}
    hit.damage+=head?gun.head:gun.damage
    hit.head||=head
    hits.set(victim,hit)
  }
  return {hits,traces}
}
