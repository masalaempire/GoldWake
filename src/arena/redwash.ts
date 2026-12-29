import type { ArenaMap, Block } from './map.ts'

// Each shelf is a climbable part of the canyon. The tall seams after the
// route block movement into the cliff behind it, even when jumping.
const shelf = (x: number, z: number, h: number, w: number, d: number): Block => ({ x, z, h, w, d, kind: 'block' })
const shelves = [
  // Western rim. Five broad cuts in the same cliff, then a pair of fins.
  shelf(-35, 29, 4.2, 8, 6),
  shelf(-36, 21.7, 4.6, 6, 4.2),
  shelf(-37, 15, 5.1, 4, 3.7),
  shelf(-35.6, 8.6, 5.75, 6.8, 3.4),
  shelf(-36.8, 1.85, 6, 4.4, 3.65),
  shelf(-35.1, -4.7, 6.65, 7.8, 3.15),
  shelf(-32.1, -10.3, 7.25, 3, 3.3),
  shelf(-27.4, -14.6, 7.7, 3.7, 2.35),
  shelf(-21, -17.1, 8.4, 5.5, 5.5),

  // Run along the south face of the upper falls, then down the gorge.
  shelf(-13.7, -17.7, 8.8, 3.8, 5.6),
  shelf(-7.1, -18.8, 9.4, 3.2, 3.4),
  shelf(-.65, -17.3, 9.95, 3, 6.4),
  shelf(4.85, -13.75, 10.55, 2.45, 3),
  shelf(5.7, -7.25, 10.2, 3.2, 2.55),
  shelf(1.65, -1.95, 9.6, 2.45, 2.9),
  shelf(-3.7, 2.65, 8.75, 3.6, 2.5),
  shelf(-7, 9.4, 8.4, 6, 5.8),

  // The water gap. Turn back to cross the creek and hug the southern rim.
  shelf(-5.7, 16.85, 8.7, 2.65, 3.6),
  shelf(-.75, 21.1, 9.1, 2.75, 2.3),
  shelf(5.4, 22.8, 9.65, 2.6, 5.4),
  shelf(11.65, 23.8, 10.35, 3, 3.4),
  shelf(17.8, 22.4, 10.9, 2.2, 6.2),
  shelf(23.7, 19.55, 10.45, 3.15, 2.15),
  shelf(28.6, 15.15, 11.1, 2.8, 2.6),
  shelf(31, 8.5, 11.85, 6, 5.5),

  // Eastern spur. A short descent onto a narrow ridge, then up to the crown.
  shelf(32.6, 1.45, 12.4, 4.8, 3.2),
  shelf(33.5, -4.95, 13.05, 3, 2.45),
  shelf(32, -11.25, 13.5, 6, 2.3),
  shelf(33.6, -17.75, 13.15, 2.8, 2.35),
  shelf(31.3, -24, 12.6, 2.45, 3),
  shelf(26.2, -28.25, 13.35, 2.7, 2.1),
  shelf(20, -29.85, 14.1, 2.6, 3.3),
  shelf(13.45, -28, 14.85, 7.3, 7),
]
const cliffs = [
  shelf(-45, 12, 13, 12, 41), shelf(-44, 28, 17.8, 10, 11),
  shelf(-11, -26, 15.3, 26, 11), shelf(-16.4, -30, 21.15, 10, 15),
  shelf(11, 31, 17.2, 21, 11), shelf(16.5, 35, 22, 8, 11),
  shelf(41, -6, 22.7, 12, 31), shelf(46, -14.5, 28.3, 12, 9),
]
export const REDWASH: ArenaMap = {
  id: 'redwash', width: 100, length: 82, solids: [...shelves, ...cliffs], sites: [], targets: [],
  spawn: () => {
    const [a, b] = shelves
    return { x: a.x, y: a.h, z: a.z, yaw: Math.atan2(b.x - a.x, a.z - b.z), pitch: -.2 }
  },
}
