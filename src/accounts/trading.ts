import type { D1Database } from '@cloudflare/workers-types'
import type { Offer } from '../arena/skins.ts'
import type { TradeOrder, TradeUpdate } from '../arena/trade.ts'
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
type Attachment = { username: string; session: string; id?: string; settling?: boolean }
type Member = { socket: Socket; username: string; key: string; session: string; credit: number; last: number }
type Seat = { member: Member; offer: Offer; confirmed: boolean }
type Trade = {
  id: string
  seats: [Seat, Seat]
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
const busy = 'Finish the current trade first.'
const offline = 'That player is unavailable. They must be in the online FPS lobby.'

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
  private remember({ socket, username, session }: Member, trade?: Trade) {
    if (socket.readyState === 1)
      socket.serializeAttachment({ username, session, id: trade?.id, settling: trade?.phase === 'settling' })
  }
  open(socket: Socket, { username, session, id, settling }: Attachment, restored = false) {
    const key = username.toLowerCase()
    const member = { socket, username, session, key, credit: 24, last: Date.now() }
    this.members.set(socket, member)
    const tabs = this.online.get(key) ?? new Set<Member>()
    tabs.add(member)
    this.online.set(key, tabs)
    this.remember(member)
    if (!restored) send(member, { t: 'ready', username })
    if (id) send(member, settling ? { t: 'unknown', id }
      : { t: 'cancelled', id, message: 'Trade interrupted. Please invite again.' })
  }
  close(socket: Socket) {
    const member = this.members.get(socket)
    if (!member) return
    this.members.delete(socket)
    const tabs = this.online.get(member.key)!
    tabs.delete(member)
    if (!tabs.size) this.online.delete(member.key)
    const trade = this.trades.get(member.key)
    if (trade && trade.seats.some(s => s.member === member) && trade.phase !== 'settling')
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
    for (const { member } of trade.seats) {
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
  private show({ id, revision, expires, seats }: Trade) {
    for (const [i, me] of seats.entries()) {
      const other = seats[1 - i]
      send(me.member, { t: 'state', id, peer: other.member.username, revision, expires,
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
  private async invite(member: Member, username: string) {
    if (this.trades.has(member.key)) return error(member, busy)
    const key = readName(username).toLowerCase()
    if (key === member.key) return error(member, 'Invite another player.')
    // Share a short invitation budget across every tab, including reconnects.
    const attempts = this.invites.get(member.key) ?? 0
    if (attempts >= 5) return error(member, 'Too many invitations. Try again in 30 seconds.')
    if (!attempts) setTimeout(() => this.invites.delete(member.key), 30000)
    this.invites.set(member.key, attempts + 1)
    const peer = Array.from(this.online.get(key) ?? []).at(-1)
    if (!peer) return error(member, offline)
    const [from, to] = await Promise.all([this.valid(member), this.valid(peer)])
    // Reserve both names together *after* yielding to D1. Only these exact
    // sockets can now change the terms, confirm, or cancel the invitation.
    if (!from || !this.current(member)) return
    if (!to || !this.current(peer)) return error(member, offline)
    if (this.trades.has(member.key)) return error(member, busy)
    if (this.trades.has(key)) return error(member, 'That player is already trading.')
    const trade: Trade = { id: crypto.randomUUID(), seats: [seat(member), seat(peer)],
      phase: 'invited', revision: 0, expires: 0, queue: Promise.resolve() }
    this.deadline(trade)
    for (const { member: who } of trade.seats) {
      this.trades.set(who.key, trade)
      this.remember(who, trade)
      send(who, { t: 'invite', id: trade.id, peer: who === peer ? member.username : peer.username,
        incoming: who === peer, expires: trade.expires })
    }
  }
  private live(trade: Trade) {
    if (this.trades.get(trade.seats[0].member.key) !== trade || trade.phase === 'settling') return false
    if (trade.expires <= Date.now()) { this.cancel(trade, 'Trade timed out.'); return false }
    if (trade.seats.every(s => this.current(s.member))) return true
    this.cancel(trade, 'Trade cancelled. A player left the lobby.')
    return false
  }
  private async change(trade: Trade, me: Seat, message: TradeOrder) {
    if (!this.live(trade)) return
    const member = me.member
    if (trade.phase === 'invited') {
      if (message.t !== 'accept' || me !== trade.seats[1]) return error(member, 'Waiting for an invitation response.')
      if (!await this.bothSignedIn(trade)) return
      trade.phase = 'active'
      this.deadline(trade)
      return this.show(trade)
    }
    if (message.t !== 'offer' && message.t !== 'confirm') return error(member, 'Unknown trade action.')
    if (message.revision !== trade.revision) {
      this.show(trade)
      return error(member, 'The offer changed. Review the current terms.')
    }
    if (message.t === 'offer') {
      const offer = readOffer(message.offer)
      const peer = trade.seats[me === trade.seats[0] ? 1 : 0].member
      const [locker, recipient] = await Promise.all([readLocker(this.db, member.session), this.valid(peer)])
      if (!recipient || !this.live(trade)) return
      if (locker.username !== member.username) return this.revoke(member.session)
      if (offer.coins > locker.coins || Object.entries(offer.items).some(([id, n]) => n > (locker.owned[id] ?? 0)))
        return error(member, 'You no longer have those coins or skins.')
      me.offer = offer
      trade.revision++
      for (const side of trade.seats) side.confirmed = false
      this.deadline(trade)
      return this.show(trade)
    }
    if (trade.seats.some(s => !s.offer.coins && !Object.keys(s.offer.items).length)
        || !trade.seats.some(s => Object.keys(s.offer.items).length))
      return error(member, 'Both players must offer something. Include at least one skin.')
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
    if (member.credit < 0 || typeof input !== 'string' || input.length > 4096) {
      this.close(socket)
      return socket.close(4003, 'Trade limit exceeded')
    }
    let m: TradeOrder
    try { m = JSON.parse(input) } catch { return error(member, 'Invalid trade message.') }
    try {
      if (m?.t === 'invite') return await this.invite(member, m.username)
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !/^[0-9a-f-]{36}$/.test(m.id))
        return error(member, 'Invalid trade message.')
      if (m.t === 'recover') return await this.recover(member, m.id)
      const trade = this.trades.get(member.key)
      const side = trade?.seats.find(s => s.member === member)
      if (!trade || !side || trade.id !== m.id) return error(member, 'Trade is no longer active in this tab.')
      if (trade.phase === 'settling') return send(member, { t: 'settling', id: trade.id })
      if (m.t === 'cancel') {
        const declined = trade.phase === 'invited' && side === trade.seats[1]
        return this.cancel(trade, declined ? 'Invitation declined.' : 'Trade cancelled.')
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
