import {coastRadius,CRAG,GOLDHEART,obstacles,shoreDistance} from '../shared/goldheart.ts'
import {FIRE,GRAVITY,hasRound,ROUNDS,salvo,SCATTER,reloadTime} from '../shared/gunnery.ts'
import {guns,isGun,isSearchTool} from '../shared/firearms.ts'
import {AimHistory} from './firearms.ts'
import {CREW_SIZE,openSeat} from './crew.ts'
import {
  BANK_RADIUS,CAPACITY,CRESTS,DECK,DEFAULT_SAIL,GOLD,HELM,ISLANDS,MYTHIC,HOME_RADIUS,RACE_DURATION,ROLES,SHIPS,STATIONS,SWITCH_DELAY,TARGET,TAU,TICK,
  absPos,ahead,allowedLook,angle,bearing,boardable,clamp,deckWidth,dist,dist2,eyeHeight,floorAt,home,interact,nearestIsland,
  approachingHull,atBase,freshGear,HULL_HP,neutral,onDeck,RESPAWN,upgrades,outsideCore,inCover,helmStep,setThrottle,toLocal,toWorld,upgradeCost,walkDelta,walkStep
} from '../shared/world.ts'
import type {Island,Input,Pirate,Point,Ship,Shot,Treasure} from '../shared/world.ts'
import {CHAT_LIMIT,cleanName,playerLabel} from '../shared/protocol.ts'
import type {ChatMessage,Effect,Join,Finish} from '../shared/protocol.ts'

type Hidden = Point & {isle:number}
type Control = {input:Input;time:number;lastUse:number;lastHit:number;stuck:number;nextRecall:number;trigger?:number}
// Leave the wheel and the space immediately behind it clear for the captain.
// Fill the side aisles first, then use the rest of the deck for large crews.
const boardingSpots:Point[]=[{x:-1.67,z:5.76},{x:1.94,z:5.27}]
for(const x of [-1.06,1.06,-2.29,2.29,0]){
  for(let row=0;row<12;row++){
    const z=3.98-row*1.04
    if(onDeck({x,z},-.42)&&!(x===0&&Math.abs(z+.96)<.85))boardingSpots.push({x,z})
  }
}
const publicName = (s:Ship)=>SHIPS[s.slot]
const cleanInt=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)
function control():Control{return {input:neutral(),time:0,lastUse:-10,lastHit:-60,stuck:0,nextRecall:0}}

/** The only place that can change scores, loot ownership and crew rosters.
 * All times are simulation seconds. No dependency on rendering or the network. */
export class Match {
  players=new Map<number,Pirate>()
  ships=new Map<number,Ship>()
  items=new Map<number,Treasure>()
  shots:Shot[]=[]
  hidden:Hidden[]=[]
  controls=new Map<number,Control>()
  islands=ISLANDS.slice()
  events:Effect[]=[]
  ready=new Set<number>()
  now=0
  started=-1
  winner=0
  finish?:Finish
  winningName=''
  restartAt=0
  epoch=1
  lootRevision=0
  private seed:number
  private rng(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296}
  private nextItem=1
  private nextShip=1
  private nextShot=1
  private allotments=new Map<number,number>()
  private pending:{when:number;value:number}[]=[]
  private contacts=new Set<string>()
  private history=new AimHistory()
  private threats=new Map<number,{from:number;until:number}>()
  constructor(seed=73921){
    this.seed=seed
    if(seed>=0)this.populate()
  }

  // Used for server-side recovery. This checkpoint, including buried
  // treasure, never crosses the public wire. Each race resumes its own RNG.
  checkpoint(){
    return {
      mapVersion:4,players:[...this.players],ships:[...this.ships],items:[...this.items],shots:this.shots,
      hidden:this.hidden,controls:[...this.controls],ready:[...this.ready],now:this.now,
      started:this.started,winner:this.winner,winningName:this.winningName,finish:this.finish,
      restartAt:this.restartAt,epoch:this.epoch,lootRevision:this.lootRevision,seed:this.seed,
      nextItem:this.nextItem,nextShip:this.nextShip,nextShot:this.nextShot,
      allotments:[...this.allotments],pending:this.pending,contacts:[...this.contacts],threats:[...this.threats]
    }
  }
  static restore(v:ReturnType<Match['checkpoint']>){
    const m=new Match(-1)
    const {mapVersion,players,ships,items,controls,ready,allotments,contacts,threats,...fields}=v
    Object.assign(m,fields)
    m.players=new Map(players);m.ships=new Map(ships);m.items=new Map(items)
    m.controls=new Map(controls);m.ready=new Set(ready);m.allotments=new Map(allotments)
    m.contacts=new Set(contacts);m.threats=new Map(threats)
    for(const ship of m.ships.values()){
      m.islands.push(home(ship.slot,ship.id))
      // Preserve hull percentage, race progress and positions in older saves.
      if(ship.arsenal==null){ship.arsenal=0;ship.hp=ship.hp*HULL_HP/100}
    }
    for(const p of m.players.values())p.ammo??=0
    for(const shot of m.shots)shot.ammo??=0
    if(!mapVersion||mapVersion<3)m.moveToGoldheart(mapVersion===2)
    else if(mapVersion===3)m.moveHarbors()
    return m
  }

