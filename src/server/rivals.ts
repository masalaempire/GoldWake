import { GRAVITY, shotSpeed } from '../shared/gunnery.ts'
import { GOLDHEART, coastRadius, shoreDistance } from '../shared/goldheart.ts'
import {
  angle,
  BANK_RADIUS,
  bearing,
  CAPACITY,
  clamp,
  dist,
  dist2,
  GOLD,
  HELM,
  HULL_HP,
  home,
  TAU,
  ahead,
  atBase,
  RACE_DURATION,
  TARGET,
  TICK,
  toLocal,
  upgradeCost,
} from '../shared/world.ts'
import type { Island, Pirate, Ship, Treasure } from '../shared/world.ts'
import type { Join } from '../shared/protocol.ts'
import { cleanName } from '../shared/protocol.ts'
import { Match } from './match.ts'
import { route } from './navigation.ts'
import { inPort, newOrders, Sailor } from './sailor.ts'

import {CREW_SIZE,crewIndex,crews,member,RIVAL_COUNT,sailorName} from './crew.ts'
export {CREW_SIZE,RIVAL_COUNT} from './crew.ts'

// Withdraw early with a damaged hull. A healthy crew can risk a larger haul.
const tripGoal = (s: Ship) => Math.min(TARGET - s.score, (s.hp < HULL_HP*.45 ? 3 : 10) * GOLD)
type Phase = 'out' | 'load' | 'raid' | 'rally' | 'home'
function orders(epoch: number, ship: number) {
  return {
    ship,
    epoch,
    assisting:false,
    phase: 'out' as Phase,
    beach: -1,
    lastVisit: -1,
    stops: 0,
    since: 0,
    reloadUntil: 0,
    side: 0,
    prize: 0,
    lookForCargo: 0,
    crew: [newOrders(), newOrders(), newOrders()],
  }
}
type Plan = ReturnType<typeof orders>
export type FleetSave = { next: number; plans: Plan[] }

// Approach an accessible stretch of coast with a short walk to enough
// visible chests. Re-evaluate on each departure as other crews clear the area.
const landings = Array.from({length: 60}, (_, j) => {
  const a = j * TAU / 60
  return ahead(GOLDHEART, a, coastRadius(a) + 6)
}).filter(p => shoreDistance(GOLDHEART, p) < 7)
const available = (i: Treasure) => !i.deck && !i.owner && shoreDistance(GOLDHEART, i) < 32
function bestLanding(port: Island, items: Treasure[], lastVisit: number, sweep=0) {
  let best = Infinity, dest = -1
  const loot = items.filter(available)
  if (!loot.length) return -1
  for (const [id, beach] of landings.entries()) {
    const course = angle(bearing(GOLDHEART, beach) - bearing(GOLDHEART, port))
    if (Math.abs(course) > 1.07) continue
    const turn = Math.abs(angle(course-sweep))
    const walks = loot.map(i => dist(i, beach) - (i.value - GOLD) * .02).sort((a,b) => a - b)
    const cost = walks.slice(0, 4).reduce((n, d) => n + d, 0) / 4 +
      Math.max(0,(walks[1]??walks[0])-60)*2 +
      turn * (sweep?80:63) + (id === lastVisit ? 24 : 0)
    if (cost < best) {
      best = cost
      dest = id
    }
  }
  return dest
}
function nearestShip(m: Match, s: Ship) {
  let nearest: Ship | undefined,
    best = 108 ** 2
  if (inPort(s)) return
  for (const other of m.ships.values()) {
    if (other.id === s.id || other.sunk) continue
    const d = dist2(s, other)
    if (d < best && !inPort(other)) {
      nearest = other
      best = d
    }
  }
  return nearest
}

