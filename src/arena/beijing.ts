// Fixed destinations shared by the browser, Worker and dedicated FPS host.
// No client-supplied address or header is forwarded to the upstream socket.
export const BEIJING_IP = '47.94.47.236'
export const GAME_SITE = 'https://goldwake-seas.baiqi-qian.workers.dev'
export const CUSTOM_GAME_SITE = 'https://goldwakeseas.simonlm.one'
// Match the exact HTTPS origin, including the port. The dedicated listener
// and the Worker must accept the same hosts for private invites and public play.
export function isGameSite(origin: string | null | undefined): origin is typeof GAME_SITE | typeof CUSTOM_GAME_SITE {
  return origin === GAME_SITE || origin === CUSTOM_GAME_SITE
}
export const BEIJING_UPGRADE = 'goldwake-fps-v1'

// The TLS hop from the Worker to nginx carries the same one-line JSON sent by
// the WebSocket clients. JSON.stringify escapes newlines inside player input.
// Bound unfinished messages even if the sender never terminates a line.
export function lines(limit: number, receive: (line: string) => void) {
  let pending = ''
  return (chunk: string) => {
    let start = 0
    for (;;) {
      const end = chunk.indexOf('\n', start)
      const part = end < 0 ? chunk.slice(start) : chunk.slice(start, end)
      if (pending.length + part.length > limit) throw Error('Oversized Beijing message')
      pending += part
      if (end < 0) return
      const line = pending
      pending = ''
      if (!line || line.includes('\r')) throw Error('Invalid Beijing message')
      receive(line)
      start = end + 1
    }
  }
}
