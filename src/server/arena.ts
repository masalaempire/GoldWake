import type { IncomingMessage, Server } from 'node:http'
import { WebSocketServer } from 'ws'
import { ArenaHost } from '../arena/host.ts'
import { arenaMode, beijingRoom, courseForRoom, isSize, localRoom, quickRoom, roomKey } from '../arena/catalog.ts'
import { fill, type Filling } from '../arena/queue.ts'
import { BEIJING_UPGRADE, isGameSite } from '../arena/beijing.ts'
import { attachRelay } from './beijing-relay.ts'
import type { Progress } from '../arena/progress.ts'

export const arenaRequest = (req: IncomingMessage) => req.url?.split('?')[0] === '/fps-socket'
export function attachArena(server: Server, region: 'local' | 'beijing' = 'local', progress?: Progress) {
  const beijing = region === 'beijing'
  const rooms = new Map<string, ArenaHost>()
  const publicRooms = new Map<string, Filling>()
  const sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 2048 })
  server.on('upgrade', (req, socket, head) => {
    if (!arenaRequest(req)) return
    const url = new URL(req.url!, 'http://localhost')
    const size = Number(url.searchParams.get('size'))
    const requested = url.searchParams.get('room') ?? ''
    const origin = req.headers.origin
    const allowed = beijing
      ? isGameSite(origin) && beijingRoom(requested)
      : !beijingRoom(requested) && !requested.startsWith('NEA-') &&
        (!origin || ['http://' + req.headers.host, 'https://' + req.headers.host].includes(origin))
    if (!allowed || !roomKey(requested, size) || !isSize(size)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    // Select the room only at this host. Both transports share one queue
    // and one simulation, including rejoining a seat on a different route.
    const select = () => {
      let code = requested
      if (quickRoom(code)) {
        const mode = arenaMode(code), queue = code + ':' + size
        const last = publicRooms.get(queue)
        const seats = last ? rooms.get(roomKey(last.code, size))?.seats ?? 0 : 0
        const picked = fill(last, seats, size, Date.now(), mode, beijing ? 'BJ-' : '', courseForRoom(code))
        publicRooms.set(queue, picked)
        code = picked.code
      }
      const key = roomKey(code, size)
      if (localRoom(code) && !rooms.has(key) && url.searchParams.get('create') !== '1') return
      const host = rooms.get(key) ?? new ArenaHost(size, code, () => rooms.delete(key), beijing ? progress : undefined)
      rooms.set(key, host)
      return host
    }
    if (beijing && req.method === 'GET' && req.headers.upgrade === BEIJING_UPGRADE) {
      const host = select()
      if (!host) return socket.destroy()
      attachRelay(socket, head, host)
      return
    }
    sockets.handleUpgrade(req, socket, head, ws => {
      const host = select()
      if (!host) return ws.close(4005, 'No host')
      ws.on('message', (raw, binary) => host.message(ws, binary ? null : raw.toString()))
      ws.on('close', code => host.close(ws, code === 1000))
      ws.on('error', () => host.close(ws))
      host.open(ws)
    })
  })
}
