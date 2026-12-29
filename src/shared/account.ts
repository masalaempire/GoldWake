// Only the username is public in a game. Keep balances, stats and owner
// status out of rosters, invites and game messages.
export const counters = ['coins', 'kills', 'deaths', 'assists', 'headshots'] as const
export type Totals = Record<typeof counters[number], number>
export type Profile = Totals & { username: string; admin?: true }
export type AccountEdit = { previous: Totals; updated: Totals; at: number }
export type AdminTarget = { profile: Profile; version: string; history: AccountEdit[] }
export type AdminAccess = { proof: string; validFor: number; target: AdminTarget }
export const MAX_TOTAL = 2_147_483_647
export type AccountState = { profile: Profile | null; beijing: boolean }
export const COINS_PER_KILL = 1
export type ParkourRecord = { username: string; bestMs: number; rank: number }
export type ParkourLeaderboard = { leaders: ParkourRecord[]; personal?: ParkourRecord }
// Compare the host clock in milliseconds, before formatting it for display.
export const PODIUM_BONUSES = [10000, 7000, 3000] as const
export const PARKOUR_TIERS = [
  { underMs: 30_000, coins: 50 },
  { underMs: 40_000, coins: 20 },
  { underMs: 60_000, coins: 10 },
  { underMs: Infinity, coins: 5 },
] as const
export function parkourCoins(elapsedMs: number) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 0
  return PARKOUR_TIERS.find(tier => elapsedMs < tier.underMs)!.coins
}
export const MIN_PASSWORD = 12
export const MAX_PASSWORD = 128
export const USERNAME_HINT = 'Use 3–18 letters, numbers, underscores or hyphens.'
export const NAME_RESERVED = 'That name is registered. Sign in or choose another name.'
export const NAME_UNAVAILABLE = 'Could not verify your name. Please try again.'
