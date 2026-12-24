import * as T from 'three'
export type V=[number,number,number]
export type Tint=number|T.Color
export const V3=(p:V)=>new T.Vector3(...p)
export const shaded=(hex:Tint,brightness:number)=>new T.Color(hex).multiplyScalar(brightness)
export const flat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true})
export const unlit=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})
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
/** Merge static parts into one colored mesh per moving piece. */
export class Batch {
  positions:number[]=[]
  colors:number[]=[]
  tri(a:V,b:V,c:V,color:Tint){
    this.positions.push(...a,...b,...c)
    col.set(color)
    for(let k=0;k<3;k++)this.colors.push(col.r,col.g,col.b)
    return this
  }
  quad(a:V,b:V,c:V,d:V,color:Tint){
    return this.tri(a,b,d,color).tri(b,c,d,color)
  }
  primitive(g:T.BufferGeometry,center:V,scale:V,tint:Tint,r:V|T.Quaternion=[0,0,0]){
    if(Array.isArray(r))rot.setFromEuler(eu.set(...r));else rot.copy(r)
    m.compose(pos.set(...center),rot,scl.set(...scale))
    const a=g.getAttribute('position')
    col.set(tint)
    for(let k=0;k<a.count;k++){
      v.fromBufferAttribute(a,k).applyMatrix4(m)
      this.positions.push(v.x,v.y,v.z)
      this.colors.push(col.r,col.g,col.b)
    }
    return this
  }
  box(center:V,scale:V,color:Tint,r:V=[0,0,0]){
    return this.primitive(source('box',()=>new T.BoxGeometry(1,1,1)),center,scale,color,r)
  }
  rock(center:V,scale:V,color:Tint,r:V=[0,0,0],detail=0){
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
    return this.primitive(source('c'+n+','+ratio,()=>new T.CylinderGeometry(ratio,1,1,n)),
      center,[width,len,width],color,rot.setFromUnitVectors(up,dir.normalize()))
  }
  hoop(center:V,radius:number,width:number,color:Tint,r:V=[0,0,0],segments=18){
    const ratio=Math.round(width/radius*1000)/1000
    return this.primitive(source('t'+ratio+','+segments,()=>new T.TorusGeometry(1,ratio,5,segments)),center,[radius,radius,radius],color,r)
  }
  line(points:V[],width:number,color:Tint,n=5){
    for(let i=1;i<points.length;i++)this.tube(points[i-1],points[i],width,color,n)
    return this
  }
  mesh(material:T.Material=flat,cast=true){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const m=new T.Mesh(g,material)
    m.castShadow=cast;m.receiveShadow=true
    return m
  }
}
export function canvasTexture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
  const c=canvas.getContext('2d')!;draw(c)
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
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
