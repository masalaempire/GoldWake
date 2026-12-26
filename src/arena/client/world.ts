import * as T from 'three'
import { Batch } from '../../client/art/batch.ts'
import { BREAKWATER, FOUNDRY, type ArenaMap } from '../map.ts'
import type { Mirror } from './pbr.ts'
import { harbor } from './maps/breakwater.ts'
import { works } from './maps/foundry.ts'

function targets(scene: T.Scene, map: ArenaMap) {
  const group = new T.Group(), plates = new Batch()
  for (const t of map.targets) {
    // The far crates and the rear walls face back into the arena.
    const inward = map === BREAKWATER && (Math.abs(t.x) > 10 || Math.abs(t.z) > 20)
    const s = Math.sign(t.z) * (inward ? -1 : 1)
    for (const [j, color] of [0x263e4a, 0xf3e8cd, 0xe85b36, 0xf3e8cd, 0xe85b36, 0xf9b043].entries()) {
      const z = t.z + s * j * .002
      plates.tube([t.x, t.y, z], [t.x, t.y, z + s * .002], [.47, .438, .34, .26, .157, .056][j], color, 28)
    }
  }
  group.add(plates.mesh(undefined, false))
  scene.add(group)
  return group
}

export function yard(scene: T.Scene, mirror: Mirror, defusal = false) {
  harbor(scene, defusal, mirror)
  return targets(scene, BREAKWATER)
}

export function foundryYard(scene: T.Scene, mirror: Mirror, defusal = false) {
  works(scene, defusal, mirror)
  return targets(scene, FOUNDRY)
}
