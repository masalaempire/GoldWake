import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes } from 'node:crypto'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { D1Database } from '@cloudflare/workers-types'
import { accountApi } from '../src/accounts/api.ts'
import { AccountError, profile, scrypt, sessionDigest, signIn, SESSION_SECONDS } from '../src/accounts/auth.ts'
import { playTicket, readReport, recordKill, signReport, verifyTicket } from '../src/accounts/progress.ts'
import { beijingProgress } from '../src/server/beijing-progress.ts'
import { COINS_PER_KILL } from '../src/shared/account.ts'
import { CUSTOM_GAME_SITE } from '../src/arena/beijing.ts'
import type { ArenaKill } from '../src/arena/progress.ts'

// Exercise the migration, triggers and D1 batches in real SQLite without
// starting a Worker. tests/account-net.ts also runs against Wrangler.
function database() {
  const sql = new DatabaseSync(':memory:')
  sql.exec(readFileSync(new URL('../migrations/0001_accounts.sql', import.meta.url), 'utf8'))
  function prepare(query: string) {
    const statement = sql.prepare(query)
    let args: (SQLInputValue | Record<string, SQLInputValue>)[] = []
    return {
      bind(...values: SQLInputValue[]) {
        args = /\?\d/.test(query) ? [Object.fromEntries(values.map((v, i) => [i + 1, v]))] : values
        return this
      },
      first() { return statement.get(...args as SQLInputValue[]) ?? null },
      run() { return { results: statement.all(...args as SQLInputValue[]) } },
    }
  }
  function batch(items: ReturnType<typeof prepare>[]) {
    sql.exec('BEGIN')
    try {
      const result = items.map(s => s.run())
      sql.exec('COMMIT')
      return result
    } catch (error) {
      sql.exec('ROLLBACK')
      throw error
    }
  }
  return { sql, db: { prepare, batch } as unknown as D1Database }
}
const password = 'six seas and a ship'
const secret = randomBytes(32).toString('hex')
const derive = async (value: string, salt: string) => scrypt(value, salt)
const cookie = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? ''
const session = (value: string) => sessionDigest(new Request(CUSTOM_GAME_SITE, { headers: { Cookie: value } }))!
function client(db: D1Database) {
  return (action = '', body = {}, token = '', origin = CUSTOM_GAME_SITE as string) => {
    const req = new Request(CUSTOM_GAME_SITE + '/api/account' + (action ? '/' + action : ''), {
      method: action ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: token, ...(origin && { Origin: origin }) },
      body: action ? JSON.stringify(body) : undefined,
    })
    return accountApi(req, db, derive, secret)
  }
}

test('registration normalizes names, stores salted hashes and never accepts client stats', async () => {
  const { db, sql } = database(), call = client(db)
  const user = { username: '  Ｆinch_水  ', password, coins: 1000000, kills: 42 }
  const created = await call('register', user)
  assert.equal(created.status, 200)
  assert.match(created.headers.get('Cache-Control')!, /no-store/)
  assert.match(created.headers.get('Set-Cookie')!, /^__Host-gw_session=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/)
  const expected = { username: 'Finch_水', kills: 0, deaths: 0, headshots: 0, assists: 0, coins: 0 }
  assert.deepEqual(await created.json(), { beijing: true, profile: expected })
  const token = cookie(created)
  assert.deepEqual((await (await call('', {}, token)).json()).profile, expected)
  assert.equal((await call('register', { ...user, username: 'finch_水' }, token)).status, 409)
  assert.equal((await call('register', { username: 'Pearl', password })).status, 200)
  const hashes = sql.prepare('SELECT password_hash FROM accounts').all().map(row => String(row.password_hash))
  assert.equal(hashes.length, 2)
  assert.notEqual(hashes[0], hashes[1])
  for (const hash of hashes) {
    assert.match(hash, /^s1\$[0-9a-f]{32}\$[0-9a-f]{64}$/)
    assert.ok(!hash.includes(password))
  }
  assert.ok(sql.prepare('SELECT digest FROM sessions WHERE digest = ?').get(session(token)))
  assert.equal(await profile(db, session(token), Date.now() + SESSION_SECONDS * 1000), null)
  const stale = await call('', {}, '__Host-gw_session=' + session(token))
  assert.equal((await stale.json()).profile, null)
  assert.equal(stale.headers.has('Set-Cookie'), false, 'a late profile response must not overwrite a newer login')
  sql.close()
})

