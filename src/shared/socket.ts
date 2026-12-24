import type { Input } from './world.ts'
import type { Action, ChatMessage, Effect, Join } from './protocol.ts'
import type { StreamPacket } from './wire.ts'

// The renderer and the Worker must agree on the lighthouse for each ship.
export const VERSION = 7
// The code, never an individual player's IP, determines room identity.
// Hints apply only to the first lookup. Old links use their original IDs.
export const routes = { P: 'apac', N: 'apac-ne', S: 'apac-se', A: 'apac-ne' } as const
export type Route = keyof typeof routes
// Only let an East or Southeast Asian connection place a room automatically.
// In particular an overseas VPN exit must never create a US room for a crew.
const nearby = new Set('TW JP HK MO KR SG PH VN TH ID MY BN KH LA MM TL'.split(' '))
export function roomLocation(code: string, country = '') {
  if (/^[PNSA][A-Z2-7]{9}$/.test(code)) {
    if (code[0] === 'A' && nearby.has(country)) return undefined
    return routes[code[0] as Route]
  }
  return routes.P
}

// These are the only rooms eligible to host the shared public race. Give
// each country's nearby candidate its own identity on the first lookup.
export function publicRooms(country = '') {
  const rooms = ['POPENWIND2', 'NOPENWIND2', 'SOPENWIND2']
  // Nearby players can keep the original public route if it still wins.
  // Overseas exits compare only rooms created with Asia-Pacific hints.
  if (nearby.has(country)) rooms.push('AOPENSEA' + country, 'OPEN')
  return rooms
}
export type Command =
  | { t: 'hello'; v: number; resume?: string; compact?: boolean }
  | { t: 'crew'; join: Join }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'in'; i: Input }
  | { t: 'do'; kind: Action; arg?: number; i?: Input }
  | { t: 'watch' }
  | { t: 'bye' }
export type Message =
  | { t: 'hello'; resume: string; resumed: boolean }
  | { t: 'world'; f: StreamPacket; fx?: Effect[] }
  | { t: 'no'; error: string }
export const actions = new Set<Action>([
  'use',
  'jump',
  'attack',
  'select',
  'ammo',
  'buy',
  'recall',
  'ready',
  'leaveStation',
])
