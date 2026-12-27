import * as T from 'three'
import { Batch, cached, shaded, type V } from './batch.ts'
import { palm, sprig } from './flora.ts'
import { TAU, random } from '../../shared/world.ts'
import { jungle, obstacles, groundHeight, riverDistance, trailDistance, waterDistance, CRAG, COAST_EXTENT, type Prop } from '../../shared/goldheart.ts'

// Match the walkable height field, with small triangles along banks and trails.
// All tiles use the same world-space lattice, including the shared edge.
const tileSize = 40
function terrain(b: Batch, x: number, z: number, r: () => number, n = 25) {
  const step = tileSize/n
  const grid: V[][] = []
  for (let j=0;j<=n;j++) {
    const row: V[] = []
    for(let k=0;k<=n;k++) {
      const u = x+k*step, v = z+j*step
      const p = u+.32*Math.sin(u*1.76+v*2), q = v+.32*Math.sin(v*2.3-u*1.48)
      row.push([p,groundHeight(p,q),q])
    }
    grid.push(row)
  }
  function tri(a:V,c:V,d:V) {
    if(Math.max(a[1],c[1],d[1]) < -1.1)return
    const u = (a[0]+c[0]+d[0])/3, v = (a[2]+c[2]+d[2])/3
    const inland = -waterDistance(u,v)
    const bank = Math.abs(inland+riverDistance(u,v))<.01
    const edge = inland+(Math.sin(u*.39)+Math.sin(v*.43))*1.2+r()*1.6
    const path = trailDistance(u,v)
    const shade = .93+.12*r()+.07*Math.sin(u*.32)*Math.cos(v*.42)
    let tint = inland < -.2 ? 0xc58756 : inland<2 ? 0xe8b16c : 0xffda8e
    if(edge>(bank?5:14)){
      tint = edge<(bank?9:19) ? 0x97bd4c : Math.sin(u*.17)+Math.sin(v*.23)<-.65 ? 0x35905a :
        Math.sin(u*.21-v*.07)>.37 ? 0x68af3d : 0x4a9b48
      if (path<1.65+.45*r())tint=path<1.25?0xc89855:0x9c9b43
      if (Math.hypot(u,v)<CRAG+2)tint=0x686859
    }
    b.tri(a,c,d,shaded(tint,shade))
  }
  for(let j=0;j<n;j++)for(let k=0;k<n;k++){
    const a=grid[j][k], c=grid[j+1][k], d=grid[j][k+1], e=grid[j+1][k+1]
    if(r()<.5){tri(a,c,d);tri(c,e,d)}
    else{tri(a,c,e);tri(a,e,d)}
  }
}

