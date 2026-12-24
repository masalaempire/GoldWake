import {Peer,until,wait} from './peer.ts'
import assert from 'node:assert/strict'

const sizes=process.env.COUNTS?.split(',').map(Number)??[40,50]
const seconds=Number(process.env.SECONDS_PER_RUN??15)
for(const count of sizes){
  const users=Array.from({length:count},()=>new Peer())
  const code='FLEET'+Date.now().toString(36)
  const start=performance.now()
  try{
    await users[0].connect(code);await users[0].join(0)
    const seat=users[0].room.roomId
    for(let i=1;i<count;i+=5)await Promise.all(users.slice(i,i+5).map(async(u,j)=>{
      await u.connect(code,seat)
      await u.join(i+j,count===40&&i+j>7?users[(i+j)%8].ship.id:0)
    }))
    const bots=3*Math.min(5,Math.floor((50-count)/3))
    await until(()=>users.every(u=>u.data.players.filter(p=>!p.bot).length===count),'full roster',10000)
    const ships=users[0].data.ships.length-bots/3
    assert.equal(ships,count===40?8:count)
    for(let i=0;i<ships;i++)users[i].use()
    await wait(450)
    users.forEach(u=>u.gaps=[])
    const t=users[0].data.t,begin=performance.now()
    for(let k=0;k<seconds*10;k++){
      users.forEach((u,i)=>u.steer({forward:i<ships?1:0,right:Math.sin(k/10+i)*.25}))
      await wait(100)
    }
    const elapsed=(performance.now()-begin)/1000
    const ratio=(users[0].data.t-t)/elapsed
    assert.ok(users.every(u=>u.data.players.length===count+bots&&!u.error))
    const gaps=users.flatMap(u=>u.gaps).sort((a,b)=>a-b),pct=(n:number)=>Math.round(gaps[Math.floor(gaps.length*n)])
    console.log(JSON.stringify({clients:count,ships,samples:gaps.length,medianMs:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),totalS:Math.round((performance.now()-start)/1000),clockRatio:+ratio.toFixed(3)}))
    assert.ok(ratio>.9&&pct(.95)<220)
  }finally{
    await Promise.allSettled(users.map(u=>u.close()))
  }
}
