import {coastRadius,pool,river,riverWidth,riverX,sites,trailRings,GOLDHEART,COAST_EXTENT,waterDistance} from '../shared/goldheart.ts'
import {BANK_RADIUS,dist,TAU,SEA_LIMIT} from '../shared/world.ts'
import {el,isTouch,label} from './input.ts'
import {shipColor,type HUD} from './hud.ts'

const half=400,ink='#172b40',paper='#f3e8c9',red='#b9312a'
const landmarks=[...sites,{name:'Falls',...pool},{name:'River mouth',x:riverX(GOLDHEART.radius),z:GOLDHEART.radius}]
type LabelBox={x:number;y:number;width:number;mark:typeof landmarks[number]}

function bearings(c:CanvasRenderingContext2D){
  c.fillStyle=paper;c.fillRect(-half,-half,half*2,half*2)
  c.strokeStyle='#35515f26';c.lineWidth=1.15
  c.beginPath()
  for(let j=-5;j<=5;j++){
    const b=j*70
    c.moveTo(b,-382);c.lineTo(b,382);c.moveTo(-382,b);c.lineTo(382,b)
  }
  c.stroke()
  for(const n of [110,200,316,375,383]){c.beginPath();c.arc(0,0,n,0,TAU);c.stroke()}
  c.save()
  for(let j=0;j<72;j++){
    c.strokeStyle=j%3?'#35515f66':'#35515f99'
    c.beginPath();c.moveTo(0,-375);c.lineTo(0,j%3?-382:-361);c.stroke()
    if(j%9===0){c.strokeStyle='#35515f32';c.beginPath();c.moveTo(0,0);c.lineTo(0,376);c.stroke()}
    c.rotate(TAU/72)
  }
  c.restore()
  // The two faces of each bearing use the same inks as the ship and pin.
  c.save();c.translate(76-half,91-half)
  c.strokeStyle=ink;c.lineWidth=2;c.beginPath();c.arc(0,0,27,0,TAU);c.stroke()
  for(let j=0;j<8;j++){
    const point=j%2?-23:-41
    c.fillStyle=c.strokeStyle=j===0?red:ink
    c.beginPath();c.moveTo(0,0);c.lineTo(-7,-7);c.lineTo(0,point);c.lineTo(7,-7);c.closePath();c.stroke()
    c.beginPath();c.moveTo(0,0);c.lineTo(-7,-7);c.lineTo(0,point);c.fill()
    c.rotate(TAU/8)
  }
  c.font='800 28px Cond';c.fillStyle=red;c.fillText('N',0,-56)
  c.restore()
}

function drawIsland(c:CanvasRenderingContext2D,r:number,detail:boolean){
  // Share the actual shoreline, trails and tidal channel with the world.
  const coast=(pad:number)=>{
    c.beginPath()
    for(let j=0;j<160;j++){
      const a=j*TAU/160,d=(coastRadius(a)+pad)*r
      c.lineTo(Math.sin(a)*d,-Math.cos(a)*d)
    }
    c.closePath()
  }
  const water='#75b8b5'
  for(const [pad,color] of [[10,water],[0,'#ffda87'],[-14,'#4c836d']] as const){
    coast(pad)
    c.fillStyle=color;c.fill();c.strokeStyle=pad?'#28595e99':ink;c.lineWidth=pad?1.6:2.7;c.stroke()
  }
  c.save();coast(10);c.clip()
  c.save();coast(-14);c.clip()
  c.strokeStyle='#ffe8a9';c.setLineDash([7,5]);c.lineWidth=detail?3:2.4
  if(detail){
    for(let j=0;j<8;j++){
      c.beginPath()
      const a=j*TAU/8
      for(let d=27;d<COAST_EXTENT;d+=2){
        const bend=4*Math.sin(d*Math.PI/38)*Math.cos(3*a+.8)
        const u=a+(j%2?-1:1)*bend/d
        c.lineTo(Math.sin(u)*d*r,-Math.cos(u)*d*r)
      }
      c.stroke()
    }
  }
  for(const [radius,bend] of trailRings){
    c.beginPath()
    for(let j=0;j<128;j++){
      const a=j*TAU/128,d=(radius+bend*Math.sin(4*a))*r
      c.lineTo(Math.sin(a)*d,-Math.cos(a)*d)
    }
    c.closePath();c.stroke()
  }
  c.restore()
  c.fillStyle=water;c.strokeStyle='#ffe8a9';c.lineWidth=4
  c.beginPath()
  for(const side of [-1,1])for(let j=0;j<=72;j++){
    const z=pool.z+(side>0?j:72-j)*(river.end-pool.z)/72
    c.lineTo((riverX(z)+side*riverWidth(z))*r,z*r)
  }
  c.stroke();c.fill()
  c.beginPath();c.arc(pool.x*r,pool.z*r,pool.radius*r,0,TAU);c.fill()
  if(detail)c.scale(2,2)
  c.fillStyle=ink;c.beginPath()
  c.moveTo(-17,9);c.lineTo(-4,-17);c.lineTo(3,-6);c.lineTo(8,-10);c.lineTo(16,9);c.fill()
  c.fillStyle=paper;c.beginPath();c.moveTo(-4,-13);c.lineTo(-3,-3);c.lineTo(-8,-5);c.fill()
  c.restore()
}

