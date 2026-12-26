import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { database } from './account-db.ts'
import { TradeHall } from '../src/accounts/trading.ts'
import { changeLocker, readLocker } from '../src/accounts/locker.ts'
import type { TradeOrder, TradeState, TradeUpdate } from '../src/arena/trade.ts'
import type { Offer } from '../src/arena/skins.ts'

const knife = 'breakwater-knife'
const pistol = 'foundry-mako'
const blade: Offer = { coins: 0, items: { [knife]: 1 } }
const pay: Offer = { coins: 500, items: {} }

class Tab {
  readyState = 1
  messages: TradeUpdate[] = []
  attachment!: Parameters<TradeHall['open']>[1]
  send(msg: string) { this.messages.push(JSON.parse(msg)) }
  close() { this.readyState = 3 }
  serializeAttachment(value: Tab['attachment']) { this.attachment = value }
  get last() { return this.messages.at(-1)! }
  get state(): TradeState {
    const state = this.messages.findLast(m => m.t === 'state')
    assert.ok(state)
    return state
  }
}

function game(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  const { db, sql } = database()
  t.after(() => sql.close())
  const hall = new TradeHall(db)
  const issue = (user: Tab, message: TradeOrder) => hall.message(user, JSON.stringify(message))
  function join(username: string) {
    const tab = new Tab()
    const session = username + '-private'
    sql.prepare("INSERT OR IGNORE INTO accounts(id, username, username_key, password_hash, created_at, coins) VALUES (?,?,?,'test',1,700)")
      .run(username, username, username.toLowerCase())
    sql.prepare('INSERT OR IGNORE INTO sessions(digest, account_id, expires_at) VALUES (?,?,999999)').run(session, username)
    hall.open(tab, { username, session })
    assert.deepEqual(tab.last, { t: 'ready', username })
    return tab
  }
  const a = join('Blackfin'), b = join('Ada')
  sql.prepare("INSERT INTO skin_inventory VALUES ('Blackfin',?,1), ('Ada',?,3)").run(knife, pistol)
  async function invite() {
    await issue(a, { t: 'invite', username: 'ＡDA' })
    const msg = b.last
    assert.ok(msg.t === 'invite' && msg.incoming && msg.peer === 'Blackfin')
    assert.deepEqual(a.last, { ...msg, incoming: false, peer: 'Ada' })
    return msg.id
  }
  async function start() {
    const id = await invite()
    await issue(b, { t: 'accept', id })
    assert.ok(a.state.revision === 0 && b.state.revision === 0)
    return id
  }
  const offer = (user: Tab, offer: Offer) =>
    issue(user, { t: 'offer', id: user.state.id, revision: user.state.revision, offer })
  const confirm = (user: Tab, revision = user.state.revision) =>
    issue(user, { t: 'confirm', id: user.state.id, revision })
  const locker = (user: Tab) => readLocker(db, user.attachment.session)
  const receipts = () => sql.prepare('SELECT count(*) n FROM skin_receipts').get()?.n
  return { a, b, hall, db, sql, join, issue, invite, start, offer, confirm, locker, receipts }
}

test('an invitation reserves each account across tabs, but only the invited socket can accept it', async t => {
  const { a, b, hall, join, issue, invite } = game(t)
  const second = join('Blackfin'), c = join('Anchor')
  const id = await invite()
  await issue(second, { t: 'cancel', id })
  await issue(c, { t: 'accept', id })
  await issue(a, { t: 'accept', id })
  for (const tab of [a, second, c]) assert.equal(tab.last.t, 'error')
  await issue(c, { t: 'invite', username: 'ADA' })
  assert.match(JSON.stringify(c.last), /already trading/)
  await issue(second, { t: 'invite', username: 'Anchor' })
  assert.equal(second.last.t, 'error')
  hall.close(second)
  await issue(b, { t: 'cancel', id })
  assert.deepEqual(a.last, { t: 'cancelled', id, message: 'Invitation declined.' })
  await issue(c, { t: 'invite', username: 'Ada' })
  assert.equal(b.last.t, 'invite')
})

