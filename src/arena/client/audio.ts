import { WEAPONS, clip, type WeaponId } from '../catalog.ts'
import { distance, type Vec } from '../map.ts'

// Short synthesized transients. Dry footsteps and gunfire are panned
// relative to the listener. No soundtrack or ambient race loop.
export class ArenaSound {
  enabled = localStorage.getItem('gw:sound') !== '0'
  head: Vec = { x: 0, y: 0, z: 0 }
  yaw = 0
  private ctx?: AudioContext
  private out?: GainNode
  private noise?: AudioBuffer
  unlock() {
    if (!window.AudioContext || !this.enabled) return
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' })
    const out = this.out = c.createGain()
    out.gain.value = .45
    out.connect(c.createDynamicsCompressor()).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let j = 0; j < data.length; j++) data[j] = Math.random() * 2 - 1
  }
  toggle() {
    this.enabled = !this.enabled
    this.unlock()
    if (this.out) this.out.gain.value = this.enabled ? .45 : 0
    localStorage.setItem('gw:sound', this.enabled ? '1' : '0')
  }
  private play(freq: number, end: number, ms: number, volume: number, noise = false, src?: Vec, wait = 0) {
    if (!this.enabled || !this.ctx || !this.out) return
    const c = this.ctx, time = c.currentTime + wait * .001, stop = time + ms * .001
    const d = src ? distance(src, this.head) : 0
    const gain = c.createGain()
    gain.gain.setValueAtTime(.0001, time)
    gain.gain.linearRampToValueAtTime(volume / (1 + d * .085), time + .003)
    gain.gain.exponentialRampToValueAtTime(.0001, stop)
    if (src && d > .3) {
      const side = (src.x - this.head.x) * Math.cos(this.yaw) + (src.z - this.head.z) * Math.sin(this.yaw)
      const pan = c.createStereoPanner()
      pan.pan.value = clip(side / d, -.94, .94)
      gain.connect(pan).connect(this.out)
    } else gain.connect(this.out)
    if (noise) {
      const n = c.createBufferSource(), filter = c.createBiquadFilter()
      n.buffer = this.noise!
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(freq, time)
      filter.frequency.exponentialRampToValueAtTime(end, stop)
      n.connect(filter).connect(gain)
      n.start(time, Math.random() * .12)
      n.stop(stop)
    } else {
      const o = c.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(freq, time)
      o.frequency.exponentialRampToValueAtTime(end, stop)
      o.connect(gain)
      o.start(time)
      o.stop(stop + .01)
    }
  }
  shot(id: WeaponId, src?: Vec) {
    if (id === 'knife') return this.play(1230, 430, 195, .36, true, src)
    if (id === 'smoke' || id === 'bomb') return this.play(2420, 570, 230, .25, true, src)
    if (id === 'wisp') {
      this.play(1570, 410, 75, .32, true, src)
      this.play(280, 96, 97, .16, false, src)
      return
    }
    const g = WEAPONS[id], bass = g.pellets > 1 || id === 'long' ? 1.38 :
      id === 'ada' || id === 'mako' ? 1.18 : id === 'bastion' || id === 'mariner' ? 1.07 :
      id === 'kite' ? 1.24 : g.burst ? .78 : g.auto ? .71 : .93
    const scale = .92 + Math.random() * .12
    this.play(g.auto ? 4420 : 3250, 690, 103 * bass, .83, true, src)
    this.play(232 * scale / bass, 53, 269 * bass, .47 * bass, false, src)
    this.play(736 / bass, 90, 440 * bass, 1.28 * bass, true, src, 5)
    this.play(2830, 1030, 155, .19, true, src, 79 * bass)
    if (id === 'kite' || id === 'mariner') {
      this.play(2630, 730, 94, .33, true, src, g.cycle * .42)
      this.play(1920, 940, 68, .3, true, src, g.cycle * .7)
    }
  }
  reload(ms: number) {
    this.play(3110, 1420, 95, .41, true, undefined, 120)
    this.play(640, 270, 88, .13, false, undefined, ms * .7)
    this.play(3410, 860, 125, .37, true, undefined, ms * .78)
  }
  foot(src?: Vec, quiet = false) {
    this.play(215, 84, 155, quiet ? .066 : .23, false, src)
    this.play(1390 + Math.random() * 400, 369, 143, quiet ? .061 : .23, true, src)
  }
  impact(head: boolean, kill: boolean) {
    this.play(670, 227, 111, .3)
    if (head) this.play(2185, 1690, 183, .172)
    if (kill) this.play(1319, 1163, 428, .216, false, undefined, 51)
  }
  boom(pos: Vec, smoke: boolean) {
    this.play(smoke ? 4300 : 249, 60, 805, 1.47, true, pos)
    if (!smoke) this.play(121, 30, 670, 1.62, false, pos)
  }
  bombBeep(pos: Vec) { this.play(1290, 1180, 105, .45, false, pos) }
  tick() { this.play(682, 671, 127, .152) }
  hurt() { this.play(188, 48, 254, .542) }
  click() { this.play(714, 372, 76, .145) }
  win() { [523, 659, 784, 1046].forEach((n, j) => this.play(n, n, 533, .24, false, undefined, j * 77)) }
}
