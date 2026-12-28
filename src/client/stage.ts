import * as T from 'three'
import {Sea} from './art/sea.ts'
import {Boat} from './art/ship.ts'
import {islandArt} from './art/island.ts'
import type {Island} from '../shared/world.ts'
import {clamp} from '../shared/world.ts'
import {PotatoResolution,potatoScale} from './render-scale.ts'

const homeIsles:Island[]=[
  {id:9,seed:420,name:'Needle',x:-23,z:33,radius:21,home:1},
  {id:2,seed:117,name:'Spindrift',x:67,z:37,radius:29,home:0},
  {id:14,seed:307,name:'Pearl',x:67,z:106,radius:27,home:0},
  {id:7,seed:118,name:'Cloud',x:141,z:7,radius:30,home:0},
  {id:4,seed:876,name:'Wind',x:-18,z:175,radius:52,home:0},
]
export class Stage{
  renderer:T.WebGLRenderer
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(44,1,.055,1280)
  quality=Number(localStorage.getItem('gw:quality'))||1
  get potato(){return this.quality===potatoScale}
  private resolution=new PotatoResolution()
  // Canvas antialiasing is fixed when the WebGL context is created.
  readonly startedOnPotato=this.potato
  sea=new Sea(this.scene,this.potato)
  lobby=new T.Group()
  demo=new Boat(0)
  rival=new Boat(1)
  private menuFold=0
  lastFrame=0
  constructor(canvas:HTMLCanvasElement){
    this.renderer=new T.WebGLRenderer({canvas,antialias:!this.startedOnPotato,alpha:false,powerPreference:'high-performance'})
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFShadowMap
    this.scene.add(this.lobby)
    this.lobby.add(this.demo.root,this.rival.root)
    this.rival.root.position.set(27,0,27)
    this.rival.root.rotation.y=-.77
    for(const i of homeIsles){
      const g=islandArt(i,0,i.id===9||i.id===2);g.position.set(i.x,0,i.z)
      this.lobby.add(g)
    }
    this.resize()
    window.addEventListener('resize',()=>this.resize())
    // In portrait the menu covers the lower part of the scene. Measure the
    // printed sail only on layout changes, never in the render loop.
    const sail=document.querySelector('#harbor .sail')
    if(sail)new ResizeObserver(([entry])=>{
      const {height,width}=entry.contentRect
      this.menuFold=width>=window.innerWidth-1?height:0
    }).observe(sail)
  }
  adjustResolution(fps:number){
    if(this.potato&&this.resolution.sample(fps))this.resize()
  }
  resize(){
    const w=window.innerWidth,h=window.innerHeight
    const scale=Math.min(window.devicePixelRatio||1,Math.sqrt(2400000/(w*h)),1.75)
    this.renderer.setPixelRatio(this.potato?this.resolution.pixelRatio(w,h,window.devicePixelRatio||1):clamp(scale*this.quality,.52,1.75))
    this.renderer.setSize(w,h,false)
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix()
    this.renderer.shadowMap.enabled=this.quality>.66
    this.sea.setSimple(this.potato)
  }
  flag(n:number){
    if(this.demo.flag===n)return
    this.lobby.remove(this.demo.root)
    this.demo=new Boat(n)
    this.lobby.add(this.demo.root)
  }
  menu(t:number){
    this.lobby.visible=true
    const v=this.camera,portrait=this.menuFold>0
    v.fov=portrait?51:Math.max(39,44-Math.max(0,v.aspect-1.9)*4)
    const angle=.86+Math.sin(t*.063)*.083
    const h=window.innerHeight,available=1-this.menuFold/h
    const top=clamp(73/h,.08,.18)
    const r=portrait?24/clamp(available-top-.035,.21,.46):
      Math.max(38,51/v.aspect,h<540?43:0)
    v.position.set(-Math.sin(angle)*r,5.2+Math.sin(t*.28)*.39,-Math.cos(angle)*r)
    v.lookAt(0,8.78,0)
    v.setViewOffset(1000,1000,portrait?0:-201,portrait?480-500*(available+top):h<540?-30:-12,1000,1000)
    v.aspect=window.innerWidth/window.innerHeight
    v.updateProjectionMatrix()
    this.demo.update(t,{sail:1,speed:4,sunk:0,turn:.08,cannons:[0,0,0,0]},!this.potato)
    this.rival.update(t*.92,{sail:1,speed:3,sunk:0,turn:0,cannons:[]},false)
    this.sea.update(v,t,homeIsles,[{x:0,z:0,yaw:0,speed:4.6},{x:27,z:27,yaw:.77,speed:3}],true,{x:0,z:0})
    this.renderer.render(this.scene,v)
  }
  play(){
    this.lobby.visible=false
    this.camera.clearViewOffset()
    this.camera.aspect=window.innerWidth/window.innerHeight
    this.camera.fov=74
    this.camera.updateProjectionMatrix()
  }
}
