import { candidate } from '../../cloudflare/routes.ts'
import { beijingRoom, withMode, type ArenaMode, type ArenaRegion, type Course, type Size } from '../catalog.ts'
import { BEIJING_IP } from '../beijing.ts'

// Public probes use the real matchmaking directories, but a player is only
// created after the winning WebSocket sends its join. Room links skip probes.
export function regionRooms(region: ArenaRegion, mode: ArenaMode, open: boolean, course?: Course) {
  const bj = () => open ? 'BJ-OPEN' : 'BJ-' + candidate('A')
  const nea = () => open ? 'NEA-OPEN' : candidate('N')
  const rooms = region === 'BJ' ? [bj()] : region === 'NEA' ? [nea()] :
    open ? ['OPEN', nea(), bj()] : [nea(), candidate('A'), candidate('P'), candidate('S'), bj()]
  return rooms.map(code => withMode(code, mode, course))
}

export function arenaSocketUrl(page: string, cloud: boolean, code: string, size: Size, create = false, viaSite = false) {
  // A region can only select a hard-coded endpoint. A link can never supply
  // an arbitrary WebSocket host. Offline hosts always stay on their LAN.
  const direct = cloud && beijingRoom(code) && !viaSite
  const u = new URL(direct ? 'wss://' + BEIJING_IP + '/fps-socket' : '/fps-socket', page)
  if (u.protocol === 'https:') u.protocol = 'wss:'
  else if (u.protocol === 'http:') u.protocol = 'ws:'
  u.searchParams.set('room', code)
  u.searchParams.set('size', String(size))
  if (create) u.searchParams.set('create', '1')
  return u
}