test('login rotates sessions, password changes revoke other devices and logout is server-side', async () => {
  const { db, sql } = database(), call = client(db)
  const user = { username: 'Rook', password }
  const first = cookie(await call('register', user))
  const wrong = await call('login', { ...user, password: password + 'x' })
  const missing = await call('login', { ...user, username: 'Missing' })
  assert.equal(wrong.status, 401)
  assert.deepEqual(await wrong.json(), await missing.json())
  const other = cookie(await call('login', { ...user, username: 'ROOK' }))
  assert.ok(other && first && other !== first)
  const newer = cookie(await call('login', user, first))
  assert.equal(await profile(db, session(first)), null)
  const newPassword = 'an entirely new password'
  assert.equal((await call('password', { password: password + 'x', newPassword }, newer)).status, 401)
  assert.ok(await profile(db, session(other)))
  const changed = cookie(await call('password', { password, newPassword }, newer))
  assert.ok(changed && changed !== newer)
  for (const stale of [newer, other]) {
    assert.equal(await profile(db, session(stale)), null)
    assert.equal((await call('ticket', {}, stale)).status, 401)
  }
  assert.equal((await call('login', user)).status, 401)
  assert.equal((await call('login', { ...user, password: newPassword })).status, 200)
  const out = await call('logout', {}, changed)
  assert.match(out.headers.get('Set-Cookie')!, /Max-Age=0/)
  assert.equal(await profile(db, session(changed)), null)
  sql.close()
})

test('account endpoints reject cross-site writes, malformed credentials and oversized bodies', async () => {
  const { db, sql } = database(), call = client(db)
  for (const origin of ['', CUSTOM_GAME_SITE + '.example.org', 'null'])
    assert.equal((await call('register', { username: 'Crow', password }, '', origin)).status, 403)
  for (const body of [{ username: 'two words', password }, { username: 'ab', password },
    { username: 'test', password: 'short' }, { username: {}, password }, { username: 'test', password: 'a'.repeat(129) }])
    assert.equal((await call('register', body)).status, 400)
  assert.equal((await call('register', { username: 'Crow', password: 'a'.repeat(5000) })).status, 413)
  assert.equal((await call('stats', { kills: 500 })).status, 404)
  assert.equal((await call('ticket')).status, 401)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM accounts').get()?.n, 0)
  sql.close()
})

test('shared throttles block repeated attempts before hashing and expire automatically', async () => {
  const { db, sql } = database()
  let hashes = 0
  const attempt = (now: number) => signIn(db, async () => { hashes++; return '' }, 'login',
    { username: 'Wren', password }, '192.0.2.1', undefined, now)
  for (let i = 0; i < 10; i++) await assert.rejects(attempt(123), { status: 401 })
  await assert.rejects(attempt(124), (e: unknown) => e instanceof AccountError && e.status === 429)
  assert.equal(hashes, 10)
  await assert.rejects(attempt(300123), { status: 401 })
  assert.equal(hashes, 11)
  sql.close()
})

