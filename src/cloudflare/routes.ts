import { routes, type Route } from '../shared/socket.ts'

export function raceSocket(sea: string) {
  const url = new URL('/socket', location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('sea', sea)
  return new WebSocket(url)
}

export function candidate(prefix: Route) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return prefix + Array.from(bytes, byte => alphabet[byte & 31]).join('')
}

// The first exchange can include a cold start. Prefer a consistently short
// round trip over a single fast response on an erratic connection.
export function routeScore(samples: number[]) {
  if (samples.length < 3) return Infinity
  const ordered = samples.slice().sort((a, b) => a - b)
  const mid = ordered[Math.floor(ordered.length / 2)]
  return mid + (ordered.at(-1)! - mid) * .25
}

// The Worker handles ping/pong before the game handshake. A losing candidate
// creates no player, simulation timer or persistent match checkpoint.
type Endpoint = { code: string; socket?: WebSocket }
type Probe = Endpoint & { score: number }

function measure(code: string, signal: AbortSignal, count: number, open: typeof raceSocket) {
  return new Promise<Probe>(resolve => {
    const failed = { code, score: Infinity }
    if (signal.aborted) return resolve(failed)
    let socket: WebSocket
    try { socket = open(code) } catch { return resolve(failed) }
    let sent = 0, warm = false
    const samples: number[] = []
    const finish = () => {
      signal.removeEventListener('abort', finish)
      socket.onmessage = socket.onopen = socket.onerror = socket.onclose = null
      const score = routeScore(samples)
      // Reuse only sockets with no outstanding ping.
      if (samples.length === count && socket.readyState === WebSocket.OPEN) {
        resolve({ code, score, socket })
      } else {
        socket.close()
        resolve({ code, score })
      }
    }
    signal.addEventListener('abort', finish, { once: true })
    const ping = () => {
      if (socket.readyState !== WebSocket.OPEN) return finish()
      sent = performance.now()
      socket.send('ping')
    }
    socket.onopen = ping
    socket.onmessage = event => {
      if (event.data !== 'pong') return finish()
      if (warm) samples.push(performance.now() - sent)
      warm = true
      if (samples.length < count) ping()
      else finish()
    }
    socket.onclose = socket.onerror = finish
  })
}

export async function fastest(codes: string[], signal: AbortSignal, count: number, open = raceSocket, timeoutMs = 4200): Promise<Endpoint> {
  const batch = new AbortController()
  const stop = () => batch.abort()
  if (signal.aborted) stop()
  signal.addEventListener('abort', stop, { once: true })
  const timeout = setTimeout(stop, timeoutMs)
  let grace: ReturnType<typeof setTimeout> | undefined
  const results = await Promise.all(codes.map(async code => {
    const probe = await measure(code, batch.signal, count, open)
    // Allow for different cold start times, but don't hold up a good
    // connection for several seconds when one of the routes is blocked.
    if (probe.socket && !grace) grace = setTimeout(stop, 600)
    return probe
  }))
  clearTimeout(timeout)
  clearTimeout(grace)
  signal.removeEventListener('abort', stop)
  const best = results.sort((a, b) => a.score - b.score)[0]
  for (const result of results) {
    if (result !== best || signal.aborted) result.socket?.close()
  }
  return best ?? { code: 'OPEN' }
}

// A private invite pins the actual room measured by the host. Navigation
// opens it in a new document. Following the link never re-runs selection.
export async function findRace(signal: AbortSignal) {
  const best = await fastest((Object.keys(routes) as Route[]).map(candidate), signal, 5)
  best.socket?.close()
  return best.code
}

async function harbor(signal: AbortSignal, pick?: string): Promise<{code: string; rooms: string[]}> {
  const request = new AbortController()
  const stop = () => request.abort()
  if (signal.aborted) stop()
  signal.addEventListener('abort', stop, { once: true })
  const timeout = setTimeout(stop, 2000)
  try {
    const response = await fetch(pick ? '/harbor?pick=' + encodeURIComponent(pick) : '/harbor', {
      method: pick ? 'POST' : 'GET', cache: 'no-store', signal: request.signal,
    })
    if (!response.ok) throw Error('Harbor unavailable')
    return await response.json()
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', stop)
  }
}

export async function findPublicRace(signal: AbortSignal, onCheck: () => void): Promise<Endpoint> {
  let best: Endpoint | undefined
  try {
    const { code, rooms } = await harbor(signal)
    if (code || signal.aborted) return { code }
    onCheck()
    best = await fastest(rooms, signal, 3)
    if (signal.aborted) return { code: '' }
    // Two visitors can finish at once. If the POST reply was lost, check
    // the accepted choice before falling back to the original open sea.
    const selected = await harbor(signal, best.code).catch(() => harbor(signal))
    if (!signal.aborted && selected.code === best.code) {
      const chosen = best
      best = undefined
      return chosen
    }
    return { code: selected.code || 'OPEN' }
  } catch {
    return { code: signal.aborted ? '' : 'OPEN' }
  } finally {
    best?.socket?.close()
  }
}
