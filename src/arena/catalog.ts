// Arena values are independent of the persistent race item IDs. All times in ms.
export const TICK = 1000 / 64
export const WIN_SCORE = 5
export const DEFUSE_HALF = 12, DEFUSE_WIN = 13
export const DEFUSE_ROUND_TIME = 115000, FUSE_TIME = 40000
export const PLANT_TIME = 3200, DEFUSE_TIME = 10000
export type ArenaMode = 'elimination' | 'defusal'
export type MapId = 'breakwater' | 'foundry'
export type ArenaRegion = 'auto' | 'NEA' | 'BJ'
// Keep the server identity in the room code. Even a copied URL without
// any preferences has to return to the same host, queue and mode.
export const beijingRoom = (code: string) => code.startsWith('BJ-')
export const northeastRoom = (code: string) => code.startsWith('N')
const unprefixed = (code: string) => code.replace(/^(BJ|NEA)-/, '')
export const quickRoom = (code: string) => /^(?:(?:BJ|NEA)-)?OPEN(?:-D)?$/.test(code)
export const CT = 0, TERRORIST = 1
export const defaultMap = (mode: ArenaMode): MapId => mode === 'defusal' ? 'foundry' : 'breakwater'
export const mapName = (mode: ArenaMode, map = defaultMap(mode)) => map === 'foundry' ? 'Foundry' : 'Breakwater'
export const teamName = (mode: ArenaMode, side: number) =>
  mode === 'defusal' ? (side === CT ? 'Counter-Terrorists' : 'Terrorists') : TEAM[side as Side].name
export const arenaMode = (code: string): ArenaMode =>
  /^(OPEN-D|D[A-Z2-7]{8}|[PNSAQ][A-Z2-7]{9}D)$/.test(unprefixed(code)) ? 'defusal' : 'elimination'
export const withMode = (code: string, mode: ArenaMode) =>
  mode === 'defusal' ? code + (quickRoom(code) ? '-D' : 'D') : code
export const BUY_TIME = 13000
export const ROUND_TIME = 75000
export const START_CASH = 1000
export const LIMIT_CASH = 9000
export const TEAM = [
  { name: 'Tide', color: '#5aebdc', paint: 0x079eac },
  { name: 'Ember', color: '#ff926c', paint: 0xf15c35 },
] as const
export type Side = 0 | 1
export type Phase = 'warmup' | 'buy' | 'live' | 'result' | 'end'
export const SIZES = [1, 2, 3, 4, 5] as const
export type Size = typeof SIZES[number]
export const isSize = (n: number): n is Size => SIZES.some(s => s === n)
// Short codes are only for friends on the same network. The L prefix
// distinguishes these invites from private and matchmade internet rooms.
export const localRoom = (code: string) => /^[LD][A-Z2-7]{8}$/.test(code)
export const localCode = (room: string) => (room.startsWith('D') ? 'D-' : '') + room.slice(1, 5) + '-' + room.slice(5)
export function readLocalCode(value: string) {
  let s = value.normalize('NFKC').trim()
  // Pasted links are data only. Do not navigate to a supplied origin.
  if (/^https?:\/\//i.test(s)) {
    try { s = new URL(s).searchParams.get('room') ?? '' } catch { return '' }
  }
  const code = s.toUpperCase().replace(/[\p{Dash_Punctuation}\s\u200b]/gu, '')
  return localRoom(code) ? code : 'L' + code
}
export function newLocalRoom(mode: ArenaMode = 'elimination') {
  // Avoid I, O and L when players read the code aloud.
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ234567'
  let result = mode === 'defusal' ? 'D' : 'L'
  while (result.length < 9) {
    for (const b of crypto.getRandomValues(new Uint8Array(12))) {
      if (b < 256 - 256 % alphabet.length) result += alphabet[b % alphabet.length]
      if (result.length === 9) break
    }
  }
  return result
}
export const publicRoom = (code: string) => quickRoom(code) || unprefixed(code).startsWith('Q')
export function roomKey(code: string, size: number) {
  if (!isSize(size)) return ''
  const valid = localRoom(code) ? size === 5 :
    quickRoom(code) || /^(?:[PNSAQ]|BJ-[AQ]|NEA-Q)[A-Z2-7]{9}D?$/.test(code)
  return valid ? size + ':' + code : ''
}

