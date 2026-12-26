import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { D1Database } from '@cloudflare/workers-types'
import type { Identity } from '../arena/progress.ts'
import { MAX_PASSWORD, MIN_PASSWORD, NAME_RESERVED, TERMS_VERSION, USERNAME_HINT, type Profile } from '../shared/account.ts'
import { cleanName } from '../shared/protocol.ts'

export const SESSION_SECONDS = 30 * 24 * 60 * 60
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const cookieName = (secure: boolean) => secure ? '__Host-gw_session' : 'gw_local_session'

export function sessionCookie(secure: boolean, token = '') {
  return cookieName(secure) + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    (token ? SESSION_SECONDS : 0) + (secure ? '; Secure' : '')
}
export function sessionDigest(request: Request) {
  const prefix = cookieName(new URL(request.url).protocol === 'https:') + '='
  const raw = request.headers.get('Cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(prefix))?.slice(prefix.length)
  return raw && /^[0-9a-f]{64}$/.test(raw) ? digest(raw) : undefined
}

export async function profile(db: D1Database, session?: string, now = Date.now()) {
  if (!session) return null
  const row = await db.prepare(`SELECT username, kills, deaths, assists, headshots, coins, terms_version,
    EXISTS (SELECT 1 FROM account_owner WHERE account_id = accounts.id) AS owner
    FROM accounts JOIN sessions ON accounts.id = sessions.account_id
    WHERE digest = ? AND expires_at > ?`).bind(session, now).first<Profile & { owner: number; terms_version: string | null }>()
  if (!row) return null
  const { owner, terms_version, ...user } = row
  if (terms_version !== TERMS_VERSION) user.review = true
  if (owner === 1) user.admin = true
  return user
}

// This operation runs in a dedicated Durable Object, outside the game loop.
export function scrypt(password: string, salt: string) {
  return scryptSync(password, salt, 32, { N: 16384, r: 8, p: 5 }).toString('hex')
}
export type Derive = (password: string, salt: string) => Promise<string>

async function passwordHash(derive: Derive, password: string) {
  const salt = randomBytes(16).toString('hex')
  return 's1$' + salt + '$' + await derive(password, salt)
}
async function matches(derive: Derive, password: string, hash?: string) {
  const [version, salt, expected] = hash?.split('$') ?? []
  // Do the same expensive work for an unknown account.
  const value = await derive(password, salt || randomBytes(16).toString('hex'))
  return version === 's1' && expected?.length === value.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(value))
}

export class AccountError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const usernamePattern = /^[\p{L}\p{N}_-]{3,18}$/u
export function readName(value: unknown) {
  const name = typeof value === 'string' ? value.normalize('NFKC').trim() : ''
  if (!usernamePattern.test(name)) throw new AccountError(400, USERNAME_HINT)
  return name
}

// Compare exactly what the game will display, including its character limit.
// Two-word guest names cannot be registered and need no database round trip.
export function guestName(value: unknown) {
  const name = cleanName(typeof value === 'string' ? value.replace(/\p{Default_Ignorable_Code_Point}/gu, '') : '')
  return { name, key: usernamePattern.test(name) ? name.toLowerCase() : '' }
}
export async function playerIdentity(db: D1Database, raw: unknown, session?: string, now = Date.now()): Promise<Identity> {
  if (session) {
    const user = await db.prepare('SELECT username FROM accounts JOIN sessions ON accounts.id = sessions.account_id WHERE digest = ? AND expires_at > ?')
      .bind(session, now).first<{ username: string }>()
    if (user) return { name: user.username, session }
  }
  const { name, key } = guestName(raw)
  if (!name) return { error: 'Choose a name first.' }
  if (key && await db.prepare('SELECT 1 FROM accounts WHERE username_key = ?').bind(key).first())
    return { error: NAME_RESERVED }
  return { name }
}
function readPassword(value: unknown) {
  const length = typeof value === 'string' ? Array.from(value).length : 0
  if (typeof value !== 'string' || length < MIN_PASSWORD || length > MAX_PASSWORD)
    throw new AccountError(400, `Use a password with ${MIN_PASSWORD}–${MAX_PASSWORD} characters.`)
  return value
}