// Loose cargo can divert a ship even when a closer rival is empty. One
// boarding party per prize leaves other crews free to keep racing.
function prizeShip(m:Match,s:Ship,plan:Plan,items:Treasure[],plans:Plan[]){
  if(m.now<plan.lookForCargo || inPort(s) || s.hp<HULL_HP*.38) return
  plan.lookForCargo=m.now+1
  const loose=new Map<number,number>()
  for(const i of items)if(i.deck && i.deck!==s.id)loose.set(i.deck,(loose.get(i.deck)??0)+i.value)
  let pick:Ship|undefined,best=-Infinity
  for(const [id,gold] of loose){
    const ship=m.ships.get(id)
    if(!ship||ship.sunk||inPort(ship)||Math.abs(ship.speed)>3.5||plans.some(o=>o?.prize===id&&m.ships.has(o.ship)))continue
    const d=dist(ship,s)
    if(d>(plan.phase==='load'?76:122))continue
    let guarded=0
    for(const p of m.players.values())if(p.team===id&&p.deck===id&&!p.dead)guarded++
    const score=Math.min(gold,6000)/40 - d - 24*guarded - 9*Math.abs(ship.speed)
    if(score>best){pick=ship;best=score}
  }
  return pick
}
const canBoardFromHere=(s:Ship,prize:Ship)=>dist2(s,prize)<44**2 ||
  (shoreDistance(GOLDHEART,s)<13 && dist2(s,prize)<78**2)

// The captain sets one destination, calls the shore party back before
// leaving and never gets to carry off a swimmer's treasure from a distance.
function decide(m: Match, s: Ship, plan: Plan, crew: Pirate[], items: Treasure[], port: Island, plans:Plan[]) {
  const cargo = items.reduce((sum, i) => sum + (i.deck === s.id ? i.value : 0), 0)
  const enough = cargo >= tripGoal(s)
  const phase = (next: Phase) => {
    plan.phase = next
    plan.since = m.now
  }
  const land = landings[plan.beach]
  const raider=crew[2]
  if(plan.phase==='raid'){
    const mark=m.ships.get(plan.prize)
    if(!mark||mark.sunk||inPort(mark)||raider.dead||raider.held||m.now-plan.since>48||
      dist2(s,mark)>135**2||!items.some(i=>i.deck===mark.id)){
      plan.prize=0
      plan.crew[2].raid=0
      plan.lookForCargo=m.now+28
      // Keep the captain anchored until the swimmer and their loot are back.
      phase('rally')
    }
    return
  }
  if((plan.phase==='load'||plan.phase==='out')&&!enough&&!raider.held&&!raider.dead&&m.now>=plan.crew[2].nextRaid){
    const prize=prizeShip(m,s,plan,items,plans)
    if(prize){
      plan.prize=prize.id
      phase('raid')
      return
    }
  }
  if (plan.phase === 'home') {
    if (dist(s, port) < BANK_RADIUS - 0.2) {
      plan.stops = 0
      plan.beach = -1
      plan.reloadUntil = m.now + Math.max(2.2, (HULL_HP*.96 - s.hp) / 4)
      phase('out')
    }
    return
  }
  if (plan.phase === 'out') {
    if (enough) {
      phase('home')
      return
    }
    if (!land || m.now - plan.since > 205) {
      // Alternate short supply runs with a sweep into the next sector.
      // Ports stay separate while the richest beaches can still be contested.
      const patrol=((s.fleet??0)+s.trips)%2===1&&plan.stops===0
      plan.beach = bestLanding(port, items, plan.lastVisit, patrol?-TAU/6:0)
      plan.since = m.now
      if (plan.beach < 0 && cargo) phase('home')
      return
    }
    const occupied=dist2(s,land)<26**2&&[...m.ships.values()].some(t=>t!==s&&!t.sunk&&dist2(s,t)<19**2)
    if (occupied || dist(s, land) < 4 || shoreDistance(GOLDHEART, s) < 9.65) {
      plan.lastVisit = plan.beach
      plan.stops++
      phase('load')
    }
    return
  }
  if (plan.phase === 'load') {
    if (enough || !items.some(available) || m.now - plan.since > 98 || shoreDistance(GOLDHEART,s) > 40) phase('rally')
  }
  if (plan.phase === 'rally') {
    if (!crew.every((p) => p.dead || (p.deck === s.id && !p.held))) return
    plan.beach = -1
    const ready = cargo && (enough || cargo >= 6 * GOLD || plan.stops >= 2)
    phase(ready ? 'home' : 'out')
    for (const o of plan.crew) {
      o.chest = 0
      o.raid = 0
    }
  }
}

