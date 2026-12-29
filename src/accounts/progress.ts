import { createHmac, timingSafeEqual } from 'node:crypto'
import type { D1Database } from '@cloudflare/workers-types'
import { isCourse, type Course } from '../arena/catalog.ts'
import type { ArenaKill, ParkourFinish } from '../arena/progress.ts'
import { COINS_PER_KILL, MAX_TOTAL, PODIUM_BONUSES, parkourCoins, type ParkourLeaderboard, type ParkourRecord } from '../shared/account.ts'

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
export function signFinish(secret: string, body: string) {
  return mac(secret, 'parkour:' + body)
}
function readEvent(body: string, signature: string, expected: string, now: number) {
  if (!signed(signature, expected)) return
  let data
  try { data = JSON.parse(body) } catch { return }
  if (!data || !Number.isSafeInteger(data.time) || Math.abs(now - data.time) > 120000) return
  if (typeof data.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(data.id)) return
  return data
}
export function readFinish(secret: string, body: string, signature: string, now = Date.now()): ParkourFinish | undefined {
  const data = readEvent(body, signature, signFinish(secret, body), now)
  if (!data || typeof data.session !== 'string' || !digest.test(data.session)) return
  if (!Number.isFinite(data.elapsedMs) || data.elapsedMs <= 0) return
  if (data.course !== undefined && !isCourse(data.course)) return
  return { id: data.id, session: data.session, elapsedMs: data.elapsedMs, course: data.course }
}
export function readReport(secret: string, body: string, signature: string, now = Date.now()): ArenaKill | undefined {
  const data = readEvent(body, signature, signReport(secret, body), now)
  if (!data) return
  const { id, mode, killer, victim, helper, headshot } = data
  if ((mode !== 'elimination' && mode !== 'defusal') || typeof headshot !== 'boolean') return
  for (const key of [killer, victim, helper])
    if (key !== undefined && (typeof key !== 'string' || !digest.test(key))) return
  return { id, mode, killer, victim, helper, headshot }
}

// Non-player records. The ideal 64 Hz route bounds (23.672 s and 22.047 s)
// get one second of slack, rounded to the nearest displayed hundredth.
// Keep them out of accounts, finish receipts and wallet triggers.
const courseTargets: Partial<Record<Course, number>> = { redwash: 24670, mossfall: 23050 }

// Check the active session on the write and when confirming a retry. The
// host supplies the finish time. The wallet chooses the reward and returns
// the original receipt even if a retry arrives after a tier boundary.
export async function recordFinish(db: D1Database, run: ParkourFinish, now = Date.now()) {
  const coins = parkourCoins(run.elapsedMs)
  if (!coins || run.elapsedMs === 0) return 0
  const course = run.course ?? 'highwater'
  // Evaluate the previous podium atomically with the receipt. Once ranked,
  // a runner has to pass a strictly faster time to gain a place. Improving
  // in place still saves the new best and earns the regular finish coins.
  const [, receipt] = await db.batch<{ coins: number }>([
    db.prepare(`WITH podium AS (
        SELECT best_ms FROM (SELECT best_ms FROM parkour_bests WHERE course = ?7 ORDER BY best_ms LIMIT 3)
        UNION ALL SELECT ?12 WHERE ?12 IS NOT NULL
        ORDER BY best_ms LIMIT 3
      ), result AS (
        SELECT a.id, a.coins AS balance, CASE
          WHEN EXISTS (SELECT 1 FROM podium WHERE best_ms = ?8) THEN 0
          WHEN b.best_ms IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM podium WHERE best_ms > ?8 AND best_ms < b.best_ms
          ) THEN 0
          ELSE CASE (SELECT COUNT(*) FROM podium WHERE best_ms < ?8)
            WHEN 0 THEN ?9 WHEN 1 THEN ?10 WHEN 2 THEN ?11 ELSE 0 END
          END AS bonus
        FROM sessions s JOIN accounts a ON a.id = s.account_id
        LEFT JOIN parkour_bests b ON b.account_id = a.id AND b.course = ?7
        WHERE s.digest = ?4 AND s.expires_at > ?3 AND a.coins <= ?5
      )
      INSERT INTO parkour_finishes (id, account_id, coins, created_at, elapsed_ms, course)
      SELECT ?1, id, ?2 + CASE WHEN balance + bonus <= ?5 THEN bonus ELSE 0 END, ?3, ?6, ?7
      FROM result WHERE true ON CONFLICT(id) DO NOTHING`)
      .bind(run.id, coins, now, run.session, MAX_TOTAL - coins, run.elapsedMs, course,
        Math.floor(run.elapsedMs / 10) * 10, ...PODIUM_BONUSES, courseTargets[course] ?? null),
    db.prepare(`SELECT f.coins FROM parkour_finishes f JOIN sessions s ON s.account_id = f.account_id
      WHERE f.id = ? AND s.digest = ? AND s.expires_at > ?`).bind(run.id, run.session, now),
  ])
  return receipt.results[0]?.coins ?? 0
}

export async function parkourLeaderboard(db: D1Database, course: Course, session?: string): Promise<ParkourLeaderboard> {
  const target = courseTargets[course] ?? null
  const top = db.prepare(`WITH candidates AS (
      SELECT a.username, b.best_ms FROM (
        SELECT account_id, best_ms FROM parkour_bests WHERE course = ?1 ORDER BY best_ms, account_id LIMIT 10
      ) b JOIN accounts a ON a.id = b.account_id
      UNION ALL SELECT 'Course target', ?2 WHERE ?2 IS NOT NULL
    )
    SELECT username, best_ms AS bestMs, RANK() OVER (ORDER BY best_ms) AS rank
    FROM candidates ORDER BY best_ms, username COLLATE NOCASE LIMIT 10`).bind(course, target)
  if (!session) return { leaders: (await top.all<ParkourRecord>()).results }
  const mine = db.prepare(`SELECT a.username, b.best_ms AS bestMs,
      1 + CASE WHEN ? < b.best_ms THEN 1 ELSE 0 END
        + (SELECT COUNT(*) FROM parkour_bests WHERE course = b.course AND best_ms < b.best_ms) AS rank
    FROM sessions s JOIN accounts a ON a.id = s.account_id JOIN parkour_bests b ON b.account_id = a.id
    WHERE b.course = ? AND s.digest = ? AND s.expires_at > ?`).bind(target, course, session, Date.now())
  const [leaders, personal] = await db.batch<ParkourRecord>([top, mine])
  return { leaders: leaders.results, personal: personal.results[0] }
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
