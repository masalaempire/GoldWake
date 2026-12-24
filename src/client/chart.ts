import {coastRadius,pool,river,riverWidth,riverX,sites,trailRings,GOLDHEART,COAST_EXTENT,waterDistance} from '../shared/goldheart.ts'
import {BANK_RADIUS,dist,random,TAU,SEA_LIMIT} from '../shared/world.ts'
import {el,isTouch,label} from './input.ts'
import type {HUD} from './hud.ts'
import {shipColor} from './hud.ts'

export function chart(h:HUD){
  const v=h.v,player=v.player!
  const canvas=el<HTMLCanvasElement>('map'),c=canvas.getContext('2d')!
  const mine=v.ships.get(player.team)!
  const H=400
  const labels=[...sites,{name:'Falls',...pool},{name:'River mouth',x:riverX(GOLDHEART.radius),z:GOLDHEART.radius}]
  const boxes:{x:number;y:number;width:number;mark:typeof labels[number]}[]=[]
  let detail=dist(v.stage.camera.position,GOLDHEART)<COAST_EXTENT+5
  let R=0
  const draw=()=>{
    boxes.length=0
    R=376/(detail?COAST_EXTENT+34:SEA_LIMIT)
    label('mapKey',detail?'● Landmarks':'⚑ Bases')
    label('mapZoom',detail?'Whole sea':'Zoom in')
    const rand=random(5699)
    const g=c.createRadialGradient(325,365,20,400,400,560)
    g.addColorStop(0,'#fbebbd');g.addColorStop(.78,'#e0c992');g.addColorStop(1,'#b2834b')
    c.fillStyle=g;c.fillRect(0,0,800,800)
    for(let j=0;j<3000;j++){
      c.fillStyle=j%2?'#9161231e':'#fff7ce66'
      c.fillRect(rand()*800,rand()*800,rand()*3,.5+rand()*1.8)
    }
    c.save()
    c.translate(H,H);c.strokeStyle='#73582d4c';c.lineWidth=1.25
    for(let j=-5;j<=5;j++){
      const b=j*70
      c.beginPath();c.moveTo(b,-380);c.lineTo(b,380);c.moveTo(-380,b);c.lineTo(380,b);c.stroke()
    }
    for(const n of [110,200,316,376,382]){c.beginPath();c.arc(0,0,n,0,TAU);c.stroke()}
    for(let j=0;j<16;j++){
      c.rotate(TAU/16);c.beginPath();c.moveTo(0,0);c.lineTo(0,376);c.stroke()
    }
    c.save();c.translate(67-H,67-H)
    for(let j=0;j<8;j++){
      c.rotate(TAU/8);c.fillStyle=j%2?'#50382a':'#9d5a2d';c.beginPath()
      c.moveTo(0,0);c.lineTo(-8,-7);c.lineTo(0,j%2?-34:-19);c.lineTo(8,-7);c.fill()
    }
    c.font='700 21px Cond';c.textAlign='center';c.fillText('N',0,-40);c.restore()
    c.font='600 18px Cond';c.textAlign='center';c.textBaseline='middle'
    for(const land of v.islands){
      const x=land.x*R,z=land.z*R
      c.save();c.translate(x,z)

      const home=!!land.home,own=home&&land.home===mine.id
      if(home){
        const s=v.ships.get(land.home)
        c.fillStyle=shipColor(s)
        c.strokeStyle='#53341b';c.lineWidth=2.4
        c.beginPath();c.moveTo(-6,8);c.lineTo(-6,-11);c.lineTo(11,-5);c.lineTo(-6,0);c.fill();c.stroke()
        if(own){
          c.strokeStyle='#a55c0b';c.beginPath();c.arc(0,0,BANK_RADIUS*R,0,TAU);c.stroke()
          c.fillStyle='#422718';c.font='700 21px Cond';c.fillText('HOME',0,24)
        }
      }else{
        // Use the same outline as the walkable shore, with the sea inlet
        // cut through both the sand and the interior green wash.
        const coast=(pad:number)=>{
          c.beginPath()
          for(let j=0;j<160;j++){
            const a=j*TAU/160,d=(coastRadius(a)+pad)*R
            c.lineTo(Math.sin(a)*d,-Math.cos(a)*d)
          }
          c.closePath()
        }
        for(const [pad,color] of [[8,'#83ad9c'],[0,'#ffe19a'],[-14,'#659c66']] as const){
          coast(pad)
          c.fillStyle=color;c.fill();c.strokeStyle='#695739';c.lineWidth=1.4;c.stroke()
        }
        c.save();coast(8);c.clip()
        c.save()
        coast(-14);c.clip()
        c.strokeStyle='#fbe5a7';c.setLineDash([5,4]);c.lineWidth=detail?3:2
        if(detail){
          for(let j=0;j<8;j++){
            c.beginPath()
            const a=j*TAU/8
            for(let d=27;d<COAST_EXTENT;d+=2){
              const bend=4*Math.sin(d*Math.PI/38)*Math.cos(3*a+.8)
              const u=a+(j%2?-1:1)*bend/d
              c.lineTo(Math.sin(u)*d*R,-Math.cos(u)*d*R)
            }
            c.stroke()
          }
        }
        for(const [radius,bend] of trailRings){
          c.beginPath()
          for(let j=0;j<128;j++){
            const a=j*TAU/128,d=(radius+bend*Math.sin(4*a))*R
            c.lineTo(Math.sin(a)*d,-Math.cos(a)*d)
          }
          c.closePath();c.stroke()
        }
        c.restore()
        const water='#459ca3'
        c.fillStyle=water;c.strokeStyle='#f6db94';c.lineWidth=5
        c.beginPath()
        for(const side of [-1,1])for(let j=0;j<=72;j++){
          const v=pool.z+(side>0?j:72-j)*(river.end-pool.z)/72
          c.lineTo((riverX(v)+side*riverWidth(v))*R,v*R)
        }
        c.stroke();c.fill()
        c.beginPath();c.arc(pool.x*R,pool.z*R,pool.radius*R,0,TAU);c.fill()
        c.save()
        if(detail)c.scale(2,2)
        c.fillStyle='#594f3d';c.beginPath()
        c.moveTo(-17,9);c.lineTo(-4,-17);c.lineTo(3,-6);c.lineTo(8,-10);c.lineTo(16,9);c.fill()
        c.restore()
        c.restore()
        c.font=detail?'400 43px Pirata':'400 34px Pirata';c.fillStyle='#4a331f';c.fillText(land.name,0,detail?-353:-189)
        c.font=detail?'700 29px Cond':'700 24px Cond'
        const offsets=detail?[[-45,-198],[205,-44],[-47,199],[-202,4],[141,54],[109,334]]:
          [[-70,-90],[101,-42],[-86,98],[-98,5],[86,35],[60,173]]
        labels.forEach((mark,k)=>{
          const u=mark.x*R,v=mark.z*R,[dx,dy]=offsets[k]
          c.strokeStyle='#56391c';c.lineWidth=1.6;c.beginPath();c.moveTo(u,v);c.lineTo(dx,dy);c.stroke()
          c.beginPath();c.arc(u,v,4.6,0,TAU);c.fillStyle='#ffedbc';c.fill();c.stroke()
          c.textAlign=dx>0?'left':'right'
          const width=c.measureText(mark.name).width
          boxes.push({x:dx>0?dx:dx-width,y:dy,width,mark})
          c.strokeStyle='#efd8a4';c.lineWidth=4;c.strokeText(mark.name,dx,dy)
          c.fillStyle='#4d3825';c.fillText(mark.name,dx,dy)
        })
      }
      c.restore()
    }
    for(const s of v.ships.values()){
      if(s.sunk||s.id!==mine.id&&dist(s,mine)>195)continue
      c.save();c.translate(s.x*R,s.z*R);c.rotate(s.yaw)
      c.fillStyle=s.id===mine.id?'#062d45':'#ab291a';c.strokeStyle='#fff1bd';c.lineWidth=2.4
      c.beginPath();c.moveTo(0,-16);c.lineTo(10,12);c.lineTo(0,8);c.lineTo(-10,12);c.closePath();c.fill();c.stroke();c.restore()
    }
    if(h.pin){
      c.save();c.translate(h.pin.x*R,h.pin.z*R)
      c.lineWidth=4;c.strokeStyle='#af3218';c.beginPath();c.moveTo(-9,-9);c.lineTo(9,9);c.moveTo(-9,9);c.lineTo(9,-9);c.stroke()
      c.restore()
    }
    const pos=v.stage.camera.position
    c.beginPath();c.arc(pos.x*R,pos.z*R,5,0,TAU);c.fillStyle='#fdfaf0';c.fill()
    c.strokeStyle='#062d45';c.lineWidth=2;c.stroke();c.restore()
    const pin=h.pin
    label('mapHint',pin?pin.name+' · '+Math.round(dist(pos,pin))+' m · '+(isTouch?'Tap':'Click')+' again to clear':
      'Mark a trail, river landing or base on your compass.')
  }
  draw()
  el('mapZoom').onclick=()=>{detail=!detail;draw()}
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect()
    const x=(e.clientX-rect.left)/rect.width*800-H,y=(e.clientY-rect.top)/rect.height*800-H
    const box=boxes.find(b=>x>=b.x-7&&x<=b.x+b.width+7&&Math.abs(y-b.y)<19)
    const at=box?.mark??{x:x/R,z:y/R}
    const marks=[...labels,...v.islands.filter(i=>i.home)]
    const target=marks.sort((a,b)=>dist(a,at)-dist(b,at))[0]
    if(h.pin&&dist(h.pin,at)*R<20)h.pin=null
    else if(dist(target,at)*R<23)h.pin=target
    else if(dist(at,GOLDHEART)<COAST_EXTENT)h.pin={...at,name:waterDistance(at.x,at.z)<0?'Trail':'Landing'}
    else h.pin=null
    draw()
  }
  return draw
}