  private oldHarbor(slot:number){
    const berth=slot===18?5:slot===5?18:slot
    return ahead(GOLDHEART,Math.PI-berth*TAU/CAPACITY,HOME_RADIUS)
  }
  // Keep the race in progress. Only rotate ships and people at their own
  // old docks with the lighthouse. Deck coordinates already follow the hull.
  private moveHarbors(){
    for(const s of this.ships.values()){
      const old=this.oldHarbor(s.slot),port=home(s.slot,s.id)
      if(dist2(old,port)<1)continue
      const turn=angle(bearing(GOLDHEART,port)-bearing(GOLDHEART,old))
      const move=(pose:Point&{yaw:number})=>{
        if(dist2(old,pose)>BANK_RADIUS**2)return
        Object.assign(pose,toWorld({...GOLDHEART,yaw:turn},pose))
        pose.yaw=angle(pose.yaw+turn)
      }
      move(s)
      for(const p of this.players.values())if(!p.deck&&p.team===s.id)move(p)
    }
  }

  // Upgrade pre-Goldheart Durable Object and D1 saves in place. Keep the
  // roster, bank, wallet, flags and cargo. Discard obsolete routes and shots.
  private moveToGoldheart(expansion:boolean){
    this.epoch++;this.shots=[]
    const cargo=[...this.items.values()].filter(i=>i.owner||i.deck)
    for(const s of this.ships.values()){
      const port=home(s.slot,s.id),yaw=bearing(port,GOLDHEART)
      // The old ring used the unpermuted slot, including Tern's old berth.
      const oldPort=expansion?this.oldHarbor(s.slot):ahead(GOLDHEART,Math.PI-s.slot*TAU/CAPACITY,748)
      const progress=clamp((dist(s,oldPort)-BANK_RADIUS)/(expansion?236:315),0,1)
      const range=dist(s,oldPort)<=BANK_RADIUS?29:BANK_RADIUS+10+progress*(HOME_RADIUS-GOLDHEART.radius-82)
      if(!expansion)Object.assign(s,freshGear(),{rig:s.rig})
      Object.assign(s,{yaw,speed:0,throttle:0,turn:0,pushX:0,pushZ:0},ahead(port,yaw,range))
    }
    for(const p of this.players.values()){
      if(p.deck||p.dead)continue
      const {held,hp,safe}=p
      this.place(p,this.ships.get(p.team)!)
      Object.assign(p,{held,hp,safe})
    }
    this.populate(cargo)
  }

