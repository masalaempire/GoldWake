import type { Offer } from './skins.ts'

// Invitations reach the recipient's lobby tabs. Only the sender and the
// accepting tab can see or change terms and confirmations.
export type TradeOrder =
  | { t: 'sync' }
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
