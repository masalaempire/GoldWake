import { bridgeReady, signReport, verifyTicket } from '../accounts/progress.ts'
import { CUSTOM_GAME_SITE } from '../arena/beijing.ts'
import { retryWrite, type Progress } from '../arena/progress.ts'

// Beijing is the authority for direct and relayed games. The browser never
// receives the reporting key or chooses the destination of these requests.
export function beijingProgress(secret?: string, send = fetch): Progress | undefined {
  if (!bridgeReady(secret)) return
  return {
    ticket: token => verifyTicket(secret, token),
    record(kill) {
      const body = JSON.stringify({ ...kill, time: Date.now() })
      return retryWrite(async () => {
        const response = await send(CUSTOM_GAME_SITE + '/api/arena/kill', {
          method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(4000),
          headers: { 'Content-Type': 'application/json', 'X-Goldwake-Signature': signReport(secret, body) },
        })
        if (!response.ok) throw Error('Progress unavailable')
        return (await response.json() as { coins: number }).coins
      })
    },
  }
}
