import type { ArenaMap, Block } from './map.ts'

// Highwater, in metres. Each deck is both a collision solid and an ordered
// landing. Heights are measured from the sea, not from the previous deck.
const deck = (x: number, z: number, h: number, w: number, d = w): Block => ({ x, z, h, w, d, kind: 'deck' })
const decks = [
  // The quay: wide run-ups, then two offset landings and a descending jump.
  deck(-24, 26, 3, 7, 5),
  deck(-24, 19.4, 3.3, 3.5, 3.2),
  deck(-22, 13.4, 3.7, 3),
  deck(-24.6, 7.7, 4.25, 2.8),
  deck(-24.6, 1.4, 4.65, 1.65, 3.4),
  deck(-27, -4.6, 5.25, 2.6),
  deck(-24, -10.6, 4.8, 2.5),
  deck(-24, -16.9, 5.35, 2.35),
  deck(-24, -24, 5.8, 5),

  // The crosswinds: turn east, cross the narrow spars and climb the posts.
  deck(-16.6, -24, 6.25, 3.4, 1.45),
  deck(-10.5, -26.4, 6.7, 2.25),
  deck(-5.2, -23, 7.35, 2.2),
  deck(.8, -24.8, 8.15, 2.45),
  deck(7.4, -24.8, 8.25, 3.5, 1.15),
  deck(13.2, -21.7, 8.7, 2.1),
  deck(18.7, -24, 9.5, 2.25),
  deck(26, -24, 9.65, 5),

  // The switchbacks: two big changes of direction around the harbour.
  deck(26, -16.7, 10.35, 1.4, 3.1),
  deck(22, -12.1, 10.95, 2),
  deck(16, -12.1, 11.65, 2.2),
  deck(16, -5.2, 11.1, 1.2, 3.6),
  deck(20.5, -.6, 11.65, 1.95),
  deck(26.6, 1.6, 11.8, 2.1),
  deck(26.6, 8.3, 11.25, 1.65, 2.6),
  deck(26.6, 15.9, 11.7, 5),

  // The crown: a long drop, thin balance beams and a sprint up to the flag.
  deck(21.4, 21.5, 12.35, 2),
  deck(14.6, 21.5, 12.6, 2.15, 1.25),
  deck(8, 21.5, 11.8, 3, 1),
  deck(3.6, 17, 12.6, 1.9),
  deck(3.6, 10.6, 13, 1.15, 2.45),
  deck(-1, 6.3, 13.7, 1.85),
  deck(-7, 6.3, 14.25, 2, 1.5),
  deck(-7, -2.2, 14.6, 6, 6),
]
export const CHECKPOINTS = [8, 16, 24] as const
export const FINISH = decks.length - 1
export const checkpoint = (step: number) => CHECKPOINTS.findLast(n => step >= n) ?? 0

export type Run = {
  step: number; falls: number; finishes: number
  started?: number; time?: number; best?: number
}
export function newRun(previous?: Run): Run {
  return { step: 0, falls: 0, finishes: previous?.finishes ?? 0,
    ...(previous?.best !== undefined && { best: previous.best }) }
}

export function startingPose(step: number, route = decks) {
  const { x, z, h } = route[step], next = step < FINISH ? route[step + 1] : undefined
  const yaw = next ? Math.atan2(next.x - x, z - next.z) : 0
  return { x, y: h, z, yaw, pitch: -.2 }
}

export const HIGHWATER: ArenaMap = {
  id: 'highwater', width: 66, length: 66, solids: decks, sites: [], targets: [],
  spawn: () => startingPose(0),
}
