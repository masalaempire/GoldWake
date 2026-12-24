import {volley, type Sight} from '../shared/ballistics.ts'
import type {Gun} from '../shared/firearms.ts'
import type {Pirate, Ship} from '../shared/world.ts'
import type {Match} from './match.ts'

const MAX_REWIND=.25
type Sample={time:number;players:Pirate[];ships:Map<number,Ship>}

// Store a quarter second of server poses only in memory. A client supplies
// its playback clock, never a muzzle position, a target ID or a hit result.
export class AimHistory {
  private frames:Sample[]=[]
  remember(m:Match){
    if(![...m.players.values()].some(p=>!p.bot&&!p.dead)){
      this.frames.length=0
      return
    }
    while(this.frames.length&&this.frames[0].time<m.now-MAX_REWIND)this.frames.shift()
    const ships=new Map<number,Ship>()
    for(const s of m.ships.values())ships.set(s.id,{...s})
    this.frames.push({time:m.now,ships,players:Array.from(m.players.values(),p=>({...p}))})
  }
  resolve(m:Match,p:Pirate,item:Gun,aim:boolean,viewTime?:number){
    let scene:Sight={players:m.players.values(),ships:m.ships,islands:m.islands}
    if(!p.bot&&viewTime!=null&&viewTime<m.now&&Number.isFinite(viewTime)){
      const t=Math.max(m.now-MAX_REWIND,viewTime)
      let best:Sample|undefined,gap=m.now-t
      for(const sample of this.frames){
        const dt=Math.abs(sample.time-t)
        if(dt<gap&&sample.time>=m.now-MAX_REWIND){best=sample;gap=dt}
      }
      // The shooter still fires from the server's current walking position.
      // Rewind deck transforms and their cover together with remote pirates.
      if(best&&best.players.some(q=>q.id===p.id&&q.team===p.team&&q.deck===p.deck&&!q.dead)){
        scene={players:best.players,ships:best.ships,islands:m.islands}
      }
    }
    const yaw=p.yaw+(scene.ships.get(p.deck)?.yaw??0)
    return volley(scene,p,item,yaw,aim)
  }
}
