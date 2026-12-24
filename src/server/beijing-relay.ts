import type { Duplex } from 'node:stream'
import type { ArenaHost, Peer } from '../arena/host.ts'
import { BEIJING_UPGRADE, lines } from '../arena/beijing.ts'

// nginx has already validated TLS and the dedicated route has checked the
// origin, room and size. Keep the same command limits and disconnect grace
// as the ordinary WebSocket endpoint. Only server messages can request close.
export function attachRelay(socket: Duplex, head: Buffer, host: ArenaHost) {
  let closed = false
  const peer: Peer = {
    get readyState() { return closed || socket.destroyed ? 3 : 1 },
    get bufferedAmount() { return socket.writableLength },
    send(data) {
      if (closed || socket.destroyed) return
      if (socket.writableLength > 65536) return peer.close(4000, 'Backlog')
      socket.write(data + '\n')
    },
    close(code) {
      if (closed) return
      closed = true
      host.close(peer, code === 1000)
      socket.end('!' + code + '\n')
    },
  }
  const receive = lines(1500, line => {
    if (closed) return
    if (Buffer.byteLength(line) > 2048) return peer.close(1009, 'Bad length')
    host.message(peer, line)
  })
  const disconnect = () => {
    if (!closed) host.close(peer)
    closed = true
    socket.destroy()
  }
  socket.on('end', disconnect)
  socket.on('error', disconnect)
  socket.on('close', disconnect)
  // Node HTTP sockets keep their byte encoding after upgrade. Decode across
  // TCP reads so a split UTF-8 sequence still produces one intact name.
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const input = (chunk: Buffer) => {
    if (closed) return
    try { receive(decoder.decode(chunk, { stream: true })) } catch { peer.close(1007, 'Invalid data') }
  }
  socket.on('data', input)
  socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: ' + BEIJING_UPGRADE + '\r\n\r\n')
  host.open(peer)
  if (head.length) input(head)
}
