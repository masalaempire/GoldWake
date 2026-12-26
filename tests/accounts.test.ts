import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes } from 'node:crypto'
import type { D1Database } from '@cloudflare/workers-types'
import { database } from './account-db.ts'
import { accountApi } from '../src/accounts/api.ts'
import { AccountError, playerIdentity, profile, scrypt, sessionDigest, signIn, SESSION_SECONDS } from '../src/accounts/auth.ts'
import { playTicket, readReport, recordKill, signIdentity, signReport, verifyTicket } from '../src/accounts/progress.ts'
import { beijingProgress } from '../src/server/beijing-progress.ts'
import { COINS_PER_KILL, NAME_RESERVED, NAME_UNAVAILABLE, TERMS_VERSION } from '../src/shared/account.ts'
import { CUSTOM_GAME_SITE } from '../src/arena/beijing.ts'
import type { ArenaKill } from '../src/arena/progress.ts'

const password = 'six seas and a ship'
const secret = randomBytes(32).toString('hex')
const derive = async (value: string, salt: string) => scrypt(value, salt)
const cookie = (r: Response) => r.headers.get('Set-Cookie')?.split(';')[0] ?? ''
const session = (value: string) => sessionDigest(new Request(CUSTOM_GAME_SITE, { headers: { Cookie: value } }))!
function client(db: D1Database) {
  return (action = '', body = {}, token = '', origin = CUSTOM_GAME_SITE as string) => {
    const req = new Request(CUSTOM_GAME_SITE + '/api/account' + (action ? '/' + action : ''), {
      method: action ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: token, ...(origin && { Origin: origin }) },
      body: action ? JSON.stringify(action === 'register' ? { terms: TERMS_VERSION, ...body } : body) : undefined,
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

test('both games use the stored spelling and check the final guest name against registered usernames', async () => {
  const { db, sql } = database(), call = client(db)
  const user = cookie(await call('register', { username: 'Ｓea_水', password }))
  const digest = session(user)
  assert.deepEqual(await playerIdentity(db, 'Impostor', digest), { name: 'Sea_水', session: digest })
  assert.deepEqual(await playerIdentity(db, null, digest), { name: 'Sea_水', session: digest })
  for (const name of ['Sea_水', 'SEA_水', ' Ｓｅａ_水 ', 'Se\u200ba_水', 'Se\u3164a_水', 'Sea_水!!', 'Sea_水             9']) {
    assert.deepEqual(await playerIdentity(db, name), { error: NAME_RESERVED })
    assert.deepEqual(await playerIdentity(db, name, 'fake'), { error: NAME_RESERVED })
  }
  const long = 'OceanCaptain123456'
  await call('register', { username: long, password })
  assert.deepEqual(await playerIdentity(db, long + 'more'), { error: NAME_RESERVED })
  await call('register', { username: 'Sky가', password })
  assert.deepEqual(await playerIdentity(db, 'Sky\u1100!\u1161'), { error: NAME_RESERVED })
  assert.deepEqual(await playerIdentity(db, 'Sailor 7'), { name: 'Sailor 7' })
  assert.deepEqual(await playerIdentity(db, 'Albatross'), { name: 'Albatross' })
  assert.ok('error' in await playerIdentity(db, {}))
  assert.deepEqual(await playerIdentity(db, 'Sea_水', digest, Date.now() + 1000 * SESSION_SECONDS + 1), { error: NAME_RESERVED })
  await call('logout', {}, user)
  assert.deepEqual(await playerIdentity(db, 'Sea_水', digest), { error: NAME_RESERVED })
  sql.close()
})

test('Beijing verifies both guest and account names at join and keeps identity requests separate from kills', async () => {
  const { db, sql } = database(), call = client(db)
  const user = cookie(await call('register', { username: 'Swift', password })), ref = session(user)
  const token = (await (await call('ticket', {}, user)).json()).ticket
  const url = CUSTOM_GAME_SITE + '/api/arena/identity'
  const bridge = beijingProgress(secret, async (input, init) => {
    assert.equal(input, url)
    assert.equal(init?.redirect, 'error')
    const response = await accountApi(new Request(url, init), db, derive, secret)
    assert.ok(!(await response.clone().text()).includes(ref))
    return response
  })
  assert.deepEqual(await bridge.identify('Fake', bridge.ticket?.(token)), { name: 'Swift', session: ref })
  sql.exec(`INSERT INTO skin_inventory SELECT id,'breakwater-knife',2 FROM accounts WHERE username='Swift';
    INSERT INTO skin_equipment SELECT id,'knife','breakwater-knife' FROM accounts WHERE username='Swift'`)
  assert.deepEqual(await bridge.identify('Fake', bridge.ticket?.(token)), {
    name: 'Swift', session: ref, equipped: { knife: 'breakwater-knife' },
  })
  assert.deepEqual(await bridge.identify('free'), { name: 'free' })
  const raw = JSON.stringify({ name: 'test', session: ref, time: Date.now() })
  const forged = (body: string, sig: string, origin?: string) => accountApi(new Request(url, {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Goldwake-Signature': sig,
      Cookie: user, ...(origin && { Origin: origin }) },
  }), db, derive, secret)
  assert.equal((await forged(raw, '')).status, 403)
  assert.equal((await forged(raw, signReport(secret, raw))).status, 403)
  assert.equal((await forged(raw, signIdentity(secret, raw), CUSTOM_GAME_SITE)).status, 403)
  assert.equal((await forged(raw + ' ', signIdentity(secret, raw))).status, 403)
  const stale = JSON.stringify({ name: 'test', session: ref, time: Date.now() - 61000 })
  assert.equal((await forged(stale, signIdentity(secret, stale))).status, 403)
  await call('logout', {}, user)
  assert.deepEqual(await bridge.identify('Swift', bridge.ticket?.(token)), { error: NAME_RESERVED })
  assert.deepEqual(await bridge.identify('ＳＷＩＦＴ'), { error: NAME_RESERVED })
  assert.deepEqual(await beijingProgress().identify('Swift'), { error: NAME_UNAVAILABLE })
  assert.deepEqual(await beijingProgress().identify('Lucky Drake'), { name: 'Lucky Drake' })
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

async function managed() {
  const { db, sql } = database(), call = client(db)
  const make = async (username: string) => cookie(await call('register', { username, password, admin: true }))
  const owner = await make('Gull'), player = await make('Marlin')
  const grant = () => sql.exec(`INSERT INTO account_owner (slot, account_id)
    SELECT 1, id FROM accounts WHERE username_key = 'gull'`)
  const unlock = async () => {
    const response = await call('admin/unlock', { password }, owner)
    assert.equal(response.status, 200)
    return response.json()
  }
  return { db, sql, call, make, owner, player, grant, unlock }
}

test('ownership requires the one pinned ID, never a username, guest alias or registration field', async () => {
  const { db, sql, call, make, owner, player, grant, unlock } = await managed()
  assert.equal((await profile(db, session(owner)))?.admin, undefined)
  assert.equal((await call('admin/unlock', { password }, owner)).status, 403)
  grant()
  assert.throws(() => sql.exec("INSERT INTO account_owner SELECT 2, id FROM accounts WHERE username = 'Marlin'"))
  assert.equal((await profile(db, session(owner)))?.admin, true)
  assert.equal((await profile(db, session(player)))?.admin, undefined)
  for (const token of ['', player]) {
    const response = await call('admin/unlock', { password, username: 'Gull', admin: true }, token)
    assert.equal(response.status, 403)
  }
  assert.equal((await call('admin/unlock', { password: password + '?' }, owner)).status, 401)
  const { proof, target } = await unlock()
  assert.equal(target.profile.username, 'Gull')
  assert.deepEqual(Object.keys(target.profile).sort(), ['assists','coins','deaths','headshots','kills','username'])
  assert.equal(sql.prepare('SELECT proof_digest FROM admin_grants').get()?.proof_digest === proof, false)
  const forged = { username: 'Gull', version: target.version, proof, admin: true, values: { coins: 9000 } }
  for (const token of ['', player]) {
    assert.equal((await call('admin/lookup', forged, token)).status, 403)
    assert.equal((await call('admin/save', forged, token)).status, 403)
    assert.equal((await call('admin/lock', forged, token)).status, 403)
  }
  assert.equal((await call('admin/save', forged, owner, 'https://example.org')).status, 403)
  assert.equal((await call('admin/save', forged, owner, '')).status, 403)
  sql.exec("UPDATE accounts SET username = 'First', username_key = 'first' WHERE username_key = 'gull'")
  assert.equal((await profile(db, session(owner)))?.admin, true)
  const copy = await make('Gull')
  assert.equal((await call('admin/unlock', { password }, copy)).status, 403)
  sql.exec('DELETE FROM account_owner')
  assert.equal((await call('admin/lookup', forged, owner)).status, 403)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM admin_grants').get()?.n, 0)
  sql.close()
})

test('unlocks are short-lived, session-specific and revoked by closing, changing password or signing out', async () => {
  const { sql, call, owner, grant, unlock } = await managed()
  grant()
  const second = cookie(await call('login', { username: 'Gull', password }))
  const first = await unlock()
  const lookup = (proof: string, token = owner) => call('admin/lookup', { username: 'Marlin', proof }, token)
  assert.equal(first.validFor, 300000)
  assert.equal((await lookup(first.proof, second)).status, 403)
  assert.equal((await lookup('0'.repeat(64))).status, 403)
  assert.equal((await lookup(first.proof)).status, 200)
  const next = await unlock()
  assert.equal((await lookup(first.proof)).status, 403)
  assert.equal((await call('admin/lock', { proof: next.proof }, owner)).status, 200)
  assert.equal((await lookup(next.proof)).status, 403)
  const timeout = await unlock()
  sql.exec('UPDATE admin_grants SET expires_at = 1')
  assert.equal((await lookup(timeout.proof)).status, 403)
  const passwordGrant = await unlock()
  const rotated = cookie(await call('password', { password, newPassword: password + '2' }, owner))
  assert.equal((await lookup(passwordGrant.proof)).status, 403)
  assert.equal((await lookup(passwordGrant.proof, rotated)).status, 403)
  const { proof } = await (await call('admin/unlock', { password: password + '2' }, rotated)).json()
  assert.equal((await lookup(proof, rotated)).status, 200)
  await call('logout', {}, rotated)
  assert.equal((await lookup(proof, rotated)).status, 403)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM admin_grants').get()?.n, 0)
  sql.close()
})

test('owner edits self and other players, with atomic history, validation and stale-match protection', async () => {
  const { db, sql, call, owner, player, grant, unlock } = await managed()
  grant()
  const { proof, target } = await unlock()
  const lookup = (username: string) => call('admin/lookup', { proof, username }, owner)
  const save = (username: string, version: string, values: object) => call('admin/save', { proof, username, version, values }, owner)
  const initial = { kills: 0, deaths: 0, assists: 0, headshots: 0, coins: 0 }
  const updated = { kills: 8, deaths: 4, assists: 2, headshots: 5, coins: 42 }
  assert.equal((await lookup('Unknown')).status, 404)
  assert.equal((await save('Gull', target.version, { ...initial, coins: 250 })).status, 200)
  assert.equal((await profile(db, session(owner)))?.coins, 250)
  const other = await (await lookup('MARLIN')).json()
  assert.equal(other.profile.username, 'Marlin')
  assert.equal(other.history.length, 0)
  assert.equal((await save('Marlin', target.version, updated)).status, 409)
  for (const bad of [initial, { coins: 1 }, { ...updated, admin: true }, { ...updated, kills: -1 },
    { ...updated, assists: 0.5 }, { ...updated, coins: '40' }, { ...updated, coins: 2**31 },
    { ...updated, headshots: 9 }, { ...updated, password_hash: 'bad' }])
    assert.equal((await save('Marlin', other.version, bad)).status, 400)
  const change = await save('marlin', other.version, updated)
  assert.equal(change.status, 200)
  const saved = await change.json()
  assert.deepEqual(saved.profile, { username: 'Marlin', ...updated })
  assert.deepEqual(saved.history[0].previous, initial)
  assert.deepEqual(saved.history[0].updated, updated)
  assert.equal((await save('marlin', other.version, updated)).status, 409)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM arena_kills').get()?.n, 0)
  await recordKill(db, { id: crypto.randomUUID(), mode: 'elimination', killer: session(player), headshot: true })
  assert.equal((await save('marlin', saved.version, { ...updated, coins: 1 })).status, 409)
  assert.deepEqual({ ...await profile(db, session(player)) }, {
    username: 'Marlin', ...updated, coins: 42 + COINS_PER_KILL, kills: 9, headshots: 6,
  })
  assert.equal(sql.prepare('SELECT count(*) AS n FROM account_edits').get()?.n, 2)
  assert.equal((await profile(db, session(player)))?.admin, undefined)
  sql.close()
})

test('accounts need explicit consent to the current terms and older accounts are asked again', async () => {
  const { db, sql } = database(), call = client(db)
  for (const terms of [undefined, true, '', '2020-01-01'])
    assert.equal((await call('register', { username: 'Heron', password, terms: terms ?? null })).status, 400)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM accounts').get()!.n, 0)
  const token = cookie(await call('register', { username: 'Heron', password }))
  const row = sql.prepare('SELECT terms_version, terms_at FROM accounts').get()!
  assert.equal(row.terms_version, TERMS_VERSION)
  assert.ok(Math.abs(Date.now() - Number(row.terms_at)) < 60000)
  sql.exec('UPDATE accounts SET terms_version = NULL')
  assert.equal((await (await call('', {}, token)).json()).profile.review, true)
  assert.equal((await call('accept', { terms: '2020-01-01' }, token)).status, 409)
  assert.equal((await call('accept', { terms: TERMS_VERSION })).status, 401)
  const accepted = await (await call('accept', { terms: TERMS_VERSION }, token)).json()
  assert.equal(accepted.profile.review, undefined)
  sql.close()
})

test('deleting an account needs its password and erases or unlinks everything about it', async () => {
  const { db, sql } = database(), call = client(db)
  const token = cookie(await call('register', { username: 'Gannet', password })), other = cookie(await call('register', { username: 'Petrel', password }))
  await recordKill(db, { id: crypto.randomUUID(), mode: 'elimination', killer: session(token), victim: session(other), headshot: false })
  sql.exec("INSERT INTO skin_inventory SELECT id, 'breakwater-flint', 1 FROM accounts")
  assert.equal((await call('delete', { password })).status, 401)
  assert.equal((await call('delete', { password: 'not the right password' }, token)).status, 401)
  assert.equal((await call('delete', { password }, token, 'https://example.com')).status, 403)
  sql.exec("INSERT INTO account_owner SELECT 1, id FROM accounts WHERE username_key = 'petrel'")
  assert.equal((await call('delete', { password }, other)).status, 409)
  const gone = await call('delete', { password }, token)
  assert.equal(gone.status, 200)
  assert.match(gone.headers.get('Set-Cookie')!, /Max-Age=0/)
  assert.equal((await (await call('', {}, token)).json()).profile, null)
  assert.equal(sql.prepare("SELECT count(*) AS n FROM accounts WHERE username_key = 'gannet'").get()!.n, 0)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM sessions').get()!.n, 1)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM skin_inventory').get()!.n, 1)
  assert.deepEqual({ ...sql.prepare('SELECT killer, victim IS NOT NULL AS victim FROM arena_kills').get() }, { killer: null, victim: 1 })
  sql.close()
})
