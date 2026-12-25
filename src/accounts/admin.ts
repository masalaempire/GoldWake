import { randomBytes } from 'node:crypto'
import type { D1Database } from '@cloudflare/workers-types'
import { counters, MAX_TOTAL, type AdminAccess, type AdminTarget, type Totals } from '../shared/account.ts'
import { AccountError, checkOwnerPassword, digest, readName, type Derive } from './auth.ts'

const UNLOCK_MS = 5 * 60 * 1000
const denied = () => new AccountError(403, 'Admin access locked. Unlock the panel again.')
const stale = () => new AccountError(409, 'This account changed. Reload the player and review the new totals.')

// Both proofs must belong to the same session and to the current, sole owner.
// Reuse this check inside the write, even if the earlier lookup succeeded.
const allowed = `SELECT s.account_id AS actor FROM sessions s
  JOIN account_owner o ON o.account_id = s.account_id
  JOIN admin_grants g ON g.owner_id = o.account_id AND g.session_digest = s.digest
  WHERE s.digest = ?1 AND g.proof_digest = ?2 AND s.expires_at > ?3 AND g.expires_at > ?3`
type Access = { session: string; proof: string }

function totals(input: unknown): Totals {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== counters.length)
    throw new AccountError(400, 'Expected coins, kills, deaths, assists and headshots.')
  const values = {} as Totals
  for (const field of counters) {
    const n = (input as Record<string, unknown>)[field]
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > MAX_TOTAL)
      throw new AccountError(400, 'Use non-negative whole numbers up to 2,147,483,647.')
    values[field] = n
  }
  if (values.headshots > values.kills) throw new AccountError(400, 'Headshots cannot exceed kills.')
  return values
}

type Row = Totals & { id: string; username: string; previous: string | null; updated: string; created_at: number }
async function find(db: D1Database, access: Access, key: string | null) {
  // A null key means the owner. Neither IDs nor security fields cross the wire.
  const { results } = await db.prepare(`
    SELECT a.id, a.username, a.coins, a.kills, a.deaths, a.assists, a.headshots,
           e.previous, e.updated, e.created_at
    FROM (${allowed}) auth JOIN accounts a
      ON a.id = CASE WHEN ?4 IS NULL THEN auth.actor
                     ELSE (SELECT id FROM accounts WHERE username_key = ?4) END
    LEFT JOIN account_edits e ON e.target_id = a.id
    ORDER BY e.id DESC LIMIT 5
  `).bind(access.session, access.proof, Date.now(), key).all<Row>()
  if (!results.length) {
    if (!await db.prepare(allowed).bind(access.session, access.proof, Date.now()).first()) throw denied()
    throw new AccountError(404, 'No account found with that username.')
  }
  const { id, username, coins, kills, deaths, assists, headshots } = results[0]
  const values = { coins, kills, deaths, assists, headshots }
  const previous = JSON.stringify(values)
  const target: AdminTarget = {
    profile: { username, ...values }, version: digest(id + ':' + previous),
    history: results.filter(row => row.previous !== null).map(row => ({
      previous: JSON.parse(row.previous!), updated: JSON.parse(row.updated), at: row.created_at,
    })),
  }
  return { id, previous, target }
}

async function unlock(db: D1Database, derive: Derive, session: string, ip: string, password: unknown): Promise<AdminAccess> {
  const id = await checkOwnerPassword(db, derive, session, ip, password)
  const proof = randomBytes(32).toString('hex'), hashed = digest(proof), now = Date.now()
  const row = await db.prepare(`INSERT INTO admin_grants (session_digest, owner_id, proof_digest, expires_at)
    SELECT s.digest, o.account_id, ?, ? FROM sessions s JOIN account_owner o ON o.account_id = s.account_id
    WHERE s.digest = ? AND o.account_id = ? AND s.expires_at > ?
    ON CONFLICT(session_digest) DO UPDATE SET proof_digest = excluded.proof_digest, expires_at = excluded.expires_at
    RETURNING expires_at`).bind(hashed, now + UNLOCK_MS, session, id, now).first()
  if (!row) throw denied()
  const { target } = await find(db, { session, proof: hashed }, null)
  return { proof, validFor: UNLOCK_MS, target }
}

export async function manageAccount(db: D1Database, derive: Derive, session: string | undefined,
    ip: string, action: string, body: Record<string, unknown>) {
  if (!session) throw denied()
  if (action === 'unlock') return unlock(db, derive, session, ip, body.password)
  if (typeof body.proof !== 'string' || !/^[0-9a-f]{64}$/.test(body.proof)) throw denied()
  const access = { session, proof: digest(body.proof) }
  if (action === 'lock') {
    const revoked = await db.prepare(`DELETE FROM admin_grants WHERE session_digest = ?1
      AND proof_digest = ?2 AND EXISTS (${allowed}) RETURNING 1`)
      .bind(session, access.proof, Date.now()).first()
    if (!revoked) throw denied()
    return { locked: true }
  }
  if (action !== 'lookup' && action !== 'save') throw new AccountError(404, 'Unknown route.')
  const key = readName(body.username).toLowerCase()
  const { id, previous, target } = await find(db, access, key)
  if (action === 'lookup') return target
  if (body.version !== target.version) throw stale()
  const updated = JSON.stringify(totals(body.values))
  if (previous === updated) throw new AccountError(400, 'No changes to save.')

  // Compare all original counters in the same statement that records the
  // correction. A match or another tab can otherwise race the review screen.
  const unchanged = counters.map(field => `a.${field} = json_extract(?5, '$.${field}')`).join(' AND ')
  const edit = await db.prepare(`INSERT INTO account_edits (actor_id, target_id, previous, updated, created_at)
    SELECT auth.actor, a.id, ?5, ?6, ?3 FROM (${allowed}) auth JOIN accounts a ON a.id = ?4
    WHERE ${unchanged} RETURNING id`)
    .bind(session, access.proof, Date.now(), id, previous, updated).first()
  if (!edit) throw stale()
  return (await find(db, access, key)).target
}
