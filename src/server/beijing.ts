import { createServer } from 'node:http'
import { arenaRequest, attachArena } from './arena.ts'
import { FPS_VERSION } from '../arena/protocol.ts'
import { beijingProgress } from './beijing-progress.ts'

// Only the FPS host runs here. nginx terminates TLS and the Cloudflare site
// continues to serve pages, assets, LAN introductions and other regions.
const server = createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/health') return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify({ ok: true, game: 'Goldwake', region: 'Beijing', version: FPS_VERSION }))
})
server.on('upgrade', (req, socket) => {
  if (!arenaRequest(req)) socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
})
attachArena(server, 'beijing', beijingProgress(process.env.ARENA_SECRET))
server.listen(4174, '127.0.0.1')
