import { COAST_EXTENT, GOLDHEART, obstacles, pool, riverDistance, riverX } from '../shared/goldheart.ts'
import { ahead, angle, bearing, clamp, coreRadius, dist, dist2 } from '../shared/world.ts'
import type { Island, Point, Ship } from '../shared/world.ts'

// Pick a point just around the near side of a blocking island. Re-evaluate in
// short steps as the boat turns or the pirate walks around a headland.
export function route(from: Point, dest: Point, islands: Island[], foot: boolean, traffic?:Iterable<Ship>): Point {
  const course = bearing(from, dest)
  if(!foot){
    // The only way out of the falls is downstream, even for a northern
    // lighthouse. Keep each turn short enough to follow the river bends.
    if(from.z<COAST_EXTENT&&riverDistance(from.x,from.z)>0){
      const z=Math.max(pool.z,from.z+9)
      return {x:riverX(z),z}
    }
    // Clear the headlands before steering round the island. A tangent to
    // the nominal coast can run aground in the next cove.
    const outward=bearing(GOLDHEART,from),turn=angle(course-outward)
    if(dist(from,GOLDHEART)<COAST_EXTENT+11&&Math.abs(turn)>1.08){
      return ahead(GOLDHEART,outward+Math.sign(turn)*.09,COAST_EXTENT+20)
    }
  }
  let stop = dist(from, dest),
    target = dest
  function avoid(i: Point, r:number) {
    const d = dist(from, i)
    const a = angle(bearing(from, i) - course)
    const along = d * Math.cos(a)
    if (along < 0.05 || along >= stop || Math.abs(Math.sin(a) * d) >= r) return
    const turn = Math.asin(clamp(r / d, 0, 1)) + (foot ? 0.095 : 0.035)
    const side = a >= 0 ? -1 : 1
    stop = along
    target = ahead(from, bearing(from, i) + turn * side, Math.max(3, along))
  }
  for (const i of islands) {
    if (i === dest || (!foot && dist2(i, dest) < 1)) continue
    avoid(i, foot ? coreRadius(i) + 1.1 : (i.home?i.radius:COAST_EXTENT) + 10)
  }
  // A loaded ship can have another hull directly between it and its new
  // home course, especially when getting underway just after a raid.
  if(traffic)for(const ship of traffic){
    if(ship!==from&&!ship.sunk&&dist2(from,ship)<52**2)avoid(ship,18)
  }
  if(foot)for(const o of obstacles(from))avoid(o, o.radius + .8)
  return target
}
