import assert from 'node:assert/strict'
import {Match} from '../src/server/match.ts'
import {Practice,PRACTICE_CREWS} from '../src/server/practice.ts'
import {TICK,TARGET,absPos} from '../src/shared/world.ts'
const races=Number(process.env.RACES||5),debug=!!process.env.TRACE
const results=[]
for(let j=0;j<races;j++){
  const m=new Match(73921+j*8309)
  m.join(1,{name:'Observer',ship:0,flag:1})
  const rivals=new Practice(m)
  rivals.start()
  assert.equal([...m.players.values()].filter(p=>p.bot).length,PRACTICE_CREWS*3)
  assert.equal(m.ships.size,PRACTICE_CREWS+1)
  const deliveries:unknown[]=[]
  for(let tick=0;tick<3600/TICK&&!m.winner;tick++){
    rivals.think();m.step()
    for(const e of m.events)if(e.type==='bank')deliveries.push([Math.round(m.now),e.team,e.n])
    m.events.length=0
    if(debug&&tick%300===0){
      const row=[...m.players.values()].filter(p=>p.bot).map(p=>{
        const s=m.ships.get(p.team)!,pos=absPos(p,m.ships)
        return [s.id,'s',s.x,s.z,s.yaw*57,s.speed,'p',pos.x,pos.z,p.yaw*57,p.deck,p.station,p.held,'loot',
          [...m.items.values()].filter(i=>i.deck===s.id).length,s.score].map(n=>typeof n==='number'?Math.round(n):n).join(' ')
      })
      console.log(Math.round(m.now),row.join(' | '))
    }
  }
  const s=m.ships.get(m.winner)
  const summary={seed:j,seconds:Math.round(m.now),winner:m.winner,trips:s?.trips,score:s?.score,deliveries}
  console.log(JSON.stringify(summary))
  assert.ok(s&&s.score>=TARGET,'The practice race never finished')
  results.push({trips:s.trips,seconds:m.now})
  m.act(1,'ready')
  for(let k=0;k<60;k++){rivals.think();m.step()}
  assert.equal(m.epoch,2)
  assert.ok([...m.ships.values()].every(s=>!s.score&&!s.trips))
  assert.ok([...m.players.values()].every(p=>!p.held&&!p.wallet))
}
const median=(values:number[])=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
console.log('Practice simulation median',median(results.map(r=>r.trips)),'trips,',Math.round(median(results.map(r=>r.seconds))),'seconds')
