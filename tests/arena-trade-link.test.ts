import test from 'node:test'
import assert from 'node:assert/strict'
import { TradeLink } from '../src/arena/client/trade-link.ts'
import type { TradeOrder, TradeState, TradeUpdate } from '../src/arena/trade.ts'

class Socket {
  static OPEN = 1
  static latest: Socket
  readyState = Socket.OPEN
  orders: TradeOrder[] = []
  onclose?: (e: { code: number }) => void
  onmessage?: (e: { data: string }) => void
  constructor() { Socket.latest = this }
  send(data: string) { this.orders.push(JSON.parse(data)) }
  receive(m: TradeUpdate) { this.onmessage!({ data: JSON.stringify(m) }) }
  close() { this.readyState = 3 }
}

const state: TradeState = {
  t: 'state', id: 'test-negotiation', revision: 2, peer: 'Skiff', expires: 5000,
  give: { coins: 500, items: {} }, receive: { coins: 0, items: { 'foundry-knife': 1 } },
  peerConfirmed: true, confirmed: false,
}
const ready = { t: 'ready', username: 'Reef' } as const
const confirm = { t: 'confirm', id: state.id, revision: 2 } as const

test('a lost simultaneous confirmation recovers the receipt without replaying an exchange', t => {
  const storage = new Map<string, string>()
  let reconnect: (() => void) | undefined
  const globals = {
    sessionStorage: { setItem: storage.set.bind(storage), removeItem: storage.delete.bind(storage),
      getItem: storage.get.bind(storage) },
    location: { href: 'http://localhost/fps/', protocol: 'http:' },
    WebSocket: Socket,
    window: { setInterval() { return 0 }, setTimeout(fn: () => void) { reconnect = fn; return 0 } },
  }
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const link = new TradeLink()
  link.setUser(ready.username)
  const first = Socket.latest
  first.receive(ready)
  assert.ok(link.send(confirm))
  // The peer's acknowledgement from this revision crosses our own confirm.
  first.receive(state)
  first.onclose!({ code: 1006 })
  reconnect!()
  const second = Socket.latest
  second.receive(ready)
  assert.deepEqual(second.orders, [{ t: 'recover', id: state.id }])
  second.receive({ t: 'unknown', id: state.id })
  reconnect!()
  assert.deepEqual(second.orders.at(-1), { t: 'recover', id: state.id })
  second.receive({ t: 'done', id: state.id })
  assert.equal(storage.size, 0)
  assert.equal(second.orders.filter(o => o.t === 'confirm').length, 0)

  // Editing the terms really does invalidate the original confirmations.
  link.send(confirm)
  second.receive({ ...state, revision: 3, peerConfirmed: false })
  assert.equal(storage.size, 0)
  link.setUser(undefined)
})
