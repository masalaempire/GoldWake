import type { ArenaMap, Block } from './map.ts'

// The creek doubles back around a forested ridge. Long, narrow footprints
// are fallen cedars, with wider shelves for taking the turns at each bend.
const shelf = (x: number, z: number, h: number, w: number, d = w): Block => ({ x, z, h, w, d, kind: 'deck' })
const trail = [
  // Ford the low pools and cut left at the twin falls.
  shelf(-23, 42, 3.3, 7, 5),
  shelf(-23, 35.3, 3.6, 4.6, 3.1),
  shelf(-20.6, 29.5, 3.95, 3.6, 2.9),
  shelf(-16.3, 25, 4.45, 3.45, 3),
  shelf(-18.7, 19.3, 4.85, 2.6, 2.8),
  shelf(-23.9, 15.8, 5.4, 3.4, 1.7),
  shelf(-27.3, 10.3, 5.65, 3, 2.7),
  shelf(-27.3, 3.65, 5.05, 1.65, 3.4),
  shelf(-24.4, -2.8, 5.4, 5.4, 5),

  // Head upstream on the west bank, then climb the ravine.
  shelf(-18.3, -6.4, 5.95, 3.5, 2.5),
  shelf(-17, -12.6, 6.4, 1.55, 3.5),
  shelf(-21.9, -16.6, 6.85, 2.45, 2.5),
  shelf(-26.7, -20.7, 7.5, 2.55, 2.7),
  shelf(-26.7, -27.3, 7.8, 3.9, 2.55),
  shelf(-22.6, -32.4, 7.35, 2.6),
  shelf(-16.7, -34.6, 8.05, 2.5, 2.85),
  shelf(-9.8, -34.6, 8.5, 5.1, 5.5),

  // Cut across the cascade, weaving in and out of the trees.
  shelf(-3.9, -38.3, 8.95, 3.2, 1.65),
  shelf(2.2, -39.6, 9.5, 3.1, 2.7),
  shelf(6.1, -34.4, 8.85, 2.4, 2.9),
  shelf(12.3, -32.8, 9.35, 3.65, 1.35),
  shelf(17.4, -36.4, 9.8, 2.6),
  shelf(23.6, -34.2, 9.05, 3.3, 2.25),
  shelf(26.3, -28.3, 8.5, 1.4, 3.3),
  shelf(26.3, -21.2, 8.95, 5, 5.6),

  // Descend to the bend, then sprint up to the shrine above the pool.
  shelf(21.4, -16.1, 8.35, 2.65, 2.25),
  shelf(16, -12.3, 7.7, 3.3, 1.55),
  shelf(15.5, -6.1, 8.35, 2.45, 3.1),
  shelf(20.5, -2.1, 8.85, 2.4),
  shelf(26.3, .5, 9.45, 2.4, 2.8),
  shelf(26.3, 7.1, 9.65, 1.4, 3.8),
  shelf(22.3, 12.1, 10.3, 2.3),
  shelf(22.3, 19.2, 10.8, 6, 6),
]

// These shoulders extend the running surface into the hillside. Keep their
// collision separate so runners have to cross the numbered tip of each shelf.
export const banks = new Map<number, Block>()
for (const [i, dx, dz] of [
  [0, -5, 0], [1, -4, 0], [3, 4, 0], [4, 3, 0], [6, -4, 0], [8, -5, 0], [9, 4, 0],
  [12, -3, 0], [13, -5, 0], [15, 0, -4], [16, 0, -5], [18, 0, -2], [19, 0, 5],
  [21, 0, -4], [22, 0, -3], [24, 6, 0], [27, -3, 0], [29, 5, 0], [31, -4, 0], [32, 6, 0],
]) {
  const { x, z, w, d, h } = trail[i]
  banks.set(i, shelf(x + (dx + Math.sign(dx) * w) / 2, z + (dz + Math.sign(dz) * d) / 2,
    h, dx ? Math.abs(dx) : w * .81, dz ? Math.abs(dz) : d * .81))
}

export const MOSSFALL: ArenaMap = {
  id: 'mossfall', width: 78, length: 102, solids: [...trail, ...banks.values()], sites: [], targets: [],
  spawn: () => ({ x: trail[0].x, y: trail[0].h, z: trail[0].z, yaw: 0, pitch: -.2 }),
}
