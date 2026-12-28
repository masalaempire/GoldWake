import type { D1Database } from '@cloudflare/workers-types'
import type { Offer } from '../arena/skins.ts'
import { crateById, tradeQuantity, type TradeOrder, type TradeUpdate } from '../arena/trade.ts'
import { AccountError, profile, readName } from './auth.ts'
import { readLocker, readOffer, settleTrade, tradeSettled } from './locker.ts'

// No match socket, arena identifier, or client-supplied account identity is
// involved. One directory serves signed-in FPS lobbies in every region.
interface Socket {
  readyState: number
  send(data: string): void
  close(code: number, reason: string): void
  serializeAttachment(data: Attachment): void
}
type Attachment = { username: string; session: string; id?: string; settling?: boolean; crates?: boolean }
type Member = { socket: Socket; username: string; key: string; session: string; credit: number; last: number; crates: boolean }
type Seat = { member: Member; offer: Offer; confirmed: boolean }
type Trade = {
  id: string
  seats: [Seat, Seat]
  recipients: Set<Member>
  phase: 'invited' | 'active' | 'settling'
  revision: number
  expires: number
  timer?: ReturnType<typeof setTimeout>
  queue: Promise<void>
}
const seat = (member: Member): Seat => ({ member, offer: { coins: 0, items: {} }, confirmed: false })
const send = (member: Member, message: TradeUpdate) => {
  if (member.socket.readyState === 1) member.socket.send(JSON.stringify(message))
}
const error = (member: Member, message: string) => send(member, { t: 'error', message })
const otherTab = 'You have a trade in another tab. Continue or cancel it there.'
const offline = 'That player is unavailable. They must be in the online FPS lobby.'
// Older lobbies assume every item is a skin. Never let a player approve
// terms their tab cannot display, including after socket hibernation.
const canTradeCrates = (seats: Seat[]) => seats.every(s => s.member.crates)
// Allow one quantity per finish and sealed collection, including ten-digit stacks.
const maxTradeLength = 10 * 1024

export class TradeHall {
  private db: D1Database
  private members = new Map<Socket, Member>()
  private online = new Map<string, Set<Member>>()
  private trades = new Map<string, Trade>()
  private invites = new Map<string, number>()

  constructor(db: D1Database) { this.db = db }

