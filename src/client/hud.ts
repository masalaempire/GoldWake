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
import type {Frame,Effect} from '../shared/protocol.ts'
import {absPos,angle,atBase,BANK_RADIUS,bearing,clamp,CRESTS,dist,home,interact,ISLANDS,ROLES,SHIPS,STATIONS,TARGET} from '../shared/world.ts'
import type {Pirate,Point,Ship} from '../shared/world.ts'

export const gold=(v:number)=>Math.round(v).toLocaleString('en-US')
const key=(s:string)=>'<kbd>'+s+'</kbd>'
const compassNames=['N','NE','E','SE','S','SW','W','NW']
const projected=new T.Vector3()
export function shipColor(s:Ship|undefined){return colorCss(CRESTS[s?.flag??0].color)}
const ag=(k:string,x:number)=>el(k).style.width=clamp(x,0,100)+'%'
const coin=icon('coin')
const labelName=(s:string)=>s.replace(/[<>&"']/g,ch=>'&#'+ch.charCodeAt(0)+';')
export const safe=labelName
const steer='<strong>W</strong> Ahead &nbsp; <strong>S</strong> Reverse &nbsp; <strong>A D</strong> Turn &nbsp; <strong>Space</strong> Stop'
const height=(n:number)=>Math.round(n)+' m'
const directions=(a:number)=>Math.round(((a*180/Math.PI)%360+360)%360)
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
  constructor(view:Voyage,c:Controls){
    this.v=view;this.controls=c
    html('belt',BELT.map((item,k)=>'<button id="tool'+(k+1)+'" aria-label="'+ROLES[item]+'" title="'+ROLES[item]+' ['+(k+1)+']"><small>'+(k+1)+'</small>'+icon(tools[item])+'</button>').join('')+
      ROUNDS.map(({name,icon:mark},j)=>'<button hidden class="round" id="round'+j+'" aria-label="'+name+'"><small>'+(j+1)+'</small>'+icon(mark)+'<span>'+(j?name:'Round')+'</span></button>').join(''))
    label('target','/ '+gold(TARGET))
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
    el('score').title=docked?'Upgrades [B]':'Upgrades [B] · Buy at your lighthouse'
    label('shipName',SHIPS[s.slot]);label('count',String(localCount))
    ag('hull',s.hp/HULL_HP*100);ag('health',p.hp);ag('progress',s.score/TARGET*100)
    label('hpShip',Math.ceil(s.hp)+'/'+HULL_HP);label('hp',String(Math.ceil(p.hp)))
    label('cargo',gold(load));label('bank',gold(s.score));label('wallet',gold(p.wallet))
    const left=raceSecondsLeft(f.t,f.since)
    label('timeLeft',raceClock(left))
    el('raceTimer').classList.toggle('urgent',left<=60)
    const weapon=!!p.station||!!p.held
    const cannon=p.station>=4
    el('station').classList.toggle('rounds',cannon)
    el('belt').classList.toggle('off',weapon&&!cannon)
    for(let j=1;j<=BELT.length;j++){
      el('tool'+j).hidden=cannon
      el('tool'+j).classList.toggle('active',!weapon&&p.item===BELT[j-1])
    }
    ROUNDS.forEach(({name,cost},j)=>{
      const button=el('round'+j)
      button.hidden=!cannon
      if(!cannon)return
      const owned=hasRound(s,j)
      button.classList.toggle('active',p.ammo===j)
      button.classList.toggle('locked',!owned)
      button.title=name+(owned?' ['+(j+1)+']':' · '+gold(cost)+' gold at your lighthouse')
    })
    let cue='',role='',control='',info=''
    const island=ISLANDS[f.near],shore=shoreDistance(island,position)
    const a=interact({...p,yaw:this.v.lookYaw,pitch:this.v.lookPitch},this.v.ships,f.loot??[])
    if(a?.kind==='station'){
      const occ=f.players.find(u=>u.team===p.team&&u.station===a.target)
      cue=occ?.bot&&a.target===1?'Take helm from '+occ.name:
        occ?STATIONS[a.target-1].name+' · '+occ.name:'Use '+STATIONS[a.target-1].name.toLowerCase()
    }else if(a?.kind==='board')cue='Move closer to board '+SHIPS[shipById(f,a.target)?.slot??0]+' · '+gold(this.cargo.get(a.target)??0)+' gold'
    else if(a?.kind==='pickup')cue='Pick up '+gold(f.loot?.find(l=>l.id===a.target)?.value??0)+' gold'
    else if(a?.kind==='drop')cue=p.deck?'Place on deck':'Set down treasure'
    else if(a?.kind==='release')cue='Leave '+STATIONS[p.station-1].name.toLowerCase()
    if(p.held)info='Carrying '+gold(f.loot?.find(l=>l.id===p.held)?.value??0)+' gold'
    else if(p.station===1){
      this.seenShip=1
      const motion=s.throttle===0?'Stopped':s.throttle<0?'Astern':'Ahead'
      role=icon('wheel')+motion+' <b>'+Math.abs(s.speed).toFixed(1)+' m/s</b> · Sail '+Math.round(s.sail*100)+'%'
      control=isTouch?'Use the stick to steer · Tap Stop to anchor':steer
    }else if(p.station>=2&&p.station<4){
      role=icon('flag')+'Canvas '+Math.round(s.sail*100)+'%'
      control=isTouch?'Move stick up or down':'<strong>W</strong> Open &nbsp; <strong>S</strong> Shorten'
    }else if(p.station>=4){
      const left=s.cannons[p.station-4]
      role=icon(ROUNDS[p.ammo].icon)+ROUNDS[p.ammo].name+' · '+(left?left.toFixed(1)+' s':'Ready')
      cue=''
      control=isTouch?'Tap a round · Drag to aim · Use to leave':'<strong>1–3</strong> Rounds &nbsp; <strong>Click</strong> Fire &nbsp; <strong>E</strong> Leave'
    }else if(!p.held){
      info=ROLES[p.item]+(p.toolReady?' · '+p.toolReady.toFixed(1)+' s':'')
      if(isGun(p.item)){
        const delay=this.v.gunDelay(p)
        info=ROLES[p.item]+(delay?' · Reloading '+delay.toFixed(1)+' s':!isTouch&&!p.deck?' · Hold Q or right click to aim':'')
      }
      if(p.item===4)info=isTouch?'Binoculars · Tap Look':'Binoculars · F to toggle 4× · Hold Q to look'
      if(isSearchTool(p.item)){
        info+=' · '+(p.deck||shore>0?'Go ashore':f.hint===3?'Right here':f.hint===2?'Strong signal':f.hint===1?'Faint signal':'No signal')
      }
    }
    if(p.dead){info=role=cue=control=''}
    html('station',role?'<div>'+role+'</div><small>'+control+'</small>':'')
    html('prompt',cue?(isTouch||a?.kind==='board'?'':key('E'))+'<span>'+safe(cue)+'</span>':'')
    label('toolInfo',info)
    el('death').hidden=!p.dead
    if(p.dead)html('death','<div>'+icon(s.sunk?'ship':'skull')+'<h2>'+(s.sunk?'Ship lost':p.hp===0?'Overboard':'Returning to ship')+'</h2><p>Respawning in '+Math.ceil(p.dead)+' s</p></div>')
    let hint=''
    if(!p.dead){
      if(!p.station&&this.controls.fallback&&f.t-this.gameStart<8)hint='Drag to look · F to act'
      else if(own&&!this.seenShip&&f.t-this.gameStart<27&&!p.station){
        const pilot=f.players.find(u=>u.team===s.id&&u.station===1)
        hint=pilot?pilot.name+' is steering':'Take the helm to sail for '+island.name
      }
      else if(p.station===1){
        if(load&&portDistance>BANK_RADIUS)hint='Follow the gold marker home · '+height(Math.max(0,portDistance-BANK_RADIUS))+' to bank'
        else if(docked&&p.wallet>=250)hint=isTouch?'Tap Upgrades at your base':'At home · B to upgrade'
        else if(shore<14)hint='Go ashore for gold or guard the ship'
        else if(f.t-this.gameStart<15)hint=isTouch?'Follow the turquoise marker':'Follow the turquoise marker · M for the chart'
      }else if(!p.deck&&p.held)hint='Return to '+SHIPS[s.slot]+' · '+height(dist(position,s))
      else if(!p.deck&&shore<=0&&(isGun(p.item)||p.item===2)&&!this.v.aim)hint=isTouch?'Explore the jungle · Scan for gold':'Search the jungle · 5 to equip the scanner'
      else if(!p.deck&&shore<=0&&isSearchTool(p.item)&&f.hint)hint=f.hint===1?'Signal nearby · Keep moving':'Scan now'
      else if(!p.deck&&dist(position,s)>25&&shore>=6)hint='Swim to your ship · R to return'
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
    const show=(p:Point,alt:number,text:string,ink:string,small=false)=>{
      if(!small&&this.v.aim>.35)return
      projected.set(p.x,alt,p.z).project(camera)
      if(projected.z<0||projected.z>1||Math.abs(projected.x)>.94||projected.y>.72||projected.y<-.8)return
      const cx=x+projected.x*x,cy=y-projected.y*y
      c.font=small?'600 14px Barlow':'600 17px Cond'
      const width=c.measureText(text).width+20
      // The compass still gives directions when a marker crosses the reticle.
      if(Math.abs(cx-x)<width/2+28&&Math.abs(cy-y)<45)return
      c.fillStyle='#061a29bc';c.beginPath();c.roundRect(cx-width/2,cy-13,width,25,5);c.fill()
      c.fillStyle=ink;c.fillText(text,cx,cy-1)
      c.beginPath();c.moveTo(cx-4,cy+15);c.lineTo(cx+4,cy+15);c.lineTo(cx,cy+19);c.fill()
    }
    if(dist(loc,selfHome)>38)show(selfHome,23,'Home · '+height(dist(loc,selfHome)),'#ffdd88')
    if(target&&waypoint===target&&target.home!==s.id&&dist(loc,target)>6){
      show(target,Math.max(4,Math.min(17,dist(loc,target)*.17)),target.name+' · '+height(dist(loc,target)),'#96ffec')
    }else if(waypoint===GOLDHEART){
      const toShore=shoreDistance(GOLDHEART,loc)
      if(toShore>18)show(GOLDHEART,45,'Goldheart · '+height(toShore)+' to shore','#fff6df')
    }
    for(const [id,u] of this.v.crew){
      if(p.id===id||!u.obj.root.visible)continue
      const pos=u.obj.root.position
      if(dist(loc,pos)<(u.pose.team===p.team?42:12))show(pos,pos.y+2.53,u.pose.name,u.pose.team===p.team?'#86ffde':'#ffc4a7',true)
    }
    let rival:Ship|undefined,range=155
    const tags:{ship:Ship;d:number}[]=[]
    for(const vessel of ships.values()){
      if(vessel.sunk||vessel.id===p.deck)continue
      const d=dist(loc,vessel)
      if(vessel.id===p.team||d<=180)tags.push({ship:vessel,d})
      if(d<range&&vessel.id!==p.team){rival=vessel;range=d}
    }
    // Pack tags around each mast, reserving the centre for the sights.
    // In landscape on phones the compass fits between the two status cards.
    const compact=w<820&&!(h<=580&&w>=490)
    const bottom=Math.max(66,y-Math.min(67,h*.14))
    const top=Math.min(bottom,h<=580?84:compact?193:130)
    const placed:{cx:number;cy:number;w:number}[]=[]
    for(const {ship,d} of tags.sort((a,b)=>a.d-b.d)){
      projected.set(ship.x,Math.min(24,loc.y+d*.31),ship.z).project(camera)
      if(projected.z<0||projected.z>1||Math.abs(projected.x)>1||projected.y<-.8)continue
      const text=SHIPS[ship.slot]+' · '+height(d)
      const value=this.cargo.get(ship.id)??0
      c.font='600 15px Cond'
      const width=Math.max(92,c.measureText(text).width+22)
      const cx=clamp(x+projected.x*x,width/2+6,w-width/2-6)
      const anchor=clamp(y-projected.y*y-18,top,bottom)
      const overlaps=(at:number)=>placed.some(b=>Math.abs(cx-b.cx)<(width+b.w)/2+3&&Math.abs(at-b.cy)<45)
      let cy=anchor
      while(cy>=top&&overlaps(cy))cy-=46
      if(cy<top){
        cy=anchor+46
        while(cy<=bottom&&overlaps(cy))cy+=46
        if(cy>bottom)continue
      }
      placed.push({cx,cy,w:width})
      c.fillStyle='#051b2be0';c.beginPath();c.roundRect(cx-width/2,cy-21,width,42,6);c.fill()
      c.fillStyle=ship.id===p.team?'#89ffe0':'#ffd1b7';c.fillText(text,cx,cy-10)
      c.fillStyle=value?'#ffda79':'#bfd0d3';c.font='700 15px Cond'
      c.fillText(gold(value)+' gold',cx,cy+8)
      c.beginPath();c.moveTo(cx-4,cy+22);c.lineTo(cx+4,cy+22);c.lineTo(cx,cy+26);c.fill()
    }
    const span=Math.min(378,Math.max(132,w-530)),cy=compact?107:39
    const heading=directions(yaw)%360
    const gradient=c.createLinearGradient(x-span/2,0,x+span/2,0)
    gradient.addColorStop(0,'#061b2800');gradient.addColorStop(.14,'#061b28b9');gradient.addColorStop(.86,'#061b28b9');gradient.addColorStop(1,'#061b2800')
    c.fillStyle=gradient;c.fillRect(x-span/2,cy-21,span,40)
    c.save();c.beginPath();c.rect(x-span/2,cy-21,span,45);c.clip()
    c.shadowColor='#061925';c.shadowBlur=3
    for(let n=-24;n<72;n++){
      const diff=n*7.5-heading
      if(Math.abs(diff)>87)continue
      const px=x+diff*(span/165)
      c.globalAlpha=clamp(1.5-1.51*Math.abs(diff)/87,0,1)
      c.fillStyle='#fff3d0'
      if(n%6===0){
        c.font='700 16px Cond'
        c.fillText(compassNames[(n/6+16)%8],px,cy-5)
      }
      c.fillRect(px-.6,cy+12,1.25,n%3===0?-8:-4)
    }
    c.restore()
    const pointer=(v:Point,color:string,base:number)=>{
      const delta=angle(bearing(loc,v)-yaw)*180/Math.PI
      const px=x+clamp(delta/165,-.46,.46)*span
      c.save();c.fillStyle=color;c.strokeStyle='#10232e';c.lineWidth=1.5
      c.translate(px,base)
      c.rotate(Math.abs(delta)>76?Math.sign(delta)*Math.PI/2:0)
      c.beginPath();c.moveTo(0,-6);c.lineTo(6,2);c.lineTo(0,6);c.lineTo(-6,2);c.closePath()
      c.stroke();c.fill();c.restore()
    }
    if(rival)pointer(rival,'#ff7762',cy+1)
    pointer(selfHome,'#ffc754',cy+15)
    const markedHome=waypoint===this.pin&&this.pin?.home===s.id
    if(waypoint!==selfHome&&!markedHome)pointer(waypoint,'#6afce4',cy+15)
    c.fillStyle='#fff1b5';c.beginPath();c.moveTo(x-5,cy-24);c.lineTo(x+5,cy-24);c.lineTo(x,cy-17);c.fill()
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
