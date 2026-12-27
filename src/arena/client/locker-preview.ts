import * as T from 'three'
import { clip } from '../catalog.ts'
import { skinById, type Collection, type Skin } from '../skins.ts'
import { illustration, lightArms, previewModel, thumbnail } from './arms.ts'
import { physical, studioLight } from './pbr.ts'
import { chestModel } from './locker-chest.ts'

// One lazy, transparent WebGL surface for the locker and trade thumbnails.
// No game render state to restore and no idle animation loop.
let surface: T.WebGLRenderer | undefined
function renderer() {
  return surface ??= new T.WebGLRenderer({ alpha: true, antialias: true })
}
export const getSkinThumbnail = (skin: Skin) => illustration(renderer(), skin.weapon, skin.id)
export const getCrateThumbnail = (key: Collection) => thumbnail(renderer(), 'crate:' + key, () => ({ piece: displayModel(key).pivot }))

function displayModel(item: Skin | Collection) {
  const pivot = new T.Group(), crate = typeof item === 'string' ? chestModel(item) : null
  let dispose: (() => void) | undefined
  if (typeof item === 'string') {
    const m = crate!.chest
    m.rotation.set(.245, -.44, 0)
    pivot.add(m)
  } else {
    const preview = previewModel(item, 'close'), m = preview.piece
    dispose = preview.dispose
    if (item.weapon === 'knife') m.rotation.set(-.13, .24, -1.14)
    else m.rotation.set(.215, Math.PI / 2 + .24, .055)
    m.position.sub(new T.Box3().setFromObject(m, true).getCenter(new T.Vector3()))
    pivot.add(m)
  }
  const size = new T.Box3().setFromObject(pivot, true).getSize(new T.Vector3())
  return { pivot, size, crate, dispose, item }
}

const ease = (value: number) => { const t = clip(value, 0, 1); return t * t * (3 - 2 * t) }

