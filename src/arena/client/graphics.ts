import { potatoScale } from '../../client/render-scale.ts'

// Every graphics choice in the arena. Presets fill in the values and the menu
// can change them one at a time. Nothing here affects the simulation.
export type Graphics = {
  scale: number        // Render size relative to the display.
  materials: 0 | 1     // Painted or physically based.
  textures: 1024 | 2048 | 4096 | 8192
  shadows: 0 | 2048 | 4096 | 8192
  characters: 0 | 1    // Ground-contact shadows on visible fighters only.
  reflections: 0 | .5 | 1
  fog: 0 | 16 | 32 | 64 // Steps of volumetric light.
  clouds: 0 | 2048 | 4096 | 6144 // Width of the ray-marched sky.
  smoke: 0 | 12 | 24 | 48  // Lighting steps only. Zero uses flat lighting with the same cover.
  occlusion: 0 | 8 | 16 | 32
  lamps: 0 | 4 | 12
  bloom: 0 | 1
  grade: 0 | 1         // The color treatment of each map.
  scenery: -1 | 0 | 1  // Minimal, simple or full scenery.
  smoothing: 0 | 1 | 2 | 3 // Off, FXAA, MSAA, both.
}
export const presets: Record<'ultra' | 'high' | 'balanced' | 'low' | 'potato', Graphics> = {
  ultra: { scale: 1, materials: 1, textures: 8192, shadows: 8192, characters: 1, reflections: 1, fog: 64, clouds: 6144, smoke: 48, occlusion: 32, lamps: 12, bloom: 1, grade: 1, scenery: 1, smoothing: 3 },
  high: { scale: 1, materials: 1, textures: 4096, shadows: 4096, characters: 1, reflections: .5, fog: 32, clouds: 4096, smoke: 24, occlusion: 16, lamps: 12, bloom: 1, grade: 1, scenery: 1, smoothing: 3 },
  balanced: { scale: .85, materials: 1, textures: 2048, shadows: 2048, characters: 0, reflections: 0, fog: 16, clouds: 2048, smoke: 24, occlusion: 8, lamps: 4, bloom: 1, grade: 1, scenery: 1, smoothing: 3 },
  low: { scale: .6, materials: 0, textures: 2048, shadows: 0, characters: 0, reflections: 0, fog: 0, clouds: 0, smoke: 12, occlusion: 0, lamps: 0, bloom: 0, grade: 0, scenery: 0, smoothing: 1 },
  potato: { scale: potatoScale, materials: 0, textures: 1024, shadows: 0, characters: 0, reflections: 0, fog: 0, clouds: 0, smoke: 0, occlusion: 0, lamps: 0, bloom: 0, grade: 0, scenery: -1, smoothing: 0 },
}
export type Preset = keyof typeof presets
export const choices: { [K in keyof Graphics]: [Graphics[K], string][] } = {
  scale: [[potatoScale, 'Auto (up to 40%)'], [.5, '50%'], [.6, '60%'], [.75, '75%'], [.85, '85%'], [1, '100%'], [1.5, '150%'], [2, '200%']],
  materials: [[1, 'Physically based'], [0, 'Painted']],
  textures: [[8192, '8K'], [4096, '4K'], [2048, '2K'], [1024, '1K']],
  shadows: [[8192, '8K'], [4096, '4K'], [2048, '2K'], [0, 'Off']],
  characters: [[1, 'On'], [0, 'Off']],
  reflections: [[1, 'Full'], [.5, 'Half'], [0, 'Off']],
  fog: [[64, 'Ultra'], [32, 'High'], [16, 'Low'], [0, 'Off']],
  clouds: [[6144, 'Ultra'], [4096, 'High'], [2048, 'Low'], [0, 'Simple']],
  smoke: [[48, 'Ultra'], [24, 'High'], [12, 'Low'], [0, 'Flat']],
  occlusion: [[32, 'Ultra'], [16, 'High'], [8, 'Low'], [0, 'Off']],
  lamps: [[12, 'All'], [4, 'Few'], [0, 'Off']],
  bloom: [[1, 'On'], [0, 'Off']],
  grade: [[1, 'On'], [0, 'Off']],
  scenery: [[1, 'Full'], [0, 'Simple'], [-1, 'Minimal']],
  smoothing: [[3, 'MSAA + FXAA'], [2, 'MSAA'], [1, 'FXAA'], [0, 'Off']],
}
export const names: Record<keyof Graphics, string> = {
  scale: 'Render scale', materials: 'Materials', textures: 'Color texture size', shadows: 'Shadow detail',
  characters: 'Player contact shadows', reflections: 'Scenery reflections', fog: 'Volumetric light', clouds: 'Volumetric clouds', smoke: 'Smoke detail', occlusion: 'Ambient occlusion',
  lamps: 'Lamp lighting', bloom: 'Bloom', grade: 'Color grading', scenery: 'Scenery', smoothing: 'Antialiasing',
}
/** These shape the map while it is built, so they apply on the next page load. */
export const onReload: (keyof Graphics)[] = ['materials', 'textures', 'lamps', 'scenery', 'clouds']

const key = 'gw:fps:graphics'
export function load(store: Pick<Storage, 'getItem'> | undefined, coarse: boolean): Graphics {
  let saved: Partial<Record<keyof Graphics, unknown>> = {}
  let old = 0
  try {
    old = Number(store?.getItem('gw:fps:quality'))
    saved = JSON.parse(store?.getItem(key) ?? '{}') ?? {}
  } catch { /* Use the preset. */ }
  // Carry over a choice from the previous three-step setting.
  const start = { ...presets[old === .6 ? 'low' : old === .85 ? 'balanced' : old === 1 ? 'high' : coarse ? 'low' : 'balanced'] }
  for (const k of Object.keys(choices) as (keyof Graphics)[])
    if ((choices[k] as [unknown, string][]).some(([value]) => value === saved[k])) Object.assign(start, { [k]: saved[k] })
  return start
}
// One immutable selection for every map built this page, even after the
// menu saves pending changes or a second tab updates localStorage.
export const startup = Object.freeze(load(typeof window === 'undefined' ? undefined : window.localStorage,
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches))
export function antialiasing(mode: Graphics['smoothing']) {
  return { samples: mode & 2 ? 4 : 0, fxaa: !!(mode & 1) }
}
export function save(g: Graphics) { localStorage.setItem(key, JSON.stringify(g)) }
export const presetOf = (g: Graphics) => (Object.keys(presets) as Preset[])
  .find(name => (Object.keys(choices) as (keyof Graphics)[]).every(k => presets[name][k] === g[k]))
