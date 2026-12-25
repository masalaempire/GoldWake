// Public account data is private to the signed-in player. Player names on
// scoreboards are independent aliases, never credentials or account keys.
export type Profile = {
  username: string
  kills: number
  deaths: number
  assists: number
  headshots: number
  coins: number
}
export type AccountState = { profile: Profile | null; beijing: boolean }
export const COINS_PER_KILL = 1
export const MIN_PASSWORD = 12
export const MAX_PASSWORD = 128
export const USERNAME_HINT = 'Use 3–18 letters, numbers, underscores or hyphens.'