// Recall the shore party only for an actual attack or a boarder. A closer
// passing ship must not steal the gunner's attention from the attacker.
function defense(m:Match,s:Ship,crew:Pirate[],assisting:boolean){
  const incoming=m.attacker(s,assisting&&shoreDistance(GOLDHEART,s)<20?7:0)
  const target=incoming&&!incoming.sunk&&dist(s,incoming)<shotSpeed(s)**2/GRAVITY+8?incoming:undefined
  const boarded=[...m.players.values()].some(p=>p.team!==s.id&&p.deck===s.id&&!p.dead)
  if(!target&&!boarded)return
  const ready=crew.filter(p=>p.bot&&!p.dead&&!p.held&&p.deck===s.id)
  const driver=crew.find(p=>p.station===HELM&&!p.dead)
  const relative=target?angle(bearing(s,target)-s.yaw):0
  const side=relative<0?-1:1
  const turn=target?relative-side*Math.PI/2:0
  // A lone sailor stops and turns first, then walks to a gun. Two hands
  // can do both at once. Never wrest the helm away from a player.
  const needsHelm=ready.length>1||s.throttle||s.speed||Math.abs(turn)>.82
  const pilot=needsHelm?(driver??ready.find(p=>p.id!==member(crewIndex(s),1))??ready[0]):undefined
  const gunner=ready.find(p=>p!==pilot)
  return {target,pilot,gunner,turn,side}
}

function defend(a:Sailor,alert:NonNullable<ReturnType<typeof defense>>){
  const {p,s,o}=a
  o.chest=o.raid=0
  if(p.held){a.stow();return}
  if(!a.board())return
  const boarder=a.enemy(18,true)
  if(boarder){a.fight(boarder);return}
  const {target,pilot,gunner,turn,side}=alert
  if(p===pilot){
    if(!a.station(HELM))return
    if(s.throttle||s.speed)a.act('jump')
    a.control(0,0,clamp(turn*2.2-s.turn*.38,-1,1))
    return
  }
  if(p===gunner&&target){
    a.broadside(target,side,true)
    return
  }
  const nearby=a.enemy(23)
  if(nearby)a.fight(nearby)
  else if(!a.release())a.control()
}

function steer(a: Sailor, plan: Plan, port: Island, enemy?:Ship) {
  const { p, s, m } = a
  if (!a.board()) return
  const prize = m.ships.get(plan.prize)
  const stop = plan.phase === 'load' || plan.phase === 'rally' || m.now < plan.reloadUntil ||
    (prize && (plan.crew[2].raid || canBoardFromHere(s,prize)))
  if (stop) {
    if (p.station === 1 && s.throttle) {
      a.control()
      a.act('jump')
    }
    const boarder = a.enemy(12, true)
    if (boarder) {
      a.fight(boarder)
      return
    }
  }
  if (!a.station(1)) return
  const dest = prize ?? (plan.phase === 'home' ? port : landings[plan.beach])
  if (stop || !dest) {
    if (s.throttle || s.speed) a.act('jump')
    // Cover the shore party with a broadside when a rival shares the beach.
    if(enemy&&plan.phase==='load'&&dist2(s,enemy)<56**2){
      const rel=angle(bearing(s,enemy)-s.yaw)
      const turn=rel-(rel<0?-1:1)*Math.PI/2
      a.control(0,0,clamp(turn*2.2-s.turn*.38,-1,1))
    }else a.control()
    return
  }
  const next = plan.phase === 'home' ? route(s, dest, m.islands, false,m.ships.values()) : dest
  const yaw = angle(bearing(s, next) - s.yaw)
  if (Math.abs(yaw) > 0.76 && s.throttle) a.act('jump')
  a.control(0, Math.abs(yaw) < 0.46 ? 1 : 0, clamp(yaw * 2.6 - s.turn * 0.38, -1, 1))
}

