import type { Impact } from './aim.ts'
import type { ArenaMode, Course, Item, Phase, Side, WeaponId } from './catalog.ts'
import type { Vec } from './map.ts'
import { movementSpread, type Body, type Input, type Pose } from './sim.ts'
import type { InputPacket } from './inputs.ts'
import type { Rules } from './rules.ts'
import type { Run } from './parkour.ts'
import { heldSkin, skinByCode, skinById, type Loadout } from './skins.ts'

export const FPS_VERSION = 4
export type Order =
  | { t: 'join'; v: number; name: string; resume?: string; side?: number; rules?: Rules; ticket?: string }
  | { t: 'configure'; rules: Rules }
  | { t: 'input'; i: Input }
  | InputPacket
  | { t: 'buy'; item: Item; life: number }
  | { t: 'side'; side: Side }
  | { t: 'start' }
  | { t: 'restart'; life: number }
  | { t: 'spectate'; life: number; enabled: boolean }
  | { t: 'chat'; text: string; team: boolean }
  | { t: 'pong'; nonce: number }
  | { t: 'leave' }

export type Entry = { id: number; name: string; side: Side; guest?: true }
export type Score = Entry & {
  run?: Run
  ghost?: true
  ping: number; online: boolean
  kills: number; deaths: number; assists: number; damage: number; heads: number
}
export type Clutch = Entry & {
  at: number; play: 'kill' | 'defuse' | 'plant' | 'survival'; rewind?: number; gun?: WeaponId; site?: 'A' | 'B'
}
export type MVP = Entry & { kills: number; assists: number; damage: number; objectives: number }
export type Effect =
  | { t: 'shot'; id: number; gun: WeaponId; origin: Vec; impacts: Impact[]; n: number; at?: number; aim?: boolean; soft?: boolean }
  | { t: 'hit'; to: number; damage: number; head: boolean; kill: boolean; n: number }
  | { t: 'hurt'; to: number; from: Vec; gun: WeaponId; name: string; guest?: true; damage: number; hp: number }
  | { t: 'kill'; killer: Entry; victim: Entry; gun: WeaponId; head: boolean; assist?: Entry }
  | { t: 'burst'; pos: Vec; smoke: boolean; at?: number }
  | { t: 'chat'; sender: Entry; team: boolean; text: string }

export type Hazard = Vec & { id: number; kind: 'smoke' | 'bomb' | 'cloud'; until: number }
export type Self = {
  body: Body; ack: number; cash: number; purchases: Item[]
}
export type BombState = {
  carrier: number; pos?: Vec; site?: 'A' | 'B';
  actor?: number; progress?: number
}
export type Board = {
  phase: Phase; until: number; round: number; scores: [number, number]; winner: Side | -1; reason: string
  clutch?: Clutch; mvp?: MVP
}

// Frequent movement uses small tuples. Send full-precision angles for aiming,
// and round positions once here, before retaining the same poses for rewind.
// Additive v4 tail: old clients ignore it and old servers omit it. The
// recorded pose retains the finish and movement cone for spectators/replays.
export type Packed = [number, number, number, number, number, number, number, number, number, number, WeaponId, number?, number?, true?]
const round = (n: number) => Math.round(n * 1000) / 1000 || 0
export function pack(p: Pose | Body, equipped?: Loadout, speed = 1): Packed {
  const result: Packed = [p.id, p.life, p.side, +p.alive, round(p.x), round(p.y), round(p.z), round(p.yaw), round(p.pitch),
    Math.round(p.duck * 100) + (p.aim ? 128 : 0), p.gun]
  if (p.ghost) {
    // Older renderers hide this pose instead of drawing a flying runner.
    result[3] = 0
    result.push(0, 0, true)
    return result
  }
  const skin = skinById(equipped ? heldSkin(equipped, p.gun) : p.skin)
  if (skin && skin.weapon === p.gun) result.push(skin.code)
  const extra = Math.round(movementSpread(p, speed) * 1000)
  if (extra) {
    result[11] ??= 0
    result[12] = extra
  }
  return result
}
export function unpack(a: Packed): Pose {
  const skin = a[11] && skinByCode(a[11])
  return { id: a[0], life: a[1], side: a[2] as Side, alive: !!a[3] || !!a[13], x: a[4], y: a[5], z: a[6],
    ...(a[13] && { ghost: true }),
    yaw: a[7], pitch: a[8], duck: (a[9] & 127) / 100, aim: a[9] >= 128, gun: a[10],
    ...(skin && skin.weapon === a[10] && { skin: skin.id }), ...(a[12] && { moveSpread: a[12] / 1000 }) }
}
export type Snapshot = Board & {
  host?: number; mode?: ArenaMode; bomb?: BombState; rules?: Rules
  course?: Course; run?: Run; courseCoins?: number; podiumBonus?: number; payout?: 'saving' | 'saved' | 'unconfirmed'
  t: 'frame'; at: number; self: Self; poses: Packed[]; hazards: Hazard[]; roster?: Score[]
}
export type Update = Snapshot | Effect
  | { t: 'hello'; id: number; resume: string; size: number; resumed: boolean; room: string; fastInputs?: boolean; tracking?: boolean; equipped?: Loadout }
  | { t: 'credit'; coins: number }
  | { t: 'ping'; nonce: number }
  | { t: 'error'; message: string; fatal?: boolean; full?: boolean }

