// A real, local Worker, D1 and the shared trade Durable Object. Use fresh
// empty accounts. Tests in trading.test.ts exercise funded settlements.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import type { TradeOrder, TradeUpdate } from '../src/arena/trade.ts'

const base = new URL(process.env.GAME_URL ?? 'http://127.0.0.1:8787')
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use local Wrangler only')
const url = new URL('/api/account/trade-socket', base)
url.searchParams.set('crates', '1')
url.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
const sockets: WebSocket[] = []

async function account(action: 'register' | 'logout', cookie = '') {
  const username = 'barter_' + randomBytes(5).toString('hex')
  const res = await fetch(new URL('/api/account/' + action, base), {
    method: 'POST', redirect: 'error', headers: { Origin: base.origin, Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(action === 'register' ? { username, password: randomBytes(20).toString('hex') } : {}),
  })
  assert.equal(res.status, 200, action)
  return { username, cookie: res.headers.get('Set-Cookie')!.split(';')[0] }
}
async function refused(cookie: string, origin: string, expected: number) {
  const result = await new Promise<number>((resolve, reject) => {
    const ws = new WebSocket(url, { origin, headers: { Cookie: cookie }, handshakeTimeout: 5000 })
    sockets.push(ws)
    ws.on('open', () => resolve(101))
    ws.on('unexpected-response', (_, res) => {
      res.resume()
      resolve(res.statusCode!)
      ws.terminate()
    })
    ws.on('error', reject)
  })
  assert.equal(result, expected)
}
async function connect({ username, cookie }: { username: string; cookie: string }) {
  const socket = new WebSocket(url, { origin: base.origin, headers: { Cookie: cookie }, handshakeTimeout: 5000 })
  sockets.push(socket)
  const messages: TradeUpdate[] = []
  let failed: Error | undefined, pong = false
  socket.on('error', error => { failed = error })
  socket.on('message', data => {
    const raw = data.toString()
    if (raw === 'pong') { pong = true; return }
    assert.doesNotMatch(raw, /"(session|account_id|cookie|owned|equipped|wallet)"/)
    messages.push(JSON.parse(raw))
  })
  const send = (order: TradeOrder) => socket.send(JSON.stringify(order))
  async function receive<T extends TradeUpdate['t']>(t: T) {
    const until = Date.now() + 5000
    while (!messages.length && Date.now() < until && !failed) await wait(10)
    if (failed) throw failed
    const result = messages.shift()
    assert.equal(result?.t, t, 'expected ' + t + ' for ' + username + ' but got ' + JSON.stringify(result))
    return result as Extract<TradeUpdate, { t: T }>
  }
  assert.equal((await receive('ready')).username, username)
  socket.send('ping')
  for (let i = 0; i < 100 && !pong; i++) await wait(10)
  assert.ok(pong)
  return { socket, send, receive }
}

try {
  const first = await account('register'), second = await account('register')
  await refused('', base.origin, 401)
  await refused(first.cookie, '', 403)
  await refused(first.cookie, 'https://example.org', 403)
  const a = await connect(first), b = await connect(second), extra = await connect(first)
  const mirror = await connect(second)
  async function invite() {
    a.send({ t: 'invite', username: second.username.toUpperCase() })
    const sent = await a.receive('invite')
    assert.equal(sent.peer, second.username)
    const incoming = { ...sent, incoming: true, peer: first.username }
    assert.deepEqual(await b.receive('invite'), incoming)
    assert.deepEqual(await mirror.receive('invite'), incoming)
    return incoming
  }
  const pending = await invite()
  extra.send({ t: 'invite', username: second.username })
  await extra.receive('error')
  b.send({ t: 'sync' })
  assert.deepEqual(await b.receive('invite'), pending)
  b.send({ t: 'invite', username: first.username })
  assert.deepEqual(await b.receive('invite'), pending)
  b.send({ t: 'cancel', id: pending.id })
  await a.receive('cancelled')
  await b.receive('cancelled')
  await mirror.receive('cancelled')
  const incoming = await invite(), { id } = incoming
  const late = await connect(second)
  assert.deepEqual(await late.receive('invite'), incoming)
  b.send({ t: 'accept', id })
  const { revision, canTradeCrates } = await a.receive('state')
  assert.equal(canTradeCrates, true)
  assert.equal((await b.receive('state')).revision, revision)
  a.send({ t: 'offer', id, revision, offer: { coins: 0, items: { 'crate:foundry': 1 } } })
  assert.match((await a.receive('error')).message, /crates/)
  for (const tab of [mirror, late]) {
    assert.deepEqual(await tab.receive('cancelled'), { t: 'cancelled', id, message: 'Trade accepted in another tab.' })
    tab.send({ t: 'sync' })
    assert.match((await tab.receive('error')).message, /another tab/i)
    tab.send({ t: 'cancel', id })
    assert.match((await tab.receive('error')).message, /no longer active in this tab/i)
    tab.socket.close()
  }
  a.send({ t: 'offer', id, revision, offer: { coins: 2, items: {} } })
  assert.match((await a.receive('error')).message, /coins/)
  a.send({ t: 'offer', id, revision, offer: { coins: 0, items: { 'breakwater-knife': 1 } } })
  await a.receive('error')
  b.socket.close()
  await a.receive('cancelled')
  const absent = 'gone_' + randomBytes(5).toString('hex')
  for (let i = 0; i < 3; i++) {
    a.send({ t: 'invite', username: absent })
    await a.receive('error')
  }
  extra.send({ t: 'invite', username: second.username })
  assert.match((await extra.receive('error')).message, /Too many/)
  const next = await connect(second)
  next.send({ t: 'invite', username: first.username })
  const sent = await next.receive('invite')
  for (const tab of [a, extra])
    assert.deepEqual(await tab.receive('invite'), { ...sent, incoming: true, peer: second.username })
  await account('logout', first.cookie)
  await next.receive('cancelled')
  await refused(first.cookie, base.origin, 401)
  console.log('Passed local trade checks for origin, multi-tab invites, late join, sync, stale replies, invalid offers, disconnect, limits and logout.')
} finally {
  for (const socket of sockets) socket.close()
}
