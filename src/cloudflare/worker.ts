import { DurableObject } from 'cloudflare:workers'
import { Match } from '../server/match.ts'
import { Rivals, type FleetSave, CREW_SIZE, RIVAL_COUNT } from '../server/rivals.ts'
import { snapshots } from '../server/snapshots.ts'
import { CompactStream } from '../shared/wire.ts'
import { CAPACITY, TICK, neutral } from '../shared/world.ts'
import { roomCode, type Join } from '../shared/protocol.ts'
import { actions, publicRooms, roomLocation, VERSION, type Command, type Message } from '../shared/socket.ts'
import { publicRace, type Reservation } from './harbor.ts'
import { arenaMode, beijingRoom, courseForRoom, isSize, localRoom, northeastRoom, queueKey, quickRoom, roomKey, type ArenaMode, type Course, type Size } from '../arena/catalog.ts'
import { Introductions } from '../arena/introductions.ts'
import { fill, type Filling } from '../arena/queue.ts'
import { ArenaHost } from '../arena/host.ts'
import { retryWrite } from '../arena/progress.ts'
import { accountApi } from '../accounts/api.ts'
import { playerIdentity, profile, scrypt, sessionDigest } from '../accounts/auth.ts'
import { recordFinish, recordKill } from '../accounts/progress.ts'
import { arenaIdentity } from '../accounts/locker.ts'
import { TradeHall } from '../accounts/trading.ts'
import { NAME_UNAVAILABLE } from '../shared/account.ts'
import { relayBeijing } from './beijing-relay.ts'

type Env = {
  SEAS: DurableObjectNamespace<GoldwakeRace>
  ARENAS: DurableObjectNamespace<GoldwakeArena>
  PASSWORDS: DurableObjectNamespace<GoldwakePasswords>
  TRADES: DurableObjectNamespace<GoldwakeTrades>
  ACCOUNTS: D1Database
  ARENA_SECRET?: string
  ASSETS: Fetcher
}

// Isolate the memory-hard password work from the 64 Hz hosts and the
// front-door Worker's CPU budget. This object keeps no credentials.
export class GoldwakePasswords extends DurableObject<Env> {
  derive(password: string, salt: string) { return scrypt(password, salt) }
}

// Private lobby traffic is independent of both the regional game hosts and
// the password worker. Idle presence can hibernate between invitations.
const trades = (env: Env) => env.TRADES.get(env.TRADES.idFromName('fps:trades'), { locationHint: 'apac-ne' })
export class GoldwakeTrades extends DurableObject<Env> {
  private hall: TradeHall
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.hall = new TradeHall(env.ACCOUNTS)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    for (const ws of ctx.getWebSockets()) {
      const info = ws.deserializeAttachment()
      if (info?.session && info.username) this.hall.open(ws, info, true)
      else ws.close(4001, 'Please reconnect')
    }
  }
  async fetch(req: Request) {
    const session = sessionDigest(req)
    const user = await profile(this.env.ACCOUNTS, session)
    if (!user || !session) return new Response('Sign in first', { status: 401 })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    this.hall.open(server, { session, username: user.username, crates: new URL(req.url).searchParams.get('crates') === '1' })
    return new Response(null, { status: 101, webSocket: client })
  }
  revoke(session: string) { this.hall.revoke(session) }
  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) { return this.hall.message(ws, data) }
  webSocketClose(ws: WebSocket) {
    this.hall.close(ws)
    if (ws.readyState === 2) ws.close(1000, 'Closed')
  }
  webSocketError(ws: WebSocket) { this.hall.close(ws) }
}

