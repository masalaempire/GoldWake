import type {Pirate,Ship,Shot,Treasure} from './world.ts'
import type {Finish,Frame} from './protocol.ts'

// Fixed field order, centimetres and milliradians keep frequent messages small.
// No coordinate of a buried object is ever supplied to a browser.
const cm=(v:number)=>Math.round(v*100)
const rad=(v:number)=>Math.round(v*1000)
export function packShip(s:Ship){
  return [s.id,s.slot,s.flag,cm(s.x),cm(s.z),rad(s.yaw),cm(s.speed),cm(s.throttle),cm(s.sail),
    rad(s.turn),Math.ceil(s.hp),s.score,cm(s.sunk),s.rig,s.trips,...s.cannons.map(cm),s.power,s.powder,s.reload,cm(s.pushX),cm(s.pushZ),s.arsenal]
}
function unpackShip(a:number[]):Ship{
  return {id:a[0],slot:a[1],flag:a[2],x:a[3]/100,z:a[4]/100,yaw:a[5]/1000,speed:a[6]/100,throttle:a[7]/100,
    sail:a[8]/100,turn:a[9]/1000,hp:a[10],score:a[11],sunk:a[12]/100,rig:a[13],trips:a[14],arrived:false,cannons:a.slice(15,19).map(n=>n/100),
    power:a[19]??0,powder:a[20]??0,reload:a[21]??0,pushX:(a[22]??0)/100,pushZ:(a[23]??0)/100,arsenal:a[24]??0}
}
export function packPirate(p:Pirate){
  return [p.id,p.team,p.deck,cm(p.x),cm(p.y),cm(p.z),rad(p.yaw),rad(p.pitch),p.station,p.item,p.held,Math.ceil(p.hp),cm(p.dead),
    p.swim,cm(p.action),cm(p.safe),cm(p.vy),p.ammo]
}
function unpackPirate(a:number[],name:string,bot:boolean,guest?:true):Pirate{
  return {id:a[0],name,...(guest&&{guest}),team:a[1],deck:a[2],x:a[3]/100,y:a[4]/100,z:a[5]/100,yaw:a[6]/1000,pitch:a[7]/1000,station:a[8],
    item:a[9],held:a[10],hp:a[11],dead:a[12]/100,swim:a[13],action:a[14]/100,safe:a[15]/100,vy:a[16]/100,
    ammo:a[17]??0,bot,wallet:0,toolReady:0,switchAt:0}
}
export const packTreasure=(i:Treasure)=>[i.id,cm(i.x),cm(i.z),i.value,i.deck,i.owner]
const unpackTreasure=(a:number[]):Treasure=>({id:a[0],x:a[1]/100,z:a[2]/100,value:a[3],deck:a[4],owner:a[5]})
export const packShot=(o:Shot)=>[o.id,cm(o.x),cm(o.y),cm(o.z),cm(o.vx),cm(o.vy),cm(o.vz),o.player,o.team,o.damage,o.ammo]
const unpackShot=(a:number[]):Shot=>({id:a[0],x:a[1]/100,y:a[2]/100,z:a[3]/100,vx:a[4]/100,vy:a[5]/100,vz:a[6]/100,player:a[7],team:a[8],life:1,damage:a[9]??26,ammo:a[10]??0})
type RaceState={self:number;epoch:number;win:number;next:number;ready:number;since:number}
export type Packet=RaceState&{
  finish?:Finish
  t:number
  roster?:[number,string,boolean,true?][];u:number[][];s:number[][];l?:number[][];b:number[][];me:number[]
  d?:1;dl?:number[][]
}
export type StreamPacket=Packet|Omit<Packet,keyof RaceState>
function raceState({self,epoch,win,next,ready,since}:Packet):RaceState{
  return {self,epoch,win,next,ready,since}
}

