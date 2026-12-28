import { COLLECTIONS, skinById, type Collection, type Locker, type Offer } from './skins.ts'

// Use the stored receipt keys on both sides of a trade. Only a known,
// unopened stack has a crate ID. It can never resolve to a weapon finish.
export const crateId = (collection: Collection) => 'crate:' + collection
const cratesById = new Map(COLLECTIONS.map(c => [crateId(c), c]))
export const crateById = (id: string) => cratesById.get(id)
export function tradeQuantity(locker: Locker, id: string) {
  const collection = crateById(id)
  return collection ? locker.crates[collection] : skinById(id) ? locker.owned[id] ?? 0 : 0
}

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
  canTradeCrates?: boolean
  give: Offer; receive: Offer; confirmed: boolean; peerConfirmed: boolean
}
export type TradeUpdate =
  | { t: 'ready'; username: string }
  | { t: 'invite'; id: string; peer: string; incoming: boolean; expires: number }
  | TradeState
  | { t: 'settling' | 'done' | 'unknown'; id: string }
  | { t: 'cancelled'; id: string; message: string }
  | { t: 'error'; message: string }