type Ticket = { id: number; resume: string }
type Session = Ticket & {
  checking?: boolean
  stream?: CompactStream
  rev: number
  fresh: boolean
  lastJoin: number
  updated: number
  credit: number
  lastSeq: number
  lastWatch: number
}
type Grace = { id: number; expire: number }
type Save = {
  identities?: true
  time: number
  serial: number
  game: ReturnType<Match['checkpoint']>
  players: Ticket[]
  rivals?: FleetSave
}
const GRACE = 12000
const SLEEP_AFTER = 30000
const checkpoint = 'race-v1'
const roomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
const session = ({ id, resume }: Ticket, compact = false): Session => ({
  id, resume,
  stream: compact ? new CompactStream() : undefined,
  rev: -1,
  fresh: true,
  lastJoin: -1,
  credit: 80,
  updated: Date.now(),
  lastSeq: 0,
  lastWatch: 0,
})

function race(env: Env, id: string, country?: string) {
  const hint = roomLocation(id, country)
  return env.SEAS.get(env.SEAS.idFromName(id), hint ? { locationHint: hint } : undefined)
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url)
    if (url.pathname === '/api/account/trade-socket') {
      if (request.headers.get('Origin') !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site' ||
          (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
        return new Response('Wrong origin', { status: 403 })
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
        return new Response('WebSocket required', { status: 426 })
      if (!sessionDigest(request)) return new Response('Sign in first', { status: 401 })
      if (!env.TRADES) return new Response('Trading unavailable', { status: 503 })
      return trades(env).fetch(request)
    }
    if (url.pathname.startsWith('/api/')) {
      const response = await accountApi(request, env.ACCOUNTS, (password, salt) =>
        env.PASSWORDS.get(env.PASSWORDS.newUniqueId()).derive(password, salt), env.ARENA_SECRET)
      if (response.ok && response.headers.has('Set-Cookie')) {
        const old = sessionDigest(request)
        // Trading outages must not interfere with login, logout or play.
        if (old && env.TRADES) ctx.waitUntil(trades(env).revoke(old).catch(() => {}))
      }
      return response
    }
    if (url.pathname === '/health')
      return Response.json({
        game: 'Goldwake',
        version: VERSION,
        transport: 'WebSocket',
        botCrews: RIVAL_COUNT,
        botsPerShip: CREW_SIZE,
        ok: true,
      })
    if (!['/socket', '/harbor', '/fps-socket', '/fps-lan'].includes(url.pathname))
      return env.ASSETS.fetch(request)
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return new Response('Wrong origin', { status: 403 })
    const country = request.cf?.country as string | undefined
    if (url.pathname === '/harbor') {
      const rooms = publicRooms(country)
      const choice = request.method === 'POST' ? url.searchParams.get('pick') ?? '' : ''
      if (request.method !== 'GET' && (!rooms.includes(choice) || !origin))
        return new Response('Invalid room', { status: 400 })
      // A colon cannot occur in a race code. Keep this single directory
      // independent of every playable room and out of the game data path.
      const directory = env.SEAS.get(env.SEAS.idFromName('public:harbor'), { locationHint: 'apac-ne' })
      const code = await directory.chooseRoom(choice)
      return Response.json({ code, rooms }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 })
    if (url.pathname === '/fps-lan') {
      const room = url.searchParams.get('room') ?? ''
      if (!localRoom(room) || origin !== url.origin) return new Response('Invalid local room', { status: 400 })
      const id = env.ARENAS.idFromName('lan:' + room)
      return env.ARENAS.get(id, { locationHint: 'apac-ne' }).fetch(request)
    }
    if (url.pathname === '/fps-socket') {
      let code = url.searchParams.get('room') ?? ''
      const size = Number(url.searchParams.get('size'))
      if (!isSize(size) || !roomKey(code, size) || localRoom(code))
        return new Response('Invalid arena', { status: 400 })
      if (beijingRoom(code)) return relayBeijing(origin, code, size)
      if (quickRoom(code)) {
        const mode = arenaMode(code), nea = northeastRoom(code), course = courseForRoom(code)
        const queue = queueKey(size, mode, nea, course)
        const directory = env.ARENAS.get(env.ARENAS.idFromName(queue), { locationHint: 'apac-ne' })
        code = await directory.nextRoom(size, mode, nea, course)
        url.searchParams.set('room', code)
        request = new Request(url, request)
      }
      const key = roomKey(code, size)
      // Compare an unhindered first-contact placement with explicit region
      // hints for FPS. The fastest route can differ on a cellular network.
      const hint = northeastRoom(code) ? 'apac-ne' : code.startsWith('Q') ? (country === 'CN' ? 'apac-ne' : undefined)
        : code.startsWith('A') ? undefined : roomLocation(arenaMode(code) === 'elimination' ? code : code.slice(0, -1), country)
      return env.ARENAS.get(env.ARENAS.idFromName(key), hint ? { locationHint: hint } : undefined).fetch(request)
    }
    const id = roomCode(url.searchParams.get('sea')) || 'OPEN'
    return race(env, id, country).fetch(request)
  },
} satisfies ExportedHandler<Env>

