// The reload starts with the shot. Switching equipment never cancels it.
export const guns = {
  1: { range: 68, damage: 53, head: 80, reload: 1.55, fov: 52, kick: .054, sound: 'fire' },
  5: { range: 125, damage: 78, head: 115, reload: 2.35, fov: 31, kick: .083, sound: 'rifle' },
  6: { range: 27, damage: 14, head: 14, reload: 2.05, fov: 59, kick: .12, sound: 'blunderbuss' },
} as const
export type Gun = keyof typeof guns
export const isGun = (item:number): item is Gun => item===1 || item===5 || item===6
export const scatterAngle = (aim:boolean) => aim ? .088 : .145
export const isSearchTool = (item:number) => item===3
