import { absPos, dist2, nearestIsland } from '../shared/world.ts'
import { packPirate, packShip, packShot, packTreasure } from '../shared/wire.ts'
import type { Packet } from '../shared/wire.ts'
import type { Match } from './match.ts'

// Compute quantized positions once per tick, independently of the number of
// connected players. Nearby vessels get motion frames between roster updates.
export function snapshots(m: Match) {
  const crew = [...m.players.values()],
    ships = [...m.ships.values()]
  const roster: Packet['roster'] = crew.map(p => p.guest ? [p.id, p.name, p.bot, true] : [p.id, p.name, p.bot])
  const pi = crew.map(packPirate),
    si = ships.map(packShip),
    bi = m.shots.map(packShot)
  const positions = crew.map((p) => absPos(p, m.ships))
  let loot: number[][] | undefined
  return (id: number, full: boolean, rev: number): Packet => {
    const p = m.players.get(id)
    const control = p && m.controls.get(id)
    const center = p ? absPos(p, m.ships) : { x: 0, z: 0 }
    const packet: Packet = {
      finish: m.finish,
      t: Math.round(m.now * 1000),
      self: id,
      epoch: m.epoch,
      win: m.winner,
      next: Math.round(m.restartAt * 100),
      ready: m.ready.size,
      since: Math.round(m.started * 100),
      u: full ? pi : pi.filter((a, j) => a[1] === p?.team || dist2(positions[j], center) < 180 ** 2),
      s: full
        ? si
        : si.filter((a, j) => a[0] === p?.team || a[0] === p?.deck || dist2(ships[j], center) < 180 ** 2),
      b: bi,
      me: p
        ? [
            p.wallet,
            Math.round(p.toolReady * 100),
            Math.round(p.switchAt * 100),
            m.signal(p),
            nearestIsland(center).id,
            control?.input.seq ?? 0,
            Math.round((m.now - (control?.time ?? m.now)) * 1000),
          ]
        : [0, 0, 0, 0, 0, 0],
    }
    if (full) packet.roster = roster
    if (p && rev !== m.lootRevision) packet.l = loot ??= [...m.items.values()].map(packTreasure)
    return packet
  }
}
