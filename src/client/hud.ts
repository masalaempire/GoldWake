import {shoreDistance, GOLDHEART} from '../shared/goldheart.ts'
import {guns,isGun,isSearchTool,scatterAngle} from '../shared/firearms.ts'
import {BELT,cargoByShip,HULL_HP,raceClock,raceSecondsLeft} from '../shared/world.ts'
import {FIRE,GRAVITY,hasRound,launch,reloadTime,ROUNDS,SCATTER,SPREAD} from '../shared/gunnery.ts'
import {binoculars} from './optics.ts'
import * as T from 'three'
import {el,label,html,isTouch} from './input.ts'
import type {Controls} from './input.ts'
import {colorCss,icon,tools} from './icons.ts'
import type {Voyage} from './voyage.ts'
import {playerLabel,type Frame,type Effect} from '../shared/protocol.ts'
import {safe} from './names.ts'
import {absPos,angle,atBase,BANK_RADIUS,bearing,clamp,CRESTS,dist,home,interact,ISLANDS,ROLES,SHIPS,STATIONS,TARGET} from '../shared/world.ts'
import type {Pirate,Point,Ship} from '../shared/world.ts'

export const gold=(v:number)=>Math.round(v).toLocaleString('en-US')
const goal=gold(TARGET)
const key=(s:string)=>'<kbd>'+s+'</kbd>'
const compassNames=['N','NE','E','SE','S','SW','W','NW']
const projected=new T.Vector3()
export function shipColor(s:Ship|undefined){return colorCss(CRESTS[s?.flag??0].color)}
const ag=(k:string,x:number)=>{
  const bar=el(k),width=clamp(x,0,100)+'%'
  if(bar.style.width!==width)bar.style.width=width
}
function select(button:HTMLElement,active:boolean){
  if(button.classList.contains('active')!==active)button.classList.toggle('active',active)
  if(button.ariaPressed!==String(active))button.ariaPressed=String(active)
}
export {safe}
const steer='<strong>W</strong> Ahead &nbsp; <strong>S</strong> Reverse &nbsp; <strong>A D</strong> Turn &nbsp; <strong>Space</strong> Stop'
const height=(n:number)=>Math.round(n)+' m'
type Mark='home'|'route'|'rival'|'crew'
const inks={home:'#ffc555',route:'#68dcd3',rival:'#ff8c66',crew:'#9ce9df'}
type Bounds=Pick<DOMRect,'left'|'right'|'top'|'bottom'>

// Keep the same symbols on bearings, shore labels and ships. A separate
// chevron points off the dial so the symbol stays recognizable at its limits.
function mark(c:CanvasRenderingContext2D,kind:Mark,x:number,y:number,size:number){
  c.fillStyle=inks[kind]
  c.beginPath()
  if(kind==='home'){
    c.moveTo(x-size*.6,y+size);c.lineTo(x-size*.6,y-size)
    c.lineTo(x+size,y-size*.9);c.lineTo(x+size*.55,y-size*.3)
    c.lineTo(x+size,y+size*.2);c.lineTo(x-size*.28,y+size*.2);c.lineTo(x-size*.28,y+size)
  }else if(kind==='crew'){
    c.arc(x,y,size*.75,0,Math.PI*2)
  }else{
    c.moveTo(x,y-size)
    c.lineTo(x+size,kind==='rival'?y+size*.75:y)
    if(kind==='route')c.lineTo(x,y+size)
    c.lineTo(x-size,kind==='rival'?y+size*.75:y)
  }
  c.closePath()
  c.lineWidth=2.6;c.strokeStyle='#0d192c';c.stroke();c.fill()
}