  // Store no terms or approvals on a socket. If a coordinator restarts, even
  // both sides reconnecting cannot approve the forgotten revision. A commit
  // may have reached D1, so recover it by receipt instead of saying cancelled.
  private remember({ socket, username, session, crates }: Member, trade?: Trade) {
    if (socket.readyState === 1)
      socket.serializeAttachment({ username, session, crates, id: trade?.id, settling: trade?.phase === 'settling' })
  }
  open(socket: Socket, { username, session, id, settling, crates = false }: Attachment, restored = false) {
    const key = username.toLowerCase()
    const member = { socket, username, session, key, credit: 24, last: Date.now(), crates }
    this.members.set(socket, member)
    const tabs = this.online.get(key) ?? new Set<Member>()
    tabs.add(member)
    this.online.set(key, tabs)
    this.remember(member)
    if (!restored) send(member, { t: 'ready', username })
    if (id) send(member, settling ? { t: 'unknown', id }
      : { t: 'cancelled', id, message: 'Trade interrupted. Please invite again.' })
    // New upgrades have just been authenticated by GoldwakeTrades.fetch.
    const trade = this.trades.get(key)
    if (!restored && trade?.phase === 'invited' && trade.seats[1].member.key === key && this.live(trade))
      this.invitation(trade, member)
  }
  close(socket: Socket) {
    const member = this.members.get(socket)
    if (!member) return
    this.members.delete(socket)
    const tabs = this.online.get(member.key)!
    tabs.delete(member)
    if (!tabs.size) this.online.delete(member.key)
    const trade = this.trades.get(member.key)
    if (!trade || trade.phase === 'settling') return
    if (trade.phase === 'invited' && member.key === trade.seats[1].member.key) {
      if (!trade.recipients.delete(member) || trade.recipients.size) return
    } else if (!trade.seats.some(s => s.member === member)) return
    this.cancel(trade, 'Trade cancelled. A player left the lobby.')
  }
  revoke(session: string) {
    for (const member of this.members.values()) if (member.session === session) {
      this.close(member.socket)
      member.socket.close(4001, 'Sign in again')
    }
  }
  private current(member: Member) {
    return member.socket.readyState === 1 && this.members.get(member.socket) === member
  }
  private finish(trade: Trade, result: TradeUpdate) {
    clearTimeout(trade.timer)
    const notify = new Set([...trade.recipients, ...trade.seats.map(s => s.member)])
    for (const member of notify) {
      if (this.trades.get(member.key) === trade) this.trades.delete(member.key)
      if (!this.current(member)) continue
      this.remember(member)
      send(member, result)
    }
  }
  private cancel(trade: Trade, message: string) {
    this.finish(trade, { t: 'cancelled', id: trade.id, message })
  }
  private deadline(trade: Trade) {
    clearTimeout(trade.timer)
    const duration = trade.phase === 'invited' ? 30000 : 120000
    trade.expires = Date.now() + duration
    trade.timer = setTimeout(() => {
      if (this.trades.get(trade.seats[0].member.key) === trade && trade.phase !== 'settling')
        this.cancel(trade, trade.phase === 'invited' ? 'Trade invitation expired.' : 'Trade timed out.')
    }, duration)
  }
  private show({ id, revision, expires, seats }: Trade, only?: Member) {
    for (const [i, me] of seats.entries()) {
      if (only && me.member !== only) continue
      const other = seats[1 - i]
      send(me.member, { t: 'state', id, peer: other.member.username, revision, expires,
        canTradeCrates: canTradeCrates(seats),
        give: me.offer, receive: other.offer, confirmed: me.confirmed, peerConfirmed: other.confirmed })
    }
  }
  private async valid(member: Member) {
    const user = await profile(this.db, member.session)
    if (user?.username === member.username) return this.current(member)
    this.revoke(member.session)
    return false
  }
  private async bothSignedIn(trade: Trade) {
    const signedIn = await Promise.all(trade.seats.map(s => this.valid(s.member)))
    return signedIn.every(Boolean) && this.live(trade)
  }
  private invitation(trade: Trade, member: Member) {
    const incoming = member.key === trade.seats[1].member.key
    if (incoming) trade.recipients.add(member)
    this.remember(member, trade)
    send(member, { t: 'invite', id: trade.id, peer: trade.seats[incoming ? 0 : 1].member.username,
      incoming, expires: trade.expires })
  }
  private async sync(member: Member) {
    if (!this.trades.has(member.key) || !await this.valid(member)) return
    const trade = this.trades.get(member.key)
    if (!trade) return
    const ownsSeat = trade.seats.some(s => s.member === member)
    if (trade.phase === 'settling') {
      if (ownsSeat) return send(member, { t: 'settling', id: trade.id })
      return error(member, 'Your trade is settling. Check your inventory shortly.')
    }
    if (!this.live(trade)) return
    if (trade.phase === 'invited' && (ownsSeat || trade.seats[1].member.key === member.key))
      return this.invitation(trade, member)
    if (ownsSeat) return this.show(trade, member)
    error(member, otherTab)
  }
  private async invite(member: Member, username: string) {
    if (this.trades.has(member.key)) return this.sync(member)
    const key = readName(username).toLowerCase()
    if (key === member.key) return error(member, 'Invite another player.')
    // Share a short invitation budget across every tab, including reconnects.
    const attempts = this.invites.get(member.key) ?? 0
    if (attempts >= 5) return error(member, 'Too many invitations. Try again in 30 seconds.')
    if (!attempts) setTimeout(() => this.invites.delete(member.key), 30000)
    this.invites.set(member.key, attempts + 1)
    if (!this.online.has(key)) return error(member, offline)
    // Check all recipient sessions in one indexed lookup. Lobby sockets can
    // outlive a login, and the most recent socket may be a background tab.
    const [from, sessions] = await Promise.all([this.valid(member), this.db.prepare(
      `SELECT digest FROM sessions s JOIN accounts a ON a.id=s.account_id
        WHERE a.username_key=? AND s.expires_at>?`).bind(key, Date.now()).all<{digest: string}>()])
    if (!from || !this.current(member)) return
    const valid = new Set(sessions.results.map(s => s.digest))
    const recipients = Array.from(this.online.get(key) ?? []).filter(m => valid.has(m.session) && this.current(m))
    if (!recipients.length) return error(member, offline)
    // Reserve both names together after yielding to D1.
    if (this.trades.has(member.key)) return this.sync(member)
    if (this.trades.has(key)) return error(member, 'That player is already trading.')
    const trade: Trade = { id: crypto.randomUUID(), seats: [seat(member), seat(recipients[0])], recipients: new Set(),
      phase: 'invited', revision: 0, expires: 0, queue: Promise.resolve() }
    this.deadline(trade)
    this.trades.set(member.key, trade)
    this.trades.set(key, trade)
    this.invitation(trade, member)
    for (const recipient of recipients) this.invitation(trade, recipient)
  }
  private async accept(trade: Trade, member: Member) {
    const [from, to] = await Promise.all([this.valid(trade.seats[0].member), this.valid(member)])
    // A different tab may have won the race, declined, or left during D1.
    if (!from || !to || trade.phase !== 'invited' || !trade.recipients.has(member) || !this.live(trade)) return
    trade.seats[1].member = member
    trade.phase = 'active'
    for (const tab of trade.recipients) if (tab !== member && this.current(tab)) {
      this.remember(tab)
      send(tab, { t: 'cancelled', id: trade.id, message: 'Trade accepted in another tab.' })
    }
    trade.recipients.clear()
    this.deadline(trade)
    this.show(trade)
  }
  private live(trade: Trade) {
    if (this.trades.get(trade.seats[0].member.key) !== trade || trade.phase === 'settling') return false
    if (trade.expires <= Date.now()) { this.cancel(trade, 'Trade timed out.'); return false }
    const present = trade.phase === 'invited' ? Array.from(trade.recipients).some(m => this.current(m))
      : this.current(trade.seats[1].member)
    if (present && this.current(trade.seats[0].member)) return true
    this.cancel(trade, 'Trade cancelled. A player left the lobby.')
    return false
  }
  private async change(trade: Trade, me: Seat, message: TradeOrder) {
    if (!this.live(trade)) return
    const member = me.member
    if (message.t !== 'offer' && message.t !== 'confirm') return error(member, 'Unknown trade action.')
    if (message.revision !== trade.revision) {
      this.show(trade)
      return error(member, 'The offer changed. Review the current terms.')
    }
    if (message.t === 'offer') {
      const offer = readOffer(message.offer)
      if (!canTradeCrates(trade.seats) && Object.keys(offer.items).some(crateById))
        return error(member, 'Both players need to reload Goldwake before trading crates.')
      const peer = trade.seats[me === trade.seats[0] ? 1 : 0].member
      const [locker, recipient] = await Promise.all([readLocker(this.db, member.session), this.valid(peer)])
      if (!recipient || !this.live(trade)) return
      if (locker.username !== member.username) return this.revoke(member.session)
      if (offer.coins > locker.coins || Object.entries(offer.items).some(([id, n]) => n > tradeQuantity(locker, id)))
        return error(member, 'You no longer have those coins, skins or crates.')
      me.offer = offer
      trade.revision++
      for (const side of trade.seats) side.confirmed = false
      this.deadline(trade)
      return this.show(trade)
    }
    if (trade.seats.some(s => !s.offer.coins && !Object.keys(s.offer.items).length)
        || !trade.seats.some(s => Object.keys(s.offer.items).length))
      return error(member, 'Both players must offer something. Include at least one skin or sealed crate.')
    if (!await this.bothSignedIn(trade)) return
    me.confirmed = true
    if (!trade.seats.every(s => s.confirmed)) return this.show(trade)
    await this.commit(trade)
  }
  private async commit(trade: Trade) {
    // The last confirmation seals exactly one revision. Disconnects after
    // this point must not make another transaction possible for this ID.
    trade.phase = 'settling'
    clearTimeout(trade.timer)
    const { id, revision, seats } = trade
    const [a, b] = seats.map(({ member, offer }) => {
      this.remember(member, trade)
      send(member, { t: 'settling', id })
      return { session: member.session, username: member.username, offer }
    })
    try {
      await settleTrade(this.db, id, a, b, revision)
    } catch (e) {
      // One player might have signed out between commit and a lost reply.
      // Either receipt proves both legs of the atomic batch succeeded.
      const checks = await Promise.allSettled(seats.map(s => tradeSettled(this.db, id, s.member.session)))
      if (!checks.some(check => check.status === 'fulfilled' && check.value)) {
        if (e instanceof AccountError && e.status < 500 && checks.every(check => check.status === 'fulfilled'))
          return this.cancel(trade, 'Trade cancelled. Check both accounts and offers.')
        return this.finish(trade, { t: 'unknown', id })
      }
    }
    this.finish(trade, { t: 'done', id })
  }
  private async recover(member: Member, id: string) {
    if (!await this.valid(member)) return
    const current = this.trades.get(member.key)
    if (current?.id === id) return send(member, { t: current.phase === 'settling' ? 'settling' : 'unknown', id })
    if (await tradeSettled(this.db, id, member.session)) send(member, { t: 'done', id })
    else send(member, { t: 'cancelled', id, message: 'No completed trade found.' })
  }
  async message(socket: Socket, input: unknown) {
    const member = this.members.get(socket)
    if (!member || !this.current(member)) return
    const now = Date.now()
    member.credit = Math.min(24, member.credit + Math.max(0, now - member.last) / 200) - 1
    member.last = now
    if (member.credit < 0 || typeof input !== 'string' || input.length > maxTradeLength) {
      this.close(socket)
      return socket.close(4003, 'Trade limit exceeded')
    }
    let m: TradeOrder
    try { m = JSON.parse(input) } catch { return error(member, 'Invalid trade message.') }
    try {
      if (m?.t === 'sync') return await this.sync(member)
      if (m?.t === 'invite') return await this.invite(member, m.username)
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !/^[0-9a-f-]{36}$/.test(m.id))
        return error(member, 'Invalid trade message.')
      if (m.t === 'recover') return await this.recover(member, m.id)
      const trade = this.trades.get(member.key)
      const side = trade?.recipients.has(member) ? trade.seats[1] : trade?.seats.find(s => s.member === member)
      if (!trade || !side || trade.id !== m.id) return error(member, 'Trade is no longer active in this tab.')
      if (trade.phase === 'settling') return send(member, { t: 'settling', id: trade.id })
      if (m.t === 'cancel') {
        const declined = trade.phase === 'invited' && side === trade.seats[1]
        if (declined && (!await this.valid(member) || trade.phase !== 'invited' ||
            !trade.recipients.has(member) || !this.live(trade))) return
        return this.cancel(trade, declined ? 'Invitation declined.' : 'Trade cancelled.')
      }
      if (trade.phase === 'invited') {
        if (m.t !== 'accept' || !trade.recipients.has(member)) return error(member, 'Waiting for an invitation response.')
        return await this.accept(trade, member)
      }
      // Order edits and confirmations for this pair only. Cancellation,
      // timeouts and socket loss can still preempt a slow inventory read.
      const action = trade.queue.then(() => this.change(trade, side, m))
      trade.queue = action.catch(() => {})
      await action
    } catch (e) {
      if (e instanceof AccountError && e.status === 401) return this.revoke(member.session)
      if (m.t === 'recover') return send(member, { t: 'unknown', id: m.id })
      error(member, e instanceof AccountError ? e.message : 'Trading is temporarily unavailable.')
    }
  }
}