// Use shared, indexed counters across isolates. Expired buckets and sessions
// are pruned on the next credentials request. No plaintext IPs are stored.
async function limit(db: D1Database, ip: string, name: string, register: boolean, now: number) {
  const bump = (key: string) => db.prepare(`
    INSERT INTO auth_limits (bucket, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1
    RETURNING attempts
  `).bind(digest(key), now + 300000)
  const [, , address, target] = await db.batch<{ attempts: number }>([
    db.prepare('DELETE FROM auth_limits WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    bump('ip:' + ip), bump(register ? 'signup:' + ip : 'user:' + name),
  ])
  if (address.results[0].attempts > 40 || target.results[0].attempts > 10)
    throw new AccountError(429, 'Too many attempts. Try again in five minutes.')
}

type Credentials = { id: string; username_key: string; password_hash: string }

export async function checkOwnerPassword(db: D1Database, derive: Derive, session: string, ip: string, value: unknown) {
  const owner = await db.prepare(`SELECT a.id, a.username_key, a.password_hash FROM sessions s
    JOIN account_owner o ON o.account_id = s.account_id JOIN accounts a ON a.id = o.account_id
    WHERE s.digest = ? AND s.expires_at > ?`).bind(session, Date.now()).first<Credentials>()
  if (!owner) throw new AccountError(403, 'Access denied.')
  const password = readPassword(value)
  await limit(db, ip, 'admin:' + owner.username_key, false, Date.now())
  if (!await matches(derive, password, owner.password_hash)) throw new AccountError(401, 'Incorrect password.')
  return owner.id
}

export async function acceptTerms(db: D1Database, session: string | undefined, version: unknown, now = Date.now()) {
  if (version !== TERMS_VERSION) throw new AccountError(409, 'The terms have changed. Refresh the page to read them.')
  await db.prepare(`UPDATE accounts SET terms_version = ?, terms_at = ? WHERE id =
    (SELECT account_id FROM sessions WHERE digest = ? AND expires_at > ?)`).bind(TERMS_VERSION, now, session ?? '', now).run()
  const user = await profile(db, session, now)
  if (!user) throw new AccountError(401, 'Please sign in again.')
  return user
}

/** Erase an account. Foreign keys remove its sessions, items and receipts and unlink its kills. */
export async function deleteAccount(db: D1Database, derive: Derive, session: string | undefined, ip: string, value: unknown) {
  const now = Date.now()
  const saved = await db.prepare(`SELECT id, username_key, password_hash,
    EXISTS (SELECT 1 FROM account_owner WHERE account_id = accounts.id) AS owner
    FROM accounts JOIN sessions ON accounts.id = sessions.account_id
    WHERE digest = ? AND expires_at > ?`).bind(session ?? '', now).first<Credentials & { owner: number }>()
  if (!saved) throw new AccountError(401, 'Please sign in again.')
  const password = readPassword(value)
  await limit(db, ip, saved.username_key, false, now)
  if (!await matches(derive, password, saved.password_hash)) throw new AccountError(401, 'Incorrect password.')
  if (saved.owner) throw new AccountError(409, 'Assign a new site owner before deleting this account.')
  await db.prepare('DELETE FROM accounts WHERE id = ? AND password_hash = ?').bind(saved.id, saved.password_hash).run()
}

export type Action = 'register' | 'login' | 'password'
export async function signIn(db: D1Database, derive: Derive, action: Action, body: Record<string, unknown>,
    ip: string, session?: string, now = Date.now()) {
  const changing = action === 'password', register = action === 'register'
  // Consent must be an explicit act for the exact version that was shown.
  if (register && body.terms !== TERMS_VERSION)
    throw new AccountError(400, 'Accept the current Terms and Privacy Notice to create an account.')
  const password = readPassword(body.password)
  const username = changing ? '' : readName(body.username)
  const old = changing ? await db.prepare(`
    SELECT id, username_key, password_hash FROM accounts JOIN sessions ON accounts.id = sessions.account_id
    WHERE digest = ? AND expires_at > ?`).bind(session ?? '', now).first<Credentials>() : null
  if (changing && !old) throw new AccountError(401, 'Sign in again to change your password.')
  const key = old?.username_key ?? username.toLowerCase()
  await limit(db, ip, key, register, now)

  const statements = []
  let id: string, hash: string
  if (register) {
    id = crypto.randomUUID()
    hash = await passwordHash(derive, password)
    statements.push(db.prepare(`INSERT INTO accounts (id, username, username_key, password_hash, created_at, terms_version, terms_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(username_key) DO NOTHING`).bind(id, username, key, hash, now, TERMS_VERSION, now))
  } else {
    const saved = old ?? await db.prepare('SELECT id, username_key, password_hash FROM accounts WHERE username_key = ?')
      .bind(key).first<Credentials>()
    const correct = await matches(derive, password, saved?.password_hash)
    if (!saved || !correct) throw new AccountError(401, changing ? 'Incorrect current password.' : 'Incorrect username or password.')
    id = saved.id
    hash = saved.password_hash
    if (changing) {
      hash = await passwordHash(derive, readPassword(body.newPassword))
      statements.push(db.prepare(`UPDATE accounts SET password_hash = ? WHERE id = ? AND password_hash = ?
        AND EXISTS (SELECT 1 FROM sessions WHERE digest = ? AND account_id = ? AND expires_at > ?)`)
        .bind(hash, id, saved.password_hash, session, id, now))
      statements.push(db.prepare(`DELETE FROM sessions WHERE account_id = ?
        AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND password_hash = ?)`).bind(id, id, hash))
    }
  }

  // Guard against a concurrent signup or password change. A failed check
  // must never issue a session or displace an existing login.
  const token = randomBytes(32).toString('hex'), next = digest(token)
  statements.push(db.prepare(`INSERT INTO sessions (digest, account_id, expires_at)
    SELECT ?, id, ? FROM accounts WHERE id = ? AND password_hash = ?`)
    .bind(next, now + SESSION_SECONDS * 1000, id, hash))
  if (session && !changing) statements.push(db.prepare(`DELETE FROM sessions WHERE digest = ?
    AND EXISTS (SELECT 1 FROM sessions WHERE digest = ?)`).bind(session, next))
  await db.batch(statements)
  const user = await profile(db, next, now)
  if (!user) throw new AccountError(409, register ? 'That username is taken.' : 'Account changed. Please sign in again.')
  return { token, profile: user }
}
