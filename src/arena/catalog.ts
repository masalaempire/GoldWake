// Arena values are independent of the persistent race item IDs. All times in ms.
export const TICK = 1000 / 64
export const WIN_SCORE = 5
export const DEFUSE_HALF = 12, DEFUSE_WIN = 13
export const DEFUSE_ROUND_TIME = 115000, FUSE_TIME = 40000
export const PLANT_TIME = 3200, DEFUSE_TIME = 10000
export type ArenaMode = 'elimination' | 'defusal' | 'parkour'
export const COURSES = ['highwater', 'redwash', 'mossfall'] as const
export type Course = typeof COURSES[number]
export const isCourse = (value: unknown): value is Course => COURSES.some(course => course === value)
export type MapId = 'breakwater' | 'foundry' | Course
export type ArenaRegion = 'auto' | 'NEA' | 'BJ'
// Keep the server identity in the room code. Even a copied URL without
// any preferences has to return to the same host, queue and mode.
export const beijingRoom = (code: string) => code.startsWith('BJ-')
export const northeastRoom = (code: string) => code.startsWith('N')
const unprefixed = (code: string) => code.replace(/^(BJ|NEA)-/, '')
const courseTags: Record<Course, string> = { highwater: 'K', redwash: 'R', mossfall: 'M' }
const marker = (mode: ArenaMode, course: Course = 'highwater') =>
  mode === 'parkour' ? courseTags[course] : mode === 'defusal' ? 'D' : ''
const quickCode = /^(?:(?:BJ|NEA)-)?OPEN(?:-([DKRM]))?$/
const onlineCode = /^(?:[PNSAQ]|BJ-[AQ]|NEA-Q)[A-Z2-7]{9}([DKRM])?$/
export const quickRoom = (code: string) => quickCode.test(code)
export const CT = 0, TERRORIST = 1
export const defaultMap = (mode: ArenaMode): MapId =>
  mode === 'parkour' ? 'highwater' : mode === 'defusal' ? 'foundry' : 'breakwater'
const mapNames: Record<MapId, string> = {
  highwater: 'Highwater', redwash: 'Redwash', mossfall: 'Mossfall', foundry: 'Foundry', breakwater: 'Breakwater',
}
export const mapName = (mode: ArenaMode, map = defaultMap(mode)) => mapNames[map]
export const teamName = (mode: ArenaMode, side: number) =>
  mode === 'parkour' ? 'Runners' : mode === 'defusal' ? (side === CT ? 'Counter-Terrorists' : 'Terrorists') : TEAM[side as Side].name
// Check the full format. An ordinary elimination code may end with any marker.
const roomTag = (code: string) => localRoom(code) ? code[0] : (quickCode.exec(code) ?? onlineCode.exec(code))?.[1]
export function arenaMode(code: string): ArenaMode {
  const tag = roomTag(code)
  return tag === 'D' ? 'defusal' : !tag || tag === 'L' ? 'elimination' : 'parkour'
}
export function courseForRoom(code: string): Course {
  const tag = roomTag(code)
  return COURSES.find(course => courseTags[course] === tag) ?? 'highwater'
}
export const withMode = (code: string, mode: ArenaMode, course?: Course) =>
  mode === 'elimination' ? code : code + (quickRoom(code) ? '-' : '') + marker(mode, course)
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
// Local invites put the mode first. Only the original L prefix is implicit.
export const localRoom = (code: string) => /^[LDKRM][A-Z2-7]{8}$/.test(code)
export const localCode = (room: string) => (room.startsWith('L') ? '' : room[0] + '-') + room.slice(1, 5) + '-' + room.slice(5)
export function readLocalCode(value: string) {
  let s = value.normalize('NFKC').trim()
  // Pasted links are data only. Do not navigate to a supplied origin.
  if (/^https?:\/\//i.test(s)) {
    try { s = new URL(s).searchParams.get('room') ?? '' } catch { return '' }
  }
  // Regional queues such as NEA-OPEN-M would look like short codes without dashes.
  if (quickRoom(s.toUpperCase())) return ''
  const code = s.toUpperCase().replace(/[\p{Dash_Punctuation}\s\u200b]/gu, '')
  return localRoom(code) ? code : 'L' + code
}
export function newLocalRoom(mode: ArenaMode = 'elimination', course?: Course) {
  // Avoid I, O and L when players read the code aloud.
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ234567'
  let result = marker(mode, course) || 'L'
  while (result.length < 9) {
    for (const b of crypto.getRandomValues(new Uint8Array(12))) {
      if (b < 256 - 256 % alphabet.length) result += alphabet[b % alphabet.length]
      if (result.length === 9) break
    }
  }
  return result
}
export const publicRoom = (code: string) => quickRoom(code) || unprefixed(code).startsWith('Q')
// Existing Cloudflare directories must keep their identities across releases.
export const queueKey = (size: Size, mode: ArenaMode, nea: boolean, course?: Course) =>
  'queue:' + size + (mode === 'elimination' ? '' : ':' + marker(mode, course)) + (nea ? ':NEA' : '')