test('timers release seats and invitations are rate limited across reconnects', async t => {
  const { a, b, join, issue, invite, start, receipts } = game(t)
  await invite()
  t.mock.timers.tick(30000)
  assert.equal(a.last.t, 'cancelled')
  await start()
  t.mock.timers.tick(120000)
  assert.equal(b.last.t, 'cancelled')
  for (let i = 0; i < 5; i++) await issue(a, { t: 'invite', username: 'Absent' })
  const other = join('Blackfin')
  await issue(other, { t: 'invite', username: 'Ada' })
  assert.match(JSON.stringify(other.last), /Too many/)
  t.mock.timers.tick(30000)
  await issue(other, { t: 'invite', username: 'Ada' })
  assert.equal(b.last.t, 'invite')
  assert.equal(receipts(), 0)
})

test('only current valid versions settle, server mirrors the offers, and receipt recovery is private', async t => {
  const { a, b, join, issue, start, offer, confirm, locker, receipts } = game(t)
  const id = await start()
  await offer(a, blade)
  await offer(b, { coins: 200, items: {} })
  await confirm(a)
  assert.equal(a.state.confirmed, true)
  assert.equal(b.state.peerConfirmed, true)
  const previous = b.state.revision
  await Promise.all([offer(b, pay), confirm(b, previous)])
  assert.equal(b.last.t, 'error')
  assert.equal(b.state.revision, previous + 1)
  assert.equal(b.state.peerConfirmed, false)
  assert.equal(a.state.confirmed, false)
  assert.deepEqual(a.state.receive, b.state.give)
  assert.deepEqual(a.state.give, b.state.receive)
  assert.equal(receipts(), 0)
  await Promise.all([confirm(a), confirm(b), confirm(a)])
  assert.deepEqual(a.last, { t: 'done', id })
  assert.deepEqual(b.last, { t: 'done', id })
  assert.equal(receipts(), 2)
  assert.equal((await locker(a)).coins, 1200)
  assert.equal((await locker(b)).coins, 200)
  assert.equal((await locker(b)).owned[knife], 1)
  assert.doesNotMatch(JSON.stringify([a.messages, b.messages]), /private|owned|equipped|foundry-mako|"coins":(1200|700)/)
  const other = join('Anchor')
  await issue(other, { t: 'recover', id })
  assert.equal(other.last.t, 'cancelled')
  const again = join('Ada')
  await issue(again, { t: 'recover', id })
  assert.deepEqual(again.last, { t: 'done', id })
  assert.equal(receipts(), 2)
})

test('malformed, unowned, overdrawn and coin-only offers cannot move money', async t => {
  const { a, b, start, offer, confirm, receipts } = game(t)
  await start()
  for (const bad of [{ coins: 0, items: { [knife]: 2 } }, { coins: 701, items: {} },
    { coins: 0, items: { fake: 1 } }, { coins: -10, items: {} }, { coins: 0.5, items: {} }] as Offer[]) {
    await offer(a, bad)
    assert.equal(a.last.t, 'error')
    assert.equal(b.state.revision, 0)
  }
  await offer(a, blade)
  await confirm(a)
  assert.equal(a.last.t, 'error')
  await offer(a, pay)
  await offer(b, pay)
  await confirm(a)
  assert.equal(a.last.t, 'error')
  assert.equal(receipts(), 0)
})

test('a mixed trade removes only the agreed quantities and binds both approvals to one version', async t => {
  const { a, b, start, offer, confirm, locker, receipts } = game(t)
  await start()
  await offer(a, { ...blade, coins: 5 })
  await offer(b, { coins: 55, items: { [pistol]: 2 } })
  await confirm(a)
  await confirm(b)
  assert.equal(receipts(), 2)
  assert.equal((await locker(a)).coins, 750)
  assert.equal((await locker(b)).coins, 650)
  assert.deepEqual((await locker(a)).owned, { [pistol]: 2 })
  assert.deepEqual((await locker(b)).owned, { [knife]: 1, [pistol]: 1 })
})

test('disconnect before final confirmation, even with it queued, cancels without a debit', async t => {
  const { a, b, hall, start, offer, confirm, receipts } = game(t)
  await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  const pending = confirm(b)
  hall.close(a)
  await pending
  assert.equal(b.last.t, 'cancelled')
  assert.equal(receipts(), 0)
})