export function lockerPreview(area: HTMLElement) {
  const r = renderer(), canvas = r.domElement
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 30)
  camera.position.set(0, 0, 12)
  lightArms(scene)
  if (physical) scene.environment = studioLight(r)
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', '3D preview. Drag or use arrow keys to rotate. Zoom with plus and minus. Home resets the view.')
  area.append(canvas)

  let subject: ReturnType<typeof displayModel> | undefined, zoom = 1
  let reward: ReturnType<typeof displayModel> | undefined
  let frame = 0
  const fingers = new Map<number, [number, number]>()
  function fit({ size }: ReturnType<typeof displayModel>) {
    return Math.min(camera.right * 1.74 / size.x, 1.58 / size.y)
  }
  function draw() { r.render(scene, camera) }
  function resize() {
    const w = area.clientWidth, h = area.clientHeight
    if (!w || !h || !subject) return
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1_400_000 / (w * h)))
    r.setSize(w * scale, h * scale, false)
    camera.right = w / h
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    subject.pivot.scale.setScalar(fit(subject) * zoom)
    draw()
  }
  new ResizeObserver(resize).observe(area)
  canvas.addEventListener('webglcontextrestored', resize)
  function clear() {
    cancelAnimationFrame(frame)
    frame = 0
    fingers.clear()
    if (subject) {
      scene.remove(subject.pivot)
      subject.dispose?.()
      subject = undefined
    }
    reward?.dispose?.()
    reward = undefined
  }
  function show(item: Skin | Collection) {
    if (item === subject?.item) return subject
    // Reuse the revealed weapon for inspection, including when skipping.
    const ready = reward?.item === item ? reward : undefined
    if (ready) {
      reward = undefined
      ready.pivot.position.y = ready.pivot.rotation.y = 0
    }
    clear()
    subject = ready ?? displayModel(item)
    zoom = 1
    scene.add(subject.pivot)
    resize()
    return subject
  }
  function rotate(x: number, y: number) {
    if (!subject) return
    const rot = subject.pivot.rotation
    rot.set(clip(rot.x + y, -Math.PI / 2, Math.PI / 2), rot.y + x, 0)
    draw()
  }
  function scaleBy(k: number) {
    if (!subject || frame) return
    zoom = clip(zoom * k, .6, 3)
    subject.pivot.scale.setScalar(fit(subject) * zoom)
    draw()
  }
  function reset() {
    if (!subject || frame) return
    subject.pivot.rotation.set(0, 0, 0)
    scaleBy(1 / zoom)
  }
  function distance() {
    const [a, b] = fingers.values()
    return Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  canvas.onpointerdown = e => {
    if (!subject || frame || fingers.size >= 2 || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, [e.clientX, e.clientY])
  }
  canvas.onpointermove = e => {
    const old = fingers.get(e.pointerId)
    if (!old) return
    const span = fingers.size === 2 ? distance() : 0
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (span) scaleBy(distance() / span)
    else rotate((e.clientX - old[0]) * .012, (e.clientY - old[1]) * .012)
  }
  canvas.onlostpointercapture = e => { fingers.delete(e.pointerId) }
  canvas.onwheel = e => {
    e.preventDefault()
    scaleBy(Math.exp(-clip(e.deltaY, -120, 120) * .002))
  }
  canvas.ondblclick = reset
  canvas.onkeydown = e => {
    if (!subject || frame) return
    switch (e.key) {
      case 'ArrowLeft': rotate(-.2, 0); break
      case 'ArrowRight': rotate(.2, 0); break
      case 'ArrowUp': rotate(0, -.16); break
      case 'ArrowDown': rotate(0, .16); break
      case 'Home': reset(); break
      case '+': case '=': scaleBy(1.2); break
      case '-': scaleBy(1 / 1.2); break
      default: return
    }
    e.preventDefault()
  }
  function reveal(skin: Skin, complete: () => void) {
    clear()
    const box = show(skin.collection), { clasp, lid } = box.crate!
    const prize = reward = displayModel(skin)
    box.pivot.add(prize.pivot)
    const start = performance.now()
    const animate = (now: number) => {
      const t = now - start
      const catchLift = ease(t / 280), open = ease((t - 240) / 530)
      const rise = ease((t - 530) / 840), exit = ease((t - 660) / 730)
      clasp.rotation.x = -2.34 * catchLift
      lid.rotation.x = -1.66 * open
      box.crate!.chest.position.y = -.22 * open - 3.2 * exit
      box.crate!.chest.scale.setScalar(1 - .26 * open)
      box.crate!.chest.rotation.y = -.44 + .33 * open
      box.crate!.chest.rotation.x = .245 + .16 * open
      prize.pivot.scale.setScalar(fit(prize) / fit(box) * rise)
      prize.pivot.position.y = .28 * Math.sin(Math.PI * rise)
      prize.pivot.rotation.y = (1 - rise) * 1.65
      draw()
      if (t < 1430) frame = requestAnimationFrame(animate)
      else {
        show(skin)
        complete()
      }
    }
    frame = requestAnimationFrame(animate)
  }
  return { show, clear, reset, scaleBy, reveal }
}

// Only render visible thumbnails, in small batches. The same image cache
// supplies the armory, trade window and all three collection views.
export function thumbnails(root: HTMLElement) {
  const waiting = new Set<HTMLImageElement>()
  const loaded = new Map<string, string>()
  let frame = 0
  function paint() {
    frame = 0
    let drawn = 0
    for (const img of waiting) {
      waiting.delete(img)
      observer.unobserve(img)
      const skin = skinById(img.dataset.art)
      if (skin) img.src = getSkinThumbnail(skin)
      else if (img.dataset.crate) img.src = getCrateThumbnail(img.dataset.crate as Collection)
      else continue
      loaded.set(skin?.id ?? img.dataset.crate!, img.src)
      if (++drawn === 2) break
    }
    if (waiting.size) frame = requestAnimationFrame(paint)
  }
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const img = target as HTMLImageElement
      if (isIntersecting && root.contains(img)) waiting.add(img)
      else waiting.delete(img)
    }
    if (waiting.size && !frame) frame = requestAnimationFrame(paint)
  }, { root, rootMargin: '70px' })
  function clear() {
    observer.disconnect()
    waiting.clear()
    cancelAnimationFrame(frame)
    frame = 0
  }
  return {
    clear,
    load() {
      for (const img of root.querySelectorAll('img')) {
        const key = img.dataset.art ?? img.dataset.crate
        if (!key || img.src || img.closest('[hidden]')) continue
        const url = loaded.get(key)
        if (url) img.src = url
        else observer.observe(img)
      }
    },
  }
}
