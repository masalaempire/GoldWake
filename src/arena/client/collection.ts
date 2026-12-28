import type { accountMenu } from '../../client/account.ts'
import { skinById, type Locker, type Receipt, type SkinAction, type Loadout } from '../skins.ts'
import { locker } from './locker.ts'
import { tradeWindow } from './trade-window.ts'
import { $, toast } from './ui.ts'

type Account = ReturnType<typeof accountMenu>
type Reply = { locker: Locker; receipt?: Receipt }
const unavailable = 'Inventory unavailable. Please refresh to check your balance.'

async function request(body?: string): Promise<Reply> {
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), 9000)
  try {
    const response = await fetch('/api/account/locker', {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: abort.signal,
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }),
    })
    const data = await response.json()
    if (!response.ok) throw Object.assign(Error(data.error || unavailable), { status: response.status })
    return data
  } finally { clearTimeout(timer) }
}
const code = (e: unknown) => (e as {status?: number})?.status ?? 0

export function collection(account: Account, showLoadout: (equipped?: Loadout) => void) {
  let username: string | undefined, active: Locker | undefined
  let generation = 0, read = 0, saving = false, refreshAfterSave = false
  let updates: BroadcastChannel | undefined
  try { updates = new BroadcastChannel('gw:fps:inventory') } catch { /* Focus also refreshes. */ }
  if (updates) updates.onmessage = () => void refresh()

  const signIn = () => $('account').click()
  const trades = tradeWindow(completed => {
    if (completed) updates?.postMessage('updated')
    void refresh()
  }, signIn, () => void account.refresh())
  const menu = locker({ signIn, trade: trades.open, act, refresh: () => void refresh() })
  function display(data?: Locker) {
    if (data && data.username !== username) { void account.refresh(); return }
    if (data) account.balance(data.username, data.coins)
    if (active && data && active.coins === data.coins && active.last?.id === data.last?.id) return
    if (data?.last && data.last.id !== active?.last?.id) {
      const key = 'gw:purchase:' + data.username
      if (!saving && sessionStorage.getItem(key) === data.last.id) {
        sessionStorage.removeItem(key)
        const prize = skinById(Object.keys(data.last.receive.items)[0])
        toast(data.last.drops?.length === 10 ? '10 finishes added to your inventory.' :
          prize ? 'In your inventory · ' + prize.name : 'Inventory updated.')
      }
    }
    active = data
    menu.sync(username, active)
    trades.sync(username, active)
    showLoadout(active?.equipped)
  }
  async function refresh() {
    if (!username) return
    if (saving) { refreshAfterSave = true; return }
    const seq = ++read
    try {
      const { locker } = await request()
      if (seq === read) display(locker)
    } catch (e) {
      if (seq !== read) return
      if (code(e) === 401) void account.refresh()
      else if (!active) menu.sync(username, undefined, 'unavailable')
    }
  }
  async function act(op: SkinAction) {
    if (saving || !username || active?.username !== username) throw Error(unavailable)
    const id = crypto.randomUUID(), key = 'gw:purchase:' + username
    const body = JSON.stringify({ ...op, id, username })
    const session = generation
    read++
    saving = true
    try {
      sessionStorage.setItem(key, id)
      // A retry must never consume a second crate, including during Auto open.
      for (let attempt = 0; ; attempt++) {
        let reply: Reply
        try { reply = await request(body) }
        catch (e) {
          if (code(e) > 0 && code(e) < 500) {
            sessionStorage.removeItem(key)
            if (code(e) === 401) void account.refresh()
            throw e
          }
          if (attempt || session !== generation) throw Error(unavailable)
          continue
        }
        if (session !== generation || reply.locker.username !== username || reply.receipt?.id !== id)
          throw Error('Account changed. Refresh your inventory.')
        sessionStorage.removeItem(key)
        display(reply.locker)
        updates?.postMessage('updated')
        return reply.receipt
      }
    } catch (e) {
      if (session === generation) refreshAfterSave = true
      throw e
    } finally {
      if (session === generation) {
        saving = false
        if (refreshAfterSave) {
          refreshAfterSave = false
          void refresh()
        }
      }
    }
  }

  function sync(name?: string, rotated = false) {
    if (rotated || name !== username) {
      generation++
      read++
      saving = refreshAfterSave = false
      username = name
      if (rotated) { menu.close(); trades.sync(undefined) }
      display()
    }
    if (username) void refresh()
  }
  function leave() {
    menu.close()
    sync(undefined)
  }
  return { sync, leave }
}
