import { candidate, fastest } from '../../cloudflare/routes.ts'
import { ConnectionTiming } from '../../cloudflare/timing.ts'
import { arenaMode, beijingRoom, courseForRoom, localCode, localRoom, newLocalRoom, northeastRoom, quickRoom, withMode, type ArenaMode, type ArenaRegion, type Course, type Size } from '../catalog.ts'
import { decode, FPS_VERSION, type Effect, type Order, type Score, type Snapshot } from '../protocol.ts'
import { LanLog } from './lan-log.ts'
import { LocalLink, unavailable, type GameSocket } from './local.ts'
import { arenaSocketUrl, regionRooms } from './regions.ts'
import { CUSTOM_GAME_SITE, isGameSite } from '../beijing.ts'
import type { Rules } from '../rules.ts'
import { readLoadout, type Loadout } from '../skins.ts'

declare const ARENA_REGIONS: boolean
export const cloud = ARENA_REGIONS
type Selection = { mode?: ArenaMode; course?: Course; code: string; name: string; size: Size; side?: number; region?: ArenaRegion; hosting?: boolean; hostIP?: string; rules?: Rules; ticket?: string }

export function invite(code: string, size: Size) {
  const u = new URL('/fps/', location.href)
  u.searchParams.set('room', code)
  u.searchParams.set('size', String(size))
  return u.href
}
function open(code: string, size: Size, create = false, viaSite = false) {
  return new WebSocket(arenaSocketUrl(location.href, cloud, code, size, create, viaSite))
}

export class Connection {
  lanLog?: LanLog
  timing = new ConnectionTiming()
  roster: Score[] = []
  ping = 0
  id = 0
  connected = false
  tracking = false
  equipped?: Loadout
  url = ''
  room = ''
  hosting = false
  private viaSite = false
  inviteReady = true
  get local() { return localRoom(this.room) }
  get regionLabel() {
    if (!cloud || this.local) return ''
    if (beijingRoom(this.room)) return this.viaSite ? 'Beijing · Relay' : 'Beijing'
    if (northeastRoom(this.room)) return 'NEA'
    return ''
  }
  get relayed() { return this.ws instanceof LocalLink && this.ws.relayed }
  get localRoute() {
    if (this.relayed) return 'Relay'
    if (this.hosting && (this.tabCount || this.relayCount)) return 'Host'
    return this.ws instanceof LocalLink && !this.hosting ? this.ws.directRoute : 'LAN'
  }
  get tabCount() { return this.ws instanceof LocalLink ? this.ws.tabCount : 0 }
  get relayCount() { return this.ws instanceof LocalLink ? this.ws.relayCount : 0 }
  get pin() { return this.local ? localCode(this.room) : '' }
  get route() {
    if (!cloud) return 'Local server'
    if (this.relayed) return 'Local game · Internet relay'
    if (this.hosting && (this.tabCount || this.relayCount)) {
      return 'Hosting' + (this.tabCount ? ' · ' + this.tabCount + ' on this device' : '') +
        (this.relayCount ? ' · ' + this.relayCount + ' via relay' : '')
    }
    if (this.local) return this.hosting ? 'Local Wi-Fi · Hosting' : 'Local Wi-Fi · ' + this.localRoute
    if (beijingRoom(this.room)) return this.viaSite ? 'Beijing · via Cloudflare' : 'Beijing · Direct'
    if (northeastRoom(this.room)) return 'NEA · Northeast Asia'
    if (this.room.startsWith('P')) return 'Asia Pacific requested'
    if (this.room.startsWith('S')) return 'Southeast Asia requested'
    return 'Cloudflare · Auto'
  }
  get relayReason() { return this.ws instanceof LocalLink ? this.ws.relayReason : '' }
  onStatus: (text: string, error: boolean) => void = () => {}
  onFrame: (msg: Snapshot, reset: boolean) => void = () => {}
  onEffect: (msg: Effect) => void = () => {}
  onCredit: (coins: number) => void = () => {}
  playTicket?: () => Promise<string | undefined>
  onError: (message: string) => void = () => {}
  private ws?: GameSocket
  private attempt?: AbortController
  private timer = 0
  private resume = ''
  private received = 0
  private lost = 0
  private sent = new Map<number, number>()
  private hitTimes: number[] = []

