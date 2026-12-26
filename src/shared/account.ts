// Only the username is public in a game. Keep balances, stats and owner
// status out of rosters, invites and game messages.
export const counters = ['coins', 'kills', 'deaths', 'assists', 'headshots'] as const
export type Totals = Record<typeof counters[number], number>
export type Profile = Totals & { username: string; admin?: true; review?: true }
export type AccountEdit = { previous: Totals; updated: Totals; at: number }
export type AdminTarget = { profile: Profile; version: string; history: AccountEdit[] }
export type AdminAccess = { proof: string; validFor: number; target: AdminTarget }
export const MAX_TOTAL = 2_147_483_647
export type AccountState = { profile: Profile | null; beijing: boolean }
export const COINS_PER_KILL = 1
/** Change this date whenever the terms or privacy notice change in a way people must accept. */
export const TERMS_VERSION = '2026-12-26'
export const MIN_PASSWORD = 12
export const MAX_PASSWORD = 128
export const USERNAME_HINT = 'Use 3–18 letters, numbers, underscores or hyphens.'
export const NAME_RESERVED = 'That name is registered. Sign in or choose another name.'
export const NAME_UNAVAILABLE = 'Could not verify your name. Please try again.'
