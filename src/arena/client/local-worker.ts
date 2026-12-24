import { ArenaHost, type Peer } from '../host.ts'

// Run the same authoritative simulation away from the host's render loop.
// Seat 0 is the local player. Other IDs come from the host's channel map.
export type LocalCommand =
  | { t: 'open'; id: number; room: string; direct?: boolean }
  | { t: 'packet'; id: number; data: string }
  | { t: 'close'; id: number }
export type LocalReply =
  | { t: 'send'; id: number; data: string; motion: boolean }
  | { t: 'close'; id: number; code: number; reason: string }

let host: ArenaHost
const seats = new Map<number, Peer>()
const reply = (message: LocalReply) => postMessage(message)
globalThis.onmessage = ({ data: m }: MessageEvent<LocalCommand>) => {
  const id = m.id
  if (m.t === 'open') {
    host ??= new ArenaHost(5, m.room)
    const seat: Peer = {
      readyState: 1, bufferedAmount: 0, direct: m.direct,
      send: data => reply({ t: 'send', id, data, motion: false }),
      sendMotion: data => reply({ t: 'send', id, data, motion: true }),
      close(code, reason) {
        seat.readyState = 3
        host.close(seat)
        seats.delete(id)
        reply({ t: 'close', id, code, reason })
      },
    }
    seats.set(id, seat)
    host.open(seat)
    return
  }
  const seat = seats.get(id)
  if (!seat) return
  if (m.t === 'packet') host.message(seat, m.data)
  else {
    seats.delete(id)
    seat.readyState = 3
    host.close(seat)
  }
}