test('a single kill pays once across retries with separate stats for each participant', async () => {
  const { db, sql } = database(), call = client(db)
  const [killer, victim, helper] = await Promise.all(['Rook', 'Finch', 'Gull'].map(async username =>
    session(cookie(await call('register', { username, password })))))
  const kill: ArenaKill = { id: crypto.randomUUID(), mode: 'defusal', killer, victim, helper, headshot: true }
  const results = await Promise.all([recordKill(db, kill), recordKill(db, kill)])
  assert.deepEqual(results, [COINS_PER_KILL, COINS_PER_KILL])
  const alt = session(cookie(await call('login', { username: 'rook', password })))
  const same = { ...kill, id: crypto.randomUUID(), victim: alt }
  assert.equal(await recordKill(db, same), 0)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM arena_kills').get()?.n, 1)
  assert.deepEqual({ ...await profile(db, alt) }, { username: 'Rook', kills: 1, headshots: 1, assists: 0, deaths: 0, coins: COINS_PER_KILL })
  assert.equal((await profile(db, victim))?.deaths, 1)
  assert.equal((await profile(db, helper))?.assists, 1)
  assert.equal((await profile(db, helper))?.coins, 0)
  assert.equal(await recordKill(db, { ...kill, id: crypto.randomUUID(), killer: undefined, helper: victim }), 0)
  assert.equal((await profile(db, victim))?.deaths, 2)
  assert.equal((await profile(db, victim))?.assists, 0)
  assert.equal(await recordKill(db, { ...kill, id: crypto.randomUUID(), victim: undefined, helper: alt }), COINS_PER_KILL)
  assert.equal((await profile(db, killer))?.assists, 0)
  assert.equal(await recordKill(db, { ...kill, id: crypto.randomUUID() }, Date.now() + SESSION_SECONDS * 1000), 0)
  assert.equal((await profile(db, killer))?.kills, 2)
  sql.close()
})

test('Beijing validates short-lived tickets and signed reports and can retry a lost response safely', async () => {
  const { db, sql } = database(), call = client(db)
  const user = cookie(await call('register', { username: 'Spar', password }))
  const ref = session(user)
  const token = (await (await call('ticket', {}, user)).json()).ticket
  assert.equal(verifyTicket(secret, token), ref)
  assert.ok(!token.includes(user.split('=')[1]))
  assert.equal(verifyTicket(secret, token + '0'), undefined)
  assert.equal(verifyTicket(secret, playTicket(secret, ref, Date.now() - 65000)), undefined)
  assert.equal(verifyTicket(secret + 'x', token), undefined)
  assert.equal(beijingProgress(), undefined)
  const kill: ArenaKill = { id: crypto.randomUUID(), killer: ref, mode: 'elimination', headshot: true }
  const stale = JSON.stringify({ ...kill, time: Date.now() - 180000 })
  assert.equal(readReport(secret, stale, signReport(secret, stale)), undefined)
  const url = CUSTOM_GAME_SITE + '/api/arena/kill'
  const request = (body: string, signature: string, origin?: string) => new Request(url, {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Goldwake-Signature': signature,
      ...(origin && { Origin: origin }) },
  })
  const body = JSON.stringify({ ...kill, time: Date.now() })
  assert.equal((await accountApi(request(body, ''), db, derive, secret)).status, 403)
  assert.equal((await accountApi(request(body, signReport(secret, body), CUSTOM_GAME_SITE), db, derive, secret)).status, 403)
  assert.equal((await accountApi(request(body + ' ', signReport(secret, body)), db, derive, secret)).status, 403)
  assert.equal((await accountApi(request(body, signReport(secret, body)), db, derive)).status, 403)
  let calls = 0
  const bridge = beijingProgress(secret, async (input, init) => {
    assert.equal(input, url)
    assert.equal(init?.redirect, 'error')
    const response = await accountApi(new Request(url, init), db, derive, secret)
    if (++calls === 1) throw Error('response lost')
    return response
  })!
  assert.equal(bridge.ticket?.(token), ref)
  assert.equal(await bridge.record(kill), COINS_PER_KILL)
  assert.equal(calls, 2)
  assert.equal((await profile(db, ref))?.coins, COINS_PER_KILL)
  await call('logout', {}, user)
  assert.equal(await bridge.record({ ...kill, id: crypto.randomUUID() }), 0)
  assert.equal(sql.prepare('SELECT kills FROM accounts').get()?.kills, 1)
  sql.close()
})