// The two crewmates reserve different visible chests. If a rival gets there
// first the reservation expires immediately, even in the middle of a swim.
function fetchGold(a: Sailor, plan: Plan, items: Treasure[]) {
  const { m, p, o } = a,
    pos = a.here
  let chest = m.items.get(o.chest)
  if (!chest || !available(chest) || o.searchUntil < m.now) {
    // Count cargo already being carried or reserved before dispatching a second runner.
    const booked = items.reduce(
      (total, i) =>
        total +
        (i.deck === p.team ||
        (i.owner && m.players.get(i.owner)?.team === p.team) ||
        (available(i) &&
          plan.crew.some((other) => other !== o && other.chest === i.id && other.searchUntil >= m.now))
          ? i.value
          : 0),
      0,
    )
    // Player crews choose how long to stay ashore. While they explore,
    // keep gathering nearby treasure even after a normal fleet haul.
    if (booked >= (plan.assisting ? TARGET-a.s.score : tripGoal(a.s))) return false
    chest = undefined
    let best = Infinity
    for (const i of items) {
      if (
        !available(i) ||
        plan.crew.some((other) => other !== o && other.chest === i.id && other.searchUntil >= m.now)
      )
        continue
      // Prefer the local beach, but keep looking inland if it has been
      // picked clean. A hard distance cutoff can strand an empty crew.
      const inland=plan.assisting?Math.max(0,dist(a.s,i)-75):0
      const cost = dist(pos, i) - i.value * 0.031 + 2*inland
      if (cost < best) {
        best = cost
        chest = i
      }
    }
    o.chest = chest?.id ?? 0
    o.searchUntil = m.now + 36
  }
  if (!chest) return false
  if (
    !p.deck &&
    m.signal(p) >= 2 &&
    !p.toolReady &&
    !a.enemy(25)
  ) {
    a.act('select', 3)
    a.act('attack')
    a.act('select', 1)
    o.chest=0
    return true
  }
  a.pickup(chest)
  if (p.held) o.chest = 0
  return true
}

function crewMate(
  a: Sailor,
  role: number,
  team: number,
  plan: Plan,
  items: Treasure[],
  enemy: Ship | undefined,
) {
  const { m, s, p, o } = a,
    gunner = role === 1
  const loading = plan.phase === 'load',
    rally = plan.phase === 'rally'
  const atHome = p.deck === s.id
  if (!atHome && o.awaySince && m.now - o.awaySince > 72) {
    a.act('recall')
    o.awaySince = m.now
    if (p.dead) return
  }
  if (p.held) {
    o.raid = o.chest = 0
    a.stow()
    return
  }
  // Guard the deck. The gunner keeps the broadside manned when possible,
  // while a free deckhand can repel boarders or snatch a chest.
  const boarder = atHome ? a.enemy(16, true) : undefined
  if (boarder) {
    o.chest = 0
    a.fight(boarder)
    return
  }
  if (!gunner && plan.phase==='raid') {
    const mark=m.ships.get(plan.prize)
    if(mark && (o.raid || canBoardFromHere(s,mark)) && a.steal(mark,items)){
      o.chest=0
      return
    }
  }
  if (plan.phase!=='raid') o.raid = 0
  if (!gunner || !atHome || !enemy) {
    const q = a.enemy(gunner ? 14 : 22)
    if (q && (atHome || loading) && !rally) {
      a.fight(q)
      return
    }
  }
  const defend = gunner && enemy && atHome && (s.hp < HULL_HP*.75 || dist2(s, enemy) < 56 ** 2)
  if (loading && !defend) {
    if (fetchGold(a, plan, items)) return
  }
  o.chest = 0
  if (!a.board()) return
  if (gunner) {
    if (!plan.side) plan.side = team === 2 ? 1 : -1
    if (enemy) {
      const local = toLocal(s, enemy)
      if (Math.abs(local.x) > 3) plan.side = Math.sign(local.x)
    }
    // Protect the prize and avoid starting a new fight on a loaded run
    // home. Actual incoming fire still takes priority through defend().
    a.broadside(plan.phase==='home'||enemy?.id===plan.prize?undefined:enemy, plan.side)
    return
  }
  // Captains run more sail after the first refit, shortening it with cargo.
  const canvas = s.trips ? crews[team].cruise : crews[team].sail
  const trim = canvas - (plan.phase === 'home' ? 0.08 : 0) - s.sail
  if (!loading && !rally && Math.abs(trim) > 0.016) {
    if (a.station(2)) a.control(-Math.PI / 2, clamp(trim / 0.075, -1, 1))
    return
  }
  if (!a.release() && a.local({ x: 1.03, z: -3.98 })) a.control(0)
}

