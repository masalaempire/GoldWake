import type { Offer } from './skins.ts'

// A trade is private to two lobby sockets. All terms, deadlines and confirmations
// come back from the coordinator in the local player's perspective.
export type TradeOrder =
  | { t: 'invite'; username: string }
  | { t: 'accept' | 'cancel' | 'recover'; id: string }
  | { t: 'offer'; id: string; revision: number; offer: Offer }
  | { t: 'confirm'; id: string; revision: number }

export type TradeState = {
  t: 'state'; id: string; peer: string; revision: number; expires: number
  give: Offer; receive: Offer; confirmed: boolean; peerConfirmed: boolean
}
export type TradeUpdate =
  | { t: 'ready'; username: string }
  | { t: 'invite'; id: string; peer: string; incoming: boolean; expires: number }
  | TradeState
  | { t: 'settling' | 'done' | 'unknown'; id: string }
  | { t: 'cancelled'; id: string; message: string }
  | { t: 'error'; message: string }
