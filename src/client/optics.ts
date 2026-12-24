import {Vector3} from 'three'
import {clamp,dist,HULL_HP,inCover,lerp,SHIPS} from '../shared/world.ts'
import type {Ship} from '../shared/world.ts'
import type {Voyage} from './voyage.ts'

const projected=new Vector3()

// Only identify a vessel actually in the lenses. The island can hide a hull
// or mast, even if a ship's centre projects onto the graticule.
function sighted(v:Voyage){
  const camera=v.stage.camera,eye=camera.position
  let target:Ship|undefined,best=.24
  for(const s of v.ships.values()){
    if(s.sunk||s.id===v.player?.deck)continue
    const d=dist(s,eye)
    if(d>550||d<1)continue
    const h=clamp(eye.y+Math.tan(camera.rotation.x)*d,1,15)
    projected.set(s.x,h,s.z).project(camera)
    if(projected.z<0||projected.z>1)continue
    const gap=Math.hypot(projected.x*camera.aspect,projected.y)
    if(gap>=best+Math.min(.31,12/d))continue
    let clear=true
    for(let n=1;n<d-1;n+=2){
      const k=n/d
      if(inCover(v.islands,{x:lerp(eye.x,s.x,k),z:lerp(eye.z,s.z,k)},lerp(eye.y,h,k))){
        clear=false;break
      }
    }
    if(clear&&(!target||gap<best)){target=s;best=gap}
  }
  return target
}

export function binoculars(c:CanvasRenderingContext2D,v:Voyage,cargo:Map<number,number>,w:number,h:number){
  const camera=v.stage.camera
  const r=Math.min(w*.321,h*.454),off=r*.49,a=Math.acos(off/r),x=w/2,y=h/2
  const glass=new Path2D()
  glass.arc(x-off,y,r,a,2*Math.PI-a)
  glass.arc(x+off,y,r,Math.PI+a,3*Math.PI-a)
  glass.closePath()
  const mask=new Path2D(glass)
  mask.rect(0,0,w,h)
  c.save()
  c.globalAlpha=clamp((v.aim-.38)*3,0,1)
  c.fillStyle='#030b11';c.fill(mask,'evenodd')
  c.shadowBlur=r*.17;c.shadowColor='#020c13'
  c.strokeStyle='#07141a';c.lineWidth=12;c.stroke(glass)
  c.shadowBlur=0;c.strokeStyle='#cfa4609e';c.lineWidth=1.3;c.stroke(glass)
  c.fillStyle='#ffe9a8'
  c.shadowColor='#05242e';c.shadowBlur=3
  // Fine ticks stay readable on both white sails and open sea.
  c.strokeStyle='#fff3c5';c.lineWidth=1.35;c.beginPath()
  const step=clamp(r/14,8,31)
  for(const side of [-1,1]){
    c.moveTo(x+side*6,y);c.lineTo(x+side*step*5.7,y)
    c.moveTo(x,y+side*6);c.lineTo(x,y+side*step)
    for(let j=1;j<=5;j++){
      const u=x+side*j*step,k=j%2?3:6
      c.moveTo(u,y-k);c.lineTo(u,y+k)
    }
  }
  c.stroke()
  c.beginPath();c.arc(x,y,1.9,0,2*Math.PI);c.fill()
  const heading=(Math.round(-camera.rotation.y*180/Math.PI)%360+360)%360
  const name=['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]
  c.font='700 16px Cond'
  c.fillText('4×     '+name+'  '+String(heading).padStart(3,'0')+'°',x,y-r*.87-22)
  const target=sighted(v)
  if(target){
    const value=cargo.get(target.id)??0
    const title=SHIPS[target.slot]+'   ·   '+Math.round(dist(camera.position,target))+' m'
    const stats=value.toLocaleString('en-US')+' gold   ·   '+Math.ceil(target.hp)+' / '+HULL_HP+' HP'
    const base=y+r*.59
    c.font='600 17px Cond'
    const width=Math.max(c.measureText(title).width,c.measureText(stats).width)+34
    c.fillStyle='#061c29ed';c.beginPath();c.roundRect(x-width/2,base-26,width,52,7);c.fill()
    c.fillStyle='#fff3ce';c.fillText(title,x,base-10)
    c.fillStyle='#ffd067';c.font='600 15px Cond';c.fillText(stats,x,base+10)
  }
  c.restore()
}