const emerald = [0x185c49,0x00835b,0x317a3e,0x267449]
const sunlit = [0x52b441,0x37a151,0x88be32,0x26935a]
function tree(b:Batch,p:Prop,simple:boolean) {
  const {x,z,height:h}=p, y=groundHeight(x,z), r=random(p.seed)
  // Keep every obstacle at its original position, including the narrow palms.
  if(simple&&p.kind!=='stone'){
    const palmTree=p.kind==='palm',width=palmTree?h*.38:4.4
    b.tube([x,y-.5,z],[x,y+h,z],p.radius,0x754128,5,p.radius*.65)
    b.rock([x,y+h,z],[width,palmTree?1.3:3.7,width],sunlit[Math.floor(r()*4)])
    return
  }
  if(p.kind==='palm'){
    palm(b,[x,y-.24,z],h,r,false)
    return
  }
  if(p.kind==='stone'){
    b.rock([x,y+h*.27,z],[p.radius,h*.83,p.radius],0x756e66,[.06,r()*TAU,.05])
    b.rock([x,y+h*.83,z],[p.radius*.72,h*.27,p.radius*.71],0x71953d,[.14,r()*TAU,.18])
    return
  }
  const tint = Math.floor(r()*4)
  const trunk:V = [x,y+h*.66,z]
  b.tube([x,y-1,z],trunk,.59,0x653623,7,.37)
  for(let j=0;j<5;j++){
    const a=j*TAU/5+r()*.46, dx=Math.sin(a), dz=Math.cos(a)
    const limb:V=[x+dx*2.7,y+h*(.72+r()*.21),z+dz*2.7]
    b.tube([x,y+1.75,z],[x+dx*1.46,y-.5,z+dz*1.46],.36,0x78402b,5,.19)
    b.tube([x,y+h*.48,z],limb,.28,0x583023,6,.16)
    const rad=2.1+r()*1.64,rot:V=[r()*.31,a,r()*.32]
    b.rock(limb,[rad,rad*.68,rad],emerald[tint],rot)
    b.rock([limb[0],limb[1]+1.29,limb[2]],[rad*.94,rad*.64,rad*.98],sunlit[tint],rot)
    if(j%2===0) {
      const u=x+dx*4,v=z+dz*4,t=limb[1]-h*(.2+r()*.26)
      b.line([[u,limb[1],v],[u+.27,t,v],[u+.88,t-.45,v],[u+1,t+.35,v],[u+1.53,limb[1],v]],.055,0x375125,4)
    }
  }
  b.rock([x,y+h,z],[4.3,3.15,4.2],sunlit[tint],[.1,r()*TAU,.2])
}

// Gold bands, turquoise eyes and hanging vines echo the ships' brass fittings.
function relic(b:Batch, p:Prop) {
  const {x,z,height:h}=p,y=groundHeight(x,z)
  const stone=0x735d50,dark=0x443c39,moss=0x70933c,gold=0xf4b242
  const box=(v:number,w:number,ht:number,d:number,tint:number)=>b.box([x,y+v,z],[w,ht,d],tint)
  box(-.28,3.18,1.6,3.18,dark)
  box(.57,2.95,.44,2.95,stone)
  if (p.kind==='anchor'){
    const iron=0x273747,brass=0xe39637
    b.tube([x,y+.9,z],[x,y+6.1,z],.33,iron)
    b.hoop([x,y+6.5,z],.83,.2,brass,[0,Math.PI/2,0],12)
    b.tube([x,y+5.17,z-2],[x,y+5.17,z+2],.22,0x954626)
    for(const side of [-1,1]){
      b.line([[x,y+1,z],[x,y+1.3,z+side*1.3],[x,y+2.12,z+side*2.2],[x,y+3,z+side*2.55]],.29,iron)
      b.gem([x,y+2.98,z+side*2.5],[.48,.91,.62],brass,[.34*side,0,0])
      b.tube([x,y+5.17,z+1.57*side],[x,y+5.17,z+2.06*side],.26,brass)
    }
    return
  }
  if(p.kind==='idol'){
    for(let j=0;j<2;j++){
      const level=1.24+j*h*.41, block=h*.41
      box(level+block*.4,2.43,block,2.52,stone)
      box(level+block*.33,2.59,block*.36,2.62,dark)
      for(const side of [-1,1]){
        for(const d of [-1,1]) b.gem([x+side*1.33,y+level+block*.32,z+d*.66],[.2,.33,.36],0x46f3cc)
        b.gem([x+side*1.26,y+level,z],[.56,.84,.53],gold)
      }
      box(level+block*.57,2.95,.23,3.1,gold)
      box(level+block*.83,3.18,.51,3.28,dark)
    }
  }else{
    for(let j=1;j<h;j+=1.2) box(j+.54,2.08,1.164,2.08,j%2<1?stone:0x896d55)
    for(const v of [1.3,h-1.2,h-.37])box(v,2.41,.23,2.41,gold)
    box(h,2.85,.54,2.85,dark)
    if(z===81)b.gem([x,y+h+.59,z],[.86,1.61,.83],gold)
  }
  b.rock([x,y+h+.33,z],[1.9,.46,1.8],moss)
  sprig(b,[x,y+h+.41,z],random(p.seed),1.6)
}

