import {BARREL,GUN_HEIGHT,mount} from '../../shared/gunnery.ts'
import * as T from 'three'
import {Batch,cached,canvasTexture,shadow,shaded,unlit} from './batch.ts'
import type {V} from './batch.ts'
import {CLOTH,enrich} from './surface.ts'
import {CRESTS,DECK,RESPAWN,STATIONS,clamp,deckWidth,lerp,random,TAU} from '../../shared/world.ts'
import type {Ship} from '../../shared/world.ts'

const walnut=0x633524,oak=0xa86032,pine=0xe1a760,dark=0x351e1d,gold=0xf7b845,brass=0xb47734,iron=0x243044,black=0x18212b
const canvas=0xffebb6,rope=0xcb985b
const leftRight=[-1,1]
const rise=(z:number)=>.02*Math.max(0,Math.abs(z)-3)**2
const railY=(z:number)=>.63+rise(z)
function railAt(side:number,z:number,lift=0,offset=0):V{return [side*(deckWidth(z)+offset),railY(z)+lift,z]}

function hull(b:Batch,flag:number,full:boolean){
  const trim=CRESTS[flag],r=random(171)
  const zs=[-8.46,-8,-7.25,-6.5,-5.7,-4.72,-3.7,-2.1,0,2.1,3.7,5,6.5,7.82]
  const levels=[
    [-4,.54,black],[-2.35,.87,0x412925],[-2.21,.9,0x795041],[-1.74,.95,0x62372a],[-1.4,.98,0x422022],[-1.29,.99,brass],
    [-1.2,1,0x182638],[-.72,1.035,0x1b2e3b],[-.63,1.04,gold],[-.5,1.04,trim.ink],[-.19,1.03,trim.color],
    [-.04,1.04,0x6c3725],[.065,1.035,oak]
  ]
  function skin(side:number,z:number,l:number):V{
    const [y,width]=levels[l]
    return [side*deckWidth(z)*width,y+(l>4?rise(z)*.8:0),z*(1+Math.min(0,y+.9)*.036)]
  }
  for(let n=0;n<levels.length-1;n++){
    const c=levels[n][2]
    for(const d of [-8.46,7.82]){
      b.quad(skin(1,d,n),skin(-1,d,n),skin(-1,d,n+1),skin(1,d,n+1),c)
    }
    for(const side of leftRight)for(let j=0;j<zs.length-1;j++){
      const z=zs[j],w=zs[j+1]
      b.quad(skin(side,z,n),skin(side,w,n),skin(side,w,n+1),skin(side,z,n+1),shaded(c,.9+r()*.14))
    }
  }
  for(const side of leftRight){
    for(let j=0;j<zs.length-1;j++){
      const z=zs[j],w=zs[j+1]
      b.quad([0,0,z],[0,0,w],[side*deckWidth(w),0,w],[side*deckWidth(z),0,z],dark)
      const low=(i:number,d=0):V=>[side*deckWidth(i),d,i]
      b.quad(low(z),low(w),low(w,.21+rise(w)),low(z,.21+rise(z)),walnut)
      b.tube(low(z,.2+rise(z)),low(w,.2+rise(w)),.085,brass,6)
      if(Math.abs(z)>1.2&&Math.abs(z)>3.6||Math.abs(w)<2.5&&Math.abs(z)<2.5){
        b.tube(railAt(side,z),railAt(side,w),.104,oak,8)
        if(full)b.tube(railAt(side,z,.038),railAt(side,w,.038),.078,pine,7)
      }
      b.tube(low(z),railAt(side,z,.05),.105,walnut,6)
      b.tube(railAt(side,z,-.08),railAt(side,z,.09),.139,brass,6)
    }
    for(const z of [-5.4,-3.92,-1.78,0,1.8,4.14,5.73]){
      const w=deckWidth(z)
      const y=-.91+rise(z)*.52
      b.tube([side*(w-.07),y,z],[side*(w+.13),y,z],.233,black,10)
      b.tube([side*(w+.13),y,z],[side*(w+.16),y,z],.177,0x825631,10)
      if(full)b.hoop([side*(w+.16),y,z],.2,.038,gold,[0,Math.PI*.5,0],10)
    }
  }
  for(const z of [-8.42,7.78]){
    b.box([0,.25,z],[deckWidth(z)*2,.58,.16],walnut)
    b.box([0,railY(z),z],[deckWidth(z)*2+.27,.19,.22],pine)
    if(full)for(let x=-1.65;x<=1.7;x+=.55)if(Math.abs(x)<deckWidth(z))b.tube([x,.14,z],[x,railY(z),z],.083,walnut,6)
  }
  // The narrow stem and ornate gold prow.
  b.tube([0,-2.6,-7.85],[0,1.08,-8.68],.26,walnut,7,.2)
  b.tube([0,-1.34,-8.56],[0,1.36,-8.96],.148,gold,7,.095)
  b.tube([0,.26,-6.5],[0,2.3,-12.28],.175,oak,9,.095)
  for(const side of leftRight){
    b.line([[0,1.11,-8.9],[.78*side,.93,-8.24],[1.53*side,.47,-7.26],[2.46*side,-.13,-5.9]],.096,gold)
    b.line([[0,-.65,-8.36],[0,2.28,-12.24],[side*deckWidth(-6),.55,-6]],.03,dark)
  }
  b.gem([0,.81,-9],[.22,.77,.34],gold,[.35,0,0])
  for(const z of [-6.7,6.15]){
    for(const side of leftRight){
      b.tube([side*deckWidth(z),-.7,z],[side*deckWidth(z),1.28,z],.14,oak,7)
      b.gem([side*deckWidth(z),1.31,z],[.18,.23,.18],gold)
    }
  }
  if(!full)return
  // Narrow boards follow the hull with deliberate seams and staggered end joints.
  for(let x=-3;x<=3.01;x+=.335){
    const edge=Math.abs(x)+.168
    const lo=-Math.min(8.43,3+Math.sqrt(Math.max(0,(3.16-edge)/.093)))
    const hi=Math.min(7.81,3+Math.sqrt(Math.max(0,(3.16-edge)/.036)))
    let start=lo
    while(start<hi-.03){
      const end=Math.min(hi,start+2.4+r()*2.7)
      b.box([x,.003,(start+end)*.5],[.326,.027,end-start-.014],shaded(0xcb8349,.77+r()*.38))
      if(end-start>.46){
        for(const a of [-.085,.085])b.box([x+a,.018,start+.09],[.025,.006,.034],walnut)
        const grain=x+(r()-.5)*.24,t=lerp(start,end,.3)
        b.tri([grain,.0178,t-.3],[grain+.018,.0178,t],[grain+.006,.0178,t+Math.min(1.17,(end-t)*.8)],0xad663b)
      }
      start=end
    }
  }
  // Deck grille and stern fittings.
  for(const z of [2.35,-4.15]){
    b.box([0,.034,z],[1.56,.08,1.36],dark)
    for(let n=-3;n<=3;n++)b.box([n*.213,.093,z],[.075,.081,1.35],oak)
    for(let n=-3;n<=3;n++)b.box([0,.097,z+n*.204],[1.58,.075,.075],walnut)
    for(const d of leftRight){
      b.box([0,.11,z+d*.69],[1.78,.18,.13],oak)
      b.box([d*.817,.11,z],[.136,.18,1.37],oak)
      for(const u of leftRight)b.box([.78*d,.21,z+.65*u],[.14,.04,.13],brass)
    }
  }
  for(const side of leftRight){
    for(const z of [-5.8,5.95]){
      const x=side*(deckWidth(z)-.27)
      b.tube([x,.04,z],[x,.59,z],.124,walnut)
      b.tube([x,.56,z],[x,.62,z],.17,iron)
      for(let i=0;i<4;i++)b.hoop([x,.26+.046*i,z],.168,.024,rope,[Math.PI*.5,0,0],12)
    }
    const x=side*2.71
    b.box([x,.32,.56],[.32,.65,.85],oak)
    for(const z of [.23,.9])b.tube([x,.16,z],[x,.98,z],.103,iron)
    b.tube([x,.74,.15],[x,.74,.98],.212,walnut)
    for(let k=0;k<8;k++)b.hoop([x,.74,.34+k*.065],.21,.041,rope,[0,0,0],12)
    b.hoop([x+side*.104,.755,.56],.49,.056,brass,[0,Math.PI/2,0])
    for(const z of [4.49,-5.16]){
      b.box([side*(deckWidth(z)-.16),.61,z],[.24,.56,.36],dark)
      b.box([side*(deckWidth(z)-.16),.88,z],[.42,.1,.42],brass)
    }
  }
}
const mast=-.96
function rig(b:Batch,flag:number,full:boolean){
  const shade=CRESTS[flag]
  b.tube([0,0,mast],[0,17.8,mast],.295,oak,10,.143)
  b.tube([0,15,mast],[0,18.86,mast],.137,walnut,8,.078)
  for(const y of [.1,.39,.62,3.98,5.07,13.93,15.17,16.1,18.75]){
    const r=y<1?.357:y<6?.28:.19
    b.tube([0,y-.084,mast],[0,y+.084,mast],r,iron)
    b.tube([0,y+.02,mast],[0,y+.066,mast],r+.008,brass)
  }
  b.tube([0,0,mast],[0,.3,mast],.54,walnut)
  b.tube([0,.285,mast],[0,.34,mast],.59,brass)
  b.tube([-5.56,14.89,-1.36],[5.56,14.89,-1.36],.134,walnut,9)
  b.tube([0,15.7,mast],[0,16.44,mast],.76,walnut,10,1.09)
  b.tube([0,16.35,mast],[0,16.53,mast],1.095,shade.ink,10)
  b.tube([0,16.51,mast],[0,16.58,mast],1.14,gold,10)
  b.tube([0,4.86,.08],[0,5.78,7.97],.12,oak)
  b.tube([0,12.82,mast],[0,11.91,6.2],.112,walnut)
  b.tube([0,1,7.7],[0,5.82,7.7],.095,walnut)
  b.line([[0,16.25,mast],[0,2.27,-12.21],[0,13.05,mast]],.051,dark)
  b.line([[0,17.64,mast],[0,12,6.23],[0,5.83,7.81],[0,1,7.78]],.042,walnut)
  if(!full)shrouds(b,false)
  b.tube([0,6.5,7.72],[0,6.54,7.72],.158,gold)
  b.tube([0,4.98,7.7],[0,6.5,7.72],.069,oak)
}