export function roomKey(code: string, size: number) {
  if (!isSize(size)) return ''
  const valid = localRoom(code) ? size === 5 : quickRoom(code) || onlineCode.test(code)
  return valid ? size + ':' + code : ''
}

export const PRIMARY = 1, PISTOL = 2, KNIFE = 3, BOMB = 4, SMOKE = 5
export type Slot = 1 | 2 | 3 | 4 | 5
// Use the same firearm list for the shop, fixed-loadout lobbies and models.
export const GUN_GROUPS = [
  { name: 'Sidearms', items: ['flint', 'fin', 'mako', 'twin'] },
  { name: 'Close range', items: ['blunder', 'wisp', 'riptide', 'gale'] },
  { name: 'Rifles & LMG', items: ['trident', 'corsair', 'ada', 'bastion'] },
  { name: 'Precision', items: ['mariner', 'harrier', 'kite', 'long'] },
] as const
export type GunId = typeof GUN_GROUPS[number]['items'][number]
export type WeaponId = GunId | 'knife' | 'bomb' | 'smoke'
export type Item = WeaponId | 'vest' | 'helmet'
type Product = { name: string; price: number; detail: string; label: string }
export type Weapon = Product & {
  slot: Slot; mag: number; reserve: number; reload: number; cycle: number; auto: boolean
  damage: number; head: number; range: number; pellets: number; zoom: number; kick: number
  spread: number // Radius of the standing hip-fire cone at one metre.
  burst?: { rounds: number; cooldown: number }
}
type Options = Partial<Pick<Weapon, 'auto' | 'pellets' | 'zoom' | 'range' | 'burst'>>
const gun = (slot: 1 | 2, name: string, price: number, label: string, detail: string,
  mag: number, reserve: number, reload: number, cycle: number, damage: number, head: number,
  kick: number, spread: number, options: Options = {}): Weapon =>
  ({ slot, name, price, label, detail, mag, reserve, reload, cycle, damage, head, kick, spread,
     zoom: 1, auto: false, pellets: 1, range: 85, ...options })
const tool = (slot: Slot, name: string, price: number, label: string, detail: string): Weapon =>
  ({ slot, name, price, label, detail, mag: 1, reserve: 0, reload: 0, cycle: 440, auto: false,
     damage: 0, head: 0, range: 0, pellets: 1, zoom: 1, kick: 0, spread: 0 })