test('a lost reply during settlement can be recovered after reconnect, exactly once', async t => {
  const { a, b, db, hall, start, offer, confirm, join, issue, receipts } = game(t)
  const id = await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  const batch = db.batch
  db.batch = async <T>(statements: Parameters<typeof batch>[0]) => {
    const result = await batch<T>(statements)
    hall.close(b)
    return result
  }
  await confirm(b)
  assert.deepEqual(a.last, { t: 'done', id })
  assert.deepEqual(b.last, { t: 'settling', id })
  const tab = join('Ada')
  await issue(tab, { t: 'recover', id })
  assert.deepEqual(tab.last, { t: 'done', id })
  assert.equal(receipts(), 2)
})

test('a lost D1 acknowledgement followed by one logout still has a receipt on the other side', async t => {
  const { a, b, db, hall, sql, start, offer, confirm, receipts } = game(t)
  const id = await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  const batch = db.batch
  db.batch = async statements => {
    await batch(statements)
    sql.prepare('DELETE FROM sessions WHERE digest=?').run(a.attachment.session)
    hall.revoke(a.attachment.session)
    throw Error('Lost transaction reply')
  }
  await confirm(b)
  assert.deepEqual(b.last, { t: 'done', id })
  assert.equal(receipts(), 2)
})

test('unreachable receipts stay uncertain until a read succeeds, without re-executing the deal', async t => {
  const { a, b, db, start, offer, confirm, issue, receipts } = game(t)
  const id = await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  const { batch, prepare } = db
  db.batch = async statements => {
    await batch(statements)
    db.prepare = () => { throw Error('D1 not reachable') }
    throw Error('Lost transaction reply')
  }
  await confirm(b)
  assert.deepEqual(b.last, { t: 'unknown', id })
  await issue(a, { t: 'recover', id })
  assert.deepEqual(a.last, { t: 'unknown', id })
  db.prepare = prepare
  await issue(a, { t: 'recover', id })
  assert.deepEqual(a.last, { t: 'done', id })
  assert.equal(receipts(), 2)
})

test('a revoked peer never receives a new offer and cannot confirm the trade', async t => {
  const { a, b, sql, start, offer, receipts } = game(t)
  await start()
  sql.prepare('DELETE FROM sessions WHERE digest=?').run(b.attachment.session)
  await offer(a, blade)
  assert.equal(a.last.t, 'cancelled')
  assert.equal(b.readyState, 3)
  assert.doesNotMatch(JSON.stringify(b.messages), /breakwater-knife/)
  assert.equal(receipts(), 0)
})

test('final settlement revalidates both sessions and ownership after the first confirmation', async t => {
  const { a, b, sql, db, start, offer, confirm, locker, receipts } = game(t)
  await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  await changeLocker(db, a.attachment.session, {
    id: crypto.randomUUID(), username: 'Blackfin', kind: 'sell', skin: knife, quantity: 1,
  })
  await confirm(b)
  assert.equal(b.last.t, 'cancelled')
  assert.equal(receipts(), 1)
  assert.equal((await locker(b)).coins, 700)
  await start()
  await offer(a, pay)
  await offer(b, { coins: 0, items: { [pistol]: 1 } })
  await confirm(a)
  sql.prepare('UPDATE sessions SET expires_at=0 WHERE digest=?').run(a.attachment.session)
  await confirm(b)
  assert.equal(b.last.t, 'cancelled')
  assert.equal(receipts(), 1)
  assert.equal((await locker(b)).owned[pistol], 3)
})

test('logout revokes all matching tabs and a coordinator restart drops pending consent', async t => {
  const { a, b, db, hall, start, offer, confirm, receipts } = game(t)
  await start()
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  const reset = new TradeHall(db)
  reset.open(a, a.attachment, true)
  reset.open(b, b.attachment, true)
  assert.equal(a.last.t, 'cancelled')
  assert.equal(b.last.t, 'cancelled')
  await reset.message(b, JSON.stringify({ t: 'confirm', id: b.state.id, revision: b.state.revision }))
  assert.equal(b.messages.at(-1)?.t, 'error')
  hall.revoke(a.attachment.session)
  assert.equal(a.readyState, 3)
  assert.equal(b.last.t, 'cancelled')
  assert.equal(receipts(), 0)
})
