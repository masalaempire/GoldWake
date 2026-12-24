import { FIRE, JUMP, RELOAD, USE, DROP, valid, type Input } from './sim.ts'

// Each packet stands alone. The first row contains the entire command.
// Later rows can reuse the previous aim and/or controls *within this packet*.
// Keep the full precision used by prediction, including the shot timestamp.
type Row = [number, number] | [number, number, number, number] |
  [number, number, number, number, number, number, number, number]
export type InputPacket = { t: 'inputs'; n: number; life: number; rows: Row[] }
// Cover a 300 ms Wi-Fi interruption plus tick alignment and a few input
// edges between ticks. Both the sender and host enforce the same cap.
export const RECOVERY_MS = 350
const MAX_ROWS = 26
const MAX_BYTES = 1100

function row(i: Input, prev?: Input): Row {
  if (prev && prev.keys === i.keys && prev.slot === i.slot && prev.x === i.x && prev.f === i.f) {
    if (prev.yaw === i.yaw && prev.pitch === i.pitch) return [i.ms, i.seen]
    return [i.ms, i.seen, i.yaw, i.pitch]
  }
  return [i.ms, i.seen, i.yaw, i.pitch, i.x, i.f, i.keys, i.slot]
}

export class InputWindow {
  private pending: Input[] = []
  private last?: Input
  acknowledge(n: number) {
    while (this.pending.length && this.pending[0].n <= n) this.pending.shift()
  }
  push(i: Input) {
    if (this.last?.life !== i.life || this.last.n + 1 !== i.n) {
      this.pending.length = 0
      this.last = undefined
    }
    const important = !!i.slot || !!((i.keys ^ (this.last?.keys ?? 0)) & (FIRE | JUMP | RELOAD | USE | DROP))
    this.last = i
    this.pending.push(i)
    if (this.pending.length > MAX_ROWS) this.pending.shift()
    let ms = 0
    for (let k = this.pending.length - 1; k >= 0; k--) {
      ms += this.pending[k].ms
      if (ms > RECOVERY_MS) { this.pending.splice(0, k + 1); break }
    }
    // Avoid fragmenting large packets when the player aims and moves a
    // touch stick at the same time. Always preserve the newest command.
    for (;;) {
      const rows = this.pending.map((p, k) => row(p, this.pending[k - 1]))
      const data = JSON.stringify({ t: 'inputs', n: this.pending[0].n, life: i.life, rows } satisfies InputPacket)
      if (data.length <= MAX_BYTES || rows.length === 1) return { data, important }
      this.pending.shift()
    }
  }
}

export function readInputs(m: InputPacket): Input[] | undefined {
  if (!Number.isSafeInteger(m.n) || !Array.isArray(m.rows) || !m.rows.length || m.rows.length > MAX_ROWS) return
  const inputs: Input[] = []
  let ms = 0
  for (const r of m.rows) {
    const prev = inputs.at(-1)
    if (!Array.isArray(r) || (r.length !== 8 && (!prev || (r.length !== 2 && r.length !== 4)))) return
    const i: Input = {
      n: m.n + inputs.length, life: m.life, ms: r[0], seen: r[1],
      yaw: r.length === 2 ? prev!.yaw : r[2], pitch: r.length === 2 ? prev!.pitch : r[3],
      x: r.length === 8 ? r[4] : prev!.x, f: r.length === 8 ? r[5] : prev!.f,
      keys: r.length === 8 ? r[6] : prev!.keys, slot: r.length === 8 ? r[7] : prev!.slot,
    }
    if (!valid(i)) return
    ms += i.ms
    if (ms > RECOVERY_MS) return
    inputs.push(i)
  }
  return inputs
}