  get confirmation() {
    const sorted = this.hitTimes.slice().sort((a, b) => a - b)
    return sorted.length ? Math.round(sorted[Math.floor(sorted.length / 2)]) : 0
  }
  send(m: Order) {
    if (!this.connected || this.ws?.readyState !== 1) return false
    if (m.t === 'input') {
      const now = performance.now()
      this.timing.record(m.i.n, now)
      this.sent.set(m.i.n, now)
      if (this.sent.size > 96) this.sent.delete(this.sent.keys().next().value!)
      if (this.ws instanceof LocalLink && this.ws.sendInput(m.i)) return true
    }
    this.ws.send(JSON.stringify(m))
    return true
  }
  leave() {
    this.attempt?.abort()
    clearTimeout(this.timer)
    const ws = this.ws
    this.ws = undefined
    this.resume = ''
    this.connected = false
    this.tracking = false
    this.equipped = undefined
    this.id = this.lost = this.ping = 0
    this.sent.clear()
    this.hitTimes = []
    this.roster = []
    this.room = ''
    this.viaSite = false
    this.hosting = false
    this.inviteReady = true
    if (ws?.readyState === 1) ws.send('{"t":"leave"}')
    ws?.close(1000)
  }
  async join(params: Selection) {
    this.leave()
    const { size, mode = arenaMode(params.code), course = courseForRoom(params.code) } = params
    const attempt = this.attempt = new AbortController()
    let code = params.code, socket: WebSocket | undefined
    this.hosting = params.hosting = code === 'LOCAL'
    if (this.hosting) code = newLocalRoom(mode, course)
    this.lanLog = cloud && localRoom(code) ? new LanLog(this.hosting) : undefined
    if (this.lanLog) {
      const visibility = () => this.lanLog?.add(document.hidden ? 'Game tab hidden' : 'Game tab visible')
      visibility()
      document.addEventListener('visibilitychange', visibility, { signal: attempt.signal })
    }
    if (ARENA_REGIONS && (!code || (quickRoom(code) && params.region))) {
      const rooms = regionRooms(params.region ?? 'BJ', mode, !!code, course)
      code = rooms[0]
      if (rooms.length > 1) {
        this.onStatus('Measuring routes…', false)
        const winner = await fastest(rooms, attempt.signal, 4, room => open(room, size), 8500)
        if (attempt.signal.aborted) { winner.socket?.close(); return }
        code = winner.code
        socket = winner.socket
      }
    }
    code ||= withMode(candidate('P'), mode, course)
    this.room = code
    this.url = invite(code, size)
    let ticket: string | undefined
    if (cloud && beijingRoom(code)) {
      try { ticket = await this.playTicket?.() }
      catch (error) {
        socket?.close()
        if (!attempt.signal.aborted) this.onStatus((error as Error).message, true)
        return
      }
    }
    if (attempt.signal.aborted) { socket?.close(); return }
    this.attach({ ...params, code, ticket }, socket)
  }
  private attach(params: Selection, initial?: WebSocket, retry = 0) {
    const { name, side, code, size } = params
    const local = ARENA_REGIONS && localRoom(code)
    const beijing = ARENA_REGIONS && beijingRoom(code)
    this.onStatus(this.resume ? 'Reconnecting…' : local ? params.hosting ? 'Opening room…' : 'Finding host…' :
      this.viaSite ? 'Trying Beijing via Cloudflare…' :
      this.regionLabel ? 'Connecting to ' + this.regionLabel + '…' : 'Connecting…', false)
    // Only retry the transport before joining. A rejected join or a lost
    // in-game connection must never allocate a second seat on the server.
    const throughSite = () => {
      clearTimeout(this.timer)
      const previous = this.ws
      this.ws = undefined
      if (previous && previous.readyState < 2) previous.close()
      this.viaSite = true
      this.attach(params, undefined, retry)
    }
    let ws: GameSocket
    try {
      ws = this.ws = local
        ? new LocalLink(this.lanLog!, code, !!params.hosting, available => { this.inviteReady = available },
          message => { if (ws === this.ws) this.onStatus(message, false) }, !!this.resume, params.hostIP)
        : initial?.readyState === 1 ? initial : open(code, size, !!params.hosting && !this.resume, this.viaSite)
    } catch (error) {
      if (!beijing) throw error
      if (!this.viaSite) return throughSite()
      this.leave()
      return this.onStatus('The browser could not open a Beijing connection. Reload the page or try Auto.', true)
    }
    this.received = performance.now()
    this.timing = new ConnectionTiming()
    let first = true, lastFrame = -1, lastAck = -1, joined = false
    const fail = (reason: string) => {
      if (ws !== this.ws) return
      this.leave()
      this.onStatus(reason, true)
    }
    const recover = (reason?: string, closeCode?: number) => {
      if (ws !== this.ws) return
      if (beijing && !this.viaSite && !joined) return throughSite()
      const now = performance.now()
      // The host can briefly disappear after transport setup but before
      // the first seat is granted. Retry the same invitation once.
      if (local && !params.hosting && !this.resume && !retry && ws.readyState === 3 && this.received + 12000 > now) {
        clearTimeout(this.timer)
        this.ws = undefined
        this.onStatus('Retrying room…', false)
        this.timer = window.setTimeout(() => this.attach(params, undefined, 1), 650)
        return
      }
      this.lost ||= now
      if (!this.resume || now - this.lost > 9500 || (local && params.hosting))
        return fail(local ? reason || unavailable : beijing
          ? this.resume ? 'Beijing connection lost. Rejoin using your invite.'
            : joined ? 'Beijing connected but the room did not respond. Retry the same room.'
            : !isGameSite(location.origin) ? 'This site is not enabled for Beijing. Open ' + CUSTOM_GAME_SITE + '/fps/'
            : closeCode ? 'Beijing connection failed. The website socket closed before joining (code ' + closeCode + '). Retry or choose Auto.'
            : 'Beijing connection failed. The website took too long to respond. Retry or choose Auto.'
          : 'Connection closed. Rejoin the arena to play.')
      this.ws = undefined
      this.connected = false
      clearTimeout(this.timer)
      if (ws.readyState < 2) ws.close(4010, 'Retry')
      this.onStatus('Reconnecting…', false)
      this.timer = window.setTimeout(() => this.attach(params), 350)
    }
    const check = () => {
      if (ws !== this.ws) return
      const timeout = local && !this.connected ? (this.resume ? 9000 : 32000) : this.resume ? 2700 :
        beijing && !this.viaSite && !joined ? 4000 : 9000
      if (performance.now() - this.received > timeout) {
        this.lanLog?.add('No game messages for ' + timeout + ' ms')
        return recover()
      }
      this.timer = window.setTimeout(check, 500)
    }
    ws.onclose = e => {
      if (ws !== this.ws) return
      if (e.code === 4005) return fail(local ? e.reason : 'No host found. Check the local code and try again.')
      if (local && e.code === 4004) return fail(e.reason || unavailable)
      if (beijing && e.code === 4004) return fail('Beijing arena is busy. Try again shortly.')
      if (beijing && this.viaSite && e.code === 4011 && !this.resume)
        return fail('Cloudflare could not connect to Beijing. Retry or choose Auto for a new match.')
      if (e.code === 4002) return fail('Your seat is open in another tab.')
      if (e.code === 4003) return fail('Too many commands. Rejoin to play.')
      recover(e.reason, e.code)
    }
    ws.onerror = () => {}
    ws.onmessage = e => {
      if (ws !== this.ws) return
      const m = decode(e.data), now = performance.now()
      this.received = now
      if (m.t === 'error') {
        // Two arrivals can race for the last seat. Only quick play can
        // move to another game. Never redirect an invite or a reconnect.
        if (m.full && quickRoom(code) && !this.resume && retry < 4) {
          clearTimeout(this.timer)
          this.ws = undefined
          ws.close()
          this.attach(params, undefined, retry + 1)
          return
        }
        return m.fatal ? fail(m.message) : this.onError(m.message)
      }
      if (m.t === 'hello') {
        if (local && m.room !== code) return fail('The local room changed. Rejoin by code.')
        if (arenaMode(m.room) !== arenaMode(code)) return fail('The game mode changed. Rejoin the original room.')
        if (courseForRoom(m.room) !== courseForRoom(code)) return fail('The course changed. Rejoin the original room.')
        if (beijingRoom(m.room) !== beijingRoom(code) || northeastRoom(m.room) !== northeastRoom(code))
          return fail('Server region changed. Rejoin the original room.')
        params.code = m.room
        delete params.ticket
        this.room = m.room
        this.url = invite(m.room, size)
        this.id = m.id
        this.resume = m.resume
        this.tracking = !!m.tracking
        this.equipped = !local && m.tracking ? readLoadout(m.equipped) : undefined
        if (ws instanceof LocalLink && m.fastInputs) ws.enableInputs()
        this.lanLog?.add('Game joined')
        this.connected = true
        this.lost = 0
        this.onStatus('', false)
        return
      }
      if (m.t === 'ping') { this.send({ t: 'pong', nonce: m.nonce }); return }
      if (m.t === 'credit') { if (this.tracking) this.onCredit(m.coins); return }
      if (m.t === 'frame') {
        // A fresh motion packet can beat the reliable roster over Wi-Fi.
        if (!this.connected || (first && !m.roster)) return
        if (m.roster) {
          this.roster = m.roster
          this.ping = this.roster.find(s => s.id === this.id)?.ping ?? 0
        }
        if (m.at < lastFrame) return
        lastFrame = m.at
        if (ws instanceof LocalLink) ws.acknowledge(m.self.ack)
        this.timing.receive(now, m.self.ack, undefined, this.ping)
        this.onFrame(m, first)
        if (this.lanLog && !this.hosting) {
          // Measure the oldest command still outstanding before this
          // frame, including a backlog acknowledged in a single jump.
          const oldest = first ? undefined : this.sent.get(lastAck + 1)
          this.lanLog.frame(now, this.ping, oldest === undefined ? 0 : now - oldest, this.timing)
          lastAck = m.self.ack
        }
        first = false
        return
      }
      if (m.t === 'shot' && m.id === this.id && this.sent.has(m.n)) {
        this.hitTimes.push(now - this.sent.get(m.n)!)
        if (this.hitTimes.length > 25) this.hitTimes.shift()
      }
      this.onEffect(m)
    }
    const hello = () => {
      if (this.ws !== ws || ws.readyState !== 1) return
      joined = true
      this.received = performance.now()
      ws.send(JSON.stringify({ t: 'join', v: FPS_VERSION, name, side, resume: this.resume,
        ticket: this.resume ? undefined : params.ticket,
        rules: this.resume ? undefined : params.rules }))
    }
    if (ws.readyState === 1) hello()
    else ws.onopen = hello
    check()
  }
}
