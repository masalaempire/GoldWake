import * as T from 'three'
import { Batch as SharedBatch, geometryCache, canvasTexture as paint, type Tint, type V } from '../../client/art/batch.ts'
import { enrich, matterOf, type Matter } from './surface.ts'

export { cached, compass, shaded, shadow, type Tint, type V } from '../../client/art/batch.ts'

// Keep extra geometry and material attributes out of the race renderer.
export const unlit = new T.MeshBasicMaterial({ color: new T.Color(1.4, 1.4, 1.4), vertexColors: true, side: T.DoubleSide })
const flat = enrich(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true }))
export const base: { material: T.Material } = { material: flat }
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const texture = paint(w, h, draw)
  texture.anisotropy = 8
  return texture
}

function detail(key: string, make: () => T.BufferGeometry) {
  let g = geometryCache.get(key)
  if (!g) {
    g = make()
    if (g.index) g = g.toNonIndexed()
    geometryCache.set(key, g)
  }
  return g
}

const normal = new T.Vector3(), turn = new T.Matrix3(), transform = new T.Matrix4()
const rotation = new T.Quaternion(), angles = new T.Euler(), size = new T.Vector3()
const col = new T.Color(), hsl = { h: 0, s: 0, l: 0 }
const glowing = new Set([0x55fff2, 0x48ffff, 0x65fff5, 0x43d6cb, 0xf94633, 0x91e683, 0xff6c3c])
function family(tint: Tint, [thin, flesh, gloss]: Matter) {
  if (typeof tint === 'number' && glowing.has(tint)) return 4
  if (gloss > .3) return 2
  if (flesh || thin > .5) return thin > .5 ? 3 : 0
  col.set(tint).getHSL(hsl, T.SRGBColorSpace)
  if (hsl.h > .02 && hsl.h < .095 && hsl.s > .3 && hsl.l < .6) return hsl.l < .25 ? 3 : 1
  return hsl.s < .4 && hsl.h > .5 && hsl.h < .66 && hsl.l < .5 ? 2 : 0
}

export class Batch extends SharedBatch {
  static fine = false
  chamfer = true
  private normals: number[] = []
  private matters: number[] = []
  private current?: Matter

  matter(m?: Matter) { this.current = m; return this }
  private surface(tint: Tint, count: number) {
    const m = this.current ?? matterOf(tint)
    const kind = Batch.fine ? family(tint, m) : 0
    for (let k = 0; k < count; k++) this.matters.push(m[0] * 255, m[1] * 255, m[2] * 255, kind)
  }
  override tri(a: V, b: V, c: V, color: Tint) {
    super.tri(a, b, c, color)
    this.surface(color, 3)
    if (Batch.fine) {
      normal.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        .cross(size.set(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize()
      for (let k = 0; k < 3; k++) this.normals.push(normal.x, normal.y, normal.z)
    }
    return this
  }
  override primitive(g: T.BufferGeometry, center: V, scale: V, tint: Tint, r: V | T.Quaternion = [0, 0, 0]) {
    super.primitive(g, center, scale, tint, r)
    this.surface(tint, g.getAttribute('position').count)
    if (Batch.fine) {
      const q = Array.isArray(r) ? rotation.setFromEuler(angles.set(...r)) : r
      transform.makeRotationFromQuaternion(q).scale(size.set(...scale))
      turn.getNormalMatrix(transform)
      const side = transform.determinant() < 0 ? -1 : 1
      const n = g.getAttribute('normal')
      for (let k = 0; k < n.count; k++) {
        normal.fromBufferAttribute(n, k).applyMatrix3(turn).normalize().multiplyScalar(side)
        this.normals.push(normal.x, normal.y, normal.z)
      }
    }
    return this
  }
  override box(center: V, scale: V, color: Tint, r: V = [0, 0, 0]) {
    if (Batch.fine && this.chamfer) {
      const least = Math.min(...scale.map(Math.abs))
      if (least > .004) {
        const cut = Math.min(least * .17, .024)
        const [a, b, c] = scale.map(v => Math.max(.004, Math.round(cut / Math.abs(v) * 250) / 250))
        return this.primitive(detail('bevel' + [a, b, c], () => bevel(a, b, c)), center, scale, color, r)
      }
    }
    return super.box(center, scale, color, r)
  }
  override rock(center: V, scale: V, color: Tint, r: V = [0, 0, 0], level = 0) {
    if (Batch.fine && this.chamfer && level === 1)
      return this.primitive(detail('ball', () => new T.SphereGeometry(1, 20, 14)), center, scale, color, r)
    return super.rock(center, scale, color, r, level)
  }
  override tube(a: V, b: V, width: number, color: Tint, n = 8, top = width) {
    if (Batch.fine && n > 5) n = Math.max(n, width < .02 ? 12 : 24)
    return super.tube(a, b, width, color, n, top)
  }
  override hoop(center: V, radius: number, width: number, color: Tint, r: V = [0, 0, 0], segments = 18) {
    if (!Batch.fine) return super.hoop(center, radius, width, color, r, segments)
    const ratio = Math.round(width / radius * 1000) / 1000
    segments = Math.max(segments, 32)
    const ring = detail('fine-ring' + ratio + ',' + segments, () => new T.TorusGeometry(1, ratio, 10, segments))
    return this.primitive(ring, center, [radius, radius, radius], color, r)
  }
  override mesh(material: T.Material = base.material, cast = true) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('matter', new T.Uint8BufferAttribute(this.matters, 4, true))
    if (Batch.fine) g.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    else g.computeVertexNormals()
    g.computeBoundingSphere()
    const m = new T.Mesh(g, material)
    m.castShadow = cast
    m.receiveShadow = true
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
