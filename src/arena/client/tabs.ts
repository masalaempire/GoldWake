import { FPS_VERSION } from '../protocol.ts'

// The room channel carries only a fresh tab identifier. Each guest has
// a separate return path, so frames and reconnect tokens stay per seat.
export function tabChannel(room: string, key = '') {
  try { return new BroadcastChannel('goldwake:fps:' + FPS_VERSION + ':' + room + ':' + key) }
  catch { return undefined }
}

export function findHostTab(room: string) {
  const key = crypto.randomUUID()
  const lobby = tabChannel(room)
  if (!lobby) return
  const seat = tabChannel(room, key)
  try {
    if (seat) lobby.postMessage(key)
    return seat
  } catch {
    seat?.close()
    return
  } finally { lobby.close() }
}