// Both hands are treasure hunters at a quiet landing. The first delivery
// starts the return only if every living player is back. Give a runner time
// to finish a chest they already reserved before calling everyone aboard.
function reliefPilot(m:Match,s:Ship,plan:Plan,items:Treasure[],port:Island,crew:Pirate[]){
  const driver=crew.find(p=>p.station===HELM)
  const shore=shoreDistance(GOLDHEART,s)
  const landed=shore<12||(shore<17&&Math.abs(s.speed)<1.2)
  if(driver&&!driver.bot){
    plan.phase=landed?'load':'out'
    plan.beach=-1
    plan.reloadUntil=m.now+1.5
    return
  }
  const loaded=items.some(i=>i.deck===s.id)||crew.some(p=>p.deck===s.id&&p.held)
  const away=crew.filter(p=>!p.dead&&p.deck!==s.id)
  const waiting=away.some(p=>!p.bot)
  if(plan.phase==='home'&&!loaded&&dist(s,port)<=BANK_RADIUS){
    plan.reloadUntil=m.now+10
    plan.beach=-1
  }
  if(landed&&(waiting||!loaded)){
    plan.phase='load'
    if(plan.beach>=0)plan.lastVisit=plan.beach
    plan.beach=-1
  }else if(away.length||crew.some(p=>p.bot&&p.held)){
    if(plan.phase!=='rally')plan.since=m.now
    plan.phase='rally'
  }else if(loaded){
    plan.phase='home'
  }else{
    plan.phase='out'
    if(plan.beach<0)plan.beach=bestLanding(port,items,plan.lastVisit)
  }
  const hold=plan.phase==='load'||plan.phase==='rally'||m.now<plan.reloadUntil
  if(hold&&!s.throttle&&!s.speed)return
  const team=crewIndex(s)
  const free=(role:number)=>{
    const p=m.players.get(member(team,role))
    return p&&!p.dead&&!p.held&&p.deck===s.id?p:undefined
  }
  return driver??free(2)??free(1)
}

function assist(a:Sailor,role:number,plan:Plan,items:Treasure[],enemy?:Ship){
  const {p,s,m,o}=a
  const aboard=p.deck===s.id
  if(!aboard&&o.awaySince&&m.now-o.awaySince>72&&dist(a.here,s)>75){
    a.act('recall')
    o.awaySince=m.now
    if(p.dead)return
  }
  if(p.held){o.chest=0;a.stow();return}
  const landed=shoreDistance(GOLDHEART,s)<17&&Math.abs(s.speed)<1.2
  const reserved=m.items.get(o.chest)
  const finishing=plan.phase==='rally'&&m.now-plan.since<22&&reserved&&available(reserved)&&o.searchUntil>=m.now
  if(landed&&(plan.phase==='load'||finishing)){
    if(!aboard&&m.now-m.controls.get(p.id)!.lastHit<5){
      const attacker=a.enemy(20)
      if(attacker){a.fight(attacker);return}
    }
    if(fetchGold(a,plan,items))return
  }
  o.chest=0
  if(!a.board())return
  if(!landed&&plan.phase==='out'){
    if(role===1&&enemy&&dist2(s,enemy)<79**2){
      a.broadside(enemy,toLocal(s,enemy).x<0?-1:1)
      return
    }
    const nearby=a.enemy(19)
    if(nearby){a.fight(nearby);return}
  }
  if(!a.release()&&a.local({x:role===1?-1.24:1.24,z:role===1?3.95:-4.05}))a.control(0)
}

