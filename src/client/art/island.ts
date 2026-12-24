import {palm,sprig} from './flora.ts'
import * as T from 'three'
import {Batch,cached,compass,shaded,unlit,shadow} from './batch.ts'
import type {Tint,V} from './batch.ts'
import {pennant} from './ship.ts'
import {CRESTS,TAU,random,shoreHeight} from '../../shared/world.ts'
import type {Island} from '../../shared/world.ts'
function beach(i:Island,b:Batch,r:()=>number,near:boolean){
  const ground=(x:number,z:number)=>shoreHeight(i,i.x+x,i.z+z)
  const n=near?44:22
  const rings=[0,.19,.38,.47,.54,.64,.79,.905,.966,1.048]
  const shades=[0x4b9c57,0x62b652,0x8ac452,0xa3ce5c,0xe6d780,0xffdf93,0xffe4aa,0xffe0a3,0xe6b577]
  const points=rings.map((factor,k)=>Array.from({length:n},(_,j)=>{
    const a=TAU*j/n+.024*Math.sin(k+j*5.711)
    const d=i.radius*(factor+(k&&k<6?.058*(r()-.5):0)),x=Math.sin(a)*d,z=Math.cos(a)*d
    return [x,ground(x,z),z] as V
  }))
  for(let k=0;k<rings.length-1;k++)for(let j=0;j<n;j++){
    const next=(j+1)%n
    const a=points[k][j],c=points[k+1][j],d=points[k][next],e=points[k+1][next]
    b.tri(a,c,d,shaded(shades[k],.93+r()*.14))
    b.tri(c,e,d,shaded(shades[k],.94+r()*.14))
  }
  if(!i.home){
    const color=(i.id%3===0)?0x857878:i.id%3===1?0xa37962:0x6e757c
    const peak=(i.id===20?1.58:.62+(i.id%4)*.18)*i.radius*.54
    for(let j=0;j<8;j++){
      const a=j*TAU/8,h=peak*(j===0?1:.27+r()*.58)
      const x=j?Math.cos(a)*i.radius*.17:0,z=j?Math.sin(a)*i.radius*.17:0,y=ground(x,z)
      const w=i.radius*(j?.153:.219)
      b.tube([x,y-2,z],[x+.23,y+h,z-.11],w*1.22,shaded(color,.81+r()*.4),6,w*.72)
      b.rock([x,y+h,z],[w*.94,w*.31,w*.94],0x559142,[.02,a,.07])
      b.rock([x*.91,y+h+w*.18,z],[w*.72,w*.18,w*.67],0x91c638,[0,a,0])
      if(near)for(let k=0;k<3;k++)sprig(b,[x+r()*w*.54,y+h+w*.15,z+r()*w*.48],r,1+r()*2)
    }
  }
  const cluster=i.home?5:10
  for(let j=0;j<cluster;j++){
    const a=j*TAU/cluster+.26*r(),d=(.37+r()*.12)*i.radius
    const x=Math.cos(a)*d,z=Math.sin(a)*d,y=ground(x,z)
    palm(b,[x,y-.24,z],(i.home?3:5)+r()*5.3,r,near)
    if(near)for(let k=0;k<7;k++){
      const x1=x+(r()-.5)*4.5,z1=z+(r()-.5)*4.5
      sprig(b,[x1,ground(x1,z1)-.094,z1],r,.5+r()*1.86,k===2)
    }
    const size=.6+r()*2.25
    b.rock([x*.93,y-.09,z*.9],[size,size*.93,size*.89],j%2===0?0x679942:0x2e754c,[0,r()*3,0])
  }
  if(!near)return
  for(let k=0;k<(i.home?56:145);k++){
    const t=r()*TAU,d=(.48+r()*.52)*i.radius,x=Math.cos(t)*d,z=Math.sin(t)*d
    const y=ground(x,z)
    if(d/i.radius<.58){sprig(b,[x,y-.08,z],r,.29+.8*r());continue}
    const s=.035+r()*.23
    b.rock([x,y+.015,z],[s,s*.46,s*.74],k%3===0?0xc58f63:k%3===1?0xf7c779:0xfff1c0,[0,t,0])
  }
  for(let k=0;k<7;k++){
    const a=r()*TAU,d=i.radius*.98,x=Math.cos(a)*d,z=Math.sin(a)*d
    const s=.28+r()*.69
    b.rock([x,.14,z],[s,s*.83,s*.78],0x907967,[0,a,0])
  }
}
function tower(g:T.Group,flag:number,near:boolean){
  const b=new Batch(),bright=new Batch(),c=CRESTS[flag],trim=0x524036
  const block=(y:number,h:number,width:number,color:Tint,top=width)=>b.tube([0,y,0],[0,y+h,0],width,color,10,top)
  block(1,3.1,3.8,0x856c59,3.36);block(4.1,.54,3.53,trim)
  block(4.6,2.92,2.78,0xffefc5,2.47);block(7.52,2.35,2.47,c.color,2.23)
  block(9.87,2.76,2.23,0xffe6b1,1.91);block(12.63,.68,1.91,trim,2.45)
  block(13.28,.31,2.52,0x222b36)
  bright.tube([0,13.55,0],[0,15.63,0],1.39,0xffdf81,8)
  block(15.61,.24,1.88,trim);block(15.85,1.38,1.95,c.color,.2)
  block(17.2,2.81,.103,trim)
  if(near)for(let j=0;j<10;j++){
    const a=j*TAU/10,x=Math.sin(a),z=Math.cos(a)
    b.tube([x*1.39,13.51,z*1.39],[x*1.39,15.69,z*1.39],.091,trim)
    b.tube([x*2.25,13.5,z*2.25],[x*2.25,14.5,z*2.25],.067,trim)
    if(j%2===0)b.box([x*2.57,6.21,z*2.57],[.53,1.16,.38],0x332535,[0,a,0])
    else b.box([x*2.12,11.15,z*2.12],[.48,.98,.41],0x332535,[0,a,0])
  }
  b.hoop([0,14.5,0],2.26,.067,trim,[Math.PI/2,0,0],10)
  b.box([0,5.89,2.63],[1.25,2.5,.39],trim)
  b.box([0,7.21,2.81],[1.65,.2,.99],c.ink)
  const f=pennant(flag);f.position.y=20;f.rotation.y=1.24;f.scale.setScalar(1.35)
  g.add(b.mesh(),bright.mesh(unlit,false),f)
}
export function islandArt(isle:Island,flag=0,detail=true){
  return cached('land'+isle.seed+':'+flag+':'+Number(detail),()=>{
    const g=new T.Group(),b=new Batch()
    beach(isle,b,random(isle.seed),detail)
    const land=b.mesh(undefined,detail)
    g.add(land)
    if(isle.home)tower(g,flag,detail)
    return g
  })
}
export function chest(myth:boolean){
  return cached(myth?'mythical':'chest',()=>{
    const g=new T.Group(),b=new Batch(),glow=new Batch()
    const gold=myth?0xffe084:0xffb729,oak=myth?0x353064:0x9f4220,dark=myth?0x20193c:0x4b2117
    b.box([0,.317,0],[1.18,.554,.77],oak)
    b.tube([-.587,.573,0],[.587,.573,0],.386,oak,10)
    for(const y of [.081,.542])b.box([0,y,0],[1.22,.1,.815],gold)
    for(const x of [-.504,.504]){
      b.box([x,.315,0],[.112,.566,.833],gold)
      b.tube([x-.055,.571,0],[x+.055,.571,0],.423,gold,10)
      for(const z of [-.422,.422])for(const y of [.19,.44])b.gem([x,y,z],[.037,.037,.024],dark)
    }
    for(const d of [-1,1]){
      b.box([0,.492,d*.434],[.241,.26,.054],gold)
      b.gem([0,.516,d*.482],[.086,.093,.055],dark)
      b.hoop([d*.604,.391,0],.134,.03,gold,[0,Math.PI*.5,0],10)
    }
    if(myth){
      b.tube([-.157,.59,0],[.157,.59,0],.4,gold,10)
      glow.gem([0,1.026,0],[.225,.234,.205],0x66ffef)
      compass(glow,[0,1.34,.04],.16,0x99fafa,0xffffff)
    }
    const sh=shadow(2.34,1.51,.63);sh.position.y=.013
    g.add(b.mesh(),sh)
    if(myth)g.add(glow.mesh(unlit,false))
    return g
  })
}
