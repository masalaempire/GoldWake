import { hasSpray, kick } from '../recoil.ts'
import { TICK, WEAPONS, canScope, clip, isCourse, isGun, wrap } from '../catalog.ts'
import { AIM, DROP, DUCK, FIRE, JUMP, RELOAD, RUN, USE, live, move, type Body, type Input, type Shot } from '../sim.ts'
import type { Connection } from './connection.ts'
import { Bindings, KEYBINDS, slotActions, type Action } from './bindings.ts'
import { Prediction } from './prediction.ts'
import { Inspection } from './inspection.ts'
import type { Snapshot } from '../protocol.ts'

export type MenuAction = 'escape' | 'pause' | 'buy' | 'invite' | 'chat' | 'team' | 'spectate' | 'score' | 'hideScore' | 'start'
const button: Partial<Record<Action, number>> = {
  scope: AIM, sprint: RUN, crouch: DUCK, jump: JUMP, fire: FIRE, reload: RELOAD, use: USE, dropCharge: DROP,
}
const flightActions = new Set<Action>([
  'forward', 'back', 'left', 'right', 'jump', 'crouch', 'sprint', 'turnLeft', 'turnRight', 'lookUp', 'lookDown',
  'pause', 'score', 'invite', 'start',
])
export const touch = matchMedia('(pointer: coarse)').matches
export class Controls {
  prediction = new Prediction()
  inspection = new Inspection()
  bindings = new Bindings(localStorage.getItem(KEYBINDS))
  net: Connection
  canvas: HTMLCanvasElement
  active = false
  paused = true
  fallback = false
  private rawYaw = 0
  private rawPitch = 0
  // The camera shows predicted recoil immediately. Only send the underlying
  // look angles, so the server and reconciliation each apply it exactly once.
  get yaw() { return wrap(this.rawYaw + (this.body?.spray.side ?? 0)) }
  get pitch() { return clip(this.rawPitch + (this.body?.spray.rise ?? 0), -1.54, 1.54) }
  zoom = 1
  sensitivity = Number(localStorage.getItem('gw:fps:mouse') ?? localStorage.getItem('gw:aim')) || 1
  scope = Number(localStorage.getItem('gw:fps:scope')) || 1
  menu: (a: MenuAction) => void = () => {}
  onShot: (shot: Shot) => void = () => {}
  onChange: (p: Body, reload: boolean) => void = () => {}
  private seq = 0
  private sent = 0
  private lastWheel = 0
  // Track physical sources separately so releasing one of two held
  // bindings never releases the other. Touch controls bypass rebinding.
  private pressed = new Map<string, Action>()
  private scopeButton = document.getElementById('touchScope')!
  private inspectButton = document.getElementById('touchInspect')!
  private slot = 0
  private recovery = 0
  private stick = { x: 0, f: 0 }
  private phase: Snapshot['phase'] = 'warmup'
  private get body() { return this.prediction.body }
  constructor(canvas: HTMLCanvasElement, net: Connection) {
    this.net = net
    this.canvas = canvas
    document.addEventListener('keydown', e => {
      if (!this.active || e.defaultPrevented || e.metaKey || e.altKey || e.isComposing) return
      if (e.code === 'Escape') {
        if (document.pointerLockElement) return
        e.preventDefault()
        if (!e.repeat) this.menu('escape')
        return
      }
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
      const action = this.bindings.action(e.code)
      if (!action || (this.paused && action !== 'pause' && action !== 'buy')) return
      if (this.paused && (e.code === 'Tab' || e.code === 'Enter' || e.code === 'Space')) return
      e.preventDefault()
      if (!e.repeat) this.press(e.code, action)
    })
    document.addEventListener('keyup', e => { if (this.active) this.release(e.code) })
    window.addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear() })
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) {
        this.fallback = false
        if (this.paused) this.unlock()
      } else if (this.active && !this.paused) this.menu('pause')
    })
    canvas.oncontextmenu = e => e.preventDefault()
    document.addEventListener('mousemove', e => {
      if (!this.active || this.paused) return
      if (document.pointerLockElement === canvas || (this.fallback && e.buttons)) this.look(e.movementX, e.movementY)
    })
    // Use mouse events so simultaneous fire and scope remain independent.
    canvas.addEventListener('mousedown', e => {
      if (!this.active || this.paused || touch) return
      if (!document.pointerLockElement && !this.fallback) { this.lock(); return }
      e.preventDefault()
      const code = 'Mouse' + e.button, action = this.bindings.action(code)
      if (action) this.press(code, action)
    })
    canvas.onauxclick = e => e.preventDefault()
    window.addEventListener('mouseup', e => {
      if (this.active && !this.paused && e.button >= 3) e.preventDefault()
      this.release('Mouse' + e.button)
    })
    canvas.addEventListener('wheel', e => {
      if (!this.active || this.paused || !this.body) return
      e.preventDefault()
      if (performance.now() - this.lastWheel < 105 || Math.abs(e.deltaY) < 1) return
      this.lastWheel = performance.now()
      const code = e.deltaY < 0 ? 'WheelUp' : 'WheelDown'
      const action = this.bindings.action(code)
      if (!action) return
      this.press(code, action)
      if (this.pressed.has(code)) window.setTimeout(() => this.release(code), 40)
    }, { passive: false })
    if (touch) this.bindTouch()
  }

  private look(dx: number, dy: number) {
    const factor = .0023 * this.sensitivity / this.zoom * (this.zoom > 1.05 ? this.scope : 1)
    this.rawYaw = wrap(this.rawYaw + dx * factor)
    this.rawPitch = clip(this.rawPitch - dy * factor, -1.54, 1.54)
  }
  lock() {
    const c = this.canvas
    c.focus({ preventScroll: true })
    if (touch || document.pointerLockElement === c) return
    if (!c.requestPointerLock) { this.fallback = true; return }
    try {
      // Browsers without raw mouse support still allow ordinary lock.
      c.requestPointerLock({ unadjustedMovement: true })?.catch(() => {
        if (this.paused) return
        try { c.requestPointerLock()?.catch(() => { this.fallback = true }) }
        catch { this.fallback = true }
      })
    } catch { this.fallback = true }
  }
  unlock() { if (document.pointerLockElement === this.canvas) document.exitPointerLock() }
  setPaused(on: boolean) {
    this.paused = on
    this.clear()
    if (on) this.unlock()
    else this.lock()
  }
  clear(keepSprint = false) {
    this.inspection.cancel()
    if (this.down('score')) this.menu('hideScore')
    for (const [source, action] of this.pressed) {
      if (!keepSprint || action !== 'sprint' || source === 'stick') this.pressed.delete(source)
    }
    this.slot = 0
    this.stick.x = this.stick.f = 0
    document.querySelectorAll('#pad .held').forEach(b => b.classList.remove('held'))
    if (this.body && this.active) this.send(performance.now())
  }
  private down(action: Action) {
    for (const held of this.pressed.values()) if (held === action) return 1
    return 0
  }
  private press(source: string, action: Action) {
    if (this.pressed.has(source)) return
    if (this.body?.ghost && !flightActions.has(action)) return
    if (action === 'pause' || action === 'buy') { this.menu(action); return }
    if (this.paused || !this.active || !this.body) return
    if (action === 'inspect') {
      if (this.phase !== 'end' && this.phase !== 'result') this.inspection.begin(this.body, performance.now())
      return
    }
    if (action === 'fire' || action === 'reload' || action === 'scope' || action === 'use' || action === 'dropCharge')
      this.inspection.cancel()
    if (action === 'reload' && isCourse(this.prediction.map.id)) {
      this.net.send({ t: 'restart', life: this.body.life })
      return
    }
    if (action === 'start' || action === 'invite' || action === 'team' || action === 'chat') {
      this.menu(action)
      return
    }
    if ((action === 'jump' || action === 'fire') && !this.body.alive) { this.menu('spectate'); return }
    if ((action === 'use' || action === 'dropCharge') && !this.prediction.map.sites.length &&
        !(action === 'use' && isCourse(this.prediction.map.id))) return
    if (action === 'scope' && (!this.body.alive || !canScope(this.body.gun))) return
    if (action === 'previous' || action === 'next') {
      const slots = Object.keys(this.body.belt).map(Number)
      const k = slots.indexOf(WEAPONS[this.body.gun].slot)
      this.select(slots[(k + (action === 'previous' ? -1 : 1) + slots.length) % slots.length])
      return
    }
    const slot = slotActions.findIndex(id => id === action)
    if (slot !== -1) { this.select(slot + 1); return }
    const held = this.down(action)
    this.pressed.set(source, action)
    if (held) return
    if (action === 'score') this.menu('score')
    else this.send(performance.now())
  }
  private release(source: string) {
    const action = this.pressed.get(source)
    if (!action) return
    this.pressed.delete(source)
    if (this.down(action)) return
    if (action === 'score') this.menu('hideScore')
    else this.send(performance.now())
  }
  private syncWeapon(p: Body) {
    const usable = p.alive && !p.ghost && canScope(p.gun)
    if (touch) {
      const inspectable = p.alive && !p.ghost && (isGun(p.gun) || p.gun === 'knife')
      if (this.inspectButton.hidden === inspectable) this.inspectButton.hidden = !inspectable
    }
    if (touch && this.scopeButton.hidden === usable) this.scopeButton.hidden = !usable
    if (usable) return
    this.zoom = 1
    if (!this.down('scope')) return
    for (const [source, action] of this.pressed) if (action === 'scope') this.pressed.delete(source)
    this.scopeButton.classList.remove('held')
  }
  select(slot: number) {
    if (this.paused || !this.active || this.body?.ghost) return
    this.inspection.cancel()
    this.slot = slot
    this.send(performance.now())
  }
  private bindTouch() {
    document.body.classList.add('touch')
    const stick = document.getElementById('stick')!, knob = stick.querySelector('i')!
    const pan = (e: PointerEvent) => {
      if (!stick.hasPointerCapture(e.pointerId)) return
      const r = stick.getBoundingClientRect()
      const x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2
      const scale = Math.max(r.width * .36, Math.hypot(x, y))
      this.stick = { x: x / scale, f: -y / scale }
      knob.style.transform = 'translate(' + this.stick.x * 33 + 'px,' + -this.stick.f * 33 + 'px)'
      if (Math.hypot(x, y) > r.width * .43) this.press('stick', 'sprint')
      else this.release('stick')
    }
    stick.onpointerdown = e => { stick.setPointerCapture(e.pointerId); pan(e) }
    stick.onpointermove = pan
    stick.onlostpointercapture = () => {
      this.stick = { x: 0, f: 0 }
      knob.style.transform = ''
      this.release('stick')
    }
    for (const b of document.querySelectorAll<HTMLElement>('[data-hold]')) {
      const action = b.dataset.hold as Action, source = 'touch-' + action
      b.onpointerdown = e => {
        e.preventDefault()
        // Flight uses matching hold-to-rise and hold-to-descend controls.
        if (action === 'scope' || (action === 'crouch' && !this.body?.ghost)) {
          if (this.pressed.has(source)) this.release(source)
          else this.press(source, action)
          b.classList.toggle('held', this.pressed.has(source))
          return
        }
        b.setPointerCapture(e.pointerId)
        this.press(source, action)
      }
      if (action !== 'scope') b.onlostpointercapture = () => {
        if (action !== 'crouch' || this.body?.ghost) this.release(source)
      }
    }
    for (const node of [this.canvas, document.querySelector<HTMLElement>('[data-hold="fire"]')!]) {
      let x = 0, y = 0
      node.addEventListener('pointerdown', (e: PointerEvent) => {
        node.setPointerCapture(e.pointerId)
        x = e.clientX
        y = e.clientY
      })
      node.onpointermove = e => {
        if (!node.hasPointerCapture(e.pointerId) || this.paused) return
        this.look((e.clientX - x) * 2.2, (e.clientY - y) * 2.2)
        x = e.clientX
        y = e.clientY
      }
    }
  }
  accept(f: Snapshot, reset: boolean) {
    const now = performance.now()
    const before = this.body
    const first = this.prediction.accept(f, now, reset)
    const after = this.body
    if (!first && before?.alive && after?.alive && this.net.lanLog && !this.net.hosting)
      this.net.lanLog.correction(Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z))
    this.syncWeapon(this.body!)
    this.phase = f.phase
    if (!after?.alive || f.phase === 'end' || f.phase === 'result') this.inspection.cancel()
    if (first) {
      this.sent = now
      this.seq = Math.max(this.seq, f.self.ack)
      this.rawYaw = wrap(this.body!.yaw - this.body!.spray.side)
      this.rawPitch = clip(this.body!.pitch - this.body!.spray.rise, -1.54, 1.54)
      this.recovery = 0
      // A reconnect during a jump restores the in-flight body. Keep the
      // runner's current inputs. After a fall, require fresh direction input
      // so the runner cannot immediately run off the checkpoint.
      if (f.run && reset && before?.life === after?.life && !after?.grounded) this.inspection.cancel()
      else this.clear(!!f.run && !reset)
    }
    return first
  }
  private read(ms: number): Input {
    let keys = 0
    for (const action of this.pressed.values()) keys |= button[action] ?? 0
    return { n: this.seq + 1, ms, x: clip(this.stick.x + this.down('right') - this.down('left'), -1, 1),
      f: clip(this.stick.f + this.down('forward') - this.down('back'), -1, 1), seen: this.prediction.clock.cursor,
      life: this.body!.life, yaw: this.rawYaw, pitch: this.rawPitch, slot: this.slot, keys }
  }
  private send(now: number) {
    const p = this.body
    if (!p || !this.active || !this.net.connected) return
    const i = this.read(clip(now - this.sent, 0, 64))
    this.sent = now
    this.slot = 0
    if (!p.alive || this.phase === 'end' || this.phase === 'result') return
    if (!this.net.send({ t: 'input', i })) return
    this.seq++
    const gun = p.gun, reloading = p.reload
    const shot = this.prediction.apply(i)
    if (gun !== p.gun) this.syncWeapon(p)
    if (shot) {
      this.inspection.cancel()
      this.onShot(shot)
      if (!hasSpray(shot.gun)) {
        const rise = Math.min(1.54 - this.rawPitch, kick(shot.gun, shot.aim, p.duck))
        this.rawPitch += rise
        this.recovery += rise
      }
    }
    if (gun !== p.gun || (!reloading && p.reload)) this.onChange(p, !!p.reload)
  }
  sample(now: number, dt: number) {
    const k = dt * 820
    this.look((this.down('turnRight') - this.down('turnLeft')) * k, (this.down('lookDown') - this.down('lookUp')) * k)
    const correction = this.recovery * (1 - Math.exp(-dt * 10))
    this.recovery -= correction
    this.rawPitch = clip(this.rawPitch - correction, -1.54, 1.54)
    // Maintain the simulation rate even on 30 Hz displays. A faster display
    // can preview sub-tick movement without adding traffic to the socket.
    if (now - this.sent > TICK * 4) this.sent = now - TICK * 4
    while (this.net.connected && this.active && this.body && now - this.sent >= TICK) this.send(this.sent + TICK)
    const p = this.body!
    if (!live(this.phase) || !p.alive || !this.net.connected) return p
    const b = { ...p }
    const i = this.read(clip(now - this.sent, 0, TICK))
    move(b, i, i.ms, this.prediction.map, this.prediction.rules?.speed)
    return b
  }
}
