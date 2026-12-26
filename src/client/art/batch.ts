import * as T from 'three'
import {enrich,matterOf} from './surface.ts'
import type {Matter} from './surface.ts'
export type V=[number,number,number]
export type Tint=number|T.Color
export const V3=(p:V)=>new T.Vector3(...p)
export const shaded=(hex:Tint,brightness:number)=>new T.Color(hex).multiplyScalar(brightness)
export const flat=enrich(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true}))
// Lamps, tracers and muzzle flashes exceed white so they bloom.
export const unlit=new T.MeshBasicMaterial({color:new T.Color(1.4,1.4,1.4),vertexColors:true,side:T.DoubleSide})
/** The material used when a mesh does not name one. The arena swaps in PBR. */
export const base:{material:T.Material}={material:flat}
export const geometryCache=new Map<string,T.BufferGeometry>()
export const meshCache=new Map<string,T.Object3D>()
export function cached(key:string,make:()=>T.Object3D){
  if(!meshCache.has(key))meshCache.set(key,make())
  return meshCache.get(key)!.clone(true)
}
const source=(key:string,create:()=>T.BufferGeometry)=>{
  if(!geometryCache.has(key)){
    const g=create()
    geometryCache.set(key,g.index?g.toNonIndexed():g)
  }
  return geometryCache.get(key)!
}
const col=new T.Color(),v=new T.Vector3(),m=new T.Matrix4(),rot=new T.Quaternion(),scl=new T.Vector3()
const up=new T.Vector3(0,1,0),dir=new T.Vector3(),pos=new T.Vector3(),eu=new T.Euler()
const normal=new T.Vector3(),turn=new T.Matrix3()
// Material family by color, for close-up grain: 0 mineral, 1 wood, 2 metal, 3 cloth or leather.
const hsl={h:0,s:0,l:0}
const glowing=new Set([0x55fff2,0x48ffff,0x65fff5,0x43d6cb,0xf94633,0x91e683,0xff6c3c])
function family(gloss:number,flesh:number,thin:number){
  if(gloss>.3)return 2
  if(flesh||thin>.5)return thin>.5?3:0
  col.getHSL(hsl,T.SRGBColorSpace)
  if(hsl.h>.02&&hsl.h<.095&&hsl.s>.3&&hsl.l<.6)return hsl.l<.25?3:1
  return hsl.s<.4&&hsl.h>.5&&hsl.h<.66&&hsl.l<.5?2:0
}
/** Merge static parts into one colored mesh per moving piece. */
export class Batch {
  /** Chamfer boxes, round off cylinders and keep smooth normals. */
  static fine=false
  /** Turn chamfers off for scenery too far away to show them. */
  chamfer=true
  private normals:number[]=[]
  positions:number[]=[]
  colors:number[]=[]
  private matters:number[]=[]
  private current?:Matter
  /** Set the surface of the parts that follow. Omit it to go by palette color. */
  matter(m?:Matter){this.current=m;return this}
  private surface(tint:Tint,count:number){
    const m=this.current??matterOf(tint)
    const kind=typeof tint==='number'&&glowing.has(tint)?4:Batch.fine?family(m[2],m[1],m[0]):0
    for(let k=0;k<count;k++)this.matters.push(m[0]*255,m[1]*255,m[2]*255,kind)
  }
  tri(a:V,b:V,c:V,color:Tint){
    this.positions.push(...a,...b,...c)
    col.set(color)
    for(let k=0;k<3;k++)this.colors.push(col.r,col.g,col.b)
    this.surface(color,3)
    if(Batch.fine){
      normal.set((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),
        (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])).normalize()
      for(let k=0;k<3;k++)this.normals.push(normal.x,normal.y,normal.z)
    }
    return this
  }
  quad(a:V,b:V,c:V,d:V,color:Tint){
    return this.tri(a,b,d,color).tri(b,c,d,color)
  }
  primitive(g:T.BufferGeometry,center:V,scale:V,tint:Tint,r:V|T.Quaternion=[0,0,0]){
    if(Array.isArray(r))rot.setFromEuler(eu.set(...r));else rot.copy(r)
    m.compose(pos.set(...center),rot,scl.set(...scale))
    const a=g.getAttribute('position'),n=Batch.fine?g.getAttribute('normal'):undefined
    turn.getNormalMatrix(m)
    // A mirrored part reverses its winding, which flips the lit side.
    const side=m.determinant()<0?-1:1
    col.set(tint)
    for(let k=0;k<a.count;k++){
      v.fromBufferAttribute(a,k).applyMatrix4(m)
      this.positions.push(v.x,v.y,v.z)
      if(n){
        normal.fromBufferAttribute(n,k).applyMatrix3(turn).normalize().multiplyScalar(side)
        this.normals.push(normal.x,normal.y,normal.z)
      }
      this.colors.push(col.r,col.g,col.b)
    }
    this.surface(tint,a.count)
    return this
  }
  box(center:V,scale:V,color:Tint,r:V=[0,0,0]){
    if(Batch.fine&&this.chamfer){
      const [x,y,z]=scale.map(Math.abs),least=Math.min(x,y,z)
      if(least>.004){
        // Shapes are cached by their rounded chamfer ratios, not by size.
        const cut=Math.min(least*.17,.024),q=(size:number)=>Math.max(.004,Math.round(cut/size*250)/250)
        const a=q(x),b=q(y),c=q(z)
        return this.primitive(source('bevel'+a+','+b+','+c,()=>bevel(a,b,c)),center,scale,color,r)
      }
    }
    return this.primitive(source('box',()=>new T.BoxGeometry(1,1,1)),center,scale,color,r)
  }
  rock(center:V,scale:V,color:Tint,r:V=[0,0,0],detail=0){
    // Heads, hands and knobs were already subdivided. Keep single facets on stone and shrubs.
    if(Batch.fine&&this.chamfer&&detail===1)
      return this.primitive(source('ball',()=>new T.SphereGeometry(1,20,14)),center,scale,color,r)
    return this.primitive(source('rock'+detail,()=>new T.IcosahedronGeometry(1,detail)),center,scale,color,r)
  }
  gem(center:V,scale:V,color:Tint,r:V=[0,0,0]){
    return this.primitive(source('gem',()=>new T.OctahedronGeometry()),center,scale,color,r)
  }
  tube(a:V,b:V,width:number,color:Tint,n=8,top=width){
    dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);const len=dir.length()
    if(len<.0001||width<=0)return this
    const center:V=[(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5]
    const ratio=Math.round(top/width*100)/100
    if(Batch.fine&&n>5)n=Math.max(n,width<.02?12:24)
    return this.primitive(source('c'+n+','+ratio,()=>new T.CylinderGeometry(ratio,1,1,n)),
      center,[width,len,width],color,rot.setFromUnitVectors(up,dir.normalize()))
  }
  hoop(center:V,radius:number,width:number,color:Tint,r:V=[0,0,0],segments=18){
    const ratio=Math.round(width/radius*1000)/1000,sides=Batch.fine?10:5
    if(Batch.fine)segments=Math.max(segments,32)
    return this.primitive(source('t'+ratio+','+segments+','+sides,()=>new T.TorusGeometry(1,ratio,sides,segments)),center,[radius,radius,radius],color,r)
  }
  line(points:V[],width:number,color:Tint,n=5){
    for(let i=1;i<points.length;i++)this.tube(points[i-1],points[i],width,color,n)
    return this
  }
  mesh(material:T.Material=base.material,cast=true){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    // Four bytes keep the vertex aligned. The shader reads the first three.
    if(Batch.fine||this.matters.some(n=>n>0))g.setAttribute('matter',new T.BufferAttribute(new Uint8Array(this.matters),4,true))
    if(Batch.fine)g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    else g.computeVertexNormals()
    g.computeBoundingSphere()
    const m=new T.Mesh(g,material)
    m.castShadow=cast;m.receiveShadow=true
    return m
  }
}
// A unit box with every edge cut at 45 degrees. a, b and c are the cuts as a
// fraction of each side, so the chamfer stays even after scaling.
function bevel(a:number,b:number,c:number){
  const p:number[]=[],add=(...v:V[])=>{for(let i=2;i<v.length;i++)p.push(...v[0],...v[i-1],...v[i])}
  const x=.5,ix=.5-a,iy=.5-b,iz=.5-c
  const face=(...v:V[])=>{
    // Wind each polygon outward from the center of the box.
    const [u,s,t]=v.map(q=>new T.Vector3(...q))
    const out=s.clone().sub(u).cross(t.clone().sub(u)).dot(u)
    if(out<0)v.reverse()
    add(...v)
  }
  for(const s of [-1,1]){
    face([s*x,-iy,-iz],[s*x,iy,-iz],[s*x,iy,iz],[s*x,-iy,iz])
    face([-ix,s*x,-iz],[ix,s*x,-iz],[ix,s*x,iz],[-ix,s*x,iz])
    face([-ix,-iy,s*x],[ix,-iy,s*x],[ix,iy,s*x],[-ix,iy,s*x])
    for(const t of [-1,1]){
      face([s*x,t*iy,-iz],[s*x,t*iy,iz],[s*ix,t*x,iz],[s*ix,t*x,-iz])
      face([s*x,-iy,t*iz],[s*x,iy,t*iz],[s*ix,iy,t*x],[s*ix,-iy,t*x])
      face([-ix,s*x,t*iz],[ix,s*x,t*iz],[ix,s*iy,t*x],[-ix,s*iy,t*x])
      for(const u of [-1,1])face([s*x,t*iy,u*iz],[s*ix,t*x,u*iz],[s*ix,t*iy,u*x])
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.computeVertexNormals()
  return g
}
export function canvasTexture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const c=canvas.getContext('2d')!;draw(c)
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
  return tex
}
let shadowTex:T.Texture
export function shadow(w:number,h:number,alpha=.45,color=0x301b11){
  shadowTex??=canvasTexture(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#fff');g.addColorStop(.62,'#ffffffa0');g.addColorStop(1,'#ffffff00')
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
  const o=new T.Mesh(source('plane',()=>new T.PlaneGeometry()),new T.MeshBasicMaterial({map:shadowTex,color,transparent:true,opacity:alpha,depthWrite:false}))
  o.scale.set(w,h,1);o.rotation.x=-Math.PI/2
  return o
}
export function compass(b:Batch,center:V,r:number,paper:Tint,gold:Tint){
  const [x,y,z]=center
  for(let i=0;i<8;i++){
    const t=i*Math.PI*.25,l=i%2===0?r:r*.63
    const point=(a:number,d:number):V=>[x+Math.sin(a)*d,y+Math.cos(a)*d,z]
    b.tri(center,point(t,l),point(t+.64,r*.24),paper)
    b.tri(center,point(t-.64,r*.24),point(t,l),gold)
  }
}
