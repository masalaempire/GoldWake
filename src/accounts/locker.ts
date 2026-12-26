import type { D1Database } from '@cloudflare/workers-types'
import { COLLECTIONS, CRATE_PRICE, RARITY, SKINS, TIERS, readLoadout, skinById,
  type Collection, type FinishWeapon, type Locker, type Offer, type Receipt, type SkinAction } from '../arena/skins.ts'
import { MAX_TOTAL } from '../shared/account.ts'
import { AccountError, playerIdentity } from './auth.ts'
import type { Identity } from '../arena/progress.ts'

const signedOut = () => new AccountError(401, 'Account changed. Sign in again.')
const invalid = () => new AccountError(400, 'Invalid item, quantity or price.')
const changed = () => new AccountError(409, 'This request has already been used with different terms.')
const empty = (): Offer => ({ coins: 0, items: {} })
// Sealed stacks share the receipt trigger with finishes, but cannot resolve
// through skinById, so they can never be equipped, traded or sold as skins.
const crateId = (collection: Collection) => 'crate:' + collection
const whole = (n: unknown, min: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= MAX_TOTAL

// Rejection sampling keeps both the tier and the choice within it uniform.
function draw(bound: number) {
  const word = new Uint32Array(1), limit = 0x100000000 - 0x100000000 % bound
  do { crypto.getRandomValues(word) } while (word[0] >= limit)
  return word[0] % bound
}
export function crateTier(ticket: number) {
  for (const tier of TIERS) {
    ticket -= RARITY[tier].chance * 10
    if (ticket < 0) return tier
  }
  throw new Error('Incomplete crate table')
}
export function rollCrate(collection: Collection, random = draw) {
  const tier = crateTier(random(1000))
  const pool = SKINS.filter(s => s.collection === collection && s.tier === tier)
  return pool[random(pool.length)]
}

export function readOffer(input: unknown): Offer {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid()
  const { coins, items } = input as Partial<Offer>
  if (!whole(coins, 0) || !items || typeof items !== 'object' || Array.isArray(items)) throw invalid()
  const valid: Record<string, number> = {}
  for (const id of Object.keys(items).sort()) {
    if (!skinById(id) || !whole(items[id], 1)) throw invalid()
    valid[id] = items[id]
  }
  return { coins, items: valid }
}

type LegacyOpen = { kind: 'open'; collection: Collection; quantity?: undefined }
function action(body: Record<string, unknown>): SkinAction | LegacyOpen {
  const { kind, collection, weapon, skin, quantity } = body
  const set = COLLECTIONS.find(c => c === collection)
  if (set) {
    if ((kind === 'buyCrate' || kind === 'open') && (quantity === 1 || quantity === 10))
      return { kind, collection: set, quantity }
    if (kind === 'sellCrate' && whole(quantity, 1) && quantity * CRATE_PRICE <= MAX_TOTAL)
      return { kind, collection: set, quantity }
    if (kind === 'open' && quantity === undefined) return { kind, collection: set }
  }
  const finish = skinById(skin)
  if (kind === 'buy' && finish && RARITY[finish.tier].price !== null)
    return { kind, skin: finish.id }
  if (kind === 'sell' && finish && whole(quantity, 1) && RARITY[finish.tier].resale * quantity <= MAX_TOTAL)
    return { kind, skin: finish.id, quantity }
  if (kind === 'equip' && SKINS.some(s => s.weapon === weapon) && (skin === null || finish?.weapon === weapon))
    return { kind, weapon: weapon as FinishWeapon, skin: finish?.id ?? null }
  throw invalid()
}

function prepareReceipt(id: string, op: SkinAction): Receipt {
  const give = empty(), receive = empty()
  const result: Receipt = { id, kind: op.kind, at: Date.now(), give, receive }
  switch (op.kind) {
    case 'buyCrate':
      give.coins = CRATE_PRICE * op.quantity
      receive.items[crateId(op.collection)] = op.quantity
      break
    case 'sellCrate':
      give.items[crateId(op.collection)] = op.quantity
      receive.coins = CRATE_PRICE * op.quantity
      break
    case 'open':
      give.items[crateId(op.collection)] = op.quantity
      result.drops = Array.from({ length: op.quantity }, () => rollCrate(op.collection).id)
      for (const drop of result.drops) receive.items[drop] = (receive.items[drop] ?? 0) + 1
      break
    case 'buy':
      give.coins = RARITY[skinById(op.skin)!.tier].price!
      receive.items[op.skin] = 1
      break
    case 'sell':
      give.items[op.skin] = op.quantity
      receive.coins = RARITY[skinById(op.skin)!.tier].resale * op.quantity
      break
    case 'equip':
      result.weapon = op.weapon
      result.skin = op.skin
  }
  return result
}

export async function readLocker(db: D1Database, session: string): Promise<Locker> {
  const row = await db.prepare(`SELECT a.username, a.coins,
    (SELECT json_group_object(skin,quantity) FROM skin_inventory WHERE account_id=a.id) owned,
    (SELECT json_group_object(weapon,skin) FROM skin_equipment WHERE account_id=a.id) equipped,
    (SELECT result FROM skin_receipts WHERE account_id=a.id ORDER BY seq DESC LIMIT 1) last
    FROM sessions s JOIN accounts a ON s.account_id=a.id WHERE s.digest=? AND s.expires_at>?`)
    .bind(session, Date.now()).first<{ username: string; coins: number; owned: string; equipped: string; last: string | null }>()
  if (!row) throw signedOut()
  const owned: Locker['owned'] = JSON.parse(row.owned)
  const crates = {} as Locker['crates']
  for (const collection of COLLECTIONS) {
    const id = crateId(collection)
    crates[collection] = owned[id] ?? 0
    delete owned[id]
  }
  return { username: row.username, coins: row.coins, owned, crates, equipped: JSON.parse(row.equipped),
    ...(row.last && { last: JSON.parse(row.last) }) }
}

// Only an FPS seat needs the cosmetic selection. Resolve it once at join
// and never send balances, receipts or unselected inventory to an arena.
export async function arenaIdentity(db: D1Database, raw: unknown, session?: string): Promise<Identity> {
  const identity = await playerIdentity(db, raw, session)
  if ('error' in identity || !identity.session) return identity
  const { results } = await db.prepare(`SELECT e.weapon, e.skin FROM skin_equipment e
    JOIN sessions s ON s.account_id=e.account_id WHERE s.digest=? AND s.expires_at>?`)
    .bind(identity.session, Date.now()).all<{ weapon: string; skin: string }>()
  const equipped = readLoadout(Object.fromEntries(results.map(r => [r.weapon, r.skin])))
  return equipped ? { ...identity, equipped } : identity
}

type Stored = { request: string; result: string; username: string }
function receipt(db: D1Database, session: string, id: string) {
  return db.prepare(`SELECT r.request, r.result, a.username FROM sessions s JOIN accounts a ON a.id=s.account_id
    JOIN skin_receipts r ON r.account_id=a.id WHERE s.digest=? AND s.expires_at>? AND r.operation=?`)
    .bind(session, Date.now(), id).first<Stored>()
}

// A missing session MUST abort the batch. An INSERT ... SELECT affecting
// zero rows would let the other trader's half commit on its own.
function insert(db: D1Database, session: string, username: string, request: string, result: Receipt, settlement: string | null = null) {
  return db.prepare(`INSERT INTO skin_receipts(account_id,operation,request,result,settlement)
    VALUES ((SELECT a.id FROM accounts a JOIN sessions s ON s.account_id=a.id
      WHERE s.digest=? AND s.expires_at>? AND a.username=?), ?, ?, ?, ?)`)
    .bind(session, Date.now(), username, result.id, request, JSON.stringify(result), settlement)
}
function failure(error: unknown, kind?: SkinAction['kind']): never {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('NOT NULL constraint failed: skin_receipts.account_id')) throw signedOut()
  if (message.includes('insufficient coins')) throw new AccountError(409, 'Not enough account coins.')
  if (message.includes('missing skin')) throw new AccountError(409, kind === 'open' || kind === 'sellCrate'
    ? 'Not enough unopened crates in this collection.' : 'A skin is no longer available in that quantity.')
  if (message.includes('wallet full')) throw new AccountError(409, 'This would exceed the account coin limit.')
  throw error
}