function summit(b:Batch) {
  const r=random(4321)
  for(let j=0;j<13;j++){
    const a=j*TAU/12,x=j?Math.cos(a)*9:0,z=j?Math.sin(a)*9:0
    const h=j===0?42:j===1?23:12+Math.sin(a*3)*6+r()*10,w=j?6.7:8
    b.tube([x,-1,z],[x+.6,h,z-.2],w*1.12,shaded(0x6f625c,.82+r()*.48),7,w*.68)
    b.tube([x+.6,h-.41,z-.2],[x+.6,h+.45,z-.2],w*.72,0x433b39,7,w*.8)
    b.rock([x+.6,h+.81,z-.2],[w*.92,1.53,w*.88],0x67aa3f,[.04,a,.1])
    for(let k=0;k<4;k++)sprig(b,[x+r()*3-1.5,h+1.4,z+r()*3-1.5],r,1.7+r()*2,k===2)
    if(j%4===0)palm(b,[x,h+1,z],4+r()*3,r,false)
  }
  const h=groundHeight(0,-76)+8
  b.box([0,h,-76],[12,1.53,2.68],0x674b39)
  b.box([0,h+.7,-76],[12.62,.26,2.94],0xe6a440)
  for(const side of [-1,1]){
    const z=-76+side*1.42
    b.gem([0,h,z],[1.27,1.68,.52],0xf4b242)
    b.gem([0,h,z+side*.34],[.6,.84,.37],0x38efe6)
  }
  for(let j=0;j<10;j++){
    const x=r()*10-5
    b.rock([x,h+1,-76],[1.05,.6,1.67],0x709637)
    b.tube([x,h+1,-74.43],[x+.07,h-r()*2,-74.35],.066,0x32652c,5)
  }
}

// Ribbons of falling water follow the lip of the crag into the tidal pool.
// Parameterizing by sqrt(drop) makes foam accelerate over the lip. All
// ribbons and the churn at the bottom share one draw call.
const flow=new T.ShaderMaterial({
  side:T.DoubleSide,vertexColors:true,uniforms:{time:{value:0}},
  vertexShader:`
    uniform float time;
    varying vec3 tint;
    varying vec3 wp;
    void main(){
      wp=position;
      float foot=1.-smoothstep(1.,3.,wp.y);
      float pulse=sin(time*5.1+wp.z*3.4+wp.x*4.1);
      wp.y+=foot*pulse*.26;
      wp.x+=sin(time*3.3+wp.y*.95+wp.z*2.3)*(.068+foot*.18);
      tint=color;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(wp,1.);
    }
  `,
  fragmentShader:`
    uniform float time;
    varying vec3 tint;
    varying vec3 wp;
    void main(){
      float lane=dot(wp.xz,vec2(-.43,.91));
      float drop=sqrt(max(.0,23.5-wp.y));
      float phase=drop-time*2.16;
      float braid=sin(lane*8.+sin(phase*4.))*1.62+sin(lane*2.7)*2.3;
      float streak=sin(phase*5.5+braid)+sin(phase*8.3-lane*4.2)*.53;
      float foam=smoothstep(.68,1.16,streak)*.8;
      foam+=.34*(1.-smoothstep(.7,3.5,wp.y))+.22*(1.-smoothstep(.0,1.2,drop));
      vec3 stream=mix(tint,vec3(.025,.49,.68),.27+.16*sin(lane*5.2+phase*3.));
      vec3 water=mix(stream,vec3(.88,1.,1.),min(1.,foam));
      float d=distance(wp,cameraPosition);
      gl_FragColor=vec4(mix(water,vec3(.39,.74,.81),1.-exp(-d*d*.000009)),1.);
      #include <colorspace_fragment>
    }
  `
})
export function updateFalls(t:number){flow.uniforms.time.value=t}