// Matches are short lived. Keep the object active only while people play
// or have a reconnect reservation. Only the separate queue object persists
// a room code. No gameplay messages pass through that object.
export class GoldwakeArena extends DurableObject<Env> {
  private host?: ArenaHost
  private introductions?: Introductions
  seats() { return this.host?.seats ?? 0 }
  nextRoom(size: Size, mode: ArenaMode = 'elimination', nea = false, course?: Course): Promise<string> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const last = await this.ctx.storage.get<Filling>('filling')
      const seats = last ? await this.env.ARENAS.get(this.env.ARENAS.idFromName(roomKey(last.code, size))).seats() : 0
      const picked = fill(last, seats, size, Date.now(), mode, nea ? 'NEA-' : '', course)
      if (picked !== last) await this.ctx.storage.put('filling', picked)
      return picked.code
    })
  }
  async fetch(req: Request) {
    const url = new URL(req.url)
    if (url.pathname === '/fps-lan') {
      const [client, server] = Object.values(new WebSocketPair())
      const lobby = this.introductions ??= new Introductions()
      server.accept()
      server.addEventListener('message', event => lobby.message(server, event.data))
      server.addEventListener('close', () => {
        lobby.close(server)
        if (server.readyState === 2) server.close(1000, 'Closed')
      })
      server.addEventListener('error', () => lobby.close(server))
      lobby.open(server)
      return new Response(null, { status: 101, webSocket: client })
    }
    const params = url.searchParams
    const size = Number(params.get('size')), code = params.get('room') ?? ''
    if (!isSize(size) || !roomKey(code, size)) return new Response('Invalid arena', { status: 400 })
    const session = req.headers.get('Origin') === url.origin ? sessionDigest(req) : undefined
    const [client, server] = Object.values(new WebSocketPair())
    const host = this.host ??= new ArenaHost(size, code, () => { this.host = undefined }, {
      identify: (name, digest) => arenaIdentity(this.env.ACCOUNTS, name, digest),
      record: kill => {
        const task = retryWrite(() => recordKill(this.env.ACCOUNTS, kill))
        this.ctx.waitUntil(task)
        return task
      },
      finish: run => {
        const task = retryWrite(() => recordFinish(this.env.ACCOUNTS, run))
        this.ctx.waitUntil(task)
        return task
      },
    })
    server.accept()
    server.addEventListener('message', event => host.message(server, event.data))
    server.addEventListener('close', event => {
      host.close(server, event.code === 1000)
      if (server.readyState === 2) server.close(1000, 'Closed')
    })
    server.addEventListener('error', () => host.close(server))
    host.open(server, session)
    return new Response(null, { status: 101, webSocket: client })
  }
}