function letter(c:CanvasRenderingContext2D,r:number,detail:boolean){
  c.fillStyle=ink;c.font='400 48px Pirata';c.fillText(GOLDHEART.name,0,detail?-349:-221)
  c.font='700 32px Cond';c.lineJoin='round'
  const offsets=detail?[[-49,-205],[185,-55],[-57,199],[-188,4],[159,65],[111,331]]:
    [[-67,-133],[160,-67],[-73,129],[-161,5],[158,49],[75,180]]
  return landmarks.map((mark,k)=>{
    const x=mark.x*r,y=mark.z*r,[dx,dy]=offsets[k]
    c.strokeStyle=ink;c.lineWidth=2.3;c.beginPath();c.moveTo(x,y);c.lineTo(dx,dy);c.stroke()
    c.beginPath();c.arc(x,y,6.5,0,TAU);c.fillStyle=paper;c.fill();c.stroke()
    c.textAlign=dx>0?'left':'right'
    const width=c.measureText(mark.name).width
    c.strokeStyle=paper;c.lineWidth=7;c.strokeText(mark.name,dx,dy)
    c.fillStyle=ink;c.fillText(mark.name,dx,dy)
    return {x:dx>0?dx:dx-width,y:dy,width,mark}
  })
}

export function chart(h:HUD){
  const v=h.v,player=v.player!
  const canvas=el<HTMLCanvasElement>('map'),c=canvas.getContext('2d')!
  const mine=v.ships.get(player.team)!
  let detail=dist(v.stage.camera.position,GOLDHEART)<COAST_EXTENT+5
  let r=0,boxes:LabelBox[]=[]
  // Paint the engraved layer only when opening or changing scale. Crew
  // flags, vessels, position and the selected pin still update every sample.
  const sheet=document.createElement('canvas')
  sheet.width=sheet.height=half*2
  const ground=sheet.getContext('2d')!
  const plot=()=>{
    r=376/(detail?COAST_EXTENT+34:SEA_LIMIT)
    label('mapKey',detail?'● Landmarks':'⚑ Bases')
    label('mapZoom',detail?'Whole sea':'Zoom in')
    ground.save()
    ground.translate(half,half);ground.textAlign='center';ground.textBaseline='middle'
    bearings(ground)
    drawIsland(ground,r,detail)
    boxes=letter(ground,r,detail)
    ground.restore()
  }
  const draw=()=>{
    c.drawImage(sheet,0,0)
    c.save();c.translate(half,half);c.textAlign='center';c.textBaseline='middle'
    for(const land of v.islands){
      if(!land.home)continue
      c.save();c.translate(land.x*r,land.z*r)
      if(land.home===mine.id){
        c.strokeStyle=red;c.lineWidth=2.5;c.beginPath();c.arc(0,0,BANK_RADIUS*r,0,TAU);c.stroke()
        c.font='800 25px Cond';c.strokeStyle=paper;c.lineWidth=6;c.strokeText('HOME',0,27)
        c.fillStyle=ink;c.fillText('HOME',0,27)
      }
      c.fillStyle=shipColor(v.ships.get(land.home));c.strokeStyle=ink;c.lineWidth=2.8
      c.beginPath();c.moveTo(-7,10);c.lineTo(-7,-15);c.lineTo(13,-15);c.lineTo(7,-8);c.lineTo(13,-1);c.lineTo(-7,-1);c.fill();c.stroke()
      c.restore()
    }
    for(const s of v.ships.values()){
      if(s.sunk||s.id!==mine.id&&dist(s,mine)>195)continue
      const own=s.id===mine.id
      c.save();c.translate(s.x*r,s.z*r);c.rotate(s.yaw)
      c.fillStyle=own?ink:red;c.strokeStyle='#fff6df';c.lineWidth=3
      c.beginPath();c.moveTo(0,-20);c.lineTo(13,14);if(own)c.lineTo(0,8);c.lineTo(-13,14);c.closePath()
      c.fill();c.stroke();c.restore()
    }
    if(h.pin){
      c.save();c.translate(h.pin.x*r,h.pin.z*r)
      c.beginPath();c.moveTo(-11,-11);c.lineTo(11,11);c.moveTo(-11,11);c.lineTo(11,-11)
      c.lineWidth=11;c.strokeStyle='#fff6df';c.stroke()
      c.lineWidth=6;c.strokeStyle=red;c.stroke()
      c.restore()
    }
    const pos=v.stage.camera.position
    c.beginPath();c.arc(pos.x*r,pos.z*r,6,0,TAU);c.fillStyle='#fff6df';c.fill()
    c.strokeStyle=ink;c.lineWidth=2.5;c.stroke();c.restore()
    const pin=h.pin
    label('mapHint',pin?pin.name+' · '+Math.round(dist(pos,pin))+' m · '+(isTouch?'Tap':'Click')+' again to clear':
      'Mark a trail, river landing or base on your compass.')
  }
  plot();draw()
  el('mapZoom').onclick=()=>{detail=!detail;plot();draw()}
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect()
    const x=(e.clientX-rect.left)/rect.width*half*2-half,y=(e.clientY-rect.top)/rect.height*half*2-half
    const box=boxes.find(b=>x>=b.x-7&&x<=b.x+b.width+7&&Math.abs(y-b.y)<19)
    const at=box?.mark??{x:x/r,z:y/r}
    const marks=[...landmarks,...v.islands.filter(i=>i.home)]
    const target=marks.sort((a,b)=>dist(a,at)-dist(b,at))[0]
    if(h.pin&&dist(h.pin,at)*r<20)h.pin=null
    else if(dist(target,at)*r<23)h.pin=target
    else if(dist(at,GOLDHEART)<COAST_EXTENT)h.pin={...at,name:waterDistance(at.x,at.z)<0?'Trail':'Landing'}
    else h.pin=null
    draw()
  }
  return draw
}
