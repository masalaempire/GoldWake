import type { TradeOrder, TradeUpdate } from '../trade.ts'

// This socket only exists in the online lobby. A saved trade UUID is a
// receipt lookup, never permission to replay an offer or a confirmation.
export class TradeLink {
  private socket?: WebSocket
  private username?: string
  private retry = 0
  private backoff = 1000
  private ping = 0
  private poll = 0
  private pending = ''
  private revision = -1
  connected = false
  onStatus: (connected: boolean, signedOut: boolean) => void = () => {}
  onMessage: (message: TradeUpdate) => void = () => {}

  private remember(id: string, revision = -1) {
    this.pending = id
    this.revision = revision
    clearTimeout(this.poll)
    const key = 'gw:trade:' + this.username
    if (id) sessionStorage.setItem(key, id)
    else sessionStorage.removeItem(key)
  }
  setUser(username?: string) {
    if (this.username === username) return
    clearTimeout(this.retry)
    clearTimeout(this.poll)
    clearInterval(this.ping)
    this.socket?.close()
    this.socket = undefined
    this.connected = false
    this.username = username
    this.backoff = 1000
    this.pending = username ? sessionStorage.getItem('gw:trade:' + username) ?? '' : ''
    this.revision = -1
    if (username) this.connect()
  }
  send(message: TradeOrder) {
    if (!this.connected || this.socket?.readyState !== WebSocket.OPEN) return false
    if (message.t === 'confirm') this.remember(message.id, message.revision)
    this.socket.send(JSON.stringify(message))
    return true
  }
  private reconnect() {
    this.retry = window.setTimeout(() => this.connect(), this.backoff)
    this.backoff = Math.min(30000, this.backoff * 2)
  }
  private connect() {
    const url = new URL('/api/account/trade-socket', location.href)
    url.searchParams.set('crates', '1')
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    let ws: WebSocket
    try { ws = this.socket = new WebSocket(url) }
    catch { this.onStatus(false, false); return this.reconnect() }
    let heard = Date.now()
    ws.onclose = e => {
      if (ws !== this.socket) return
      this.socket = undefined
      clearInterval(this.ping)
      clearTimeout(this.poll)
      this.connected = false
      this.onStatus(false, e.code === 4001)
      if (this.username && !this.socket) this.reconnect()
    }
    ws.onmessage = event => {
      if (ws !== this.socket) return
      heard = Date.now()
      if (event.data === 'pong') return
      const m: TradeUpdate = JSON.parse(event.data)
      if (m.t === 'ready') {
        if (m.username !== this.username) return ws.close(4001, 'Account changed')
        this.connected = true
        this.backoff = 1000
        this.onStatus(true, false)
        if (this.pending) this.send({ t: 'recover', id: this.pending })
        return
      }
      if (m.t === 'settling' || m.t === 'unknown') {
        this.remember(m.id)
        this.poll = window.setTimeout(() => this.send({ t: 'recover', id: m.id }), 1800)
      } else if ('id' in m && m.id === this.pending) {
        // The peer's confirmation can arrive while ours is still in
        // flight. Only a new revision invalidates our pending consent.
        if (m.t === 'done' || m.t === 'cancelled' || (m.t === 'state' && m.revision > this.revision))
          this.remember('')
      }
      this.onMessage(m)
    }
    this.ping = window.setInterval(() => {
      if (Date.now() - heard > 50000) ws.close()
      else if (this.connected && ws.readyState === WebSocket.OPEN) ws.send('ping')
    }, 20000)
  }
}