/** Shared by the online Worker and the standalone game server. AI seats use
 * negative ids. Positive ids always belong to network clients, even years
 * after a room starts. Plans contain only JSON data for checkpoint recovery. */
export class Rivals {
  game: Match
  private plans: Plan[] = []
  private next = 0
  private count: number
  private epoch = -1
  constructor(game: Match, saved?: FleetSave, count = RIVAL_COUNT) {
    this.count = count
    this.game = game
    if (saved) {
      this.plans = saved.plans
      this.next = saved.next
    }
    this.balance()
  }
  get humans() {
    let n = 0
    for (const p of this.game.players.values()) if (!p.bot) n++
    return n
  }
  checkpoint(): FleetSave {
    return { plans: this.plans, next: this.next }
  }
  join(id: number, msg: Join, guest = false) {
    const m = this.game
    if (msg && (msg.ship === 0 || m.ships.has(msg.ship)) && Number.isSafeInteger(msg.flag) && cleanName(msg.name) && !this.humans) {
      m.startContestedRound()
      this.next = 0
    }
    const err = m.join(id, msg, false, 0, guest)
    if (!err) this.balance()
    return err
  }
  remove(id: number) {
    this.game.remove(id)
    this.balance()
  }
  // No active network player is ever fast-forwarded. Unwatched rounds
  // roll over after a race interval so a long-closed invite cannot trigger
  // days of simulation. Every movement and deposit still goes through Match.
  catchUp(seconds: number) {
    if (this.humans || seconds < TICK || !Number.isFinite(seconds)) return
    const m = this.game,
      round = RACE_DURATION
    const skipped = Math.floor(seconds / round)
    if (skipped) {
      m.now += skipped * round
      m.startContestedRound()
      this.next = m.now
    }
    const steps = Math.floor((seconds % round) / TICK + 1e-7)
    for (let i = 0; i < steps; i++) {
      this.think()
      m.step()
      m.events.length = 0
    }
  }
  // The fixed crew index stays on a hull while people take over its seats.
  // Older saves only have the original captain ID, so recover it once here.
  private balance() {
    const m=this.game
    for(let i=0;i<this.count;i++){
      const captain=m.players.get(member(i,0))
      if(captain)m.ships.get(captain.team)!.fleet=i
    }
    if(m.winner)return
    this.epoch=m.epoch
    const seat=(s:Ship,role:number)=>{
      const team=crewIndex(s),id=member(team,role)
      if(m.players.has(id))return
      const error=m.join(id,{name:sailorName(team,role),ship:s.id,flag:s.flag},true)
      if(error)throw Error(error)
      const plan=this.plans[team]
      if(plan)plan.crew[role]=newOrders()
    }
    // Re-crew a vacated fleet hull before assigning optional helpers.
    // Match.remove reserved the necessary space for an empty hull.
    const occupied=new Set([...m.players.values()].map(p=>p.team))
    for(const s of m.ships.values()){
      if(s.fleet!=null&&!occupied.has(s.id))for(let role=0;role<CREW_SIZE;role++)seat(s,role)
    }
    for(const s of m.ships.values()){
      if(!s.helpers&&s.fleet==null)continue
      const aboard=[...m.players.values()].filter(p=>p.team===s.id)
      const humans=aboard.filter(p=>!p.bot)
      if(humans.length){
        let size=aboard.length
        for(const role of [1,2]){
          if(size>=CREW_SIZE||m.players.size>=CAPACITY)break
          if(!m.players.has(member(crewIndex(s),role))){seat(s,role);size++}
        }
      }else if(s.fleet!=null){
        // A returning autonomous crew needs all three hands. It cannot
        // commandeer player seats while the sea is full.
        if(m.players.size-aboard.length+CREW_SIZE>CAPACITY){
          for(const p of aboard)m.remove(p.id)
        }else for(let role=0;role<CREW_SIZE;role++)seat(s,role)
      }
    }
    const active=new Set([...m.ships.values()].map(s=>s.fleet))
    for(let i=0;i<this.count&&m.players.size+CREW_SIZE<=CAPACITY;i++){
      if(active.has(i))continue
      const def=crews[i],id=member(i,0)
      const error=m.join(id,{name:def.names[0],ship:0,flag:def.flag},true,def.slot)
      if(error)throw Error(error)
      const ship=m.ships.get(m.players.get(id)!.team)!
      ship.fleet=i
      seat(ship,1);seat(ship,2)
    }
  }
  think() {
    const m = this.game
    if (m.winner || m.now < this.next) return
    this.next = m.now + 0.124
    if (this.epoch !== m.epoch) this.balance()
    const items = [...m.items.values()]
    for(const ship of m.ships.values()){
      if(!ship.helpers&&ship.fleet==null)continue
      const team=crewIndex(ship)
      if(m.players.has(member(team,0)))continue
      let plan=this.plans[team]
      if(!plan?.assisting||plan.epoch!==m.epoch||plan.ship!==ship.id){
        plan=this.plans[team]=orders(m.epoch,ship.id)
        plan.assisting=true
        plan.reloadUntil=m.now+5
      }
      if(ship.sunk){plan.phase='out';plan.beach=-1;plan.reloadUntil=m.now+5;continue}
      const enemy=nearestShip(m,ship)
      const port=home(ship.slot,ship.id)
      const crew=[...m.players.values()].filter(p=>p.team===ship.id)
      const alert=defense(m,ship,crew,true)
      const pilot=alert?undefined:reliefPilot(m,ship,plan,items,port,crew)
      for(const role of [2,1]){
        const p=m.players.get(member(team,role))
        if(!p||p.dead){plan.crew[role]=newOrders();continue}
        const a=new Sailor(m,p,plan.crew[role])
        if(atBase(p,ship)){
          const [type,tier]=role===1?[3,ship.power]:[5,ship.reload]
          if(tier<3&&p.wallet>=upgradeCost(tier))a.act('buy',type)
        }
        if(alert)defend(a,alert)
        else if(p===pilot)steer(a,plan,port)
        else assist(a,role,plan,items,enemy)
      }
    }
    for (let team = 0; team < this.count; team++) {
      const captain = m.players.get(member(team, 0))
      if (!captain) continue
      const ship = m.ships.get(captain.team)!
      const prev = this.plans[team]
      if (!prev || prev.assisting || prev.ship !== ship.id || prev.epoch !== m.epoch || (ship.sunk && prev.phase !== 'out'))
        this.plans[team] = orders(m.epoch, ship.id)
      const plan = this.plans[team]
      if (ship.sunk) {
        plan.beach = -1
        plan.stops = 0
        continue
      }
      const crew = crews[team].names.map((_, j) => m.players.get(member(team, j))!)
      const port = home(ship.slot, ship.id),
        enemy = nearestShip(m, ship)
      const alert=defense(m,ship,crew,false)
      if(!alert)decide(m, ship, plan, crew, items, port, this.plans)
      for (let role = 0; role < crew.length; role++) {
        const p = crew[role]
        if (p.dead) {
          plan.crew[role] = newOrders()
          continue
        }
        const a = new Sailor(m, p, plan.crew[role])
        if (atBase(p, ship)) {
          const [type, tier] = role === 0 ? [2, ship.rig] : role === 1 ?
            (ship.powder < 1 ? [4, ship.powder] : [3, ship.power]) :
            (p.swim < 1 ? [1, p.swim] : [5, ship.reload])
          if (tier < (type === 2 ? 1 : 2) && p.wallet >= upgradeCost(tier)) a.act('buy', type)
        }
        if (alert) defend(a,alert)
        else if (role === 0) steer(a, plan, port, enemy)
        else crewMate(a, role, team, plan, items, enemy)
      }
    }
  }
}