export async function changeLocker(db: D1Database, session: string, body: Record<string, unknown>) {
  const { id, username } = body
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{12,80}$/.test(id) || typeof username !== 'string') throw invalid()
  const op = action(body), key = JSON.stringify(op)
  function prior(row: Stored): Receipt {
    if (row.username !== username) throw signedOut()
    if (row.request !== key) throw changed()
    return JSON.parse(row.result)
  }
  const old = await receipt(db, session, id)
  if (old) return prior(old)
  // A stale tab may recover its original paid opening, but cannot start one
  // under the old terms or accidentally consume a newly purchased crate.
  if (op.kind === 'open' && op.quantity === undefined)
    throw new AccountError(409, 'Refresh the game to use your crate inventory.')
  const result = prepareReceipt(id, op)
  try {
    await insert(db, session, username, key, result).run()
    return result
  } catch (error) {
    // A competing retry or a lost acknowledgement can both end here.
    const saved = await receipt(db, session, id)
    if (saved) return prior(saved)
    failure(error, op.kind)
  }
}

export type Trader = { username: string; session: string; offer: Offer }
export async function tradeSettled(db: D1Database, id: string, session: string) {
  return !!await receipt(db, session, 'trade:' + id)
}
export async function settleTrade(db: D1Database, id: string, a: Trader, b: Trader, revision: number): Promise<void> {
  if (a.username === b.username || a.session === b.session || !id || !whole(revision, 0)) throw invalid()
  const left = readOffer(a.offer), right = readOffer(b.offer)
  const l = Object.keys(left.items).length, r = Object.keys(right.items).length
  if ((!l && !left.coins) || (!r && !right.coins) || (!l && !r)) throw invalid()
  const key = JSON.stringify([revision, a.username, left, b.username, right])
  const operation = 'trade:' + id, at = Date.now()
  function leg(owner: Trader, peer: Trader, give: Offer, receive: Offer) {
    return insert(db, owner.session, owner.username, key, {
      id: operation, kind: 'trade', at, peer: peer.username, give, receive,
    }, owner === a ? id : null)
  }
  try {
    await db.batch([leg(a, b, left, right), leg(b, a, right, left)])
  } catch (error) {
    const [x, y] = await Promise.all([receipt(db, a.session, operation), receipt(db, b.session, operation)])
    if (x && y && x.request === key && y.request === key) return
    if (x || y) throw changed()
    failure(error)
  }
}
