import { createHmac, timingSafeEqual } from 'node:crypto'
import type { D1Database } from '@cloudflare/workers-types'
import type { ArenaKill } from '../arena/progress.ts'
import { COINS_PER_KILL } from '../shared/account.ts'

const digest = /^[a-f0-9]{64}$/
const mac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex')
const signed = (value: string, expected: string) =>
  digest.test(value) && timingSafeEqual(Buffer.from(value), Buffer.from(expected))

export function bridgeReady(secret?: string): secret is string {
  return !!secret && secret.length >= 32
}

// Only a short-lived play ticket crosses from the site to the Beijing host.
// The payload cannot be used as a login cookie. No credentials in invite URLs.
export function playTicket(secret: string, session: string, now = Date.now()) {
  const payload = now + '.' + session
  return payload + '.' + mac(secret, 'play:' + payload)
}
export function verifyTicket(secret: string, token: string, now = Date.now()) {
  const [time, session, signature, ...rest] = token.split('.')
  if (rest.length || !/^\d{13}$/.test(time) || !digest.test(session) ||
      +time > now + 10000 || now - +time > 60000) return
  if (signed(signature, mac(secret, 'play:' + time + '.' + session))) return session
}

// Keep join lookups separate from both browser tickets and score reports.
export function signIdentity(secret: string, body: string) {
  return mac(secret, 'identity:' + body)
}
export function readIdentity(secret: string, body: string, signature: string, now = Date.now()) {
  if (!signed(signature, signIdentity(secret, body))) return
  let data
  try { data = JSON.parse(body) } catch { return }
  if (!data || !Number.isSafeInteger(data.time) || Math.abs(now - data.time) > 60000 ||
      typeof data.name !== 'string' || data.name.length > 36 ||
      (data.session !== undefined && (typeof data.session !== 'string' || !digest.test(data.session)))) return
  return { name: data.name as string, session: data.session as string | undefined }
}

export function signReport(secret: string, body: string) {
  return mac(secret, 'kill:' + body)
}
export function readReport(secret: string, body: string, signature: string, now = Date.now()): ArenaKill | undefined {
  if (!signed(signature, signReport(secret, body))) return
  let data
  try { data = JSON.parse(body) } catch { return }
  if (!data || !Number.isSafeInteger(data.time) || Math.abs(now - data.time) > 120000) return
  const { id, mode, killer, victim, helper, headshot } = data
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) ||
      (mode !== 'elimination' && mode !== 'defusal') || typeof headshot !== 'boolean') return
  for (const key of [killer, victim, helper])
    if (key !== undefined && (typeof key !== 'string' || !digest.test(key))) return
  return { id, mode, killer, victim, helper, headshot }
}

// Resolve active sessions at the point of credit. Multiple tabs or devices
// on the same account cannot farm each other or take both kill and assist.
// A repeated ID returns the committed reward without re-running the trigger.
export async function recordKill(db: D1Database, kill: ArenaKill, now = Date.now()) {
  const insert = db.prepare(`
    WITH players AS (
      SELECT (SELECT account_id FROM sessions WHERE digest = ?1 AND expires_at > ?4) AS k,
             (SELECT account_id FROM sessions WHERE digest = ?2 AND expires_at > ?4) AS v,
             (SELECT account_id FROM sessions WHERE digest = ?3 AND expires_at > ?4) AS a
    )
    INSERT INTO arena_kills (id, mode, killer, victim, helper, headshot, coins, created_at)
    SELECT ?5, ?6, k, v, CASE WHEN a IS NOT k AND a IS NOT v THEN a END,
           ?7, CASE WHEN k IS NULL THEN 0 ELSE ?8 END, ?4
    FROM players
    WHERE (k IS NOT NULL OR v IS NOT NULL OR a IS NOT NULL) AND (k IS NULL OR k IS NOT v)
    ON CONFLICT(id) DO NOTHING
  `).bind(kill.killer ?? null, kill.victim ?? null, kill.helper ?? null, now, kill.id, kill.mode, +kill.headshot, COINS_PER_KILL)
  const [, receipt] = await db.batch<{ coins: number }>([
    insert, db.prepare('SELECT coins FROM arena_kills WHERE id = ?').bind(kill.id),
  ])
  return receipt.results[0]?.coins ?? 0
}
