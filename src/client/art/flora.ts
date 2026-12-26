import { Batch, shaded, type V } from './batch.ts'
import { LEAF } from './surface.ts'
import { TAU } from '../../shared/world.ts'
const palmColors=[0x218c61,0x388e42,0x16934e,0x7aba3e,0x51b432,0x6bc844]
export function palm(b:Batch,p:V,height:number,r:()=>number,close:boolean){
  const [x,y,z]=p,a=r()*TAU
  const point=(t:number):V=>[x+Math.cos(a)*height*(.33*t*t-.12*t),y+height*t,z+Math.sin(a)*height*(.38*t-.18*t*t)]
  const n=close?9:4
  for(let i=0;i<n;i++){
    const w=height*(.034-i*.0016)
    b.tube(point(i/n),point((i+1)/n),w,shaded(0x96552c,.76+r()*.42),7,w*.84)
    if(close)b.tube(point(i/n),point((i+.15)/n),w*1.026,0x613725,7)
  }
  const o=point(1),k=(u:number,v:number,w:number):V=>[o[0]+u,o[1]+v,o[2]+w]
  b.matter(LEAF)
  for(let j=0;j<(close?12:8);j++){
    const th=j*2.399+a,cs=Math.cos(th),sn=Math.sin(th),len=height*(.32+r()*.25),up=(j%3)*.19+.15
    const leaf=(t:number,side:number):V=>{
      const w=len*side*Math.sin(Math.pow(t,.82)*Math.PI)*.169
      const d=len*t*(1-.32*up)
      return k(cs*d-sn*w,(Math.sin(t*Math.PI*.92)*.31+up*t-t*t*.55)*len-Math.abs(w)*.56,sn*d+cs*w)
    }
    const count=close?7:4,green=palmColors[(j+Math.floor(r()*6))%6]
    for(let i=0;i<count;i++){
      const f=i/count,f1=(i+1)/count
      for(const s of [-1,1]){
        const split=close&&i>1&&i<count-1&&(i+j)%3===0
        b.quad(leaf(f,0),leaf(f,s),leaf(f1,split?s*.24:s),leaf(f1,0),shaded(green,(s===1?.87:1.15)*(.81+.21*f)))
      }
    }
  }
  b.matter()
  if(close)for(let i=0;i<4;i++)b.rock(k((r()-.5)*.7,-.32,(r()-.5)*.7),[.28,.38,.28],0x774023,[0,r()*2,r()])
}
export function sprig(b:Batch,o:V,r:()=>number,size:number,flower=false){
  const [x,y,z]=o
  const a=r()*TAU
  b.matter(LEAF)
  for(let i=0;i<7;i++){
    const t=i*2.395+a,s=Math.sin(t),c=Math.cos(t),l=size*(.32+r()*.54)
    const tip:V=[x+s*l,y+size*(.34+r()*.85),z+c*l]
    const edge=(side:number):V=>[x+s*l*.42+side*size*.13*c,y+size*.44,z+c*l*.42-side*size*.13*s]
    const center:V=[x+s*l*.48,y+size*.56,z+c*l*.48]
    const color=flower?i%2===0?0xff7737:0xef4b45:palmColors[Math.floor(r()*6)]
    for(const d of [-1,1]){
      const col=shaded(color,1+d*.18)
      b.tri(o,edge(d),center,col);b.tri(edge(d),tip,center,col)
    }
  }
  b.matter()
}
