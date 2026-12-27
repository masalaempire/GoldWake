import { GUN_GROUPS, DEFUSE_HALF, DEFUSE_ROUND_TIME, DEFUSE_WIN, ROUND_TIME, WIN_SCORE, defaultMap, type ArenaMode, type MapId } from './catalog.ts'

export const loadouts = ['shop', 'knife', ...GUN_GROUPS.flatMap(group => group.items)] as const
export const timers = [15, 30, 45, 60, 75, 90, 115, 150, 180] as const
export type Rules = {
  map: MapId
  rounds: number // Zero preserves the mode's standard win condition. Otherwise play exactly N rounds.
  speed: number
  seconds: number
  loadout: typeof loadouts[number]
  damage: 'normal' | 'lethal' | 'heads'
  infinite: boolean
}

export function defaults(mode: ArenaMode): Rules {
  return { map: defaultMap(mode), rounds: 0, speed: 1,
    seconds: (mode === 'defusal' ? DEFUSE_ROUND_TIME : ROUND_TIME) / 1000,
    loadout: mode === 'parkour' ? 'knife' : 'shop', damage: 'normal', infinite: false }
}

export function sameRules(a: Rules, b: Rules) {
  return a.map === b.map && a.rounds === b.rounds && a.speed === b.speed && a.seconds === b.seconds &&
    a.loadout === b.loadout && a.damage === b.damage && a.infinite === b.infinite
}

// Validate the whole update before moving anyone. Only send known fields back to peers.
export function readRules(value: unknown): Rules | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { map, rounds, speed, seconds, loadout, damage, infinite } = value as Rules
  if (map !== 'breakwater' && map !== 'foundry') return
  if (!Number.isInteger(rounds) || rounds < 0 || rounds > 30) return
  if (typeof speed !== 'number' || !Number.isInteger(speed * 4) || speed < .5 || speed > 2.5) return
  if (!timers.some(t => t === seconds) || !loadouts.includes(loadout)) return
  if (damage !== 'normal' && damage !== 'lethal' && damage !== 'heads') return
  if (typeof infinite !== 'boolean') return
  return { map, rounds, speed, seconds, loadout, damage, infinite }
}

export function halftime(rounds = 0) {
  return rounds ? Math.ceil(rounds / 2) : DEFUSE_HALF
}
export function formatRounds(mode: ArenaMode, rounds = 0) {
  return rounds ? rounds + (rounds === 1 ? ' round' : ' rounds') : 'First to ' + (mode === 'defusal' ? DEFUSE_WIN : WIN_SCORE)
}