// Between full rosters, each row is relative to the last complete roster.
// [id, changed-field mask, ...values] keeps changes independent of intervening
// frames. An unchanged row still gives the renderer a sample at the new time.
type Rows=Map<number,number[]>
function remember(rows:number[][]):Rows{
  return new Map(rows.map(row=>[row[0],row]))
}
function changes(row:number[],base:Rows){
  const old=base.get(row[0])!
  const diff=[row[0],0]
  for(let i=1;i<row.length;i++)if(old[i]!==row[i]){
    diff[1]|=1<<i
    diff.push(row[i])
  }
  if(!diff[1])diff.pop()
  return diff
}
function expand(diff:number[],base:Rows){
  const row=base.get(diff[0])!
  if(diff.length===1)return row
  const copy=row.slice()
  for(let i=1,j=2;i<copy.length;i++)if(diff[1]&(1<<i))copy[i]=diff[j++]
  return copy
}

// One encoder per negotiated socket. Packets share row arrays across seats,
// so only change fields on the new packet, never the shared rows themselves.
export class CompactStream {
  private race?:RaceState
  private people:Rows=new Map()
  private ships:Rows=new Map()
  private loot?:Rows
  encode(f:Packet):StreamPacket {
    if(f.roster){
      this.race=raceState(f)
      this.people=remember(f.u)
      this.ships=remember(f.s)
    }else if(f.u.every(row=>this.people.has(row[0]))&&f.s.every(row=>this.ships.has(row[0]))){
      f.u=f.u.map(row=>changes(row,this.people))
      f.s=f.s.map(row=>changes(row,this.ships))
      f.d=1
    }
    if(f.l){
      const next=remember(f.l),prior=this.loot
      if(prior&&!f.roster){
        // Loot arrives reliably, in order. A one-field entry retires a chest.
        const delta=f.l.filter(row=>{
          const old=prior.get(row[0])
          return !old||row.some((n,i)=>n!==old[i])
        })
        for(const id of prior.keys())if(!next.has(id))delta.push([id])
        if(delta.length<f.l.length){f.dl=delta;delete f.l}
      }
      this.loot=next
    }
    // With widely spaced ports the local crew may be the only ship in
    // view. Avoid resending the same race details thirty times a second.
    const base=this.race
    if(f.d&&base){
      const {self,epoch,win,next,ready,since,...motion}=f
      if(self===base.self&&epoch===base.epoch&&win===base.win&&next===base.next&&
        ready===base.ready&&since===base.since)return motion
    }
    return f
  }
}
export class Decoder {
  private race?:RaceState
  private basePlayers:Rows=new Map()
  private baseShips:Rows=new Map()
  people=new Map<number,Pirate>()
  vessels=new Map<number,Ship>()
  names=new Map<number,[string,boolean,true?]>()
  loot:Treasure[]=[]
  read(f:StreamPacket):Frame{
    if(f.roster&&'self' in f)this.race=raceState(f)
    const race='self' in f?f:this.race
    if(!race)throw Error('Missing initial race state')
    if(f.roster){
      this.names.clear();this.people.clear();this.vessels.clear()
      this.basePlayers=remember(f.u)
      this.baseShips=remember(f.s)
      for(const [id,name,bot,guest] of f.roster)this.names.set(id,[name,bot,guest])
    }
    for(const a of f.s)this.vessels.set(a[0],unpackShip(f.d?expand(a,this.baseShips):a))
    for(const a of f.u){
      const name=this.names.get(a[0])
      if(name)this.people.set(a[0],unpackPirate(f.d?expand(a,this.basePlayers):a,...name))
    }
    const self=this.people.get(race.self)
    const [wallet,ready,switchAt,hint,near,ack]=f.me
    if(self){self.wallet=wallet;self.toolReady=ready/100;self.switchAt=switchAt/100}
    if(f.l)this.loot=f.l.map(unpackTreasure)
    if(f.dl?.length){
      const loot=new Map(this.loot.map(item=>[item.id,item]))
      for(const row of f.dl){
        if(row.length===1)loot.delete(row[0])
        else loot.set(row[0],unpackTreasure(row))
      }
      this.loot=[...loot.values()]
    }
    return {finish:f.finish,t:f.t/1000,self:race.self,epoch:race.epoch,win:race.win,next:race.next/100,ready:race.ready,since:race.since/100,
      ships:[...this.vessels.values()],players:[...this.people.values()],loot:this.loot,shots:f.b.map(unpackShot),hint,near,ack}
  }
}