// A complete frame is independently decodable. Compact the high-frequency
// prediction state without rounding local physics or relying on a previous
// frame (important when a slow connection skips an update).
type AmmoRow = [slot: number, id: WeaponId, mag: number, reserve: number]
type LocalRow = [
  ack: number, cash: number, purchases: Item[], id: number, life: number, side: Side,
  hp: number, armor: number, helmet: boolean, gun: WeaponId, belt: AmmoRow[], keys: number,
  x: number, y: number, z: number, vx: number, vy: number, vz: number, grounded: boolean,
  yaw: number, pitch: number, duck: number, aim: boolean, reload: number, wait: number, draw: number,
  seed: number, count: number, age: number, rise: number, sideOffset: number, sweep: number,
  burst: number, stowedAda: Body['stowedAda'], ghost?: true,
]
type WireFrame = Omit<Snapshot, 'self'> & { self: LocalRow }
export function encode(m: Update): string {
  if (m.t !== 'frame') return JSON.stringify(m)
  const { body: p, ack, cash, purchases } = m.self
  const belt: AmmoRow[] = []
  for (const [slot, l] of Object.entries(p.belt)) belt.push([Number(slot), l.id, l.mag, l.reserve])
  const self: LocalRow = [
    ack, cash, purchases, p.id, p.life, p.side, p.hp, p.armor, p.helmet, p.gun, belt, p.keys,
    p.x, p.y, p.z, p.vx, p.vy, p.vz, p.grounded, p.yaw, p.pitch, p.duck, p.aim, p.reload, p.wait, p.draw,
    p.spray.seed, p.spray.count, p.spray.age, p.spray.rise, p.spray.side, p.spray.sweep,
    p.burst, p.stowedAda,
  ]
  if (p.ghost) self.push(true)
  return JSON.stringify({ ...m, self } satisfies WireFrame)
}
export function decode(data: string): Update {
  const m: Exclude<Update, Snapshot> | WireFrame = JSON.parse(data)
  if (m.t !== 'frame') return m
  const [ack, cash, purchases, id, life, side, hp, armor, helmet, gun, ammo, keys,
    x, y, z, vx, vy, vz, grounded, yaw, pitch, duck, aim, reload, wait, draw,
    seed, count, age, rise, sideOffset, sweep, burst, stowedAda, ghost] = m.self
  const belt: Body['belt'] = {}
  for (const [slot, id, mag, reserve] of ammo) belt[slot as keyof typeof belt] = { id, mag, reserve }
  const body: Body = { id, life, side, hp, armor, helmet, gun, belt, keys, alive: hp > 0,
    x, y, z, vx, vy, vz, grounded, yaw, pitch, duck, aim, reload, wait, draw,
    spray: { seed, count, age, rise, side: sideOffset, sweep }, burst, stowedAda, ...(ghost && { ghost }) }
  return { ...m, self: { body, ack, cash, purchases } }
}