  private populate(cargo:Treasure[]=[]){
    this.hidden=[];this.items.clear();this.pending=[]
    for(const item of cargo)this.items.set(item.id,item)
    const reserved=new Map<number,number>()
    for(const item of cargo)reserved.set(item.value,(reserved.get(item.value)??0)+1)
    // Spread landfalls around the compass, then fill the forest and its
    // interior trails. A private, independent set of caches powers the scanner.
    for(const [count,lo,hi,value] of [[28,.89,.966,GOLD],[36,.56,.89,GOLD],
      [28,.15,.56,GOLD],[16,.7,.95,MYTHIC],[18,.15,.7,MYTHIC]]){
      const start=this.rng()*TAU
      for(let j=0;j<count;j++){
        const aboard=reserved.get(value)??0
        if(aboard)reserved.set(value,aboard-1)
        else this.scatter(value,start+j*TAU/count,lo,hi)
      }
    }
    this.lootRevision++
  }
  private scatter(value:number,theta=this.rng()*TAU,lo=.2,hi=.95){
    let best=-Infinity,pos:Point|undefined
    // Prefer gaps in the remaining supply and keep new treasure clear of
    // players, solid props and other loot. Retries are deterministic and bounded.
    for(let k=0;k<36;k++){
      const a=theta+(this.rng()-.5)*(k<12?.24:TAU)
      const r=coastRadius(a)*Math.sqrt(lo*lo+this.rng()*(hi*hi-lo*lo))
      const candidate=ahead(GOLDHEART,a,r)
      if(r<CRAG+3||shoreDistance(GOLDHEART,candidate)>-4||obstacles(candidate).some(o=>dist2(o,candidate)<(o.radius+2)**2))continue
      let score=Infinity
      for(const p of this.players.values())if(!p.deck&&!p.dead)score=Math.min(score,dist2(p,candidate)*.25)
      for(const i of this.items.values())if(!i.owner&&!i.deck)score=Math.min(score,dist2(i,candidate))
      for(const h of this.hidden)score=Math.min(score,dist2(h,candidate)*(value===MYTHIC?.25:1))
      if(score>best){best=score;pos=candidate}
      if(score>12**2)break
    }
    // The inner path is always clear of trunks, including on a crowded map.
    pos??=ahead(GOLDHEART,-Math.PI/2,29)
    if(value===MYTHIC)this.hidden.push({...pos,isle:GOLDHEART.id})
    else this.spawnItem(pos,value)
  }
  spawnItem(pos:Point,value=GOLD,deck=0){
    const item={x:pos.x,z:pos.z,value,deck,owner:0,id:this.nextItem++}
    this.items.set(item.id,item);this.lootRevision++
    return item
  }
  private recycle(id:number,delay=0){
    const item=this.items.get(id)
    if(!item)return
    this.items.delete(id);this.lootRevision++
    if(item.owner){const owner=this.players.get(item.owner);if(owner?.held===id)owner.held=0}
    if(delay)this.pending.push({when:this.now+delay,value:item.value})
    else this.scatter(item.value)
  }
  private replenish(){
    for(let j=this.pending.length-1;j>=0;j--){
      const a=this.pending[j]
      if(a.when>this.now)continue
      this.scatter(a.value)
      this.pending.splice(j,1)
    }
  }
  chat(id:number,message:ChatMessage){
    const p=this.players.get(id)
    if(!p||p.bot||this.winner||!message||typeof message.text!=='string')return
    if(message.channel!=='global'&&message.channel!=='team')return
    const text=Array.from(message.text.replace(/[\s\p{Cc}]+/gu,' ').trim()).slice(0,CHAT_LIMIT).join('')
    if(!text)return
    const event:Effect={type:'chat',sender:p.name,...(p.guest&&{guest:true}),text,round:this.epoch}
    if(message.channel==='global')this.events.push(event)
    else for(const mate of this.players.values()){
      if(!mate.bot&&mate.team===p.team)this.events.push({...event,target:mate.id,team:p.team})
    }
  }
  visible(e:Effect,id:number){
    if(e.target&&e.target!==id)return false
    return e.type!=='chat'||(e.round===this.epoch&&(!e.team||this.players.get(id)?.team===e.team))
  }
  announce(text:string,target?:number,type:Effect['type']='toast'){
    this.events.push({type,text,target})
  }
  private newShip(flag:number,firstSlot=0){
    // Fleet ships prefer their traditional names. New crews and displaced
    // rivals take the midpoint of the widest remaining gap between bases.
    const ports=this.islands.filter(i=>i.home)
    let slot=firstSlot
    if(!firstSlot||[...this.ships.values()].some(s=>s.slot===firstSlot)){
      let widest=0
      for(let n=0;n<CAPACITY;n++){
        const site=home(n,0)
        const gap=Math.min(...ports.map(port=>dist2(site,port)))
        if(gap>widest+1e-6){widest=gap;slot=n}
      }
    }
    const id=this.nextShip++
    const isle=home(slot,id)
    const h=bearing(isle,nearestIsland(isle))
    const s:Ship={id,slot,...ahead(isle,h,29),yaw:h,flag,throttle:0,sail:DEFAULT_SAIL,turn:0,speed:0,hp:HULL_HP,score:0,sunk:0,...freshGear(),trips:0,arrived:false,cannons:[0,0,0,0]}
    this.ships.set(id,s);this.islands.push(isle)
    return s
  }
  private place(p:Pirate,s:Ship){
    const aboard=[...this.players.values()].filter(u=>u.id!==p.id&&u.deck===s.id&&!u.dead)
    const wheel={x:0,z:6.48}
    const skipper=!p.bot&&aboard.every(u=>(u.bot||u.team!==s.id)&&dist2(u,wheel)>1)
    const spot=!aboard.length||skipper?wheel:
      boardingSpots.find(pt=>aboard.every(u=>dist2(pt,u)>1))??boardingSpots[Math.abs(p.id)%boardingSpots.length]
    Object.assign(p,{...spot,y:DECK,vy:0,
      team:s.id,deck:s.id,station:0,yaw:0,pitch:-.12,hp:100,dead:0,held:0,safe:this.now+2.5})
    const c=this.controls.get(p.id)!
    c.input=neutral();c.input.pitch=p.pitch;c.lastHit=-60;c.trigger=undefined
  }
  join(id:number,msg:Join,bot=false,firstSlot=0,guest=false){
    if(!msg||!cleanInt(msg.ship)||!cleanInt(msg.flag)||this.winner)return 'Wait for the next race.'
    const name=cleanName(msg.name)
    if(!name)return 'Enter a pirate name.'
    const prev=this.players.get(id)
    if(prev){
      if(prev.team===msg.ship)return ''
      if(prev.dead>0)return 'Wait until you respawn.'
      if(prev.switchAt>this.now)return 'Change crews in '+Math.ceil(prev.switchAt-this.now)+'s.'
    }
    if(msg.ship&&!this.ships.has(msg.ship))return 'That ship has left.'
    const target=this.ships.get(msg.ship)
    const replacement=target&&!bot?openSeat(target,this.players):undefined
    if(!prev&&!replacement&&this.players.size>=CAPACITY){
      if(bot)return 'This sea is full.'
      const pirates=[...this.players.values()]
      const occupied=new Set(pirates.filter(p=>!p.bot).map(p=>p.team))
      const reserve=pirates.reverse().filter(p=>p.bot&&p.team!==msg.ship)
      // Give up one spare helper before retiring an autonomous ship. A
      // crew that contains a player must never be removed as a group.
      const spare=reserve.find(p=>occupied.has(p.team))
      if(spare)this.remove(spare.id)
      else if(reserve.length){
        for(const u of reserve)if(u.team===reserve[0].team)this.remove(u.id)
      }else return 'This sea is full.'
    }
    if(prev)this.remove(id,true)
    const ship=target??this.newShip(clamp(msg.flag,0,CRESTS.length-1),firstSlot)
    if(!target&&!bot&&msg.helpers===true)ship.helpers=true
    const p:Pirate={id,name:prev?.name??name,team:ship.id,deck:0,station:0,x:0,z:0,y:DECK,vy:0,yaw:0,pitch:0,item:1,ammo:0,
      held:0,hp:100,dead:0,wallet:prev?.wallet??0,swim:prev?.swim??0,toolReady:0,action:0,switchAt:prev?this.now+SWITCH_DELAY:0,bot,safe:0}
    if(prev?prev.guest:guest)p.guest=true
    this.players.set(id,p)
    if(replacement){
      if(replacement.station===HELM)ship.throttle=0
      this.remove(replacement.id)
    }
    this.controls.set(id,control());this.place(p,ship)
    if(ship.sunk){p.dead=ship.sunk;p.deck=0;p.x=ship.x;p.z=ship.z}
    if(this.started<0)this.started=this.now
    if(!bot)this.events.push({type:'join',who:id,team:ship.id,text:playerLabel(p)+' joined '+publicName(ship)})
    return ''
  }
  remove(id:number,switching=false){
    const p=this.players.get(id);if(!p)return
    if(p.bot)this.drop(p,p)
    else this.recycle(p.held)
    this.players.delete(id);this.controls.delete(id);this.ready.delete(id)
    const ship=this.ships.get(p.team)!
    if(!switching&&!p.bot)this.events.push({type:'leave',who:id,team:p.team,text:playerLabel(p)+' left '+publicName(ship)})
    const remaining=[...this.players.values()].filter(u=>u.team===p.team)
    if(!p.bot&&ship.helpers&&remaining.length&&remaining.every(u=>u.bot)){
      // A hired crew ends with its last human, even during a crew switch.
      for(const u of remaining)this.remove(u.id,switching)
      return
    }
    const reassign=!p.bot&&ship.fleet!=null&&!this.winner&&this.players.size+Number(switching)+CREW_SIZE<=CAPACITY
    if(!remaining.length&&!reassign){
      // A rival's hands and the disappearing deck are separate supports.
      for(const i of [...this.items.values()])if(i.deck===ship.id)this.recycle(i.id)
      for(const u of this.players.values())if(u.deck===ship.id)this.disembark(u,ship,false)
      this.allotments.delete(ship.id);this.ships.delete(ship.id);this.islands=this.islands.filter(i=>i.home!==ship.id)
      this.shots=this.shots.filter(s=>s.team!==ship.id)
    }
    if(!this.players.size&&!switching&&!reassign){
      this.started=-1;this.winner=0;this.finish=undefined;this.winningName='';this.restartAt=0;this.epoch++;this.populate()
    }
  }
  input(id:number,i:Input){
    const p=this.players.get(id),c=this.controls.get(id)
    if(!p||!c||!i||this.winner||p.dead||![i.forward,i.right,i.yaw,i.pitch,i.seq].every(Number.isFinite))return
    // Ignore stale camera coordinates while a client learns it just
    // switched from a rotating local frame to world space, or vice versa.
    if(i.deck!=null&&i.deck!==p.deck||i.station!=null&&i.station!==p.station)return
    const look=allowedLook(p,i.yaw,i.pitch)
    c.input={forward:clamp(i.forward,-1,1),right:clamp(i.right,-1,1),run:i.run===true,aim:i.aim===true,...look,seq:i.seq>>>0}
    if(typeof i.viewTime==='number'&&Number.isFinite(i.viewTime))c.input.viewTime=i.viewTime
    c.time=this.now
    // A short helm tap can arrive in the same server tick as its release.
    if(p.station===HELM)setThrottle(this.ships.get(p.team)!,c.input.forward)
    p.yaw=look.yaw;p.pitch=look.pitch
  }
  act(id:number,type:string,arg=0){
    const p=this.players.get(id);if(!p)return
    const c=this.controls.get(id)!
    if(this.winner){
      if(type==='ready'&&!p.bot){
        this.ready.add(id)
        if([...this.players.values()].every(q=>q.bot||this.ready.has(q.id)))this.restartAt=Math.min(this.restartAt,this.now+1)
      }
      return
    }
    if(p.dead)return
    const s=this.ships.get(p.team)!
    if(type==='select'&&cleanInt(arg)&&arg>=1&&arg<ROLES.length&&!p.station){p.item=arg;return}
    if(type==='ammo'&&p.station>=4&&cleanInt(arg)&&arg>=0&&arg<ROUNDS.length){
      if(hasRound(s,arg))p.ammo=arg
      else this.announce('Unlock '+ROUNDS[arg].name+' at your lighthouse.',id)
      return
    }
    if(type==='buy'){
      const upgrade=upgrades.find(u=>u.id===arg)
      const ammo=ROUNDS.findIndex(round=>round.id===arg)
      if(!upgrade&&ammo<=0)return
      if(!atBase(p,s)){this.announce('Bring your ship back to your own lighthouse to upgrade.',id);return}
      if(!upgrade){
        const {name,cost}=ROUNDS[ammo]
        if(hasRound(s,ammo)){this.announce(name+' already unlocked.',id);return}
        if(p.wallet<cost){this.announce('Not enough personal gold.',id);return}
        s.arsenal|=ammo;p.wallet-=cost
        this.announce(name+' unlocked for your crew.',id,'bell');return
      }
      const key=upgrade.key
      const cost=upgradeCost(key==='swim'?p.swim:s[key])
      if(!cost||cost>p.wallet){this.announce(cost?'Not enough personal gold.':'Upgrade complete.',id);return}
      if(key==='swim')p.swim++;else s[key]++
      p.wallet-=cost;this.announce(upgrade.name+' upgraded',id,'bell');return
    }
    if(type==='leaveStation'&&p.station){this.release(p);return}
    if(type==='jump'){
      if(p.station===HELM){s.throttle=s.speed=s.turn=c.input.forward=c.input.right=0;return}
      if(p.station)return
      const ship=!p.deck&&boardable(p,this.ships.values())
      if(ship){this.board(p,ship);return}
      if(p.vy===0&&p.y>-.5)p.vy=6.6
      return
    }
    if(type==='recall'){
      const until=Math.max(c.lastHit+8,c.nextRecall)
      if(this.now<until){this.announce('Return available in '+Math.ceil(until-this.now)+'s',id);return}
      if(s.sunk||p.deck===p.team)return
      this.drop(p,p);p.dead=4;p.station=0;c.nextRecall=this.now+35;return
    }
    if(type==='attack'){this.attack(p,s);return}
    if(type!=='use'||this.now-c.lastUse<.12)return
    c.lastUse=this.now
    const what=interact(p,this.ships,this.items.values())
    if(!what){this.announce('Move closer and face the item.',id);return}
    switch(what.kind){
      case 'release': this.release(p);break
      case 'station':{
        const operator=[...this.players.values()].find(q=>q.team===s.id&&q.station===what.target)
        if(operator){
          if(!p.bot&&operator.bot)this.release(operator)
          else{this.announce('Station occupied.',id);break}
        }
        const st=STATIONS[what.target-1]
        p.station=what.target;p.x=st.x;p.z=st.z;p.y=DECK;p.vy=0
        p.yaw=st.angle;p.pitch=st.kind==='cannon'?.11:st.kind==='sail'?-.55:-.095
        c.input=neutral();break
      }
      case 'board':this.board(p,this.ships.get(what.target)!);break
      case 'pickup':{
        const item=this.items.get(what.target)!
        if(item.owner||p.held)return
        if(item.deck&&item.deck!==p.team)this.events.push({type:'steal',n:item.value,who:id,team:item.deck,
          text:playerLabel(p)+' stole '+item.value.toLocaleString('en-US')+' gold from '+publicName(this.ships.get(item.deck)!)})
        item.deck=0;item.owner=id;item.x=item.z=0;p.held=item.id;this.lootRevision++
        this.announce('Carrying '+item.value.toLocaleString('en-US')+' gold',id,'bell')
        this.bank();break
      }
      case 'drop':{
        const pos=ahead(p,p.yaw,1.24)
        if(!p.deck)outsideCore(pos,this.islands,.8)
        this.drop(p,pos);this.bank();break
      }
    }
  }
  private drop(p:Pirate,want:Point){
    const item=this.items.get(p.held)
    if(!item)return
    const {x,z}=p.deck?this.cargoSpot(p.deck,want):want
    Object.assign(item,{x,z,deck:p.deck,owner:0})
    p.held=0;this.lootRevision++
  }
  private cargoSpot(deck:number,want:Point){
    const placed=[...this.items.values()].filter(i=>i.deck===deck)
    let point={x:0,z:-4},best=Infinity
    for(let j=0;j<460;j++){
      const r=j===0?0:Math.sqrt(j)*.375
      const spot=ahead(want,j*2.4,r)
      if(spot.z< -7||spot.z>7.08||Math.abs(spot.x)>deckWidth(spot.z)-.72)continue
      if(Math.abs(spot.x)<1.1&&(Math.abs(spot.z+.96)<.96||spot.z>3.6))continue
      if(Math.abs(spot.x)>1.03&&[-2.9,.57,2.65].some(z=>Math.abs(spot.z-z)<.99))continue
      const overlaps=placed.filter(other=>Math.abs(other.x-spot.x)<1.35&&Math.abs(other.z-spot.z)<1.01).length
      const cost=r+overlaps*14
      if(cost<best){point=spot;best=cost}
      if(!overlaps)break
    }
    return point
  }
  private release(p:Pirate){
    if(p.station===1)p.z=6.26
    if(p.station>=2)p.x=Math.sign(p.x)*.85
    p.station=0
    this.controls.get(p.id)!.input=neutral()
  }
  private board(p:Pirate,s:Ship){
    const l=toLocal(s,p)
    p.z=clamp(l.z,-6.4,6.95)
    p.x=clamp(l.x,-deckWidth(p.z)+.49,deckWidth(p.z)-.49)
    p.y=DECK;p.vy=0;p.deck=s.id;p.yaw=angle(p.yaw-s.yaw)
  }
  private disembark(p:Pirate,s:Ship,inherit=true){
    Object.assign(p,toWorld(s,p))
    if(inherit){p.x+=Math.sin(s.yaw)*s.speed*TICK;p.z-=Math.cos(s.yaw)*s.speed*TICK}
    p.deck=0;p.station=0;p.yaw=angle(p.yaw+s.yaw)
  }

