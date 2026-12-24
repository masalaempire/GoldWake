import { connect } from 'cloudflare:sockets'
import { BEIJING_IP, BEIJING_UPGRADE, isGameSite, lines } from '../arena/beijing.ts'
import { beijingRoom, roomKey, type Size } from '../arena/catalog.ts'

// Workers' HTTP fetch requires a hostname. For this IP-only origin open a
// verified TLS stream to the fixed server, then request the FPS protocol.
// Do not forward browser headers, cookies, arbitrary URLs or query strings.
export async function relayBeijing(origin: string | null, code: string, size: Size) {
  if (!isGameSite(origin) || !beijingRoom(code) || !roomKey(code, size))
    return new Response('Invalid Beijing request', { status: 403 })

  const pair = new WebSocketPair(), client = pair[0], site = pair[1]
  const response = new Response(null, { status: 101, webSocket: client })
  site.accept()
  const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let upstream: Socket | undefined
  let ended = false
  const finish = (code = 4011) => {
    if (ended) return
    ended = true
    if (site.readyState === WebSocket.OPEN) site.close(code)
    upstream?.close().catch(() => {})
  }
  const timeout = setTimeout(() => finish(), 6200)
  try {
    const socket = upstream = connect({ hostname: BEIJING_IP, port: 443 }, { secureTransport: 'on', allowHalfOpen: false })
    socket.closed.catch(() => finish())
    const reader = socket.readable.getReader(), writer = socket.writable.getWriter()
    const upgrade = [
      'GET /fps-socket?room=' + encodeURIComponent(code) + '&size=' + size + ' HTTP/1.1',
      'Host: ' + BEIJING_IP, 'Origin: ' + origin, 'Connection: Upgrade',
      'Upgrade: ' + BEIJING_UPGRADE, '', '',
    ].join('\r\n')
    await writer.write(encoder.encode(upgrade))
    let headers = ''
    const read = async () => {
      const part = await reader.read()
      if (part.done) throw Error('Beijing closed the socket')
      return decoder.decode(part.value, { stream: true })
    }
    while (!headers.includes('\r\n\r\n')) {
      headers += await read()
      if (headers.length > 8192) throw Error('Invalid response from Beijing')
    }
    const start = headers.indexOf('\r\n\r\n')
    const header = headers.slice(0, start).toLowerCase().split('\r\n')
    if (!header[0].startsWith('http/1.1 101 ') || !header.includes('upgrade: ' + BEIJING_UPGRADE))
      throw Error('Beijing upgrade failed')
    if (ended) return response
    let pending = 0
    site.addEventListener('message', event => {
      if (ended) return
      const line = event.data
      if (typeof line !== 'string' || !line || line.length > 1500 || /[\r\n]/.test(line)) return finish(4003)
      const data = encoder.encode(line + '\n')
      if (data.length > 2049 || ++pending > 96) return finish(4003)
      writer.write(data).then(() => { pending-- }, () => finish())
    })
    site.addEventListener('close', event => {
      if (ended) return
      // Flush the explicit leave message before closing a healthy connection.
      if (event.code === 1000) writer.close().then(() => finish(1000), () => finish())
      else finish()
    })
    site.addEventListener('error', () => finish())
    const forward = lines(65536, line => {
      if (ended) return
      if (line[0] === '!') {
        const code = Number(line.slice(1))
        return finish(code === 1000 || (Number.isInteger(code) && code >= 4000 && code <= 4999) ? code : 4011)
      }
      if (site.bufferedAmount > 262144) return finish(4000)
      site.send(line)
    })
    const receive = async () => {
      forward(headers.slice(start + 4))
      while (!ended) forward(await read())
    }
    void receive().catch(() => finish())
  } catch {
    finish()
  } finally {
    clearTimeout(timeout)
  }
  return response
}