export const PRIMARY = 1, PISTOL = 2, KNIFE = 3, BOMB = 4, SMOKE = 5
export type Slot = 1 | 2 | 3 | 4 | 5
export type GunId = 'flint' | 'fin' | 'twin' | 'blunder' | 'riptide' | 'harrier' | 'corsair' | 'long'
export type WeaponId = GunId | 'knife' | 'bomb' | 'smoke'
export type Item = WeaponId | 'vest' | 'helmet'
type Product = { name: string; price: number; detail: string; label: string }
export type Weapon = Product & {
  slot: Slot; mag: number; reserve: number; reload: number; cycle: number; auto: boolean
  damage: number; head: number; range: number; pellets: number; zoom: number; kick: number
}
const gun = (slot: 1 | 2, name: string, price: number, label: string, detail: string,
  mag: number, reserve: number, reload: number, cycle: number, damage: number, head: number,
  kick: number, auto = false, pellets = 1): Weapon =>
  ({ slot, name, price, label, detail, mag, reserve, reload, cycle, damage, head, zoom: 1, kick, auto,
     pellets, range: pellets > 1 ? 20 : 85 })
const tool = (slot: Slot, name: string, price: number, label: string, detail: string): Weapon =>
  ({ slot, name, price, label, detail, mag: 1, reserve: 0, reload: 0, cycle: 440, auto: false,
     damage: 0, head: 0, range: 0, pellets: 1, zoom: 1, kick: 0 })
export const WEAPONS: Record<WeaponId, Weapon> = {
  flint: gun(PISTOL, 'Flintlock', 0, 'Single shot', 'One precise shot. Reloads after every trigger pull.',
    1, 18, 910, 400, 60, 108, .039),
  fin: gun(PISTOL, 'Blackfin', 400, 'Semi-auto', 'Light recoil and a fast draw. Good for follow-up shots.',
    12, 48, 1130, 158, 32, 76, .021),
  twin: gun(PISTOL, 'Twinlock', 850, 'Double barrel', 'Two quick shots. Take cover for the long reload.',
    2, 22, 1850, 214, 56, 112, .048),
  blunder: gun(PRIMARY, 'Blunderbuss', 1100, 'Scattergun', 'Nine pellets in a fixed pattern. Best within 8 m.',
    2, 20, 1540, 575, 17, 21, .078, false, 9),
  riptide: gun(PRIMARY, 'Riptide', 1750, 'Automatic SMG', 'A short climb, then sideways drift. Pull down at first, then steer against the sway.',
    30, 90, 1460, 75, 20, 46, .013, true),
  harrier: { ...gun(PRIMARY, 'Harrier', 1900, 'Semi-auto rifle', '2× scope. Pace your shots for precise follow-ups.',
    8, 40, 1640, 265, 54, 135, .037), zoom: 2 },
  corsair: gun(PRIMARY, 'Corsair', 2250, 'Automatic carbine', 'Heavy climb and sideways drift. Crouch or fire short bursts at range.',
    25, 75, 1790, 100, 33, 103, .023, true),
  long: { ...gun(PRIMARY, 'Long rifle', 3500, 'Sniper rifle', 'Wide hip-fire spread. Use the 4× scope for pinpoint shots. Slow to reload.',
    1, 16, 1710, 750, 106, 180, .087), zoom: 4 },
  knife: { ...tool(KNIFE, 'Boarding knife', 0, 'Melee', 'Slash within 2.2 m. Move faster with the knife drawn.'),
    damage: 56, head: 100, range: 2.2, auto: true },
  bomb: tool(BOMB, 'Powder bomb', 400, 'Explosive', 'Bounces off walls. Bursts after 1.5 s. Cover blocks the blast. Can hurt you.'),
  smoke: tool(SMOKE, 'Smoke flask', 300, 'Utility', 'Blocks vision for 10 seconds. Bullets still pass through the cloud.'),
}
export const GEAR: Record<'helmet' | 'vest', Product> = {
  vest: { name: 'Brigandine', price: 500, label: 'Body armor', detail: 'Adds up to 50 armor. Absorbs 38% of body damage until depleted.' },
  helmet: { name: 'Steel helm', price: 300, label: 'Head protection', detail: 'Absorbs up to 40 damage from a single headshot, then breaks.' },
}
export const CATALOG: Record<Item, Product> = { ...WEAPONS, ...GEAR }
export const SHOP: { name: string; items: Item[] }[] = [
  { name: 'Sidearms', items: ['flint', 'fin', 'twin'] },
  { name: 'Primary', items: ['blunder', 'riptide', 'harrier', 'corsair', 'long'] },
  { name: 'Equipment', items: ['vest', 'helmet', 'bomb', 'smoke'] },
]
export const isItem = (id: unknown): id is Item => typeof id === 'string' && Object.hasOwn(CATALOG, id)
export const isGun = (id: WeaponId): id is GunId => WEAPONS[id].slot <= PISTOL
export const canScope = (id: WeaponId) => WEAPONS[id].zoom > 1
export const clip = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