function compass(c:CanvasRenderingContext2D,box:DOMRect,yaw:number,loc:Point,base:Point,route?:Point,rival?:Ship){
  const {left,top,width,height}=box
  if(width<48)return
  const mid=left+width/2,line=top+height-10
  c.save()
  c.beginPath()
  c.moveTo(left,top);c.lineTo(left+width,top);c.lineTo(left+width-10,line);c.lineTo(left+10,line);c.closePath()
  c.fillStyle='#0d192cd9';c.fill()
  c.fillStyle='#f3e8c980';c.fillRect(left+10,line-1,width-20,1)
  c.font=height<45?'700 14px Cond':'700 16px Cond'
  const heading=(yaw*180/Math.PI%360+360)%360
  const step=(width-26)/165
  const tick=Math.round(heading/7.5)
  for(let n=tick-11;n<=tick+11;n++){
    const diff=n*7.5-heading,px=mid+diff*step
    if(Math.abs(diff)>81)continue
    c.globalAlpha=clamp((82-Math.abs(diff))/15,0,1)
    c.fillStyle=n%3?'#b7c7d2':'#fff6df'
    if(n%6===0)c.fillText(compassNames[(n/6+8)%8],px,top+14)
    c.fillRect(px-.7,line,1.4,n%6===0?-9:n%3===0?-7:-4)
  }
  c.globalAlpha=1
  c.fillStyle='#ff785a';c.beginPath();c.moveTo(mid-5,top);c.lineTo(mid+5,top);c.lineTo(mid,top+6);c.fill()
  const pin=(v:Point)=>{
    const delta=angle(bearing(loc,v)-yaw)*180/Math.PI
    return {px:mid+clamp(delta,-76,76)*step,side:Math.abs(delta)>76?Math.sign(delta):0}
  }
  const pointer=({px,side}:ReturnType<typeof pin>,kind:Mark,dy:number)=>{
    const py=line+dy
    if(side){
      c.beginPath();c.moveTo(px+side*8,py-4);c.lineTo(px+side*12,py);c.lineTo(px+side*8,py+4)
      c.lineWidth=4;c.strokeStyle='#0d192c';c.stroke()
      c.lineWidth=2;c.strokeStyle=inks[kind];c.stroke()
    }
    mark(c,kind,px,py,6.5)
  }
  if(rival)pointer(pin(rival),'rival',-12)
  const home=pin(base),target=route&&pin(route)
  if(target&&Math.abs(home.px-target.px)<16){
    // Keep the waypoint aligned to its true bearing. Move only the flag,
    // inwards at the tape ends, so all three marks can share a bearing.
    const side=target.side||home.side
    home.px=target.px+16*(side?-side:home.px<target.px?-1:1)
    if(home.side===target.side)home.side=0
  }
  pointer(home,'home',1)
  if(target)pointer(target,'route',1)
  c.restore()
}

