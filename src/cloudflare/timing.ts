import { clamp } from '../shared/world.ts'

function percentile(values: number[], fraction: number) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.ceil(fraction * sorted.length) - 1])
}

// Measured in the browser's monotonic clock. Input numbers are echoed by the
// authoritative simulation. Never compare the server and browser wall clocks.
export class ConnectionTiming {
  private sent = new Map<number, number>()
  private confirms: number[] = []
  private gaps: number[] = []
  private previous?: number
  private lastAck = 0

  get confirmationMs() { return percentile(this.confirms, .5) }
  get gapMs() { return percentile(this.gaps, .95) }

  record(seq: number, now: number) {
    this.sent.set(seq, now)
    if (this.sent.size > 96) this.sent.delete(this.sent.keys().next().value!)
  }

  receive(now: number, ack: number, simulatedMs: number | undefined, ping: number) {
    if (this.previous !== undefined) {
      const gap = now - this.previous
      if (gap > 1000) this.gaps.length = 0
      else this.gaps.push(gap)
      if (this.gaps.length > 120) this.gaps.shift()
    }
    this.previous = now
    const sent = this.sent.get(ack)
    if (sent === undefined) return ping
    const elapsed = now - sent
    if (this.lastAck !== ack) {
      this.lastAck = ack
      if (elapsed < 2000) this.confirms.push(elapsed)
      if (this.confirms.length > 30) this.confirms.shift()
      for (const id of this.sent.keys()) {
        if (id >= ack) break
        this.sent.delete(id)
      }
    }
    // Replay only time the server has not already simulated. This anchors
    // queued frames to the input they actually contain, even during jitter.
    if (simulatedMs === undefined || simulatedMs < 0 || simulatedMs > 500) return ping
    return clamp(elapsed - simulatedMs, 0, 450)
  }
}
