import { guestName } from '../accounts/auth.ts'
import { bridgeReady, signFinish, signIdentity, signReport, verifyTicket } from '../accounts/progress.ts'
import { CUSTOM_GAME_SITE } from '../arena/beijing.ts'
import { retryWrite, type ArenaKill, type ParkourFinish, type Progress } from '../arena/progress.ts'
import { NAME_RESERVED, NAME_UNAVAILABLE } from '../shared/account.ts'
import { cleanName } from '../shared/protocol.ts'
import { readLoadout } from '../arena/skins.ts'

// Beijing is the authority for direct and relayed games. The browser never
// receives the reporting key or chooses the destination of these requests.
export function beijingProgress(secret?: string, send = fetch): Progress {
  const ready = bridgeReady(secret)
  function report(path: 'kill' | 'finish', event: ArenaKill | ParkourFinish) {
    if (!ready) throw Error('Progress unavailable')
    const body = JSON.stringify({ ...event, time: Date.now() })
    const signature = path === 'finish' ? signFinish(secret, body) : signReport(secret, body)
    return retryWrite(async () => {
      const response = await send(CUSTOM_GAME_SITE + '/api/arena/' + path, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { 'Content-Type': 'application/json', 'X-Goldwake-Signature': signature },
      })
      if (!response.ok) throw Error('Progress unavailable')
      return (await response.json() as { coins: number }).coins
    })
  }
  return {
    ticket: token => ready ? verifyTicket(secret, token) : undefined,
    async identify(raw, session) {
      const { name, key } = guestName(raw)
      if (!session && !key) return name ? { name } : { error: 'Choose a name first.' }
      if (!ready) return { error: NAME_UNAVAILABLE }
      const body = JSON.stringify({ time: Date.now(), session, name })
      const response = await send(CUSTOM_GAME_SITE + '/api/arena/identity', {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { 'Content-Type': 'application/json', 'X-Goldwake-Signature': signIdentity(secret, body) },
      })
      if (response.status === 409) return { error: NAME_RESERVED }
      if (!response.ok) return { error: NAME_UNAVAILABLE }
      const player = await response.json() as { name: string; signedIn: boolean; equipped?: unknown }
      if (!player.name || player.name !== cleanName(player.name) || typeof player.signedIn !== 'boolean' ||
          (player.signedIn && !session)) return { error: NAME_UNAVAILABLE }
      const equipped = readLoadout(player.equipped)
      return player.signedIn ? { name: player.name, session, ...(equipped && { equipped }) } : { name: player.name }
    },
    record: kill => report('kill', kill),
    finish: run => report('finish', run),
  }
}
