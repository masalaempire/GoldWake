import { GRAVITY, GUN_HEIGHT, BARREL, mount, shotSpeed } from '../shared/gunnery.ts'
import {
  absPos,
  ahead,
  angle,
  BANK_RADIUS,
  bearing,
  boardable,
  clamp,
  dist,
  dist2,
  DECK,
  toWorld,
  eyeHeight,
  home,
  interact,
  neutral,
  STATIONS,
} from '../shared/world.ts'
import type { Pirate, Point, Ship, Treasure } from '../shared/world.ts'
import type { Match } from './match.ts'
import { route } from './navigation.ts'

// This is the only per-pirate decision state. All cooldowns, damage, movement,
// possession and station locks remain in Match, just like a player connection.
export const newOrders = () => ({
  aimAt: 0,
  readyAt: 0,
  triggerAt: 0,
  volley: 0,
  nextCannon: 0,
  nextReply: 0,
  chest: 0,
  searchUntil: 0,
  awaySince: 0,
  raid: 0,
  raidUntil: 0,
  nextRaid: 0,
})
export type Orders = ReturnType<typeof newOrders>

export function inPort(s: Ship) {
  return dist2(s, home(s.slot, s.id)) < (BANK_RADIUS + 92) ** 2
}

export class Sailor {
  m: Match
  p: Pirate
  s: Ship
  o: Orders
  constructor(m: Match, p: Pirate, o: Orders) {
    this.m = m
    this.p = p
    this.s = m.ships.get(p.team)!
    this.o = o
    if (p.deck === p.team || p.dead) o.awaySince = 0
    else if (!o.awaySince) o.awaySince = m.now
  }
  get here() {
    return absPos(this.p, this.m.ships)
  }
  act(kind: string, arg = 0) {
    this.m.act(this.p.id, kind, arg)
  }
  control(yaw = 0, forward = 0, right = 0, pitch = -0.08, run = false) {
    const seq = (this.m.controls.get(this.p.id)?.input.seq ?? 0) + 1
    this.m.input(this.p.id, { ...neutral(), yaw, forward, right, pitch, run, seq })
  }
  private walk(yaw: number, d: number, run = false) {
    this.control(yaw, clamp(d / (run ? 1.05 : 0.76), 0.18, 1), 0, -0.08, run)
  }
  // A local target moves with the deck, even while the captain is turning.
  local(point: Point) {
    const d = dist(this.p, point)
    if (d < 0.3) {
      this.control(this.p.yaw)
      return true
    }
    this.walk(bearing(this.p, point), d)
    return false
  }
  walkTo(point: Point, run = false) {
    const pos = this.here
    const target = route(pos, point, this.m.islands, true)
    const yaw = angle(bearing(pos, target) - (this.m.ships.get(this.p.deck)?.yaw ?? 0))
    this.walk(yaw, dist(pos, target), run)
  }
  release() {
    if (!this.p.station) return false
    this.act('leaveStation')
    return true
  }
  station(slot: number) {
    const { p, m } = this
    if (p.station === slot) return true
    if (this.release() || p.held || p.deck !== p.team) return false
    const mark = STATIONS[slot - 1]
    const stand = slot === 1 ? { x: 0, z: 6.15 } : { x: Math.sign(mark.x) * 1.29, z: mark.z }
    if (!this.local(stand)) return false
    this.control(mark.angle, 0, 0, -0.04)
    const a = interact(p, m.ships, m.items.values())
    if (a?.kind === 'station' && a.target === slot) this.act('use')
    return false
  }
  board(ship = this.s) {
    const { p, m } = this
    if (p.deck === ship.id) return true
    if (this.release()) return false
    if (!p.deck && boardable(p, m.ships.values())?.id === ship.id) {
      this.control(bearing(p, ship))
      this.act('jump')
    } else {
      // Keep the existing chase window when a raider swims back with loot.
      this.walkTo(ship, !p.held)
    }
    return false
  }
  stow() {
    if (!this.board()) return
    this.control(this.p.z < 0 ? Math.PI : 0, 0, 0, -0.62)
    this.act('use')
  }
  pickup(item: Treasure) {
    const { p, m } = this
    if (this.release()) return
    if (p.deck === item.deck && dist2(p, item) < 2.25 ** 2) {
      this.control(bearing(p, item), 0, 0, -0.6)
      const a = interact(p, m.ships, m.items.values())
      if (a?.kind === 'pickup') {
        this.act('use')
        return
      }
    }
    if (item.deck && item.deck === p.deck) this.local(item)
    else this.walkTo(item, true)
  }
  // Choose the closest hostile pirate, favoring anyone on our own deck.
  enemy(reach: number, boardersOnly = false) {
    const { m, p, s } = this,
      here = this.here
    let best = reach,
      victim: Pirate | undefined
    for (const q of m.players.values()) {
      if (q.dead || q.team === p.team || q.safe > m.now) continue
      const intruder = q.deck === s.id
      if (boardersOnly && !intruder) continue
      const pos = absPos(q, m.ships)
      if (!intruder && dist2(pos, home(m.ships.get(q.team)!.slot, q.team)) < BANK_RADIUS ** 2) continue
      const d = dist(here, pos)
      if (d > reach) continue
      const cost = d - (intruder ? reach : 0) - (q.held ? 1 : 0)
      if (cost < best && !m.obstructed(here,pos,eyeHeight(p),q.y+1,p.deck,q.deck)) {
        best = cost
        victim = q
      }
    }
    return victim
  }
  fight(q: Pirate) {
    if (this.release()) return
    const { m, p, o } = this,
      here = this.here,
      pos = absPos(q, m.ships)
    const d = dist(here, pos),
      knife = d < 2.86 && Math.abs(q.y - p.y) < 2.28
    const item = knife ? 2 : d<9 && !p.deck ? 6 : d>20 ? 5 : 1
    if (p.item !== item) this.act('select', item)
    if (o.aimAt !== q.id || m.now - o.readyAt > 5) {
      o.aimAt = q.id
      o.readyAt = m.now + (knife ? 0.33 : 0.68) + 0.11 * (Math.abs(p.id) % 3)
    }
    const onSameDeck = !!q.deck && q.deck === p.deck
    const yaw = angle(bearing(here, pos) - (m.ships.get(p.deck)?.yaw ?? 0))
    // Moving targets have room to dodge. The game checks range, cover and hits.
    const sway = Math.sin(m.now * 2.7 + p.id * 3.3) * (knife ? .14 : item===5 ? .028 : .065)
    const pitch = Math.atan2(q.y + 1 - eyeHeight(p), Math.max(d, 0.1))
    const land=!p.deck&&p.y>=0
    this.control(yaw + sway, (onSameDeck||land&&knife) && d > 1.85 ? .71 : 0,
      land&&!knife?.28*Math.sin(m.now*2.6+p.id):0, pitch)
    if (m.now >= o.readyAt && m.now >= o.triggerAt && p.toolReady <= 0) {
      this.act('attack')
      o.triggerAt = m.now + (knife ? 0.92 : 2.42)
    }
  }
  // Only use a broadside that can bear on the rival. Approach the cannon,
  // mount it, turn and wait for both the reload and the gunner's reaction.
  broadside(target: Ship | undefined, side: number, returningFire=false) {
    const { p, s, m, o } = this
    let slot = side < 0 ? 6 : 7
    const occupied=(n:number)=>[...m.players.values()].some(q=>q.team===s.id&&q.id!==p.id&&q.station===n)
    if(occupied(slot))slot-=2
    if(occupied(slot)){this.release();this.control();return}
    if (!this.station(slot)) {
      o.readyAt = m.now + (returningFire ? .42 : .68)
      return
    }
    if (!target) {
      this.control(STATIONS[slot - 1].angle, 0, 0, 0.05)
      return
    }
    const here = toWorld(s, mount(slot - 4)), speed = shotSpeed(s)
    if(returningFire){
      // Track the actual attacker. Refine flight time and elevation together
      // because a moving ship can travel a hull length before the ball lands.
      let mark:Point=target,pitch=0
      for(let i=0;i<4;i++){
        const range=Math.max(1,dist(here,mark))
        const flight=Math.max(0,range/Math.cos(pitch)-BARREL)/speed
        pitch=Math.atan2(.5*GRAVITY*flight*flight+1.45-DECK-GUN_HEIGHT,range)
        mark=ahead(target,target.yaw,target.speed*flight)
      }
      const turn=angle(bearing(here,mark)-s.yaw)
      const drift=Math.sin(m.now*1.81+p.id)*(.024+.05*Math.abs(s.turn))
      this.control(turn+drift,0,0,pitch+.012*Math.cos(m.now*1.9+p.id))
      if(pitch>.68||Math.abs(angle(turn-STATIONS[slot-1].angle))>1.1)return
      if(s.cannons[slot-4]>0||m.now<(o.nextReply??0)||m.now<o.readyAt)return
      this.act('attack')
      o.nextReply=m.now+5.2
      o.nextCannon=m.now+7.8
      return
    }
    const lead = dist(here, target) / speed
    const mark = ahead(target, target.yaw, target.speed * lead * 0.84)
    const turn = angle(bearing(here, mark) - s.yaw)
    const range = Math.max(1, dist(here, mark) - BARREL)
    // Approximate the arc of this game's cannonballs. Deliberately include
    // lead and elevation error, especially while the hull is turning.
    const flight = range / speed
    const pitch = clamp(Math.atan2(.5 * GRAVITY * flight * flight + 1.56 - DECK - GUN_HEIGHT, range + BARREL), -.22, .58)
    const drift = Math.sin(m.now * 1.81 + p.id) * (0.196 + 0.061 * Math.abs(s.turn))
    this.control(turn + drift, 0, 0, pitch + 0.095 * Math.cos(m.now * 1.9 + p.id))
    if (range < 5 || range > 79 || Math.abs(angle(turn - STATIONS[slot - 1].angle)) > 1.1) return
    if (s.cannons[slot - 4] > 0 || m.now < o.nextCannon || m.now < o.readyAt) return
    this.act('attack')
    o.nextReply=m.now+3.1
    o.volley = (o.volley + 1) % 2
    o.nextCannon = m.now + (o.volley ? 7.8 : 17.5)
  }
  // The captain closes the distance. A deckhand must physically swim,
  // climb aboard and use the same one-chest interaction as a human.
  steal(target: Ship | undefined, items: Treasure[]) {
    const { p, m, s, o } = this
    if (
      !o.raid &&
      m.now >= o.nextRaid &&
      target &&
      Math.abs(target.speed) <= 3.5 &&
      dist2(s, target) < 78 ** 2 &&
      items.some((i) => i.deck === target.id)
    ) {
      o.raid = target.id
      o.raidUntil = m.now + 38
      o.nextRaid = m.now + 55
    }
    if (!o.raid) return false
    const ship = m.ships.get(o.raid)
    let item:Treasure|undefined
    for(const i of items)if(i.deck===o.raid && (!item || i.value>item.value))item=i
    if (!ship || ship.sunk || !item || m.now >= o.raidUntil || dist2(s, ship) > 86 ** 2 || inPort(ship)) {
      o.raid = 0
      return false
    }
    if (!this.board(ship)) return true
    this.pickup(item)
    if (p.held) o.raid = 0
    return true
  }
}
