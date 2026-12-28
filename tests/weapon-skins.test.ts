import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './account-db.ts'
import { pack, unpack } from '../src/arena/protocol.ts'
import { fresh } from '../src/arena/sim.ts'
import { GUN_GROUPS } from '../src/arena/catalog.ts'
import { COLLECTIONS, RARITY, SKINS, TIERS, CRATE_PRICE, skinByCode, skinById, type Offer } from '../src/arena/skins.ts'
import { changeLocker, crateTier, readLocker, readOffer, rollCrate, settleTrade, tradeSettled } from '../src/accounts/locker.ts'
import { accountApi } from '../src/accounts/api.ts'
import { digest } from '../src/accounts/auth.ts'
import { CUSTOM_GAME_SITE } from '../src/arena/beijing.ts'
import { MAX_TOTAL } from '../src/shared/account.ts'

const sea = 'breakwater-flint', forge = 'foundry-ada', knife = 'breakwater-knife'
const token = 'a'.repeat(64), alice = digest(token), bob = 'bob-session'
function fixture(coins = 500) {
  const { db, sql } = database(old => {
    for (const [key, name, session] of [['a','Alice',alice],['b','Bob',bob]]) {
      old.prepare("INSERT INTO accounts(id,username,username_key,password_hash,created_at,coins,kills) VALUES (?,?,?,'test',1,?,7)")
        .run(key, name, name.toLowerCase(), coins)
      old.prepare('INSERT INTO sessions(digest,account_id,expires_at) VALUES (?,?,?)').run(session, key, Date.now()+300000)
    }
  })
  const act = (op: object, session = alice) => changeLocker(db, session, {
    id: crypto.randomUUID(), username: session === alice ? 'Alice' : 'Bob', ...op,
  })
  const grant = (skin: string, quantity = 1, owner = 'a') =>
    sql.prepare('INSERT INTO skin_inventory(account_id,skin,quantity) VALUES (?,?,?)').run(owner, skin, quantity)
  const state = (session = alice) => readLocker(db, session)
  function trade(id: string, give: Offer, receive: Offer, revision = 2) {
    return settleTrade(db, id, { username: 'Alice', session: alice, offer: give },
      { username: 'Bob', session: bob, offer: receive }, revision)
  }
  const call = (body?: object, cookie = token, origin = CUSTOM_GAME_SITE as string) =>
    accountApi(new Request(CUSTOM_GAME_SITE + '/api/account/locker', {
      method: body ? 'POST' : 'GET', headers: { Origin: origin, Cookie: '__Host-gw_session=' + cookie,
        'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    }), db, async () => { throw Error('Unexpected password request') })
  return { sql, db, act, grant, state, trade, call }
}

const empty = Object.fromEntries(COLLECTIONS.map(key => [key, 0]))

test('all crates cover the arsenal, all 1,000 tickets and every choice in each tier', () => {
  assert.equal(CRATE_PRICE, 20)
  assert.equal(COLLECTIONS.length, 16)
  assert.equal(SKINS.length, COLLECTIONS.length * 17)
  assert.equal(new Set(SKINS.map(s => s.id)).size, SKINS.length)
  assert.equal(new Set(SKINS.map(s => s.code)).size, SKINS.length)
  assert.equal(new Set(SKINS.map(s => s.name.toLowerCase())).size, SKINS.length)
  assert.deepEqual(TIERS.map(t => RARITY[t].price), [25,45,80,140,null,null])
  assert.deepEqual(TIERS.map(t => RARITY[t].resale), [3,6,20,50,250,1200])
  for (const { price, resale } of Object.values(RARITY)) {
    if (price !== null) assert.ok(resale < price)
  }
  assert.ok(TIERS.reduce((sum, t) => sum + RARITY[t].chance * RARITY[t].resale, 0) < 100 * CRATE_PRICE)
  const tickets = Array.from({length: 1000}, (_, i) => crateTier(i))
  assert.deepEqual(TIERS.map(t => tickets.filter(k => k === t).length), [555,250,120,50,20,5])
  for (const collection of COLLECTIONS) {
    const items = SKINS.filter(s => s.collection === collection)
    assert.ok(items.every(s => (s.weapon === 'knife') === (s.tier === 'knife')))
    assert.deepEqual(new Set(items.map(s => s.weapon)), new Set([...GUN_GROUPS.flatMap(g => [...g.items]), 'knife']))
    assert.deepEqual(TIERS.map(t => items.filter(s => s.tier === t).length), [6,4,3,2,1,1])
    for (const tier of TIERS) {
      const pool = items.filter(s => s.tier === tier)
      for (const [index, item] of pool.entries()) {
        for (const fence of [tickets.indexOf(tier), tickets.lastIndexOf(tier)]) {
          assert.equal(rollCrate(collection, n => {
            if (n === 1000) return fence
            assert.equal(n, pool.length)
            return index
          }), item)
        }
      }
    }
  }
})

test('all 16 guns get the full rarity range and public poses preserve every finish code', () => {
  const guns = GUN_GROUPS.flatMap(g => [...g.items])
  for (const gun of guns)
    assert.deepEqual(TIERS.map(t => SKINS.filter(s => s.weapon === gun && s.tier === t).length), [6,4,3,2,1,0], gun)
  const body = fresh(1, 1, 0, 0)
  for (const s of SKINS) {
    assert.equal(skinById(s.id), s)
    assert.equal(skinByCode(s.code), s)
    const packed = pack({ ...body, gun: s.weapon }, { [s.weapon]: s.id })
    assert.equal(packed[11], s.code)
    assert.equal(unpack(JSON.parse(JSON.stringify(packed))).skin, s.id)
  }
  // Original IDs must still resolve for existing inventories and old clients.
  for (const [offset, key] of [[0, 'breakwater'], [17, 'foundry']] as const)
    for (const [i, weapon] of [...guns, 'knife'].entries())
      assert.equal(skinByCode(offset + i + 1)?.id, key + '-' + weapon)
})

test('every collection can be bought, opened, equipped, traded and sold at the new rates', async t => {
  const { sql, act, state, trade } = fixture(COLLECTIONS.length * CRATE_PRICE)
  const rolls = COLLECTIONS.flatMap(() => [995, 0])
  t.mock.method(crypto, 'getRandomValues', (target: Uint32Array) => {
    target[0] = rolls.shift()!
    return target
  })
  for (const collection of COLLECTIONS) {
    await act({ kind:'buyCrate', collection, quantity:1 })
    const skin = collection + '-knife'
    const receipt = await act({ kind:'open', collection, quantity:1 })
    assert.deepEqual(receipt.drops, [skin])
    assert.equal((await state()).crates[collection], 0)
    await act({ kind:'equip', weapon:'knife', skin })
    assert.equal((await state()).equipped.knife, skin)
    await trade(collection, { coins:0, items:{ [skin]:1 } }, { coins:1, items:{} })
    assert.deepEqual((await state()).equipped, {})
    const op = { id:crypto.randomUUID(), kind:'sell', skin, quantity:1, price:1 }
    const sale = await act(op, bob)
    assert.equal(sale.receive.coins, 1200)
    assert.deepEqual(await act(op, bob), sale)
  }
  assert.equal((await state(bob)).coins, COLLECTIONS.length * (CRATE_PRICE + 1200 - 1))
  assert.deepEqual((await state(bob)).owned, {})
  sql.close()
})

test('resale pays per copy for existing inventory, honors old receipts and prevents wallet overflow', async () => {
  const { sql, act, grant, state } = fixture(0)
  const prior = { id:crypto.randomUUID(), kind:'sell', skin:knife, quantity:1 }
  const { id, ...request } = prior
  const previous = { id, kind:'sell', at:1, give:{ coins:0, items:{ [knife]:1 } }, receive:{ coins:120, items:{} } }
  sql.prepare("INSERT INTO skin_inventory VALUES ('a',?,3)").run(knife)
  sql.prepare("INSERT INTO skin_receipts(account_id,operation,request,result) VALUES ('a',?,?,?)")
    .run(id, JSON.stringify(request), JSON.stringify(previous))
  assert.deepEqual(await act(prior), previous)
  assert.equal((await state()).coins, 120)
  for (const [skin, resale] of [[knife,1200], [forge,250], ['foundry-mako',50], ['breakwater-mako',20]] as const) {
    if (skin !== knife) grant(skin, 2)
    const sale = await act({ kind:'sell', skin, quantity:2, price:0 })
    assert.equal(sale.receive.coins, 2 * resale)
  }
  assert.equal((await state()).coins, 120 + 2 * (1200 + 250 + 50 + 20))
  grant(knife)
  sql.prepare("UPDATE accounts SET coins=? WHERE id='a'").run(MAX_TOTAL - 1199)
  const before = await state()
  await assert.rejects(act({ kind:'sell', skin:knife, quantity:1 }), { status:409 })
  await assert.rejects(act({ kind:'sell', skin:knife, quantity:Math.floor(MAX_TOTAL / 1200) + 1 }), { status:400 })
  assert.deepEqual(await state(), before)
  sql.close()
})

test('20 coins buy a sealed crate that survives login and can be opened once at zero balance', async () => {
  const { sql, db, state, call } = fixture(20)
  assert.deepEqual(await state(), { username: 'Alice', coins: 20, crates: empty, owned: {}, equipped: {} })
  assert.equal(sql.prepare("SELECT kills FROM accounts WHERE id='a'").get()?.kills, 7)
  const buy = { id: crypto.randomUUID(), username:'Alice', kind:'buyCrate', collection:'breakwater', quantity:1, price:0 }
  const [one, two] = await Promise.all([call(buy), call(buy)])
  assert.equal(one.status, 200)
  assert.equal(two.status, 200)
  const result = await one.json()
  assert.deepEqual(result, await two.json())
  assert.deepEqual(result.receipt.give, { coins: 20, items: {} })
  assert.deepEqual(result.receipt.receive, { coins: 0, items: { 'crate:breakwater': 1 } })
  assert.equal(result.receipt.drops, undefined)
  assert.deepEqual(result.locker.owned, {})
  assert.deepEqual(result.locker.crates, { ...empty, breakwater: 1 })
  assert.equal(result.locker.coins, 0)
  assert.equal((await call({ ...buy, collection: 'foundry' })).status, 409)
  assert.equal((await call({ ...buy, quantity: 10 })).status, 409)
  assert.equal((await call({ ...buy, id: crypto.randomUUID() })).status, 409)
  const next = 'b'.repeat(64)
  sql.prepare('UPDATE sessions SET digest=? WHERE digest=?').run(digest(next), alice)
  assert.deepEqual(await readLocker(db, digest(next)), result.locker)
  assert.equal((await call(buy)).status, 401)
  const open = { ...buy, id: crypto.randomUUID(), kind:'open', reward:forge }
  const [first, retry] = await Promise.all([call(open, next), call(open, next)])
  assert.equal(first.status, 200)
  const opened = await first.json()
  assert.deepEqual(await retry.json(), opened)
  const [skin] = opened.receipt.drops
  assert.equal(opened.receipt.drops.length, 1)
  assert.equal(skinById(skin)?.collection, 'breakwater')
  assert.deepEqual(opened.receipt.give, { coins: 0, items: { 'crate:breakwater': 1 } })
  assert.deepEqual(opened.receipt.receive, { coins: 0, items: { [skin]: 1 } })
  assert.deepEqual(opened.locker.owned, { [skin]: 1 })
  assert.deepEqual(opened.locker.crates, empty)
  assert.equal(opened.locker.coins, 0)
  assert.equal((await call({ ...open, id: crypto.randomUUID() }, next)).status, 409)
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM skin_receipts').get()?.n, 2)
  sql.close()
})

test('custom purchases charge once for the whole stack and support consecutive ten-crate openings', async () => {
  const { sql, act, state, call } = fixture(25 * CRATE_PRICE + 7)
  const order = { kind:'buyCrate', collection:'foundry', quantity:23, price:1, username:'Alice', id:crypto.randomUUID() }
  const purchase = await call(order)
  assert.equal(purchase.status, 200)
  const { receipt, locker } = await purchase.json()
  assert.deepEqual(receipt.give, { coins:460, items:{} })
  assert.deepEqual(receipt.receive, { coins:0, items:{ 'crate:foundry':23 } })
  assert.equal(receipt.drops, undefined)
  assert.equal(locker.coins, 47)
  assert.deepEqual(await act(order), receipt)
  await assert.rejects(act({ ...order, quantity:22 }), { status:409 })
  await assert.rejects(act({ ...order, id:crypto.randomUUID(), quantity:3 }), { status:409 })
  assert.deepEqual(await state(), locker)

  await act({ kind:'buyCrate', collection:'foundry', quantity:2 })
  for (const remaining of [15, 5]) {
    const opened = await act({ kind:'open', collection:'foundry', quantity:10 })
    assert.equal(opened.drops?.length, 10)
    const current = await state()
    assert.deepEqual(current.crates, { ...empty, foundry:remaining })
    assert.equal(current.coins, 7)
    assert.equal(Object.values(current.owned).reduce((sum, n) => sum + n, 0), 25 - remaining)
  }
  await assert.rejects(act({ kind:'open', collection:'foundry', quantity:10 }), { status:409 })
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM skin_receipts').get()?.n, 4)
  sql.close()
})

test('ten sealed crates yield ten ordered rolls, stacking duplicates in a single retryable receipt', async t => {
  const { sql, act, state } = fixture(220)
  await act({ kind:'buyCrate', collection:'breakwater', quantity:1 })
  const buy = await act({ kind:'buyCrate', collection:'foundry', quantity:10 })
  assert.equal(buy.give.coins, 200)
  assert.deepEqual((await state()).crates, { ...empty, breakwater:1, foundry:10 })
  // Each roll consumes a tier ticket followed by a choice within that tier.
  // Force alternating exclusive drops without adding any production override.
  const tickets = Array.from({ length: 10 }, (_, i) => i % 2 ? 980 : 995)
  const words = tickets.flatMap(n => [n, 0])
  t.mock.method(crypto, 'getRandomValues', (target: Uint32Array) => {
    assert.ok(words.length)
    target[0] = words.shift()!
    return target
  })
  const open = { id: crypto.randomUUID(), kind:'open', collection:'foundry', quantity:10 }
  const receipt = await act(open)
  assert.deepEqual(receipt.drops, tickets.map(n => n === 995 ? 'foundry-knife' : forge))
  assert.deepEqual(receipt.give, { coins:0, items:{ 'crate:foundry':10 } })
  assert.deepEqual(receipt.receive, { coins:0, items:{ 'foundry-knife':5, [forge]:5 } })
  assert.deepEqual(await act(open), receipt)
  await assert.rejects(act({ ...open, quantity:1 }), { status:409 })
  const result = await state()
  assert.deepEqual(result.crates, { ...empty, breakwater:1 })
  assert.deepEqual(result.owned, receipt.receive.items)
  assert.equal(result.coins, 0)
  assert.deepEqual(result.last, receipt)
  sql.close()
})

test('sealed crates refund 20 coins each and cannot be spent as skins or from another collection', async () => {
  const { sql, act, state, trade } = fixture(200)
  await act({ kind:'buyCrate', collection:'breakwater', quantity:10 })
  const sell = { id: crypto.randomUUID(), kind:'sellCrate', collection:'breakwater', quantity:3, price:500 }
  const refund = await act(sell)
  assert.deepEqual(refund.give, { coins:0, items:{ 'crate:breakwater':3 } })
  assert.deepEqual(refund.receive, { coins:60, items:{} })
  assert.deepEqual(await act(sell), refund)
  const before = await state()
  assert.equal(before.coins, 60)
  assert.deepEqual(before.crates, { ...empty, breakwater:7 })
  for (const kind of ['open', 'sellCrate']) {
    await assert.rejects(act({ kind, collection:'foundry', quantity:1 }), { status:409 })
    await assert.rejects(act({ kind, collection:'breakwater', quantity:10 }), { status:409 })
  }
  const skin = 'crate:breakwater'
  await assert.rejects(act({ kind:'sell', skin, quantity:1 }), { status:400 })
  await assert.rejects(act({ kind:'equip', weapon:'knife', skin }), { status:400 })
  await assert.rejects(trade('forged', { coins:0, items:{ 'crate:fake':1 } }, { coins:20, items:{} }), { status:400 })
  await assert.rejects(trade('oversold', { coins:0, items:{ [skin]:8 } }, { coins:20, items:{} }), { status:409 })
  assert.deepEqual(await state(), before)
  await act({ kind:'sellCrate', collection:'breakwater', quantity:7 })
  assert.equal((await state()).coins, 200)
  assert.equal((await state()).crates.breakwater, 0)
  sql.close()
})

test('invalid crate quantities and collection keys never create a receipt', async () => {
  const { sql, act, state } = fixture()
  const before = await state()
  for (const kind of ['buyCrate', 'sellCrate', 'open']) {
    for (const quantity of [null, 0, -1, 1.1, '1', 2 ** 31, NaN])
      await assert.rejects(act({ kind, collection:'breakwater', quantity }), { status:400 })
    if (kind !== 'open') await assert.rejects(act({ kind, collection:'foundry' }), { status:400 })
    for (const collection of ['pirate', 'crate:foundry', '__proto__', null])
      await assert.rejects(act({ kind, collection, quantity:1 }), { status:400 })
    const quantity = kind === 'open' ? 2 : Math.floor(MAX_TOTAL / CRATE_PRICE) + 1
    await assert.rejects(act({ kind, collection:'foundry', quantity }), { status:400 })
  }
  assert.deepEqual(await state(), before)
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM skin_receipts').get()?.n, 0)
  sql.close()
})

test('legacy instant-open requests may replay a paid receipt but cannot consume a sealed crate', async () => {
  const { sql, act, state } = fixture(40)
  const id = crypto.randomUUID(), old = { kind:'open', collection:'breakwater' }
  const receipt = { id, kind:'open', give:{ coins:20, items:{} }, receive:{ coins:0, items:{ [sea]:1 } }, at:1 }
  sql.prepare("INSERT INTO skin_receipts(account_id,operation,request,result) VALUES ('a',?,?,?)")
    .run(id, JSON.stringify(old), JSON.stringify(receipt))
  await act({ kind:'buyCrate', collection:'breakwater', quantity:1 })
  const saved = await state()
  assert.deepEqual(await act({ ...old, id }), receipt)
  await assert.rejects(act(old), { status:409, message:/refresh/i })
  await assert.rejects(act({ ...old, id, quantity:1 }), { status:409 })
  assert.deepEqual(await state(), saved)
  assert.equal(saved.crates.breakwater, 1)
  assert.deepEqual(saved.owned, { [sea]:1 })
  assert.equal(saved.coins, 0)
  sql.close()
})

test('two tabs cannot buy twice with 20 coins or both open and refund the final sealed crate', async () => {
  const { sql, act, state } = fixture(20)
  const order = { collection:'foundry', quantity:1 }
  const buy = () => act({ ...order, kind:'buyCrate' })
  const buys = await Promise.allSettled([buy(), buy()])
  assert.equal(buys.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal((await state()).crates.foundry, 1)
  const race = await Promise.allSettled([act({ ...order, kind:'open' }), act({ ...order, kind:'sellCrate' })])
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1)
  const opened = race[0].status === 'fulfilled'
  const result = await state()
  assert.equal(result.crates.foundry, 0)
  assert.equal(result.coins, opened ? 0 : 20)
  assert.deepEqual(Object.values(result.owned), opened ? [1] : [])
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM skin_receipts').get()?.n, 2)
  sql.close()
})

test('shop restrictions, invalid inputs and origin checks leave the wallet intact', async () => {
  const { sql, act, state, call } = fixture()
  const req = { username:'Alice', id:crypto.randomUUID(), kind:'buy', skin:sea }
  assert.equal((await call(undefined,'')).status, 401)
  assert.equal((await call(req, token, 'https://elsewhere.example')).status, 403)
  assert.equal((await call({ ...req, username:'Bob' })).status, 401)
  for (const bad of [
    {kind:'buy',skin:knife}, {kind:'buy',skin:forge}, {kind:'buy',skin:'__proto__'},
    {kind:'open',collection:'pirate'}, {kind:'equip',weapon:'flint',skin:knife},
    {kind:'equip',weapon:'bomb',skin:null}, {kind:'sell',skin:sea,quantity:-1}, {kind:'sell',skin:sea,quantity:1.2},
  ]) await assert.rejects(act(bad), { status: 400 })
  await assert.rejects(act({kind:'equip',weapon:'flint',skin:sea}), { status: 409 })
  await assert.rejects(act({kind:'sell',skin:sea,quantity:1}), { status: 409 })
  for (const bad of [NaN, Infinity, -1, 0.5, 2**31, '1', null]) {
    assert.throws(() => readOffer({coins:bad,items:{}}), { status: 400 })
    assert.throws(() => readOffer({coins:0,items:{[knife]:bad}}), { status: 400 })
  }
  assert.throws(() => readOffer({coins:0, items:{toString:1}}), { status: 400 })
  assert.deepEqual((await state()).owned, {})
  assert.equal((await state()).coins, 500)
  sql.close()
})

test('regular purchases, duplicate sales and last-copy removal preserve the right selection', async () => {
  const { sql, act, state } = fixture()
  for (let i = 0; i < 3; i++) await act({kind:'buy',skin:sea,price:0})
  await act({kind:'equip',weapon:'flint',skin:sea})
  const sale = { id:crypto.randomUUID(), kind:'sell',skin:sea,quantity:2 }
  const receipt = await act(sale)
  assert.deepEqual(await act(sale), receipt)
  assert.equal(receipt.receive.coins,6)
  assert.equal((await state()).coins, 431)
  assert.equal((await state()).equipped.flint,sea)
  await act({kind:'sell',skin:sea,quantity:1})
  const result = await state()
  assert.deepEqual(result.equipped,{})
  assert.deepEqual(result.owned,{})
  assert.equal(result.coins,434)
  sql.close()
})

const blade = {coins:0, items:{[knife]:1}}, payment = {coins:500, items:{}}

test('settle the exact reviewed knife sale once, recover the receipt and keep private state out of it', async () => {
  const { sql, db, act, grant, state, trade } = fixture()
  grant(knife)
  await act({kind:'equip',weapon:'knife',skin:knife})
  const id = crypto.randomUUID()
  await Promise.all([trade(id,blade,payment),trade(id,blade,payment)])
  assert.ok(await tradeSettled(db,id,alice))
  assert.ok(await tradeSettled(db,id,bob))
  assert.equal(await tradeSettled(db,id,'unrelated'),false)
  await assert.rejects(trade(id,blade,payment,3), {status:409})
  const seller = await state(), buyer = await state(bob)
  assert.equal(seller.coins,1000)
  assert.equal(buyer.coins,0)
  assert.deepEqual(seller.equipped,{})
  assert.deepEqual(buyer.equipped,{})
  assert.deepEqual(seller.owned,{})
  assert.deepEqual(buyer.owned,{[knife]:1})
  assert.equal(seller.last?.peer,'Bob')
  assert.equal(buyer.last?.peer,'Alice')
  assert.ok(!JSON.stringify(seller.last).includes(bob))
  assert.equal(sql.prepare("SELECT count(*) n FROM skin_receipts WHERE settlement IS NOT NULL").get()?.n,1)
  sql.close()
})

test('mixed exchange deducts gross amounts, keeps an equipped duplicate and never equips the received items', async () => {
  const { sql, act, grant, state, trade } = fixture()
  grant(knife,3)
  grant(sea)
  grant(forge,1,'b')
  await act({kind:'equip',weapon:'knife',skin:knife})
  await trade('trade-a',{coins:40,items:{[knife]:2,[sea]:1}},{coins:15,items:{[forge]:1}})
  const a = await state(), b = await state(bob)
  assert.equal(a.coins,475)
  assert.equal(b.coins,525)
  assert.deepEqual(a.owned,{[knife]:1,[forge]:1})
  assert.deepEqual(a.equipped,{knife})
  assert.deepEqual(b.owned,{[knife]:2,[sea]:1})
  assert.deepEqual(b.equipped,{})
  sql.close()
})

test('insufficient items or funds, wallet overflow and expired sessions roll back BOTH legs', async () => {
  for (const issue of ['missing','insufficient','expired','full']) {
    const { sql, grant, state, trade } = fixture()
    grant(knife)
    if (issue === 'expired') sql.exec("UPDATE sessions SET expires_at=0 WHERE account_id='b'")
    if (issue === 'full') sql.exec("UPDATE accounts SET coins=2147483647 WHERE id='a'")
    const before = await state()
    const give = issue === 'missing' ? {coins:5,items:{[sea]:1}} : issue === 'insufficient' ? {coins:501,items:{}} : payment
    await assert.rejects(trade('rejected',blade,give), {status:issue === 'expired' ? 401 : 409})
    assert.deepEqual(await state(),before)
    assert.equal(sql.prepare("SELECT coins FROM accounts WHERE id='b'").get()?.coins,500)
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM skin_receipts').get()?.n,0)
    sql.close()
  }
})

test('two tabs compete for the same balance and a sale races a trade for the same copy', async () => {
  const { sql, act, grant, state, trade } = fixture(25)
  const buys = await Promise.allSettled([act({kind:'buy',skin:sea}),act({kind:'buy',skin:sea})])
  assert.equal(buys.filter(r => r.status === 'fulfilled').length,1)
  grant(knife)
  const race = await Promise.allSettled([act({kind:'sell',skin:knife,quantity:1}),trade('race',blade,{coins:25,items:{}})])
  assert.equal(race.filter(r => r.status === 'fulfilled').length,1)
  const sold = race[0].status === 'fulfilled'
  assert.equal((await state()).coins,sold ? 1200 : 25)
  assert.equal((await state(bob)).coins,sold ? 25 : 0)
  assert.equal((await state(bob)).owned[knife],sold ? undefined : 1)
  sql.close()
})

test('a sealed stack can trade for coins once and only the recipient can open it', async t => {
  const { sql, act, state, trade } = fixture(500)
  t.after(() => sql.close())
  await act({ kind: 'buyCrate', collection: 'breakwater', quantity: 10 })
  const give = { coins: 0, items: { 'crate:breakwater': 10 } }
  const pay = { coins: 150, items: {} }
  await trade('sealed', give, pay)
  await trade('sealed', give, pay)
  const [from, to] = await Promise.all([state(), state(bob)])
  assert.deepEqual([from.coins, to.coins], [450, 350])
  assert.deepEqual([from.crates.breakwater, to.crates.breakwater], [0, 10])
  assert.deepEqual(to.owned, {})
  assert.deepEqual(to.last?.receive, give)
  assert.equal(to.last?.drops, undefined)
  await assert.rejects(act({ kind: 'open', collection: 'breakwater', quantity: 1 }), { status: 409 })
  const opened = await act({ kind: 'open', collection: 'breakwater', quantity: 10 }, bob)
  assert.equal(opened.drops?.length, 10)
  assert.ok(opened.drops?.every(id => skinById(id)?.collection === 'breakwater'))
  assert.equal((await state(bob)).crates.breakwater, 0)
})

test('all known crate IDs can swap while unknown keys and non-whole amounts are refused', async t => {
  const { sql, state, grant, trade } = fixture()
  t.after(() => sql.close())
  for (const id of ['crate:', 'crate:BREAKWATER', 'crate:breakwater ', 'crate:constructor', 'crate:reef:1', 'reef'])
    assert.throws(() => readOffer({ coins: 0, items: { [id]: 1 } }), { status: 400 })
  for (const qty of [-1, 0, .5, MAX_TOTAL + 1, '2', null])
    assert.throws(() => readOffer({ coins: 0, items: { 'crate:reef': qty } }), { status: 400 })
  const left: Offer = { coins: 0, items: {} }, right: Offer = { coins: 0, items: {} }
  for (const [i, key] of COLLECTIONS.entries()) {
    const id = 'crate:' + key
    grant(id, 3, i % 2 ? 'a' : 'b')
    const offer = i % 2 ? left : right
    offer.items[id] = 2
  }
  await trade('swap', left, right)
  const [a, b] = await Promise.all([state(), state(bob)])
  for (const [i, key] of COLLECTIONS.entries()) {
    assert.equal(a.crates[key], i % 2 ? 1 : 2)
    assert.equal(b.crates[key], i % 2 ? 2 : 1)
  }
  assert.deepEqual(a.owned, {})
  assert.deepEqual(b.owned, {})
})
