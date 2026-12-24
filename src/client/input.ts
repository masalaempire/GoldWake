import {BELT,HELM,ROLES,allowedLook,clamp,neutral} from '../shared/world.ts'
import {isGun} from '../shared/firearms.ts'
import {hasRound,ROUNDS} from '../shared/gunnery.ts'
import type {Action} from '../shared/protocol.ts'
import type {Voyage} from './voyage.ts'
import type {Fleet} from './net.ts'

export const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id)! as T
// SVG markup gets normalized by the browser. Compare the source string to
// avoid rebuilding the same instrument on every network update.
const markupCache=new WeakMap<HTMLElement,string>()
export const html=(id:string,markup:string)=>{
  const n=el(id)
  if(markupCache.get(n)===markup)return
  n.innerHTML=markup;markupCache.set(n,markup)
}
export const label=(id:string,t:string)=>{const n=el(id);if(n.textContent!==t)n.textContent=t}
export type Sheet='settings'|'help'|'intro'|'helpers'|'pause'|'standings'|'crew'|'chart'|'shop'|'results'|'invite'|'lost'|'return'|'quit'
export const isTouch=matchMedia('(pointer:coarse)').matches
const direction=/^Key[WASD]$/
const keyCode=(e:KeyboardEvent)=>e.key==='Shift'&&!e.code.startsWith('Shift')?'Shift':e.code
export class Controls{
  v:Voyage
  net:Fleet
  keys=new Set<string>()
  private shift=false
  paused=true
  sensitivity=Number(localStorage.getItem('gw:aim'))||1
  canvas=el<HTMLCanvasElement>('scene')
  onPanel:(s:Sheet|'close')=>void=()=>{}
  onCannon:()=>void=()=>{}
  onGun:(seq:number)=>void=()=>{}
  onSelect:()=>void=()=>{}
  private mouseAim=false
  private touchAim=false
  get aiming(){
    const p=this.v.player
    return !!p&&!this.paused&&!p.station&&!p.dead&&!p.held&&(isGun(p.item)||p.item===4)&&
      (this.mouseAim||this.touchAim||this.keys.has('KeyQ'))
  }
  hint: (s:string)=>void=()=>{}
  private last=0
  private count=0
  private drag?:{x:number; y:number;id:number;moved:number;button:number}
  private stick={x:0,z:0}
  private skipUnlock=false
  fallback=false
  constructor(view:Voyage,net:Fleet){
    this.v=view;this.net=net
    const canvas=this.canvas
    canvas.addEventListener('contextmenu',e=>e.preventDefault())
    document.addEventListener('keydown',e=>{
      if((e.target instanceof HTMLInputElement&&e.target.type==='text')||e.metaKey||e.ctrlKey||e.altKey||!this.v.player)return
      const code=keyCode(e)
      if(code==='Tab'||code==='Space'||code.startsWith('Arrow'))e.preventDefault()
      if(e.repeat)return
      const map:Record<string,Sheet>={KeyH:'help',KeyM:'chart',KeyB:'shop',KeyC:'crew',Tab:'standings',KeyP:'pause'}
      if(code==='Escape'){
        if(this.paused)return
        if(!document.pointerLockElement)this.onPanel('pause')
        return
      }
      if(map[code]){
        if(!this.v.frame?.win)this.onPanel(map[code])
        return
      }
      if(this.paused||this.v.player.dead)return
      this.keys.add(code)
      this.movement(code,e.shiftKey)
      if(code==='Space')this.act('jump')
      if(code==='KeyE')this.act('use')
      if(code==='KeyF')this.act('attack')
      if(code==='KeyR'&&this.v.player.deck!==this.v.player.team)this.onPanel('return')
      if(/^Digit[1-6]$/.test(code)){
        const n=Number(code.at(-1))
        if(this.v.player.station<4)this.act('select',BELT[n-1])
        else if(n<=ROUNDS.length)this.act('ammo',n-1)
      }
    })
    document.addEventListener('keyup',e=>{
      const code=keyCode(e)
      this.keys.delete(code)
      if(this.v.player&&!this.paused)this.movement(code,e.shiftKey)
    })
    window.addEventListener('blur',()=>this.reset())
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.reset()})
    document.addEventListener('pointerlockchange',()=>{
      if(document.pointerLockElement===canvas){this.fallback=false;this.skipUnlock=false;return}
      if(this.skipUnlock){this.skipUnlock=false;return}
      if(!this.paused&&this.v.player&&!this.v.frame?.win)this.onPanel('pause')
    })
    document.addEventListener('pointerlockerror',()=>{this.fallback=true})
    document.addEventListener('mousemove',e=>{
      if(document.pointerLockElement===canvas)this.look(e.movementX,e.movementY)
    })
    canvas.addEventListener('wheel',e=>{
      const p=this.v.player
      if(!p||this.paused||(p.station&&p.station<4))return
      e.preventDefault()
      if(Math.abs(e.deltaY)>2&&performance.now()-this.lastWheel>168){
        this.lastWheel=performance.now()
        const dir=e.deltaY>0?1:-1,count=BELT.length
        if(p.station>=4){
          const s=this.v.frame?.ships.find(s=>s.id===p.team)
          if(s)for(let j=1;j<ROUNDS.length;j++){
            const n=(p.ammo+dir*j+ROUNDS.length)%ROUNDS.length
            if(hasRound(s,n)){this.act('ammo',n);break}
          }
        }else this.act('select',BELT[(BELT.indexOf(p.item)+dir+count)%count])
      }
    },{passive:false})
    // Mouse events also fire when another button is already held. Pointer
    // events alone miss the left click while aiming with the right button.
    canvas.addEventListener('mousedown',e=>{
      if(this.paused||!this.v.player||this.v.player.dead)return
      if(e.button===2){this.mouseAim=true;this.sendLive()}
      if(e.button===0&&(document.pointerLockElement===canvas||this.mouseAim))this.act('attack')
    })
    window.addEventListener('mouseup',e=>{if(e.button===2&&this.mouseAim){this.mouseAim=false;this.sendLive()}})
    canvas.addEventListener('pointerdown',e=>{
      if(this.paused||!this.v.player||this.v.player.dead)return
      if(document.pointerLockElement===canvas)return
      if(e.pointerType!=='touch'&&e.button===0&&!this.fallback){this.lock();return}
      canvas.setPointerCapture(e.pointerId)
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0,button:e.button}
    })
    canvas.addEventListener('pointermove',e=>{
      const m=this.drag
      if(!m||m.id!==e.pointerId||document.pointerLockElement===canvas)return
      const x=e.clientX-m.x,y=e.clientY-m.y
      m.moved+=Math.abs(x)+Math.abs(y);m.x=e.clientX;m.y=e.clientY
      this.look(x,y,e.pointerType==='touch'?2.14:1.28)
    })
    const done=(e:PointerEvent)=>{
      if(this.drag?.id!==e.pointerId)return
      if(this.drag.moved<7&&e.type==='pointerup'&&this.drag.button===0)this.act('attack')
      this.drag=undefined
    }
    canvas.addEventListener('pointerup',done)
    canvas.addEventListener('pointercancel',done)
    if(isTouch)this.touchControls()
  }
  private movement(code:string,modifier:boolean){
    // Also read the modifier on WASD if Shift was held before regaining focus.
    const shift=this.keys.has('ShiftLeft')||this.keys.has('ShiftRight')||this.keys.has('Shift')||
      (modifier&&!code.startsWith('Shift'))
    if(shift===this.shift&&!direction.test(code)&&code!=='KeyQ')return
    this.shift=shift
    this.net.controls(this.read())
  }
  private lastWheel=0
  private sendLive(){
    if(this.v.player&&this.net.timing&&this.net.mode==='live')this.net.controls(this.read())
  }
  private touchControls(){
    document.body.classList.add('touch')
    const div=document.createElement('div');div.id='touch'
    div.innerHTML='<div id="stick"><i></i></div><button id="hop">Jump</button><button id="useTouch">Use</button><button id="fireTouch">Act</button><button id="aimTouch" hidden>Aim</button>'
    el('hud').append(div)
    const stick=el('stick'),knob=stick.querySelector('i')!
    const pan=(e:PointerEvent)=>{
      if(!stick.hasPointerCapture(e.pointerId))return
      const rect=stick.getBoundingClientRect()
      const x=e.clientX-rect.x-rect.width/2,y=e.clientY-rect.y-rect.height/2
      const m=Math.max(1,Math.hypot(x,y)/38)
      const moving=this.stick.x||this.stick.z
      this.stick.x=x/(38*m);this.stick.z=-y/(38*m)
      knob.style.transform='translate('+x/m+'px,'+y/m+'px)'
      if(!moving)this.sendLive()
    }
    stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);pan(e)}
    stick.onpointermove=pan
    stick.onlostpointercapture=()=>{
      this.stick={x:0,z:0};knob.style.transform='none'
      this.sendLive()
    }
    el('hop').onpointerdown=()=>this.act('jump')
    el('useTouch').onpointerdown=()=>this.act('use')
    el('fireTouch').onpointerdown=()=>this.act('attack')
    el('aimTouch').onpointerdown=()=>{this.touchAim=!this.touchAim;this.sendLive()}
  }
  private look(dx:number,dy:number,scale=1){
    const p=this.v.player
    if(this.paused||!p||p.dead)return
    const k=.0027*this.sensitivity*scale*Math.tan(this.v.stage.camera.fov*Math.PI/360)/Math.tan(74*Math.PI/360)
    const v=allowedLook(p,this.v.lookYaw+k*dx,this.v.lookPitch-dy*k)
    this.v.lookYaw=v.yaw;this.v.lookPitch=v.pitch
  }
  lock(){
    if(isTouch||document.pointerLockElement===this.canvas)return
    this.canvas.focus({preventScroll:true})
    if(!this.canvas.requestPointerLock){this.fallback=true;return}
    try{this.canvas.requestPointerLock()?.catch(()=>{this.fallback=true})}
    catch{this.fallback=true}
  }
  unlock(){
    if(document.pointerLockElement===this.canvas){
      this.skipUnlock=true;document.exitPointerLock()
    }
  }
  reset(){
    this.keys.clear();this.shift=false;this.drag=undefined;this.stick={x:0,z:0}
    this.mouseAim=this.touchAim=false
    if(this.v.player)this.net.controls(this.read())
  }
  act(kind:Action,arg=0){
    if(!this.v.player)return
    if(kind==='jump'&&!this.paused){
      if(this.v.player.station===HELM){
        for(const code of ['KeyW','KeyS','KeyA','KeyD'])this.keys.delete(code)
        this.stick={x:0,z:0}
      }
      this.v.pilot.pressJump()
    }
    const p=this.v.player
    if(kind==='select'||kind==='use')this.touchAim=false
    if(kind==='attack'&&p.item===4&&!p.station&&!p.held&&!this.paused){
      if(!this.mouseAim&&!this.keys.has('KeyQ'))this.touchAim=!this.touchAim
      return
    }
    const input=this.read()
    if(kind==='attack'&&!this.paused&&this.net.connected){
      if(p.station>=4)this.onCannon()
      else if(!p.station&&isGun(p.item)){
        input.viewTime=this.v.playback.time
        this.onGun(input.seq)
      }
    }
    if(kind==='ammo'&&!this.paused&&this.net.connected){
      this.v.load(arg,input.seq)
      this.onSelect()
    }
    if(kind==='select'&&!this.paused&&this.net.connected&&ROLES[arg]){
      this.v.select(arg,input.seq)
      this.onSelect()
    }
    this.net.act(kind,arg,input)
  }
  private axis(pos:string,neg:string){return Number(this.keys.has(pos))-Number(this.keys.has(neg))}
  read(){
    const v=this.v
    const i={...neutral(),yaw:v.lookYaw,pitch:v.lookPitch,deck:v.player?.deck,station:v.player?.station,seq:++this.count}
    if(this.paused||v.player?.dead)return i
    return {...i,aim:this.aiming,forward:clamp(this.axis('KeyW','KeyS')+this.stick.z,-1,1),
      right:clamp(this.axis('KeyD','KeyA')+this.stick.x,-1,1),run:this.shift}
  }
  tick(t:number,dt:number){
    if(!this.paused){
      this.look(this.axis('ArrowRight','ArrowLeft')*dt*715,this.axis('ArrowDown','ArrowUp')*dt*455)
    }
    const input=this.read()
    // The live socket already paces continuous input. Two independent
    // 32 ms checks can make a slight frame delay skip a whole update.
    if((!this.paused&&this.net.timing&&this.net.mode==='live')||t-this.last>=(this.paused?.3:.032)){
      this.net.controls(input);this.last=t
    }
    return input
  }
}
