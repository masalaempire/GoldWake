import * as T from 'three'
import type { Mirror } from './pbr.ts'

/** Objects drawn in reflections. Lights carry it too, so shaders stay shared. */
export const REFLECTED = 1

// The world seen from below the paving. Water is always at y = 0, so the
// camera only needs flipping once, with its near plane tilted to the ground.
export class Reflection {
  readonly shared: Mirror = { map: { value: null }, size: { value: new T.Vector2(1, 1) }, power: { value: 0 } }
  private target?: T.WebGLRenderTarget
  private camera = new T.PerspectiveCamera()
  private plane = new T.Plane()
  private clip = new T.Vector4()
  private q = new T.Vector4()
  private look = new T.Vector3()
  constructor() { this.camera.layers.set(REFLECTED) }
  resize(width: number, height: number, scale: number, samples: number) {
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
    this.shared.size.value.set(width, height)
    if (scale && this.target?.width === w && this.target.height === h && this.target.samples === samples) return
    this.target?.dispose()
    this.target = scale ? new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples }) : undefined
    this.shared.map.value = this.target?.texture ?? null
    this.shared.power.value = 0
  }
  render(r: T.WebGLRenderer, scene: T.Scene, eye: T.PerspectiveCamera) {
    if (!this.target || eye.position.y <= .01) return
    const c = this.camera, flip = (v: T.Vector3) => v.setY(-v.y)
    eye.updateMatrixWorld()
    c.position.copy(flip(this.look.copy(eye.position)))
    c.up.set(0, 1, 0).applyQuaternion(eye.quaternion)
    c.up.y *= -1
    this.look.set(0, 0, -1).applyQuaternion(eye.quaternion)
    c.lookAt(flip(this.look).add(c.position))
    c.up.set(0, 1, 0)
    c.near = eye.near
    c.far = eye.far
    c.updateMatrixWorld()
    const p = c.projectionMatrix.copy(eye.projectionMatrix), e = p.elements
    // Clip whatever is under the paving (Lengyel's oblique near plane).
    this.plane.set(new T.Vector3(0, 1, 0), .004).applyMatrix4(c.matrixWorldInverse)
    const { normal, constant } = this.plane, clip = this.clip.set(normal.x, normal.y, normal.z, constant)
    this.q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
    clip.multiplyScalar(2 / clip.dot(this.q))
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w
    c.projectionMatrixInverse.copy(p).invert()
    // The paving samples this texture, so detach it while drawing.
    this.shared.map.value = null
    this.shared.power.value = 0
    r.setRenderTarget(this.target)
    r.clear()
    r.render(scene, c)
    this.shared.map.value = this.target.texture
    this.shared.power.value = 1
  }
}