export const WEAPONS: Record<WeaponId, Weapon> = {
  flint: gun(PISTOL, 'Flintlock', 0, 'Single shot', 'One precise shot. Reloads after every trigger pull.',
    1, 18, 910, 400, 60, 108, .039, .0035),
  fin: gun(PISTOL, 'Blackfin', 400, 'Semi-auto', 'Light recoil and a fast draw. Good for follow-up shots.',
    12, 48, 1130, 158, 32, 76, .021, .009),
  mako: gun(PISTOL, 'Mako', 700, 'Heavy revolver', 'Six hard-hitting rounds. Let the sights settle between shots.',
    6, 30, 1810, 330, 51, 115, .061, .0065),
  twin: gun(PISTOL, 'Twinlock', 850, 'Double barrel', 'Two quick shots. Take cover for the long reload.',
    2, 22, 1850, 214, 56, 112, .048, .0045),
  blunder: gun(PRIMARY, 'Blunderbuss', 1100, 'Scattergun', 'Nine pellets per shot. Crouch to tighten the pattern.',
    5, 20, 1540, 575, 17, 21, .078, .102, { pellets: 9, range: 20 }),
  wisp: gun(PRIMARY, 'Wisp', 1450, 'Suppressed SMG', 'Quiet, rapid fire with a short reach. Best in tight passages.',
    24, 96, 1320, 65, 17, 39, .009, .015, { auto: true, range: 48 }),
  riptide: gun(PRIMARY, 'Riptide', 1750, 'Automatic SMG', 'A short climb, then sideways drift. Pull down at first, then steer against the sway.',
    30, 90, 1460, 75, 20, 46, .013, .011, { auto: true }),
  gale: gun(PRIMARY, 'Gale', 2150, 'Auto shotgun', 'Hold fire to clear a doorway. Eight shells and a long reload.',
    8, 32, 2300, 330, 11, 16, .046, .087, { auto: true, pellets: 9, range: 17 }),
  trident: gun(PRIMARY, 'Trident', 2050, 'Burst rifle', 'One pull fires three rounds. Release and tap again for another burst.',
    24, 72, 1750, 68, 29, 64, .009, .0075, { burst: { rounds: 3, cooldown: 320 } }),
  corsair: gun(PRIMARY, 'Corsair', 2250, 'Automatic carbine', 'Heavy climb and sideways drift. Crouch or fire short bursts at range.',
    25, 75, 1790, 100, 34, 103, .023, .008, { auto: true }),
  ada: gun(PRIMARY, 'Ada', 2450, 'Heavy assault rifle', 'Almost no recoil for two shots. Shot three kicks hard. Pause for 1 second to reset.',
    30, 90, 2150, 90, 30, 60, .072, .006, { auto: true, zoom: 2 }),
  bastion: gun(PRIMARY, 'Bastion', 3200, 'Light machine gun', 'A 64-round drum for sustained fire. Crouch to keep your shots together.',
    64, 128, 3600, 107, 27, 76, .018, .017, { auto: true }),
  mariner: gun(PRIMARY, 'Mariner', 1500, 'Lever-action rifle', 'Accurate iron sights. A heavy hit followed by a slow lever cycle.',
    6, 36, 1550, 510, 70, 132, .058, .0045),
  harrier: gun(PRIMARY, 'Harrier', 1900, 'Semi-auto rifle', '2× scope. Pace your shots for precise follow-ups.',
    8, 40, 1640, 265, 54, 135, .037, .012, { zoom: 2 }),
  kite: gun(PRIMARY, 'Kite', 2850, 'Scout rifle', 'A 3× scope and five rounds. Work the bolt between shots.',
    5, 20, 2210, 950, 83, 165, .071, .038, { zoom: 3 }),
  long: gun(PRIMARY, 'Long rifle', 3500, 'Sniper rifle', 'Wide hip-fire spread. Plant your feet and use the 4× scope for pinpoint shots. Slow to reload.',
    1, 16, 1710, 750, 106, 180, .087, .056, { zoom: 4 }),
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
export const SHOP: readonly { name: string; items: readonly Item[] }[] = [
  ...GUN_GROUPS,
  { name: 'Equipment', items: ['vest', 'helmet', 'bomb', 'smoke'] },
]
export const isItem = (id: unknown): id is Item => typeof id === 'string' && Object.hasOwn(CATALOG, id)
export const isGun = (id: WeaponId): id is GunId => WEAPONS[id].slot <= PISTOL
export const canScope = (id: WeaponId) => WEAPONS[id].zoom > 1
export const clip = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
