export const potatoScale = .4

// Only the 3D buffer scales. Keep the HUD at native size and the saved preset intact.
const levels = [1, .8, .65]
export class PotatoResolution {
  private level = 0
  private slow = 0
  private steady = 0

  pixelRatio(width: number, height: number, dpr: number) {
    const area = width * height
    const full = Math.min(potatoScale * Math.min(dpr, 1.6), Math.sqrt(640 * 360 / area))
    // Avoid making small screens illegible when a busy scene persists.
    const floor = Math.min(full, Math.sqrt(352 * 198 / area))
    return Math.max(floor, full * levels[this.level])
  }

  // Both games measure FPS about twice a second. Ignore isolated stalls and
  // require a longer recovery near 60 FPS to avoid constantly resizing buffers.
  sample(fps: number) {
    this.slow = fps < 54 ? this.slow + 1 : 0
    this.steady = fps >= 59 ? this.steady + 1 : 0
    if (this.slow >= 3 && this.level < levels.length - 1) this.level++
    else if (this.steady >= 18 && this.level > 0) this.level--
    else return false
    this.slow = this.steady = 0
    return true
  }
}
