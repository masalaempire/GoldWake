import * as T from 'three'
import {Batch,cached,shadow,unlit} from './batch.ts'
import type {V} from './batch.ts'
import {CRESTS} from '../../shared/world.ts'
import {isGun,type Gun} from '../../shared/firearms.ts'
const belt=0x4a271d,sole=0x2a1b1a,metal=0x41475b,trim=0xe7ab40,ivory=0xffebbd
export const barrelTip=(slot:Gun):V=>slot===1?[0,.033,-.505]:slot===5?[0,.062,-1.31]:[0,.062,-.85]

function longGun(b:Batch,slot:5|6){
  const rifle=slot===5,wood=rifle?0x824120:0xa55523,steel=rifle?0x27374a:0x5f3921
  const front=barrelTip(slot)[2]
  // Walnut shoulder stock, cheek piece, lock plate and curved trigger guard.
  b.box([0,-.063,.118],[.13,.175,.42],wood,[-.34,0,0])
  b.box([0,-.126,.321],[.15,.223,.045],trim,[-.16,0,0])
  b.box([0,-.01,-.327],[.145,.128,.79],wood)
  b.tube([0,.062,.112],[0,.062,front],.085,steel,10,rifle?.049:.101)
  b.hoop([0,-.111,-.138],.071,.013,trim,[0,Math.PI/2,0],12)
  b.box([0,-.098,-.112],[.021,.06,.016],metal,[.29,0,0])
  for(const d of [-1,1]){
    b.box([d*.078,0,-.08],[.02,.093,.23],trim)
    b.gem([d*.091,.001,-.056],[.01,.034,.042],0x14c4bb)
  }
  b.tube([.085,.02,-.036],[.12,.16,.014],.031,steel,7)
  b.box([.122,.16,.013],[.084,.067,.045],trim,[.3,0,0])
  for(const z of [.094,-.202,-.56]){
    b.tube([0,.062,z],[0,.062,z-.039],.092,trim,10)
    if(z<0)b.box([0,-.018,z-.02],[.161,.136,.04],trim)
  }
  if(rifle){
    b.tube([0,-.007,-.68],[0,-.007,-1.115],.054,wood,8,.047)
    for(const z of [-.754,-1.079,-1.256])b.tube([0,.062,z],[0,.062,z-.047],.071,trim,10)
    for(const side of [-1,1])b.box([side*.037,.156,-.189],[.023,.045,.035],metal)
    b.box([0,.138,-1.186],[.023,.078,.037],trim)
    b.gem([0,.178,-1.185],[.014,.014,.018],0x65fff5)
  }else{
    // A visibly hollow, flared brass bell with a dark bore.
    b.tube([0,.062,-.54],[0,.062,-.82],.11,0xbc7425,12,.182)
    b.hoop([0,.062,-.819],.167,.032,trim,[0,0,0],12)
    b.tube([0,.062,-.812],[0,.062,-.836],.144,0x130f16,12)
    b.box([0,.253,-.806],[.038,.046,.041],trim)
    b.gem([0,.15,-.021],[.033,.016,.066],0x43d6cb)
  }
}
export function tool(slot:number){
  const b=new Batch()
  if(slot===1){
    b.box([0,-.138,.034],[.122,.277,.137],0x83412b,[.51,0,0])
    b.box([0,-.034,-.136],[.138,.119,.52],0x9a5025)
    b.tube([0,.033,.082],[0,.033,-.472],.068,metal,9,.087)
    b.tube([0,.033,-.425],[0,.033,-.496],.101,trim,10)
    b.tube([0,.033,-.497],[0,.033,-.505],.061,0x090b11)
    for(const z of [.024,-.23])b.tube([0,.022,z],[0,.022,z-.039],.08,trim,10)
    b.gem([-.072,.088,.004],[.034,.067,.035],trim)
    b.gem([.075,.021,.04],[.036,.045,.08],0x48ffff)
    b.hoop([0,-.094,-.105],.072,.014,trim,[0,Math.PI/2,0],12)
    b.tube([0,-.246,.094],[0,-.291,.12],.089,trim)
  }else if(slot===2){
    b.tube([0,-.233,0],[0,.085,0],.052,belt)
    b.gem([0,-.252,0],[.091,.077,.084],trim)
    b.tube([-.114,.087,0],[.13,.087,0],.032,trim)
    const tip:V=[.092,.668,-.1]
    for(const d of [-1,1]){
      b.tri([d*.013,.092,-.071],[0,.094,.056],tip,d>0?0xbaddeb:0xffefdb)
      b.tri([d*.013,.092,-.071],[d*.058,.091,.022],tip,0xe5faff)
    }
    b.gem([0,.092,.032],[.045,.054,.051],0x25c4c8)
  }else if(slot===3){
    b.tube([0,-.22,0],[0,.07,0],.043,belt)
    b.tube([0,.16,-.078],[0,.16,.01],.206,trim,14)
    b.tube([0,.16,.013],[0,.16,.026],.174,0x163e47,14)
    for(const n of [.06,.106,.156])b.hoop([0,.16,.03],n,.004,0x25cabc,[0,0,0],16)
    b.gem([0,.16,.041],[.016,.016,.012],0xffdd53)
    for(let j=0;j<3;j++)b.gem([-.055+j*.055,.238,.04],[.025,.027,.009],0x092c37)
  }else if(slot===4){
    // Paired leather barrels, brass collars and inset blue glass.
    b.box([0,.084,-.113],[.31,.061,.145],0x8d5024)
    b.tube([0,.106,-.192],[0,.106,-.008],.049,trim,10)
    b.tube([0,.106,-.067],[0,.106,-.026],.06,metal,12)
    for(const x of [-.133,.133]){
      b.tube([x,.085,.026],[x,.085,-.31],.086,0x163740,14,.12)
      for(const [z,r] of [[-.32,.125],[-.242,.116],[-.047,.099],[.016,.094]]){
        b.tube([x,.085,z],[x,.085,z-.027],r,trim,14)
      }
      b.tube([x,.085,-.347],[x,.085,-.35],.099,0x24959c,14)
      b.tube([x,.085,.064],[x,.085,.015],.079,metal,14)
      b.tube([x,.085,.066],[x,.085,.063],.068,0x062538,14)
      b.hoop([x,.085,.065],.073,.008,trim,[0,0,0],16)
      b.gem([x-.023,.108,.068],[.026,.016,.006],0x66d4dc)
      b.gem([x+.017,.086,.068],[.008,.008,.005],0xcbfff1)
    }
  }else if(slot===5||slot===6)longGun(b,slot)
  return b.mesh()
}
export function hands(slot:number){
  return cached('hands'+slot,()=>{
    const g=new T.Group()
    const b=new Batch()
    if(slot===4){
      for(const side of [-1,1]){
        b.tube([side*.39,-.37,.22],[side*.24,-.062,-.079],.118,0x18516a,8,.09)
        b.tube([side*.276,-.13,-.014],[side*.234,-.059,-.073],.11,trim,8)
        b.rock([side*.206,.004,-.103],[.098,.09,.105],0xb56541,[0,.14,0],1)
        for(let j=0;j<4;j++)b.box([side*.242,.064,-.188+j*.042],[.066,.119,.036],0xd88c56,[0,0,-side*.23])
      }
      g.add(b.mesh(),tool(slot))
      return g
    }
    b.tube([.115,-.34,.24],[0,-.112,.054],.117,0x18516a,8,.096)
    b.tube([.031,-.173,.106],[.008,-.117,.048],.112,trim,8)
    b.rock([0,-.077,.036],[.094,.095,.092],0xb56541,[.2,.3,.2],1)
    for(let k=0;k<4;k++)b.box([-.061,-.033-k*.029,-.016],[.059,.023,.076],0xd88c56,[0,.25,0])
    if(slot===5||slot===6){
      b.tube([-.41,-.41,-.02],[-.108,-.151,-.462],.128,0x18516a,8,.095)
      b.tube([-.153,-.195,-.406],[-.103,-.147,-.472],.111,trim,8)
      b.rock([-.047,-.103,-.477],[.12,.079,.114],0xb56541,[0,.17,-.26],1)
      for(let j=0;j<4;j++)b.box([-.088,-.024,-.553+j*.044],[.045,.124,.039],0xd88c56,[0,0,-.19])
    }
    g.add(b.mesh(),tool(slot))
    if(slot===3){
      // Signal strength only. The face never needs buried coordinates.
      const sweep=new Batch()
      sweep.tri([0,0,0],[.011,.153,0],[.075,.128,0],0x25a99d)
      sweep.box([0,.078,.003],[.007,.156,.004],0x9bffe5)
      const needle=sweep.mesh(unlit,false)
      needle.position.set(0,.16,.036)
      g.add(needle)
      for(let j=0;j<3;j++){
        const led=new Batch()
        led.gem([-.055+j*.055,.238,.05],[.021,.023,.009],j===2?0xffcd3f:0x73ffcc)
        g.add(led.mesh(unlit,false))
      }
    }
    return g
  })
}
export class PirateArt{
  root=new T.Group()
  upper=new T.Group()
  limbs:T.Object3D[]=[]
  grip=new T.Group()
  skin:number
  flag:number
  item=0
  constructor(id:number,flag:number){
    this.flag=flag
    id=Math.abs(id)
    const c=CRESTS[flag],skin=this.skin=[0xcc7851,0xa85e3b,0xdf9664,0x79432d,0xde995d,0xb36949][id%6]
    const key=flag+'_'+(id%6)
    this.root.add(this.upper)
    this.upper.add(cached('pirate'+key,()=>{
      const b=new Batch()
      b.tube([0,.73,0],[0,1.38,0],.275,c.color,8,.382)
      b.tube([0,.811,0],[0,.95,0],.337,belt,8)
      b.box([0,.877,-.32],[.163,.125,.04],trim)
      b.box([0,.881,-.346],[.094,.064,.019],sole)
      b.tube([-.26,.94,-.177],[.23,1.43,-.225],.067,belt,6)
      b.tube([0,1.285,0],[0,1.425,0],.35,ivory,8,.275)
      b.rock([0,1.656,0],[.295,.32,.29],skin,[0,.1,0],1)
      b.rock([0,1.56,.118],[.307,.253,.273],belt,[0,-.04,0],1)
      for(const d of [-1,1]){
        b.rock([d*.237,1.62,-.052],[.096,.105,.083],skin)
        b.hoop([d*.284,1.538,-.074],.054,.012,trim,[0,0,0],8)
        b.rock([d*.111,1.666,-.255],[.039,.048,.022],sole)
        b.box([d*.104,1.724,-.248],[.111,.029,.051],belt,[0,d*-.27,-d*.18])
      }
      b.rock([0,1.592,-.28],[.068,.07,.073],skin)
      b.box([0,1.514,-.24],[.126,.024,.028],belt)
      if(id%3===1)b.rock([0,1.457,-.122],[.301,.169,.223],0x58291c)
      b.tube([0,1.726,0],[0,1.887,0],.307,c.color,10,.274)
      b.tube([0,1.866,0],[0,1.93,0],.274,c.color,10,.11)
      if(id%2){
        b.tube([0,1.861,0],[0,2.055,0],.451,0x23243a,3,.492)
        b.tube([0,2.054,0],[0,2.108,0],.502,trim,3,.51)
        b.gem([0,1.984,-.26],[.066,.076,.03],ivory)
      }else b.gem([.18,1.67,.286],[.114,.299,.061],c.color,[-.41,0,.31])
      return b.mesh()
    }))
    for(let j=0;j<4;j++){
      const d=j%2?1:-1,arm=j>1
      const limb=cached((arm?'arm':'leg')+key,()=>{
        const b=new Batch()
        if(arm){
          b.tube([0,0,0],[0,-.274,0],.119,ivory)
          b.tube([0,-.261,0],[0,-.542,0],.104,skin)
          b.tube([0,-.406,0],[0,-.524,0],.112,belt)
          b.rock([0,-.593,0],[.117,.134,.118],skin,[0,0,0],1)
        }else{
          b.tube([0,0,0],[0,-.46,0],.153,0x2b4052,7,.112)
          b.tube([0,-.379,0],[0,-.697,0],.135,belt)
          b.tube([0,-.379,0],[0,-.44,0],.155,sole)
          b.box([0,-.698,-.041],[.244,.177,.389],sole)
        }
        return b.mesh()
      })
      limb.position.set(d*(arm?.342:.146),arm?1.33:.79,0)
      if(arm){limb.rotation.z=d*.14;this.upper.add(limb)}else this.root.add(limb)
      this.limbs.push(limb)
    }
    this.grip.position.set(0,-.63,0)
    this.limbs[3].add(this.grip)
    const sh=cached('personshadow',()=>shadow(1.35,1.31,.56))
    sh.position.y=.032;this.root.add(sh)
  }
  animate(phase:number,w:number,carry:boolean,item:number,swing:number,pitch=0){
    const step=Math.sin(phase)*w*.76
    this.limbs[0].rotation.x=step;this.limbs[1].rotation.x=-step
    const shooting=isGun(item)&&!carry,aim=shooting?Math.max(-.88,Math.min(.88,pitch)):0
    this.limbs[2].rotation.x=carry?1.4:shooting&&item!==1?1.36+aim:-step*.58
    this.limbs[3].rotation.x=carry?1.4:(shooting?1.47+aim:1.14)+Math.sin(swing*10)*(shooting?.16:.51)
    this.grip.rotation.x=shooting?-1.47:-1.23
    this.upper.position.y=Math.abs(Math.sin(phase))*.057*w
    if(this.item!==item){
      this.item=item
      this.grip.clear()
      if(item)this.grip.add(cached('gear'+item,()=>tool(item)))
    }
  }
}