// One authoritative instance per invite code. The match only ticks while
// people are at sea. Bot-only races advance lazily as the harbor is viewed.
export class GoldwakeRace extends DurableObject<Env> {
  private game = new Match(roomSeed())
  private rivals = new Rivals(this.game)
  private idleAt = Date.now()
  private seats = new Map<WebSocket, Session>()
  private grace = new Map<string, Grace>()
  private serial = 0
  private timer?: ReturnType<typeof setInterval>
  private last = 0
  private elapsed = 0
  private steps = 0
  private lastSave = 0
  private rosterDirty = false
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    ctx.blockConcurrencyWhile(async () => {
      const now = Date.now()
      const saved = await ctx.storage.get<Save>(checkpoint)
      for (const socket of ctx.getWebSockets()) {
        const a = socket.deserializeAttachment() as (Ticket & { v?: number; compact?: boolean }) | null
        if (a && a.v !== VERSION) {
          socket.close(4001, 'Refresh the game')
          continue
        }
        if (a?.id) {
          this.seats.set(socket, session(a, a.compact))
          this.serial = Math.max(this.serial, a.id)
        }
      }
      if (!saved) return
      const stale = now - saved.time > SLEEP_AFTER
      this.serial = Math.max(saved.serial, this.serial)
      this.game = Match.restore(saved.game)
      // Before verified names all saved human seats used arbitrary aliases.
      if (!saved.identities) for (const p of this.game.players.values()) if (!p.bot) p.guest = true
      this.rivals = new Rivals(this.game, saved.rivals)
      this.idleAt = saved.time
      for (const t of saved.players) {
        const connected = [...this.seats.values()].some((s) => s.resume === t.resume)
        if (!connected && stale) {
          this.rivals.remove(t.id)
          continue
        }
        if (!connected) this.grace.set(t.resume, { id: t.id, expire: now + GRACE })
        this.stopInput(t.id)
      }
      this.lastSave = saved.time
      if (this.rivals.humans) this.start()
    })
  }

  occupied(): boolean {
    // Anonymous route probes never complete the game handshake.
    return this.seats.size > 0 || this.rivals.humans > 0
  }
  chooseRoom(preference: string): Promise<string> {
    return this.ctx.blockConcurrencyWhile(async () => {
      const key = 'public-race'
      const last = await this.ctx.storage.get<Reservation>(key)
      return publicRace(last, preference, Date.now(),
        code => race(this.env, code).occupied(),
        value => this.ctx.storage.put(key, value))
    })
  }
  fetch(req: Request) {
    if (this.ctx.getWebSockets().length >= CAPACITY + 48) return new Response('Harbor full', { status: 503 })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    // A harbor can hibernate before a player picks a crew. Keep the digest
    // on this private socket attachment only, never in a race checkpoint.
    const auth = req.headers.get('Origin') === new URL(req.url).origin ? sessionDigest(req) : undefined
    if (auth) server.serializeAttachment({ v: VERSION, auth })
    return new Response(null, { status: 101, webSocket: client })
  }

  private send(ws: WebSocket, msg: Message) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg))
  }
  private stopInput(id: number) {
    const p = this.game.players.get(id)
    if (p) this.game.input(id, { ...neutral(), yaw: p.yaw, pitch: p.pitch })
  }
  // A visible harbor asks for a score update on its heartbeat. If no-one
  // is watching, the object can hibernate and resume from the same game.
  private syncHarbor(now: number) {
    if (this.timer !== undefined || this.rivals.humans) return
    const ticks = Math.floor(((now - this.idleAt) * 0.001) / TICK)
    this.rivals.catchUp(ticks * TICK)
    if (ticks > 0) this.idleAt += ticks * TICK * 1000
    if (!this.lastSave || now - this.lastSave > 90000) this.save(now)
  }
  private open(ws: WebSocket, key?: string, compact = false) {
    this.syncHarbor(Date.now())
    let id = 0
    if (key) {
      const previous = this.grace.get(key)
      if (previous && previous.expire > Date.now()) {
        id = previous.id
        this.grace.delete(key)
      }
      // A half-open connection can outlive its client's network change.
      for (const [old, s] of this.seats) {
        if (s.resume !== key) continue
        this.seats.delete(old)
        old.close(4002, 'Reconnected elsewhere')
        id = s.id
        break
      }
    }
    const resumed = !!id && this.game.players.has(id)
    const info: Ticket = { id: id || ++this.serial, resume: id ? key! : crypto.randomUUID() }
    const auth = resumed ? undefined : ws.deserializeAttachment()?.auth
    ws.serializeAttachment({ ...info, v: VERSION, compact, auth })
    const seat = session(info, compact)
    this.seats.set(ws, seat)
    this.send(ws, { t: 'hello', resume: info.resume, resumed })
    const initial = snapshots(this.game)(seat.id, true, -1)
    this.send(ws, { t: 'world', f: seat.stream?.encode(initial) ?? initial })
    seat.rev = resumed ? this.game.lootRevision : -1
    seat.fresh = false
    if (resumed) this.start()
  }

  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 2048) {
      ws.close(1009, 'Invalid message size')
      return
    }
    let msg: Command
    try {
      msg = JSON.parse(raw)
    } catch {
      ws.close(1007, 'Invalid JSON')
      return
    }
    if (!msg || typeof msg.t !== 'string') return
    const seat = this.seats.get(ws)
    if (!seat) {
      if (msg.t !== 'hello' || msg.v !== VERSION) {
        ws.close(4001, 'Refresh the game')
        return
      }
      this.open(ws, typeof msg.resume === 'string' ? msg.resume : undefined, msg.compact === true)
      return
    }
    const now = Date.now()
    seat.credit = Math.min(80, seat.credit + (now - seat.updated) * 0.044)
    seat.updated = now
    if (--seat.credit < 0) {
      ws.close(4003, 'Too many messages')
      return
    }
    const m = this.game,
      id = seat.id
    if (msg.t === 'bye') {
      this.disconnect(ws, true)
      ws.close(1000, 'Harbor')
      return
    }
    if (msg.t === 'watch') {
      if (m.players.has(id) || now - seat.lastWatch < 1500) return
      seat.lastWatch = now
      this.syncHarbor(now)
      this.send(ws, { t: 'world', f: snapshots(m)(id, true, -1) })
      return
    }
    if (msg.t === 'crew') return this.joinCrew(ws, seat, msg.join)
    if (!m.players.has(id) || msg.t === 'hello') return
    if (msg.t === 'chat') {
      m.chat(id, msg.message)
      return
    }
    if (msg.i && Number.isSafeInteger(msg.i.seq) && msg.i.seq > seat.lastSeq) {
      m.input(id, msg.i)
      seat.lastSeq = msg.i.seq
    }
    if (msg.t === 'do' && actions.has(msg.kind)) m.act(id, msg.kind, msg.arg)
  }
  private async joinCrew(ws: WebSocket, seat: Session, join: Join) {
    const m = this.game, id = seat.id
    if (m.now - seat.lastJoin < 0.25 && m.players.has(id)) {
      this.send(ws, { t: 'no', error: 'Please wait a moment.' })
      return
    }
    if (seat.checking || !join || typeof join !== 'object') return
    const player = m.players.get(id)
    let name = player?.name ?? '', guest = !!player?.guest
    if (!player) {
      seat.checking = true
      try {
        const identity = await playerIdentity(this.env.ACCOUNTS, join.name, ws.deserializeAttachment()?.auth)
        if (this.seats.get(ws) !== seat || ws.readyState !== 1) return
        if ('error' in identity) return this.send(ws, { t: 'no', error: identity.error })
        name = identity.name
        guest = !identity.session
      } catch {
        return this.send(ws, { t: 'no', error: NAME_UNAVAILABLE })
      } finally { seat.checking = false }
    }
    const error = this.rivals.join(id, { ...join, name }, guest)
    if (error) {
      this.send(ws, { t: 'no', error })
      return
    }
    seat.lastJoin = m.now
    if (!player) ws.serializeAttachment({ id, resume: seat.resume, v: VERSION, compact: !!seat.stream })
    this.rosterDirty = true
    seat.fresh = true
    seat.rev = -1
    this.start()
  }
  private disconnect(ws: WebSocket, immediate: boolean) {
    const seat = this.seats.get(ws)
    if (!seat) return
    this.seats.delete(ws)
    if (!this.game.players.has(seat.id)) return
    if (immediate) {
      this.rivals.remove(seat.id)
      this.rosterDirty = true
    } else {
      this.stopInput(seat.id)
      this.grace.set(seat.resume, { id: seat.id, expire: Date.now() + GRACE })
    }
    this.start()
  }
  webSocketClose(ws: WebSocket, code: number, reason: string) {
    this.disconnect(ws, code === 1000)
    // Hibernating sockets need a reply to the peer's close frame. Otherwise
    // the browser can wait longer than the seat reservation before retrying.
    if (code === 1006) return
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1015].includes(code)) ws.close(code, reason)
    else ws.close()
  }
  webSocketError(ws: WebSocket) {
    this.disconnect(ws, false)
  }

  private start() {
    if (this.timer !== undefined) return
    this.last = Date.now()
    this.elapsed = 0
    this.timer = setInterval(() => this.advance(), 1000 / 30)
  }
  private advance() {
    const m = this.game,
      now = Date.now()
    for (const [key, value] of this.grace)
      if (value.expire <= now) {
        this.rivals.remove(value.id)
        this.grace.delete(key)
        this.rosterDirty = true
      }
    this.elapsed += Math.min(0.24, Math.max(0, (now - this.last) * 0.001))
    this.last = now
    // Small friend races can send a motion sample every simulation step.
    // Limit fan-out in crowded seas, retaining 30 Hz authoritative physics.
    const fast = this.rivals.humans <= 16
    let send = false,
      full = false
    while (this.elapsed >= TICK) {
      this.elapsed -= TICK
      this.rivals.think()
      m.step()
      this.steps++
      send ||= fast || this.steps % 2 === 0
      full ||= this.steps % 10 === 0
    }
    if (!send && !this.rosterDirty) return
    const events = m.events.splice(0)
    const important = events.some((e) => e.type === 'win' || e.type === 'bank' || e.type === 'sink')
    const dirty = this.rosterDirty || important
    this.rosterDirty = false
    const get = snapshots(m)
    for (const [ws, seat] of this.seats) {
      const active = m.players.has(seat.id)
      if (!active && !dirty && !seat.fresh) continue
      if (ws.readyState !== 1) continue
      if (ws.bufferedAmount > 32768 && !important) {
        seat.fresh = true
        continue
      }
      const f = get(seat.id, full || dirty || seat.fresh, seat.fresh ? -1 : seat.rev)
      const frame = seat.stream && active ? seat.stream.encode(f) : f
      if (active) seat.rev = m.lootRevision
      seat.fresh = false
      const fx = active ? events.filter((e) => m.visible(e, seat.id)) : []
      this.send(ws, fx.length ? { t: 'world', f: frame, fx } : { t: 'world', f: frame })
    }
    if (!this.rivals.humans) {
      if (this.timer !== undefined) clearInterval(this.timer)
      this.timer = undefined
      this.idleAt = now
      this.save(now)
    } else if (dirty || now - this.lastSave > 15000) this.save(now)
  }
  private save(now: number) {
    const m = this.game
    const players: Ticket[] = []
    for (const { id, resume } of this.seats.values()) if (m.players.has(id)) players.push({ id, resume })
    for (const [resume, { id }] of this.grace) players.push({ id, resume })
    this.lastSave = now
    const save: Save = {
      identities: true,
      time: now,
      serial: this.serial,
      game: m.checkpoint(),
      players,
      rivals: this.rivals.checkpoint(),
    }
    this.ctx.waitUntil(this.ctx.storage.put(checkpoint, save, { allowUnconfirmed: true }))
  }
}