  private move(p:Pirate,dt:number){
    const c=this.controls.get(p.id)!
    let input=c.input
    if(this.now-c.time>.4){input.forward=0;input.right=0;input.run=false}
    if(p.station){
      if(p.station===2||p.station===3){
        const s=this.ships.get(p.team)!
        s.sail=clamp(s.sail+input.forward*dt*.56,0,1)
      }
      return
    }
    // Bots choose their destination explicitly when swimming between ships.
    const approach=!p.deck&&!p.bot&&walkDelta(p,input,dt)
    walkStep(p,input,dt,this.islands,this.ships,(player,ship)=>this.disembark(player,ship))
    if(approach){
      const ship=approachingHull(p,approach,this.ships.values())
      if(ship)this.board(p,ship)
    }
  }
  private moveShip(s:Ship,helm:Pirate|undefined,dt:number){
    if(s.sunk>0){
      s.sunk=s.sunk<=dt+1e-8?0:s.sunk-dt
      if(!s.sunk){
        const isle=home(s.slot,s.id)
        s.yaw=bearing(isle,nearestIsland(isle));Object.assign(s,ahead(isle,s.yaw,29))
        s.hp=HULL_HP;s.arrived=false;s.pushX=s.pushZ=0;s.cannons.fill(0)
        for(const p of this.players.values())if(p.team===s.id)this.place(p,s)
        this.events.push({type:'respawn',x:s.x,z:s.z,team:s.id,text:publicName(s)+' is afloat again'})
      }
      return
    }
    const c=helm?this.controls.get(helm.id):undefined
    const control=c&&this.now-c.time<.4?c.input:undefined
    const notice=helmStep(s,control,dt,this.islands)
    if(notice&&helm)this.announce(notice,helm.id)
    const range=dist(s,home(s.slot,s.id))
    if(range>BANK_RADIUS+8)s.arrived=false
    if(range<BANK_RADIUS)s.hp=Math.min(HULL_HP,s.hp+dt*4)
    for(let k=0;k<s.cannons.length;k++)s.cannons[k]=Math.max(0,s.cannons[k]-dt)
  }
  attacker(s:Ship,extraTime=0){
    const threat=this.threats.get(s.id)
    if(threat&&this.now<threat.until+extraTime)return this.ships.get(threat.from)
  }
  // Resolve each pair once after both helms have advanced. Measure closing
  // speed along the contact normal so sliding and gentle docking are harmless.
  private collideShips(){
    const next=new Set<string>()
    for(const a of this.ships.values())for(const b of this.ships.values()){
      if(a.id>=b.id||a.sunk||b.sunk||dist2(a,b)>20**2)continue
      const key=a.id+':'+b.id
      let d=Infinity,dx=0,dz=0,x=0,z=0
      for(const first of [true,false]){
        const s=first?a:b,t=first?b:a
        for(const end of [-4.95,0,4.95]){
          const p=toWorld(s,{x:0,z:end}),l=toLocal(t,p)
          const q=toWorld(t,{x:0,z:clamp(l.z,-4.95,4.95)})
          const gap=dist(p,q)
          if(gap>=d)continue
          d=gap;x=(p.x+q.x)/2;z=(p.z+q.z)/2
          const scale=(first?1:-1)/d
          dx=d<.001?1:(p.x-q.x)*scale;dz=d<.001?0:(p.z-q.z)*scale
        }
      }
      // Require clearance before the same two hulls can damage each other again.
      if(d>=6.15){if(d<6.85&&this.contacts.has(key))next.add(key);continue}
      next.add(key)
      const k=(6.16-d)*.5
      a.x+=dx*k;a.z+=dz*k;b.x-=dx*k;b.z-=dz*k
      const velocity=(s:Ship)=>(Math.sin(s.yaw)*s.speed+s.pushX)*dx+(s.pushZ-Math.cos(s.yaw)*s.speed)*dz
      const closing=velocity(b)-velocity(a)
      if(closing<=0)continue
      a.speed*=.91;b.speed*=.91
      if(closing<1.6||this.contacts.has(key))continue
      const damage=clamp(Math.round((closing-1)*5),4,60),shove=Math.min(3.8,closing*.36)
      for(const ship of [a,b]){
        const sign=ship===a?1:-1
        ship.speed*=.54
        ship.pushX+=sign*dx*shove;ship.pushZ+=sign*dz*shove
        ship.hp=Math.max(0,ship.hp-damage)
        this.threats.set(ship.id,{from:ship===a?b.id:a.id,until:this.now+14})
      }
      this.events.push({type:'ram',team:a.id,other:b.id,n:damage,x,y:DECK*.68,z,yaw:Math.atan2(dx,-dz)})
      if(!a.hp)this.sink(a)
      if(!b.hp)this.sink(b)
    }
    this.contacts=next
  }
  signal(p:Pirate){
    if(p.dead||p.deck||p.y<-.1||shoreDistance(GOLDHEART,p)>0)return 0
    const r=Math.min(...this.hidden.map(h=>dist(h,p)),Infinity)
    return r<3.6?3:r<10?2:r<20?1:0
  }
  private search(p:Pirate){
    if(p.deck||p.y<-.1||shoreDistance(GOLDHEART,p)>0){this.announce('Go ashore on Goldheart to search.',p.id);p.toolReady=.7;return}
    const h=this.hidden.slice().sort((a,b)=>dist2(a,p)-dist2(b,p))[0]
    const r=h?dist(h,p):Infinity
    p.toolReady=4
    this.events.push({type:'scan',x:p.x,y:p.y,z:p.z,who:p.id,n:10})
    if(h&&r<10){
      this.hidden.splice(this.hidden.indexOf(h),1)
      this.spawnItem(h,MYTHIC)
      this.events.push({type:'burst',x:h.x,z:h.z,y:floorAt(this.islands,h),text:'Mythical treasure uncovered!',who:p.id,team:p.team})
    }else this.announce(r<20?'Faint glint nearby. Keep searching.':'No gold here. Try another trail or beach.',p.id)
  }
  private attack(p:Pirate,s:Ship){
    if(p.held){this.announce('Set down the treasure first.',p.id);return}
    if(p.station>0&&p.station<4)return
    const cannon=p.station>=4,index=p.station-4
    if(!cannon&&p.item===4)return
    const c=this.controls.get(p.id)!
    if(cannon?s.cannons[index]>0:p.toolReady>0){
      // Jitter can deliver a legitimate second click a few ticks early.
      // Buffer one trigger without allowing it to shorten the reload.
      if(!cannon&&!p.bot&&isGun(p.item)&&p.toolReady<=.10)c.trigger=p.item
      return
    }
    c.trigger=undefined
    p.action=.32
    if(!cannon&&isSearchTool(p.item)){this.search(p);return}
    p.safe=0
    const world=absPos(p,this.ships),yaw=p.yaw+(this.ships.get(p.deck)?.yaw??0),y=eyeHeight(p)
    if(cannon){
      const ammo=hasRound(s,p.ammo)?p.ammo:0
      const balls=salvo(s,index,p.yaw,p.pitch,ammo),ball=balls[0]
      s.cannons[index]=reloadTime(s,ammo)
      const ids=balls.map(round=>{
        const id=this.nextShot++
        this.shots.push({...round,id,team:p.team,player:p.id,life:6})
        return id
      })
      const recoil=ammo===FIRE?.034:ammo===SCATTER?.017:.013
      s.pushX-=ball.vx*recoil;s.pushZ-=ball.vz*recoil
      this.events.push({type:'fire',x:ball.x,y:ball.y,z:ball.z,who:p.id,team:p.team,n:0,
        gun:index,shot:ids[0],volley:ids.length>1?ids:undefined,ammo,yaw,pitch:p.pitch})
      return
    }
    const fire:Effect={type:'fire',...world,y,who:p.id,team:p.team,n:p.item,yaw,pitch:p.pitch}
    this.events.push(fire)
    if(isGun(p.item)){
      p.toolReady=guns[p.item].reload
      const {hits,traces}=this.history.resolve(this,p,p.item,c.input.aim===true,c.time===this.now?c.input.viewTime:undefined)
      fire.traces=traces
      for(const [q,hit] of hits){
        const live=this.players.get(q.id)
        if(live&&live.team===q.team&&!live.dead)this.hurt(live,hit.damage,p.id,hit.head)
      }
      return
    }
    p.toolReady=.48
    let pick:Pirate|undefined,range=3.35
    for(const q of this.players.values()){
      if(q.team===p.team||q.dead)continue
      const loc=absPos(q,this.ships)
      const d=dist(world,loc),delta=angle(bearing(world,loc)-yaw)
      if(d>range)continue
      if(Math.abs(delta)>1.25||Math.abs(q.y-p.y)>2.4)continue
      if(this.obstructed(world,loc,y,q.y+1,p.deck,q.deck))continue
      pick=q;range=d
    }
    if(pick)this.hurt(pick,42,p.id)
  }
  obstructed(from:Point,to:Point,y:number,endY:number,a:number,b:number){
    const steps=Math.ceil(dist(from,to)/.25)
    for(let j=1;j<steps;j++){
      const t=j/steps,x=from.x+(to.x-from.x)*t,z=from.z+(to.z-from.z)*t
      const l=y+(endY-y)*t
      if(inCover(this.islands,{x,z},l))return true
      if(l<=DECK)for(const s of this.ships.values())if(!s.sunk&&s.id!==a&&s.id!==b&&onDeck(toLocal(s,{x,z})))return true
    }
    return false
  }
  private hurt(p:Pirate,amount:number,who:number,head=false){
    if(p.dead||p.safe>this.now)return
    p.hp=Math.max(0,p.hp-amount)
    this.controls.get(p.id)!.lastHit=this.now
    const source=this.players.get(who)
    if(source&&p.deck===p.team&&source.team!==p.team)this.threats.set(p.team,{from:source.team,until:this.now+14})
    const yaw=source?bearing(absPos(p,this.ships),absPos(source,this.ships)):undefined
    this.events.push({type:'hurt',who:p.id,n:amount,target:p.id,yaw})
    if(who)this.events.push({type:'hit',surface:'pirate',who:p.id,n:amount,target:who,head,kill:!p.hp})
    if(!p.hp){
      this.drop(p,p);p.station=0;p.dead=RESPAWN
      this.announce((source?playerLabel(source):'A rival')+' defeated '+playerLabel(p))
    }
  }
  private tickShots(dt:number){
    this.shots=this.shots.filter(o=>{
      // Keep even fully upgraded rounds from skipping a swimmer or a rail
      // between simulation ticks. Velocity and damage were fixed at ignition.
      const steps=Math.ceil(dt*Math.hypot(o.vx,o.vy,o.vz)/.38)||1,h=dt/steps
      for(let i=0;i<steps;i++){
        o.x+=o.vx*h;o.z+=o.vz*h
        o.y+=(o.vy-GRAVITY*h*.5)*h;o.vy-=GRAVITY*h
        if(this.impact(o))return false
      }
      o.life-=dt
      return o.life>0
    })
  }
  private impact(o:Shot){
    const impact=(surface:Effect['surface'],team?:number,n?:number)=>{
      this.events.push({type:surface==='water'?'splash':'impact',surface,team,n,
        x:o.x,z:o.z,y:Math.max(0,o.y),who:o.player,shot:o.id,ammo:o.ammo,yaw:Math.atan2(o.vx,-o.vz)})
      return true
    }
    if(o.y<=0)return impact('water')
    if(inCover(this.islands,o,o.y))return impact('ground')
    if(o.y<=DECK+.78)for(const s of this.ships.values()){
      if(s.id===o.team||s.sunk||dist2(o,s)>109||!onDeck(toLocal(s,o),.35))continue
      const damage=Math.min(s.hp,o.damage)
      s.hp-=damage
      this.threats.set(s.id,{from:o.team,until:this.now+14})
      const force=.045*(o.damage/26)
      s.pushX=clamp(s.pushX+o.vx*force,-5,5)
      s.pushZ=clamp(s.pushZ+o.vz*force,-5,5)
      impact('hull',s.id,damage)
      this.events.push({type:'hit',surface:'hull',who:s.id,n:Math.ceil(damage),target:o.player})
      if(!s.hp)this.sink(s)
      return true
    }
    for(const p of this.players.values()){
      if(p.team===o.team||p.dead||Math.abs(o.y-p.y-1)>1.45||dist2(absPos(p,this.ships),o)>=1.1)continue
      this.hurt(p,o.ammo===SCATTER?14:o.ammo===FIRE?o.damage:75,o.player)
      return impact('pirate',p.team)
    }
    return false
  }
  sink(s:Ship){
    if(s.sunk||this.winner)return
    s.sunk=RESPAWN;s.speed=s.turn=s.throttle=s.hp=0
    this.threats.delete(s.id)
    for(const p of this.players.values()){
      if(p.team===s.id){this.drop(p,p);p.station=0;p.dead=s.sunk}
      if(p.deck===s.id)this.disembark(p,s)
    }
    // Convert each chest once while the wreck still has its last world pose.
    // Keep its ID and value, including mythical cargo and a carrier's drop.
    for(const item of this.items.values())if(item.deck===s.id){
      Object.assign(item,toWorld(s,item),{deck:0,owner:0})
      this.lootRevision++
    }
    this.events.push({type:'sink',x:s.x,y:DECK,z:s.z,team:s.id,text:publicName(s)+' sank!'})
  }

