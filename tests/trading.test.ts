import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { database } from './account-db.ts'
import { TradeHall } from '../src/accounts/trading.ts'
import { changeLocker, readLocker } from '../src/accounts/locker.ts'
import { crateId, type TradeOrder, type TradeState, type TradeUpdate } from '../src/arena/trade.ts'
import { COLLECTIONS, SKINS, type Offer } from '../src/arena/skins.ts'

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

function game(t: TestContext, peerCrates = true) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 })
  const { db, sql } = database()
  t.after(() => sql.close())
  const hall = new TradeHall(db)
  const issue = (user: Tab, message: TradeOrder) => hall.message(user, JSON.stringify(message))
  function join(username: string, session = username + '-private') {
    const tab = new Tab()
    sql.prepare("INSERT OR IGNORE INTO accounts(id, username, username_key, password_hash, created_at, coins) VALUES (?,?,?,'test',1,700)")
      .run(username, username, username.toLowerCase())
    sql.prepare('INSERT OR IGNORE INTO sessions(digest, account_id, expires_at) VALUES (?,?,999999)').run(session, username)
    hall.open(tab, { username, session, crates: username !== 'Ada' || peerCrates })
    assert.deepEqual(tab.messages[0], { t: 'ready', username })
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

test('a full catalog fits in one offer and oversized messages still close the socket', async t => {
  const { a, b, start, offer, sql, hall } = game(t)
  const grant = sql.prepare("INSERT OR REPLACE INTO skin_inventory VALUES ('Blackfin',?,2147483647)")
  const ids = [...SKINS.map(s => s.id), ...COLLECTIONS.map(crateId)]
  for (const id of ids) grant.run(id)
  const items = Object.fromEntries(ids.map(id => [id, 2147483647]))
  await start()
  await offer(a, { coins:0, items })
  assert.deepEqual(b.state.receive.items, items)
  await hall.message(a, ' '.repeat(10241))
  assert.equal(a.readyState, 3)
})

test('an outgoing invitation stays with its sender tab and outsiders cannot control it', async t => {
  const { a, b, hall, join, issue, invite } = game(t)
  const second = join('Blackfin'), c = join('Anchor')
  const id = await invite()
  assert.deepEqual(second.messages, [{ t: 'ready', username: 'Blackfin' }])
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

test('incoming invitations reach older and newer tabs and reopen with the same ID and deadline', async t => {
  const { a, b, join, issue, invite } = game(t)
  const hidden = join('Ada')
  const id = await invite()
  const incoming = b.last
  assert.deepEqual(hidden.last, incoming)
  t.mock.timers.tick(5000)
  const late = join('Ada', 'Ada-second-session')
  assert.deepEqual(late.messages, [{ t: 'ready', username: 'Ada' }, incoming])
  // Both opening Trade and inviting back should reveal the pending request.
  for (const request of [{ t: 'sync' }, { t: 'invite', username: 'Blackfin' }] as const) {
    const count = b.messages.length
    await issue(b, request)
    assert.deepEqual(b.messages.slice(count), [incoming])
  }
  await issue(late, { t: 'cancel', id })
  for (const tab of [a, b, hidden, late])
    assert.deepEqual(tab.last, { t: 'cancelled', id, message: 'Invitation declined.' })
})

test('the first recipient tab to accept owns the trade while stale siblings cannot cancel it', async t => {
  const { a, b, hall, join, invite, issue, offer, confirm, receipts } = game(t)
  const sibling = join('Ada')
  const id = await invite()
  await Promise.all([b, sibling].map(tab => issue(tab, { t: 'accept', id })))
  const recipients = [b, sibling]
  const winners = recipients.filter(tab => tab.messages.some(m => m.t === 'state'))
  assert.equal(winners.length, 1)
  const winner = winners[0], other = recipients.find(tab => tab !== winner)!
  assert.equal(winner.state.id, id)
  assert.equal(a.messages.filter(m => m.t === 'state').length, 1)
  assert.deepEqual(other.messages.find(m => m.t === 'cancelled'), {
    t: 'cancelled', id, message: 'Trade accepted in another tab.',
  })
  await issue(other, { t: 'sync' })
  assert.match(JSON.stringify(other.last), /another tab/i)
  for (const action of ['accept', 'cancel'] as const) {
    await issue(other, { t: action, id })
    const reply = other.last
    assert.ok(reply.t === 'error' && /no longer active in this tab/i.test(reply.message))
  }
  await offer(a, blade)
  assert.equal(other.messages.some(m => m.t === 'state'), false)
  hall.close(other)
  await offer(winner, pay)
  await confirm(a)
  await confirm(winner)
  assert.deepEqual(a.last, { t: 'done', id })
  assert.equal(receipts(), 2)
})

test('a pending invitation survives closing one recipient tab but ends when the last one leaves', async t => {
  const { a, b, hall, join, invite, issue, receipts } = game(t)
  const extra = join('Ada')
  const id = await invite()
  hall.close(extra)
  const replacement = join('Ada')
  assert.deepEqual(replacement.last, b.last)
  hall.close(b)
  await issue(replacement, { t: 'sync' })
  assert.equal(replacement.last.t, 'invite')
  assert.equal(a.last.t, 'invite')
  hall.close(replacement)
  assert.equal(a.messages.at(-1)?.t, 'cancelled')
  const back = join('Ada')
  assert.equal(back.messages.length, 1)
  await issue(a, { t: 'invite', username: 'Ada' })
  const fresh = back.last
  assert.ok(fresh.t === 'invite' && fresh.id !== id)
  await issue(back, { t: 'accept', id })
  assert.equal(back.messages.at(-1)?.t, 'error')
  await issue(back, { t: 'accept', id: fresh.id })
  assert.equal(a.state.id, fresh.id)
  assert.equal(receipts(), 0)
})

test('sender disconnect clears pending invitations on every recipient tab', async t => {
  const { a, b, hall, join, invite } = game(t)
  const id = await invite()
  const late = join('Ada')
  hall.close(a)
  for (const tab of [b, late]) {
    const msg = tab.last
    assert.ok(msg.t === 'cancelled' && msg.id === id)
  }
})

test('a closing recipient socket cannot block a live sibling before its close event arrives', async t => {
  const { a, b, hall, join, invite, issue, offer } = game(t)
  const live = join('Ada')
  const id = await invite()
  b.readyState = 2
  await issue(live, { t: 'accept', id })
  hall.close(b)
  assert.equal(live.state.id, id)
  await offer(a, blade)
  assert.deepEqual(live.state.receive, blade)
})

test('an expired background tab never sees a new invitation for its signed-in sibling', async t => {
  const { b, sql, join, invite, issue } = game(t)
  const expired = join('Ada', 'old-session')
  sql.prepare('UPDATE sessions SET expires_at=0 WHERE digest=?').run(expired.attachment.session)
  const id = await invite()
  await issue(expired, { t: 'sync' })
  assert.equal(expired.messages.some(m => m.t === 'invite'), false)
  await issue(b, { t: 'accept', id })
  assert.equal(b.state.id, id)
})

for (const action of ['accept', 'cancel'] as const) {
  test('a stale session cannot ' + action + ' an invitation for a signed-in sibling', async t => {
    const { a, b, sql, join, invite, issue } = game(t)
    const expired = join('Ada', 'old-session')
    const id = await invite()
    assert.deepEqual(expired.last, b.last)
    sql.prepare('DELETE FROM sessions WHERE digest=?').run(expired.attachment.session)
    await issue(expired, { t: action, id })
    await issue(b, { t: 'accept', id })
    assert.equal(a.state.id, id)
    assert.equal(b.state.id, id)
    assert.equal(expired.messages.some(m => m.t === 'state'), false)
  })
}

test('timers release seats and invitations are rate limited across reconnects', async t => {
  const { a, b, join, issue, invite, start, receipts } = game(t)
  await invite()
  t.mock.timers.tick(29000)
  const late = join('Ada')
  await issue(late, { t: 'sync' })
  t.mock.timers.tick(1000)
  assert.equal(a.last.t, 'cancelled')
  assert.deepEqual(b.last, a.last)
  assert.deepEqual(late.last, a.last)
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

test('sealed crates transfer in mixed offers after both confirm the final stack size', async t => {
  const { a, b, start, offer, confirm, locker, receipts, sql, issue } = game(t)
  sql.exec("INSERT INTO skin_inventory VALUES ('Blackfin','crate:reef',7),('Ada','crate:relic',2)")
  const id = await start()
  assert.equal(a.state.canTradeCrates, true)
  const bad: Offer['items'][] = [{ 'crate:reef': 8 }, { 'crate:reef': 1.5 }, { 'crate:reef': 0 },
    { 'crate:relic': 1 }, { 'crate:unknown': 1 }, { 'crate:__proto__': 1 }]
  for (const items of bad) {
    await offer(a, { coins: 0, items })
    assert.equal(a.last.t, 'error')
    assert.equal(b.state.revision, 0)
  }
  await offer(a, { coins: 0, items: { 'crate:reef': 1 } })
  await offer(b, { coins: 10, items: { 'crate:relic': 2, [pistol]: 1 } })
  await confirm(b)
  const old = b.state.revision
  await offer(a, { coins: 0, items: { 'crate:reef': 5 } })
  assert.equal(b.state.confirmed, false)
  assert.equal(a.state.peerConfirmed, false)
  assert.deepEqual(b.state.receive, { coins: 0, items: { 'crate:reef': 5 } })
  await confirm(b, old)
  assert.equal(b.last.t, 'error')
  await confirm(a)
  assert.equal(receipts(), 0)
  await confirm(b)
  assert.deepEqual(a.last, { t: 'done', id })
  await issue(b, { t: 'recover', id })
  assert.deepEqual(b.last, { t: 'done', id })
  assert.equal(receipts(), 2)
  const [left, right] = await Promise.all([locker(a), locker(b)])
  assert.deepEqual([left.coins, right.coins], [710,690])
  assert.deepEqual([left.crates.reef, right.crates.reef, left.crates.relic, right.crates.relic], [2,5,2,0])
  assert.deepEqual(left.owned, { [knife]: 1, [pistol]: 1 })
  assert.deepEqual(right.owned, { [pistol]: 2 })
  assert.equal(left.last?.drops, undefined)
})

test('one old lobby prevents crate offers in either direction and still permits a skin trade', async t => {
  const { a, b, start, offer, confirm, sql, receipts } = game(t, false)
  sql.exec("INSERT INTO skin_inventory VALUES ('Blackfin','crate:reef',1),('Ada','crate:reef',1)")
  await start()
  for (const sender of [a, b]) {
    assert.equal(sender.state.canTradeCrates, false)
    await offer(sender, { coins: 0, items: { 'crate:reef': 1 } })
    assert.equal(sender.last.t, 'error')
    assert.equal(sender.state.revision, 0)
  }
  await offer(a, blade)
  await offer(b, pay)
  await confirm(a)
  await confirm(b)
  assert.equal(a.last.t, 'done')
  assert.equal(receipts(), 2)
})

test('opening the last offered crate in another tab cancels both legs at settlement', async t => {
  const { a, b, db, sql, start, offer, confirm, receipts, locker } = game(t)
  sql.exec("INSERT INTO skin_inventory VALUES ('Ada','crate:foundry',1)")
  await start()
  await offer(a, pay)
  await offer(b, { coins: 0, items: { 'crate:foundry': 1 } })
  await confirm(a)
  await changeLocker(db, b.attachment.session, {
    id: crypto.randomUUID(), username: 'Ada', kind: 'open', collection: 'foundry', quantity: 1,
  })
  await confirm(b)
  assert.equal(a.last.t, 'cancelled')
  assert.equal(b.last.t, 'cancelled')
  assert.equal(receipts(), 1)
  const left = await locker(a), right = await locker(b)
  assert.equal(left.coins, 700)
  assert.equal(right.coins, 700)
  assert.equal(left.crates.foundry, 0)
  assert.equal(right.crates.foundry, 0)
  assert.equal(right.last?.kind, 'open')
})
