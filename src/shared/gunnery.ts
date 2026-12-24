import { ahead, DECK, STATIONS, toWorld } from './world.ts'
import type { Ship } from './world.ts'

export const GRAVITY = 14
export const GUN_HEIGHT = .89
export const GUN_MOUNT = 2.53
export const BARREL = 1.354
// Special rounds are crew unlocks. The selected load belongs to the gunner.
export const ROUNDS = [
  {name:'Round shot', icon:'round', cost:0, id:0},
  {name:'Scatter', icon:'scatter', cost:750, id:6},
  {name:'Fireshot', icon:'fireshot', cost:1250, id:7}
] as const
export const SCATTER = 1, FIRE = 2
export const hasRound = (s:Ship, ammo:number) =>
  ammo===0 || (ammo===SCATTER||ammo===FIRE) && !!(s.arsenal & ammo)
export const shotDamage = (s: Ship, ammo=0) => ammo===SCATTER?7+s.power:ammo===FIRE?64+2*s.power:26+4*s.power
export const shotSpeed = (s: Ship, ammo=0) => (ammo===FIRE?24:39) * (1 + .12 * s.powder)
export const reloadTime = (s: Ship, ammo=0) => 3.1 - .3 * s.reload + (ammo===FIRE?1.2:ammo===SCATTER?.35:0)
export const SPREAD = .135

export function mount(index: number) {
  const st = STATIONS[index + 3]
  return { x: Math.sign(st.x) * GUN_MOUNT, z: st.z }
}

// The ball exits along the bore, even at the limits of traverse and elevation.
export function launch(s: Ship, index: number, yaw: number, pitch: number, ammo=0) {
  const pivot = toWorld(s, mount(index)), azimuth = s.yaw + yaw
  const speed = shotSpeed(s,ammo), horizontal = speed * Math.cos(pitch)
  return {
    ...ahead(pivot, azimuth, BARREL * Math.cos(pitch)),
    y: DECK + GUN_HEIGHT + BARREL * Math.sin(pitch),
    vx: Math.sin(azimuth) * horizontal, vz: -Math.cos(azimuth) * horizontal,
    vy: speed * Math.sin(pitch), damage: shotDamage(s,ammo), ammo
  }
}

// Seven trajectories through a single muzzle. Keep the centre ball on the
// sight line, with the other six fanning out over a shallow vertical arc.
export function salvo(s:Ship,index:number,yaw:number,pitch:number,ammo:number){
  const center=launch(s,index,yaw,pitch,ammo),balls=[center]
  if(ammo===SCATTER)for(let n=1;n<=3;n++)for(const side of [-1,1]){
    const a=s.yaw+yaw+side*SPREAD*n/3, el=pitch+[0,.024,-.018,.009][n]
    const v=shotSpeed(s,ammo),h=v*Math.cos(el)
    balls.push({...center,vx:h*Math.sin(a),vy:v*Math.sin(el),vz:-h*Math.cos(a)})
  }
  return balls
}