function shrouds(b:Batch,full:boolean){
  for(const s of leftRight){
    b.line([[s*3.09,.88,3.92],[.07*s,15.95,mast],[s*2.36,1.05,-5.7]],.043,dark)
    b.line([[0,17.82,mast],[s*5.25,14.91,-1.36],[s*3.1,.81,1.62]],.035,dark)
    b.line([[s*3.08,.78,3.9],[s*6.28,5.27,-1.32],[s*2.5,.91,-5.9]],.032,walnut)
    for(let i=0;i<=3;i++){
      b.tube([3.12*s,.74,i*.59-1.22],[s*.58,15.9,mast],.038,walnut,4)
    }
    if(full){
      for(let n=0;n<24;n++){
        const f=n/27
        const x=lerp(3.12,.58,f)*s,y=lerp(.74,15.9,f)
        b.tube([x,y,lerp(-1.22,mast,f)],[x,y,lerp(.55,mast,f)],.021,dark,4)
      }
      for(const z of [3.95,-5.66])for(let j=0;j<5;j++){
        const x=z>0?3.08:2.48
        b.tube([s*x,.58+j*.07,z],[s*x,.58+j*.07,z+.22],.062,rope)
      }
    }
  }
}

const cloths=new Map<string,T.MeshLambertMaterial>()
function cloth(flag:number,style:'main'|'side'|'flag'){
  const key=flag+style
  if(!cloths.has(key)){
    const cloth=CRESTS[flag],rgb=(n:number)=>'#'+n.toString(16).padStart(6,'0')
    const tx=canvasTexture(768,768,c=>{
      const rnd=random(962)
      const g=c.createLinearGradient(0,0,0,768)
      const pale=style==='side'
      g.addColorStop(0,pale?'#ffefc1':rgb(cloth.color));g.addColorStop(1,pale?'#eac085':rgb(cloth.ink))
      c.fillStyle=g;c.fillRect(0,0,768,768)
      c.fillStyle=pale?rgb(cloth.ink):'#311322'
      c.globalAlpha=.08
      for(let i=0;i<10;i+=2)c.fillRect(76.8*i,0,76.8,768)
      for(let i=1;i<10;i++)c.fillRect(76.8*i,0,2,768)
      for(let j=0;j<3400;j++)c.fillRect(rnd()*768,rnd()*768,rnd()*1.7,rnd()*8)
      c.globalAlpha=1
      c.fillStyle=pale?rgb(cloth.color):'#ffcd74'
      c.fillRect(0,679,768,22);c.fillRect(0,722,768,7)
      c.fillRect(14,0,7,768);c.fillRect(747,0,7,768)
      if(pale){
        c.fillRect(0,45,768,19);c.fillRect(0,90,768,6)
        return
      }
      c.translate(384,351)
      c.scale(.92,1)
      const cream=flag===7?'#27364a':'#fff3c9',gilt=flag===7?'#985723':'#ffc45c'
      const ray=(t:number,d:number)=>[Math.sin(t)*d,-Math.cos(t)*d] as const
      for(const [r,w] of [[161,7],[175,2]]){
        c.beginPath();c.arc(0,0,r,0,TAU);c.strokeStyle=cream;c.lineWidth=w;c.stroke()
      }
      for(let j=0;j<32;j++){
        c.rotate(TAU/32);c.fillStyle=gilt;c.fillRect(-2,-186,4,j%4?19:32)
      }
      for(let j=0;j<8;j++){
        const r=j%2===0?255:148
        c.beginPath();c.moveTo(0,0);c.lineTo(0,-r);c.lineTo(...ray(.4,84));c.closePath();c.fillStyle=cream;c.fill()
        c.beginPath();c.moveTo(0,0);c.lineTo(0,-r);c.lineTo(...ray(-.4,84));c.closePath();c.fillStyle=gilt;c.fill()
        c.rotate(TAU/8)
      }
      c.beginPath();c.arc(0,0,41,0,TAU);c.fillStyle=rgb(cloth.ink);c.fill()
      c.lineWidth=6;c.strokeStyle=cream;c.stroke()
      c.rotate(Math.PI/4);c.fillStyle=cream;c.fillRect(-14,-14,28,28)
    })
    cloths.set(key,enrich(new T.MeshLambertMaterial({map:tx,side:T.DoubleSide,flatShading:true,emissive:0xffac7b,emissiveIntensity:.042}),CLOTH))
  }
  return cloths.get(key)!
}
function panel(flag:number,style:'main'|'side'|'flag',fn:(u:number,v:number)=>V,w=12,h=8){
  const p:number[]=[],uv:number[]=[],indices:number[]=[]
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
    const u=i/w,v=j/h
    p.push(...fn(u,v));uv.push(u,1-v)
    if(i===w||j===h)continue
    const a=j*(w+1)+i
    indices.push(a,a+1,a+w+1,a+1,a+w+2,a+w+1)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices)
  g.computeVertexNormals()
  const m=new T.Mesh(g,cloth(flag,style));m.castShadow=m.receiveShadow=true
  return m
}
export function pennant(flag:number){
  return cached('pennant'+flag,()=>panel(flag,'flag',(u,v)=>[
    .36*Math.sin(u*9)*u, -1.98*v+Math.sin(u*7)*.17-.15*u,
    3.9*u-.81*Math.pow(u,7)*(1-Math.abs(v*2-1))],14,6))
}
function sails(flag:number){
  const g=new T.Group()
  const main=panel(flag,'main',(u,v)=>{
    const x=u*2-1
    return [x*(5.27+v*1.1-.28*Math.sin(v*Math.PI)),
      14.85-v*(9.57-1.15*(1-x*x))-.045*Math.sin(u*31.4),
      -1.39-Math.sin(v*Math.PI)*(.21+(1-x*x)*1.96)-(1-x*x)*v*.73+.037*Math.sin(u*31.4)]
  },20,10)
  const jib=panel(flag,'side',(u,v)=>[
    .33+.32*v+Math.sin(u*Math.PI)*v*1.53,
    14.7-v*(11.2-u*.41)+Math.sin(u*Math.PI)*v*.72,
    -2.19-9.58*v*(1-u)-.04*v],10,6)
  const aft=panel(flag,'side',(u,v)=>[
    .014-Math.sin(u*Math.PI)*1.34,.035+12.65-v*(7.68-u*1.74)-1.04*u+.29*Math.sin(u*Math.PI)*v,
    -.46+u*(6.52+1.75*v)+v*.48],10,6)
  g.add(main,jib,aft)
  return g
}
function wheel(){
  const b=new Batch()
  b.hoop([0,0,0],.57,.079,walnut,[0,0,0],24)
  b.hoop([0,0,.059],.57,.018,gold,[0,0,0],24)
  b.hoop([0,0,-.065],.573,.018,brass,[0,0,0],24)
  for(let n=0;n<8;n++){
    const a=n*TAU/8,at=(r:number):V=>[Math.sin(a)*r,Math.cos(a)*r,0]
    b.tube(at(.098),at(.69),.041,oak,7,.034)
    b.tube(at(.19),at(.28),.056,brass,8,.037)
    b.tube(at(.64),at(.69),.059,gold)
    b.tube(at(.69),at(.82),.046,n===0?gold:walnut,8,.057)
    b.rock(at(.835),[.061,.061,.061],n===0?gold:oak)
  }
  b.tube([0,0,-.18],[0,0,.1],.162,brass,10)
  b.tube([0,0,.101],[0,0,.13],.139,gold,10)
  b.tube([0,0,.131],[0,0,.145],.095,iron,10)
  b.gem([0,0,.162],[.055,.055,.025],gold)
  return b.mesh()
}
function cannon(){
  const b=new Batch()
  b.box([0,.325,.02],[.85,.28,1.36],walnut)
  for(const d of [-1,1]){
    b.box([d*.36,.536,.03],[.19,.4,1.11],0x9e3d25)
    b.box([d*.36,.758,-.14],[.19,.16,.73],oak)
    b.tube([d*.4,.701,0],[d*.502,.701,0],.122,brass)
    for(const z of [-.43,.44]){
      b.tube([d*.4,.235,z],[d*.595,.235,z],.234,dark,10)
      b.tube([d*.6,.235,z],[d*.635,.235,z],.166,oak,10)
      b.tube([d*.636,.235,z],[d*.669,.235,z],.066,brass,8)
    }
  }
  const body=new Batch()
  body.rock([0,0,.365],[.35,.35,.43],iron,[0,0,0],1)
  body.tube([0,0,.41],[0,0,-1.24],.325,iron,12,.229)
  body.tube([0,0,-1.23],[0,0,-1.34],.271,black,12)
  body.tube([0,0,-1.33],[0,0,-BARREL],.18,0x090d12,12)
  // Heavy muzzle band, sight and touchhole on the back of the breech.
  body.hoop([0,0,-1.322],.236,.033,brass,[0,0,0],16)
  body.box([0,.27,-1.21],[.052,.09,.095],gold)
  body.box([0,.34,.35],[.114,.041,.14],brass)
  body.tube([0,.36,.35],[0,.367,.35],.032,black,7)
  for(const d of [-1,1])body.box([d*.28,.02,.19],[.14,.17,.16],brass)
  for(const [z,r] of [[.37,.354],[.28,.354],[-.29,.329],[-1.17,.273]])body.tube([0,0,z],[0,0,z-.061],r,brass,12)
  body.rock([0,0,.78],[.11,.11,.11],brass)
  const root=new T.Group()
  const barrel=body.mesh();barrel.position.y=GUN_HEIGHT
  root.add(b.mesh(),barrel)
  return root
}
function lantern(){
  const lit=new Batch(),b=new Batch()
  b.tube([0,0,0],[0,.075,0],.169,black,6)
  b.tube([0,.36,0],[0,.52,0],.211,brass,6,.061)
  b.hoop([0,.57,0],.068,.015,iron)
  lit.tube([0,.07,0],[0,.361,0],.143,0xffdc71,6,.178)
  for(let j=0;j<6;j++){
    const a=j*TAU/6
    b.tube([.14*Math.sin(a),.074,.14*Math.cos(a)],[.18*Math.sin(a),.37,.18*Math.cos(a)],.015,iron,4)
  }
  const o=new T.Group();o.add(lit.mesh(unlit,false),b.mesh());return o
}
function fixed(flag:number,full:boolean){
  const b=new Batch()
  hull(b,flag,full);rig(b,flag,full)
  if(full){
    b.box([0,.56,4.21],[.28,1.08,.29],walnut)
    b.box([0,.19,4.2],[.59,.36,.66],oak)
    b.box([0,1.24,4.22],[.43,.29,.35],brass)
    b.box([0,.9,4.24],[.32,.15,.31],iron)
    for(const side of leftRight)b.tube([0,.58,4.24],[side*.44,.08,4.21],.102,oak)
    for(const [x,z] of [[1.75,5.54],[-1.87,5.15],[1.01,-5.92]])for(let n=1;n<6;n++){
      b.hoop([x,.062+.013*n,z],.124+n*.049,.031,rope,[Math.PI/2,0,0],13)
    }
    for(const side of leftRight){
      for(let i=0;i<5;i++){
        const x=side*(3.05-i*.07),y=-.16-i*.42
        b.tube([x,y,-.57],[x,y,.56],.055,pine,6)
      }
      for(const z of [-.46,.46])b.tube([3.13*side,.28,z],[2.86*side,-2.02,z],.04,dark)
    }
  }
  const mesh=b.mesh()
  mesh.castShadow=full
  return mesh
}
export class Boat {
  root=new T.Group()
  body=new T.Group()
  far:T.Object3D
  full?:T.Object3D
  wheel?:T.Object3D
  lines?:T.Object3D
  guns:T.Object3D[]=[]
  private fired=[-10,-10,-10,-10]
  private roll=0
  private pitch=0
  private rollVelocity=0
  private pitchVelocity=0
  // The impulse is resolved against the ship's own axes. Motion of crew,
  // station cameras and deck cargo is inherited from this same hull.
  jolt(force:number,relativeBearing:number,gun?:number){
    if(gun!==undefined)this.fired[gun]=0
    this.rollVelocity=clamp(this.rollVelocity-Math.sin(relativeBearing)*force,-1.7,1.7)
    this.pitchVelocity=clamp(this.pitchVelocity-Math.cos(relativeBearing)*force*.55,-.85,.85)
  }
  aim(index:number,yaw:number,pitch:number,dt:number){
    const gun=this.guns[index],pivot=mount(index)
    const t=this.fired[index]
    if(t>=0)this.fired[index]=t>.95?-10:t+dt
    const kick=t<0?0:(1-Math.exp(-t*44))*Math.exp(-t*4.5)
    gun.position.set(pivot.x-.61*kick*Math.sin(yaw),.025*kick,pivot.z+.61*kick*Math.cos(yaw))
    gun.rotation.y=-yaw
    gun.children[1].rotation.x=pitch+.1*kick
    gun.children[1].position.z=.17*kick
  }
  pennant:T.Object3D
  stern:T.Object3D
  fabric:T.Object3D
  flag:number
  constructor(flag:number){
    this.flag=flag
    this.root.rotation.order='YXZ'
    this.far=cached('hull'+flag,()=>fixed(flag,false))
    this.fabric=cached('canvas'+flag,()=>sails(flag))
    this.pennant=pennant(flag);this.pennant.position.set(0,18.73,-.96)
    this.stern=pennant(flag);this.stern.scale.setScalar(.78);this.stern.position.set(0,6.42,7.7)
    this.body.add(this.far,this.fabric,this.pennant,this.stern)
    this.body.position.y=DECK;this.root.add(this.body)
    const shade=shadow(10,22,.48,0x002d3a)
    shade.position.y=.13
    this.root.add(shade)
  }
  detail(){
    const group=new T.Group()
    group.add(cached('hullDetail'+this.flag,()=>fixed(this.flag,true)))
    this.lines=cached('shrouds',()=>{const ropes=new Batch();shrouds(ropes,true);return ropes.mesh()})
    group.add(this.lines)
    this.wheel=cached('wheel',wheel)
    this.wheel.position.set(0,1.32,4.52)
    group.add(this.wheel)
    for(const st of STATIONS.slice(3)){
      const gun=cached('gun',cannon)
      const pivot=mount(this.guns.length)
      gun.position.set(pivot.x,0,pivot.z);gun.rotation.y=-st.angle
      group.add(gun);this.guns.push(gun)
    }
    for(const side of leftRight)for(const z of [4.49,-5.16]){
      const l=cached('light',lantern)
      l.position.set(side*(deckWidth(z)-.16),.932,z)
      group.add(l)
    }
    for(const x of [-2.46,2.46]){
      for(const z of [-2.9,2.65]){
        const shade=cached('cgshadow',()=>shadow(2.76,1.83,.7))
        shade.position.set(x,.036,z);group.add(shade)
      }
    }
    this.full=group;this.body.add(group)
  }
  update(t:number,s:Pick<Ship,'sail'|'speed'|'turn'|'sunk'|'cannons'>,close=true,onboard=false,dt=0,bob=1){
    if(!this.full&&close)this.detail()
    this.far.visible=!close
    if(this.full)this.full.visible=close
    const amp=onboard?.25*bob:1
    const damping=Math.exp(-dt*5.6)
    this.rollVelocity=(this.rollVelocity-65*this.roll*dt)*damping
    this.pitchVelocity=(this.pitchVelocity-58*this.pitch*dt)*damping
    this.roll+=this.rollVelocity*dt;this.pitch+=this.pitchVelocity*dt
    this.root.rotation.z=(Math.sin(t*1.42)*.016+s.turn*s.speed*.016)*amp+this.roll*(onboard?bob*.55:1)
    this.root.rotation.x=Math.sin(t*1.1)*.009*amp+this.pitch*(onboard?bob*.55:1)
    this.root.position.y=s.sunk?-Math.min(24,(RESPAWN-s.sunk)**2):Math.sin(t*1.63)*.055*amp
    this.root.visible=s.sunk<.01||s.sunk>RESPAWN-5
    if(s.sunk)this.root.rotation.z=.27*(RESPAWN-s.sunk)
    this.pennant.rotation.y=-.57+Math.sin(t*2.4)*.17
    this.stern.rotation.y=-.57+Math.sin(t*2.1-.42)*.21
    this.fabric.children[0].scale.y=.29+.71*s.sail
    this.fabric.children[0].position.y=14.85*(1-this.fabric.children[0].scale.y)
    this.fabric.children[0].scale.z=1+Math.sin(t*1.3)*.012
    if(this.wheel)this.wheel.rotation.z=-s.turn*1.61

  }
}