function falls() {
  const b=new Batch(),r=random(543)
  const edge=(w:number,f:number):V=>[10.3+9*Math.sqrt(f)-w*.43,23.5-f*23.6,5+4.2*Math.sqrt(f)+w*.91]
  for(let j=-5;j<5;j++){
    const w=j*.56
    const tint=j%3?0x48cede:0xc0fff7
    for(let k=0;k<12;k++){
      const u=k/12,v=(k+1)/12
      b.quad(edge(w,u*u),edge(w+.57,u*u),edge(w+.57,v*v),edge(w,v*v),tint)
    }
  }
  for(let j=0;j<36;j++)b.rock([17+r()*6,r()*.77,5+r()*8],[1.7,.96,1.73],j%2?0x85e8e8:0xe0ffff)
  const waterfall=b.mesh(flow,false)
  waterfall.receiveShadow=false
  return waterfall
}

function undergrowth(x:number,z:number,r:()=>number) {
  const b=new Batch()
  for(let k=0;k<218;k++){
    const u=x+r()*tileSize,v=z+r()*tileSize, d=-waterDistance(u,v)
    if(d<.4||Math.hypot(u,v)<CRAG)continue
    const y=groundHeight(u,v)
    if(d<11||trailDistance(u,v)<1.8){
      const size=.04+r()*.25
      b.rock([u,y+.02,v],[size,size*.54,size*.8],k%2?0xe2ad6c:0xffecad,[0,r()*TAU,0])
    }else{
      const t=obstacles({x:u,z:v}).some(o=>(o.x-u)**2+(o.z-v)**2<9)
      const size=t?.79+r()*1.65:.23+r()*.55
      sprig(b,[u,y-.12,v],r,size,k%12===0)
    }
  }
  if(!b.positions.length)return
  const lod=new T.LOD()
  lod.position.set(x+tileSize/2,0,z+tileSize/2)
  const plants=b.mesh(undefined,false)
  plants.position.copy(lod.position).negate()
  lod.addLevel(plants,0);lod.addLevel(new T.Group(),86)
  return lod
}

export function goldheartArt(simple=false) {
  return cached(simple?'goldheart-simple':'goldheart',()=>{
    const g=new T.Group(), peak=new Batch()
    summit(peak)
    g.add(peak.mesh(),falls())
    // From offshore draw the whole island in one batch. Switch the terrain
    // together so adjacent tiles never have differently sampled edges.
    const distant=simple?new Batch():undefined
    const land=simple?new T.Group():g
    const edge=Math.ceil((COAST_EXTENT+4)/tileSize)*tileSize
    for(let x=-edge;x<edge;x+=tileSize)for(let z=-edge;z<edge;z+=tileSize){
      if(Math.hypot(x+20,z+20)>COAST_EXTENT+34)continue
      const seed=3519+x*91+z*537,r=random(seed)
      if(distant)terrain(distant,x,z,random(seed),6)
      const b=new Batch(), grove=new Batch()
      terrain(b,x,z,r)
      if(b.positions.length)land.add(b.mesh(undefined,false))
      for(const o of jungle){
        if(o.x<x||o.z<z||o.x>=x+tileSize||o.z>=z+tileSize)continue
        if(o.kind==='tree'||o.kind==='palm'||o.kind==='stone')tree(grove,o,simple)
        else relic(grove,o)
      }
      if(grove.positions.length){
        land.add(grove.mesh())
        if(distant){
          distant.positions.push(...grove.positions)
          distant.colors.push(...grove.colors)
        }
      }
      if(simple)continue
      const low=undergrowth(x,z,r)
      if(low)g.add(low)
    }
    if(distant)g.add(new T.LOD().addLevel(land,0).addLevel(distant.mesh(undefined,false),COAST_EXTENT+90,.08))
    return g
  })
}