// Pack overlapping names vertically above their subjects. Farther ships
// yield to near ships, the interaction cue, the sights and the thumb zones.
function place(used:Bounds[],cx:number,anchor:number,width:number,height:number,top:number,bottom:number){
  const left=cx-width/2,right=cx+width/2,half=height/2
  for(const side of [-1,1]){
    let cy=clamp(anchor,top,bottom)
    while(cy>=top&&cy<=bottom){
      const block=used.find(b=>left<b.right+3&&right>b.left-3&&cy-half<b.bottom+3&&cy+half>b.top-3)
      if(!block){
        used.push({left,right,top:cy-half,bottom:cy+half+5})
        return cy
      }
      cy=side<0?block.top-half-9:block.bottom+half+4
    }
  }
}
function tag(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,kind:Mark){
  const bottom=y+h/2
  c.fillStyle='#0d192ce8';c.fillRect(x-w/2,y-h/2,w,h)
  c.beginPath();c.moveTo(x-5,bottom);c.lineTo(x+5,bottom);c.lineTo(x,bottom+5);c.fill()
  mark(c,kind,x-w/2+11,y,5.3)
  c.fillStyle=kind==='route'?'#fff6df':inks[kind]
}
export class HUD{
  v:Voyage
  controls:Controls
  canvas=el<HTMLCanvasElement>('guide')
  ctx=this.canvas.getContext('2d')!
  pin:(Point & {name:string;home?:number})|null=null
  flash=0
  hit=0
  private hitText=''
  private critical=false
  private damageDirection?:number
  cargo=new Map<number,number>()
  private warning=0
  private incoming=0
  private gameStart=0
  private seenShip=0
  private roster=''
  private compassBox?:DOMRect
  private occupied:Bounds[]=[]
  private chatBox?:DOMRect
  constructor(view:Voyage,c:Controls){
    this.v=view;this.controls=c
    // Read geometry only when the HUD reflows, never in the frame loop.
    const fixed=['shipStatus','score','course','playerbar','quick','chatForm','log','orders']
    if(isTouch)fixed.push('stick','hop','fireTouch','aimTouch','useTouch')
    const frames=fixed.map(id=>el(id))
    const layout=new ResizeObserver(()=>{
      this.compassBox=el('compass').getBoundingClientRect()
      this.chatBox=el('chatLines').getBoundingClientRect()
      this.occupied=frames.map(n=>n.getBoundingClientRect()).filter(rect=>rect.width>0)
    })
    for(const instrument of [el('hud'),el('compass'),el('chatLines'),...frames])layout.observe(instrument)
    html('belt',BELT.map((item,k)=>'<button id="tool'+(k+1)+'" aria-label="'+ROLES[item]+'" title="'+ROLES[item]+' ['+(k+1)+']"><small>'+(k+1)+'</small>'+icon(tools[item])+'</button>').join('')+
      ROUNDS.map(({name,icon:mark},j)=>'<button hidden class="round" id="round'+j+'" aria-label="'+name+'"><small>'+(j+1)+'</small>'+icon(mark)+'<span>'+(j?name:'Round')+'</span></button>').join(''))
    label('target','/ '+goal)
    BELT.forEach((item,k)=>el('tool'+(k+1)).onclick=()=>c.act('select',item))
    ROUNDS.forEach((_,j)=>el('round'+j).onclick=()=>c.act('ammo',j))
  }
  effect(e:Effect){
    if(e.type==='join'&&e.who===this.v.player?.id)return
    if(e.type==='hurt'){this.flash=1;this.damageDirection=e.yaw}
    if(e.type==='ram'&&(e.team===this.v.player?.team||e.other===this.v.player?.team)){
      this.warning=1
      this.incoming=(e.yaw??0)+(e.team===this.v.player?.team?Math.PI:0)
      e={...e,text:'Collision · −'+e.n+' hull'}
    }
    if(e.type==='hit'){
      this.hit=1
      this.critical=!!(e.kill||e.head)
      this.hitText=e.surface==='hull'?'−'+e.n+' hull':(e.head?'Headshot · ':'')+(e.kill?'Defeated':'−'+e.n+' HP')
    }
    if(e.type==='impact'&&e.surface==='hull'&&e.team===this.v.player?.team){
      this.warning=1
      this.incoming=(e.yaw??0)+Math.PI
      e={...e,text:'Hull hit · −'+Math.ceil(e.n??0)+' HP'}
    }
    if(!e.text||e.type==='toast')return
    const row=document.createElement('div')
    row.classList.toggle('alert',e.type==='hurt'||e.type==='ram'||e.type==='impact'||e.type==='sink')
    row.textContent=e.text
    const log=el('log');log.prepend(row)
    if(log.children.length>3)log.lastElementChild?.remove()
    setTimeout(()=>row.remove(),4800)
  }
  update(f:Frame,p:Pirate){
    const s=f.ships.find(s=>s.id===p.team)
    if(!s)return
    const own=p.deck===p.team,ship=f.ships.find(s=>s.id===p.deck)
    el('log').hidden=this.controls.aiming
    const position=absPos(p,this.v.ships),site=home(s.slot,s.id)
    const portDistance=dist(s,site),docked=atBase(p,s)
    this.cargo=cargoByShip(f.loot??[],f.players)
    const localCount=f.players.filter(q=>q.team===s.id).length,load=this.cargo.get(s.id)??0
    const sig=f.epoch+':'+s.id
    if(this.roster!==sig){
      this.roster=sig;this.pin=null;this.gameStart=f.t;this.seenShip=0
      el('crewFlag').style.color=shipColor(s)
      el('log').replaceChildren()
    }
    el('score').classList.toggle('docked',docked&&p.wallet>=250)
    el('score').classList.toggle('atSea',!docked)
    el('shipStatus').classList.toggle('loaded',load>=1000)
    el('score').title=docked?'Upgrades [B]':'Upgrades [B] · Buy at your lighthouse'
    label('shipName',SHIPS[s.slot]);label('count',String(localCount))
    ag('hull',s.hp/HULL_HP*100);ag('health',p.hp);ag('progress',s.score/TARGET*100)
    el('hp').parentElement!.classList.toggle('low',p.hp<25)
    el('hpShip').parentElement!.classList.toggle('low',s.hp<HULL_HP*.25)
    const hull=Math.ceil(s.hp),onboard=gold(load),banked=gold(s.score),wallet=gold(p.wallet)
    label('hpShip',hull+'/'+HULL_HP);label('hp',String(Math.ceil(p.hp)))
    label('cargo',onboard);label('bank',banked);label('wallet',wallet)
    const left=raceSecondsLeft(f.t,f.since),time=raceClock(left)
    label('timeLeft',time)
    const status='Standings, '+SHIPS[s.slot]+', crew of '+localCount+', hull '+hull+' of '+HULL_HP+', '+onboard+' gold on deck, '+time+' left'
    const score='Upgrades, '+wallet+' gold to spend, '+banked+' of '+goal+' banked'
    if(el('shipStatus').ariaLabel!==status)el('shipStatus').ariaLabel=status
    if(el('score').ariaLabel!==score)el('score').ariaLabel=score
    el('raceTimer').classList.toggle('urgent',left<=60)
    const weapon=!!p.station||!!p.held
    const cannon=p.station>=4
    el('station').classList.toggle('rounds',cannon)
    el('belt').classList.toggle('off',weapon&&!cannon)
    for(let j=1;j<=BELT.length;j++){
      el('tool'+j).hidden=cannon
      select(el('tool'+j),!weapon&&p.item===BELT[j-1])
    }
    ROUNDS.forEach(({name,cost},j)=>{
      const button=el('round'+j)
      button.hidden=!cannon
      if(!cannon)return
      const owned=hasRound(s,j)
      select(button,p.ammo===j)
      button.classList.toggle('locked',!owned)
      button.title=name+(owned?' ['+(j+1)+']':' · '+gold(cost)+' gold at your lighthouse')
    })
    let cue='',role='',control='',info=''
    const island=ISLANDS[f.near],shore=shoreDistance(island,position)
    const a=interact({...p,yaw:this.v.lookYaw,pitch:this.v.lookPitch},this.v.ships,f.loot??[])
    if(a?.kind==='station'){
      const occ=f.players.find(u=>u.team===p.team&&u.station===a.target)
      cue=occ?.bot&&a.target===1?'Take helm from '+occ.name:
        occ?STATIONS[a.target-1].name+' · '+playerLabel(occ):'Use '+STATIONS[a.target-1].name.toLowerCase()
    }else if(a?.kind==='board')cue='Move closer to board '+SHIPS[shipById(f,a.target)?.slot??0]+' · '+gold(this.cargo.get(a.target)??0)+' gold'
    else if(a?.kind==='pickup')cue='Pick up '+gold(f.loot?.find(l=>l.id===a.target)?.value??0)+' gold'
    else if(a?.kind==='drop')cue=p.deck?'Place on deck':'Set down treasure'
    else if(a?.kind==='release')cue='Leave '+STATIONS[p.station-1].name.toLowerCase()
    if(p.held)info='Carrying '+gold(f.loot?.find(l=>l.id===p.held)?.value??0)+' gold'
    else if(p.station===1){
      this.seenShip=1
      const motion=s.throttle===0?'Stopped':s.throttle<0?'Astern':'Ahead'
      role=icon('wheel')+motion+' <b>'+Math.abs(s.speed).toFixed(1)+' m/s</b> · Sail '+Math.round(s.sail*100)+'%'
      control=isTouch?'Stick to steer · Tap Stop to anchor':steer
    }else if(p.station>=2&&p.station<4){
      role=icon('flag')+'Sail <b>'+Math.round(s.sail*100)+'%</b>'
      control=isTouch?'Move stick up or down':'<strong>W</strong> Open &nbsp; <strong>S</strong> Shorten'
    }else if(p.station>=4){
      const left=s.cannons[p.station-4]
      role=icon(ROUNDS[p.ammo].icon)+ROUNDS[p.ammo].name+' <b>'+(left?left.toFixed(1)+' s':'Ready')+'</b>'
      cue=''
      control=isTouch?'Tap a round · Drag to aim · Use to leave':'<strong>1–3</strong> Rounds &nbsp; <strong>Click</strong> Fire &nbsp; <strong>E</strong> Leave'
    }else if(!p.held){
      info=ROLES[p.item]+(p.toolReady?' · '+p.toolReady.toFixed(1)+' s':'')
      if(isGun(p.item)){
        const delay=this.v.gunDelay(p)
        info=ROLES[p.item]+(delay?' · Reloading '+delay.toFixed(1)+' s':!isTouch&&!p.deck?' · Hold Q or right click to aim':'')
      }
      if(p.item===4)info=isTouch?'Binoculars · Tap Look':'Binoculars · F toggles 4× · Hold Q'
      if(isSearchTool(p.item)){
        info+=' · '+(p.deck||shore>0?'Go ashore':f.hint===3?'Right here':f.hint===2?'Strong signal':f.hint===1?'Faint signal':'No signal')
      }
    }
    if(p.dead){info=role=cue=control=''}
    html('station',role?'<div>'+role+'</div><small>'+control+'</small>':'')
    html('prompt',cue?(isTouch||a?.kind==='board'?'':key('E'))+'<span>'+safe(cue)+'</span>':'')
    el('orders').classList.toggle('actionable',!!cue&&a?.kind!=='board')
    const [tool,...detail]=info.split(' · ')
    html('toolInfo',safe(tool)+(detail.length?'<small>'+safe(detail.join(' · '))+'</small>':''))
    el('death').hidden=!p.dead
    if(p.dead)html('death','<div>'+icon(s.sunk?'ship':'skull')+'<h2>'+(s.sunk?'Ship lost':p.hp===0?'Overboard':'Returning to ship')+'</h2><p>Respawning in <b>'+Math.ceil(p.dead)+' s</b></p></div>')
    let hint=''
    if(!p.dead){
      if(!p.station&&this.controls.fallback&&f.t-this.gameStart<8)hint='Drag to look · F to act'
      else if(own&&!this.seenShip&&f.t-this.gameStart<27&&!p.station){
        const pilot=f.players.find(u=>u.team===s.id&&u.station===1)
        hint=pilot?playerLabel(pilot)+' is steering':'Take the helm to sail for '+island.name
      }
      else if(p.station===1){
        if(load&&portDistance>BANK_RADIUS)hint='Follow the gold flag home · '+height(Math.max(0,portDistance-BANK_RADIUS))+' to bank'
        else if(docked&&p.wallet>=250)hint=isTouch?'Tap Upgrades at your base':'At home · B to upgrade'
        else if(shore<14)hint='Go ashore for gold or guard the ship'
        else if(f.t-this.gameStart<15)hint=isTouch?'Follow the turquoise diamond':'Follow the turquoise diamond · M for chart'
      }else if(!p.deck&&p.held)hint='Return to '+SHIPS[s.slot]+' · '+height(dist(position,s))
      else if(!p.deck&&shore<=0&&(isGun(p.item)||p.item===2)&&!this.v.aim)hint=isTouch?'Explore the jungle · Scan for gold':'Search the jungle · 5 to equip the scanner'
      else if(!p.deck&&shore<=0&&isSearchTool(p.item)&&f.hint)hint=f.hint===1?'Signal nearby · Keep moving':'Scan now'
      else if(!p.deck&&dist(position,s)>25&&shore>=6)hint=isTouch?'Swim back or use Menu to return':'Swim to your ship · R to return'
      else if(own&&p.held)hint='Set the treasure down before taking a station'
      else if(ship&&!own)hint='Aboard '+SHIPS[ship.slot]+' · '+gold(this.cargo.get(ship.id)??0)+' gold'
      if(isTouch){
        label('hop',p.station===1?'Stop':!p.deck&&a?.kind==='board'?'Climb':'Jump')
        label('fireTouch',p.station>=4||isGun(p.item)?'Fire':p.item===3?'Scan':p.item===4?this.controls.aiming?'Lower':'Look':'Act')
        el('aimTouch').hidden=weapon||!isGun(p.item)
        el('aimTouch').classList.toggle('active',this.controls.aiming)
      }
    }
    label('hint',hint)
  }
  draw(dt:number){
    const {player:p,frame:f,stage,ships}=this.v
    if(!p||!f)return
    const s=ships.get(p.team)
    if(!s)return
    const canvas=this.canvas,c=this.ctx,w=innerWidth,h=innerHeight
    const scale=Math.min(devicePixelRatio||1,1.6)
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);c.setTransform(scale,0,0,scale,0,0)
    }
    c.clearRect(0,0,w,h)
    this.flash=Math.max(0,this.flash-dt*1.7);this.hit=Math.max(0,this.hit-dt*1.35);this.warning=Math.max(0,this.warning-dt*.87)
    el('blood').style.opacity=String(this.flash)
    const optics=!p.dead&&!p.held&&!p.station&&p.item===4&&this.v.aim>.38
    el('hud').classList.toggle('scoped',optics)
    el('toolInfo').classList.toggle('running',this.v.running)
    if(p.dead)return
    const {camera}=stage,yaw=-camera.rotation.y,loc=camera.position,x=w/2,y=h/2
    c.textAlign='center';c.textBaseline='middle'
    if(optics){binoculars(c,this.v,this.cargo,w,h);return}
    const selfHome=home(s.slot,s.id)
    if(this.pin?.home&&!ships.has(this.pin.home))this.pin=null
    const target=this.pin
    const waypoint=p.held&&p.deck!==s.id?s:target||(!p.deck?s:this.cargo.get(s.id)?selfHome:ISLANDS[f.near])
    const used=this.occupied.slice()
    if(this.chatBox?.width&&el('chatLines').classList.contains('visible'))used.push(this.chatBox)
    used.push({left:x-32,right:x+32,top:y-38,bottom:y+38})
    const show=(p:Point,alt:number,text:string,kind:Mark,small=false)=>{
      if(!small&&this.v.aim>.35)return
      projected.set(p.x,alt,p.z).project(camera)
      if(projected.z<0||projected.z>1||Math.abs(projected.x)>.94||projected.y>.72||projected.y<-.8)return
      const anchor=y-projected.y*y
      c.font=small?'600 14px Barlow':'700 16px Cond'
      const width=Math.min(w-16,c.measureText(text).width+30)
      const cx=clamp(x+projected.x*x,width/2+6,w-width/2-6)
      // The compass still gives directions when a marker crosses the reticle.
      if(Math.abs(cx-x)<width/2+28&&Math.abs(anchor-y)<45)return
      const cy=place(used,cx,anchor,width,24,Math.max(18,anchor-72),Math.min(h-20,anchor+38))
      if(cy===undefined)return
      tag(c,cx,cy,width,24,kind)
      c.fillText(text,cx+6,cy-1,width-25)
    }
    if(dist(loc,selfHome)>38)show(selfHome,23,'Home · '+height(dist(loc,selfHome)),'home')
    if(target&&waypoint===target&&target.home!==s.id&&dist(loc,target)>6){
      show(target,Math.max(4,Math.min(17,dist(loc,target)*.17)),target.name+' · '+height(dist(loc,target)),'route')
    }else if(waypoint===GOLDHEART){
      const toShore=shoreDistance(GOLDHEART,loc)
      if(toShore>18)show(GOLDHEART,45,'Goldheart · '+height(toShore)+' to shore','route')
    }
    for(const [id,u] of this.v.crew){
      if(p.id===id||!u.obj.root.visible)continue
      const pos=u.obj.root.position
      if(dist(loc,pos)<(u.pose.team===p.team?42:12))show(pos,pos.y+2.53,playerLabel(u.pose),u.pose.team===p.team?'crew':'rival',true)
    }
    let rival:Ship|undefined,range=155
    const tags:{ship:Ship;d:number}[]=[]
    for(const vessel of ships.values()){
      if(vessel.sunk||vessel.id===p.deck)continue
      const d=dist(loc,vessel)
      if(vessel.id===p.team||d<=180)tags.push({ship:vessel,d})
      if(d<range&&vessel.id!==p.team){rival=vessel;range=d}
    }
    const bottom=Math.max(66,y-Math.min(67,h*.14))
    for(const {ship,d} of tags.sort((a,b)=>a.d-b.d)){
      projected.set(ship.x,Math.min(24,loc.y+d*.31),ship.z).project(camera)
      if(projected.z<0||projected.z>1||Math.abs(projected.x)>1||projected.y<-.8)continue
      const text=SHIPS[ship.slot]+' · '+height(d)
      const value=this.cargo.get(ship.id)??0
      c.font='700 16px Cond'
      const width=Math.max(104,c.measureText(text).width+32)
      const cx=clamp(x+projected.x*x,width/2+6,w-width/2-6)
      const cy=place(used,cx,y-projected.y*y-18,width,42,30,bottom)
      if(cy===undefined)continue
      tag(c,cx,cy,width,42,ship.id===p.team?'crew':'rival')
      c.fillText(text,cx+6,cy-10)
      c.fillStyle=value?'#ffc555':'#b7c7d2';c.font='600 15px Cond'
      c.fillText(gold(value)+' gold',cx+6,cy+8)
    }
    const markedHome=waypoint===this.pin&&this.pin?.home===s.id
    if(this.compassBox)compass(c,this.compassBox,yaw,loc,selfHome,waypoint===selfHome||markedHome?undefined:waypoint,rival)
    const firing=p.station>=4&&s.cannons[p.station-4]>0&&f.shots.some(o=>o.player===p.id)
    if(!firing){
      c.strokeStyle='#071826b7';c.lineWidth=2
      c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.stroke();c.fillStyle='#fff8dd';c.fill()
    }
    if(!p.station&&!p.held&&isGun(p.item)){
      const gun=guns[p.item],ads=this.v.aim
      const gap=5+(1-ads)*(5+this.v.bob*4)+this.v.recoil*12
      c.save();c.shadowColor='#061723';c.shadowBlur=3
      c.strokeStyle='#fff4d5';c.lineWidth=1.8
      c.beginPath()
      if(p.item===6){
        const radius=Math.tan(scatterAngle(this.controls.aiming))*y/Math.tan(camera.fov*Math.PI/360)+this.v.recoil*11
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2
          c.moveTo(x+Math.cos(a-.34)*radius,y+Math.sin(a-.34)*radius)
          c.arc(x,y,radius,a-.34,a+.34)
        }
      }else for(let j=0;j<4;j++){
        const dx=Math.sin(j*Math.PI/2),dy=Math.cos(j*Math.PI/2)
        c.moveTo(x+dx*gap,y+dy*gap);c.lineTo(x+dx*(gap+7),y+dy*(gap+7))
      }
      c.stroke()
      const delay=this.v.gunDelay(p)
      if(delay>0){
        c.strokeStyle='#ffcd62';c.lineWidth=2.5;c.beginPath()
        c.arc(x,y,20,-Math.PI/2,-Math.PI/2+Math.PI*2*(1-clamp(delay/gun.reload,0,1)))
        c.stroke()
      }
      c.restore()
    }
    if(!firing&&p.station>=4){
      c.beginPath();c.arc(x,y,p.station?12:8,0,Math.PI*2)
      c.strokeStyle='#fff7d4cd';c.lineWidth=1.2;c.stroke()
    }
    if(p.station>=4){
      // Elevation marks show true drop at three ranges, including powder
      // upgrades. The replica never tests for enemies or predicts damage.
      const shot=launch(s,p.station-4,this.v.lookYaw,this.v.lookPitch,p.ammo)
      const speed=Math.hypot(shot.vx,shot.vz)
      c.save();c.shadowColor='#081728';c.shadowBlur=3;c.font='600 12px Cond'
      c.textAlign='left';c.lineWidth=1.65;c.strokeStyle='#ffedbc';c.fillStyle='#ffedbc'
      if(firing)c.globalAlpha=.18
      if(p.ammo===FIRE)c.strokeStyle=c.fillStyle='#ffb36a'
      if(p.ammo===SCATTER){
        const r=Math.tan(SPREAD)*y/Math.tan(camera.fov*Math.PI/360)
        for(const side of [-1,1]){
          c.beginPath();c.moveTo(x+side*(r-7),y-7);c.lineTo(x+side*r,y);c.lineTo(x+side*(r-7),y+7);c.stroke()
        }
      }
      for(const range of p.ammo===FIRE?[10,20,35]:[25,50,75]){
        const t=range/speed
        projected.set(shot.x+shot.vx*t,shot.y+shot.vy*t-.5*GRAVITY*t*t,shot.z+shot.vz*t).project(camera)
        const u=x+projected.x*x,v=y-projected.y*y
        c.beginPath();c.moveTo(u-12,v);c.lineTo(u-5,v);c.moveTo(u+5,v);c.lineTo(u+12,v)
        c.stroke();c.fillText(range+'m',u+16,v)
      }
      const cooldown=s.cannons[p.station-4]
      if(cooldown>0){
        c.globalAlpha=firing?.64:1
        c.strokeStyle='#fcc154';c.lineWidth=3
        c.beginPath();c.arc(x,y,14,-Math.PI/2,Math.PI*(1.5-2*clamp(cooldown/reloadTime(s,p.ammo),0,1)));c.stroke()
      }
      c.restore()
    }
    const hurt=this.flash>0&&this.damageDirection!=null
    if(hurt||this.warning&&p.deck===s.id){
      c.save();c.globalAlpha=hurt?this.flash:this.warning;c.strokeStyle=hurt?'#ff5342':'#ff7a42';c.lineWidth=5
      const a=(hurt?this.damageDirection!:this.incoming)-yaw-Math.PI/2
      c.beginPath();c.arc(x,y,Math.min(w,h)*.19,a-.42,a+.42);c.stroke();c.restore()
    }
    if(this.hit>0){
      c.save()
      c.globalAlpha=Math.min(1,this.hit*2)
      c.shadowColor='#301500';c.shadowBlur=4
      c.font='700 20px Cond';c.fillStyle=this.critical?'#ff9163':'#ffdc6a'
      c.fillText(this.hitText,x,y-56-19*(1-this.hit))
      c.strokeStyle=this.critical?'#ff764b':'#ffcc58';c.lineWidth=3
      for(let j=0;j<4;j++){const a=Math.PI/4+j*Math.PI/2
        c.beginPath();c.moveTo(x+Math.cos(a)*10,y+Math.sin(a)*10)
        c.lineTo(x+Math.cos(a)*17,y+Math.sin(a)*17);c.stroke()
      }
      c.restore()
    }
  }
}
function shipById(f:Frame,id:number){return f.ships.find(s=>s.id===id)}