  /** Atomically retire each delivered treasure before crediting the crew.
   * A carrier must get aboard their own ship before returning a haul. */
  bank(){
    if(this.winner)return
    const batches=new Map<number,Treasure[]>()
    for(const item of this.items.values()){
      if(!item.owner&&!item.deck)continue
      const p=this.players.get(item.owner)
      const s=this.ships.get(p?.team??item.deck)
      if(!s||s.sunk)continue
      if(dist2(s,home(s.slot,s.id))>BANK_RADIUS**2)continue
      if(p&&p.deck!==s.id)continue
      if(!batches.has(s.id))batches.set(s.id,[])
      batches.get(s.id)!.push(item)
    }
    for(const [id,items] of batches){
      const s=this.ships.get(id)!,crew=[...this.players.values()].filter(p=>p.team===id)
      if(!crew.length)continue
      let amount=0
      for(const i of items){amount+=i.value;this.recycle(i.id,25+this.rng()*14)}
      if(!s.arrived){s.trips++;s.arrived=true}
      s.score+=amount
      // Rotate any integer remainder rather than creating or losing coins.
      const offset=(this.allotments.get(id)??0)%crew.length,extra=amount%crew.length
      for(let j=0;j<crew.length;j++){
        crew[(j+offset)%crew.length].wallet+=Math.floor(amount/crew.length)+(j<extra?1:0)
      }
      this.allotments.set(id,(offset+extra)%crew.length)
      this.events.push({type:'bank',team:s.id,text:publicName(s)+' banked '+amount.toLocaleString('en-US')+' gold',n:amount})
      if(s.score>=TARGET&&!this.timeUp()){this.complete('target');return}
    }
  }
  private timeUp(){
    return this.started>=0&&this.now-this.started>=RACE_DURATION-1e-7
  }
  private complete(reason:'target'|'time'){
    if(this.winner||!this.ships.size)return
    // Only banked gold decides a race. Snapshot the result so that a crew
    // can leave during the countdown without changing the final standings.
    const teams=[...this.ships.values()].map(s=>({
      id:s.id,slot:s.slot,flag:s.flag,trips:s.trips,score:s.score,
      crew:[...this.players.values()].filter(p=>p.team===s.id).map(playerLabel)
    })).sort((a,b)=>b.score-a.score||a.id-b.id)
    const leaders=teams.filter(s=>s.score===teams[0].score)
    this.winner=teams[0].id
    this.winningName=leaders.length>1?'Shared victory':SHIPS[teams[0].slot]
    this.restartAt=this.now+25
    this.finish={reason,elapsed:reason==='time'?RACE_DURATION:this.now-this.started,
      winners:leaders.map(s=>s.id),teams}
    this.events.push({type:'win',team:this.winner,text:leaders.length>1?
      leaders.length+' crews tied for first!':this.winningName+' won the race!'})
  }
  // Starting a ship in an unattended sea opens a fair round for all crews.
  // Existing human races, including players in a reconnect window, stay live.
  startContestedRound(){
    if(!this.players.size||[...this.players.values()].some(p=>!p.bot))return
    this.reset()
    this.events.length=0
  }
  private reset(){
    this.epoch++;this.started=this.now;this.winner=0;this.finish=undefined;this.winningName='';this.restartAt=0;this.shots=[]
    this.ready.clear();this.allotments.clear();this.contacts.clear();this.threats.clear();this.history=new AimHistory();this.populate()
    for(const s of this.ships.values()){
      const isle=home(s.slot,s.id);s.yaw=bearing(isle,nearestIsland(isle))
      Object.assign(s,ahead(isle,s.yaw,29),{score:0,throttle:0,turn:0,speed:0,hp:HULL_HP,sunk:0,...freshGear(),trips:0,arrived:false,sail:DEFAULT_SAIL,cannons:[0,0,0,0]})
    }
    for(const p of this.players.values()){
      Object.assign(p,{wallet:0,swim:0,held:0,dead:0,toolReady:0,switchAt:0,item:1,ammo:0})
      this.controls.set(p.id,control());this.place(p,this.ships.get(p.team)!)
    }
    this.announce('A new race begins!',undefined,'bell')
  }
  step(dt=TICK){
    this.now+=dt
    if(this.winner){
      if(this.now>=this.restartAt)this.reset()
      return
    }
    const drivers=new Map<number,Pirate>()
    for(const p of this.players.values())if(p.station===HELM)drivers.set(p.team,p)
    for(const s of this.ships.values())this.moveShip(s,drivers.get(s.id),dt)
    this.collideShips()
    for(const p of this.players.values()){
      const s=this.ships.get(p.team)!
      if(p.dead>0){
        p.dead=Math.max(s.sunk,p.dead<=dt+1e-8?0:p.dead-dt)
        if(!p.dead)this.place(p,s)
        continue
      }
      p.action=Math.max(0,p.action-dt);p.toolReady=p.toolReady<=dt+1e-8?0:p.toolReady-dt
      const c=this.controls.get(p.id)!
      if(c.trigger&&(!p.toolReady||p.item!==c.trigger||p.station||p.held)){
        const shoot=!p.toolReady&&p.item===c.trigger&&!p.station&&!p.held
        c.trigger=undefined
        if(shoot)this.attack(p,s)
      }
      if(this.now-c.lastHit>=9)p.hp=Math.min(100,p.hp+dt*4)
      this.move(p,dt)
    }
    this.tickShots(dt)
    this.bank()
    // Count all deposits made on the final simulation tick before ranking.
    if(this.timeUp())this.complete('time')
    this.history.remember(this)
    if(this.pending.length)this.replenish()
  }
}
