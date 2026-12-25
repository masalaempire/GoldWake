// Public account data is private to the signed-in player. Player names on
// scoreboards are independent aliases, never credentials or account keys.
export const counters = ['coins', 'kills', 'deaths', 'assists', 'headshots'] as const
export type Totals = Record<typeof counters[number], number>
export type Profile = Totals & { username: string; admin?: true }
export type AccountEdit = { previous: Totals; updated: Totals; at: number }
export type AdminTarget = { profile: Profile; version: string; history: AccountEdit[] }
export type AdminAccess = { proof: string; validFor: number; target: AdminTarget }
export const MAX_TOTAL = 2_147_483_647
export type AccountState = { profile: Profile | null; beijing: boolean }
export const COINS_PER_KILL = 1
export const MIN_PASSWORD = 12
export const MAX_PASSWORD = 128
export const USERNAME_HINT = 'Use 3–18 letters, numbers, underscores or hyphens.'
