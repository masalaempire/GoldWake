import { blend, MAX_REWIND } from '../aim.ts'
import { clip } from '../catalog.ts'
import { unpack, type Clutch, type Effect, type Snapshot } from '../protocol.ts'
import type { Pose } from '../sim.ts'

// Only keep the public scene and world effects. The live prediction, voice/chat,
// private inventory and hit notifications never run through the replay.
type Scene = Pick<Snapshot, 'at' | 'until' | 'poses' | 'hazards' | 'bomb'>
type FX = Extract<Effect, { t: 'shot' | 'burst' }> & { at: number }
type Tape = { frames: Scene[]; events: FX[] }
type Clip = Tape & { play: Clutch; start: number; end: number; begin: number; cursor: number }
export type ReplayFrame = Omit<Scene, 'poses'> & {
  actor: Pose; poses: Pose[]; play: Clutch; progress: number; events: FX[]; final: boolean
}

const LENGTH = 2250, LEAD = 200, HOLD = 460, SLOW = 240
const tape = (): Tape => ({ frames: [], events: [] })

function sample(frames: Scene[], at: number) {
  let i = frames.length - 1
  while (i && frames[i].at > at) i--
  const a = frames[i], b = frames[i + 1]
  const poses = a.poses.map(unpack)
  if (!b || at <= a.at) return { ...a, poses }
  const k = (at - a.at) / (b.at - a.at)
  return { ...a, at, poses: poses.map(p => {
    const next = b.poses.find(q => q[0] === p.id)
    return next ? blend(p, unpack(next), k) : p
  }) }
}

export class Replay {
  private rolling = tape()
  private planted?: Tape
  private clip?: Clip
  private round = -1
  private finished = false
  get active() { return !!this.clip }

  reset() {
    this.rolling = tape()
    this.planted = this.clip = undefined
    this.round = -1
    this.finished = false
  }
  event(e: Effect) {
    if ((e.t !== 'shot' && e.t !== 'burst') || e.at === undefined || !this.rolling.frames.length) return
    // Effects travel reliably and can arrive just after a motion frame over WebRTC.
    const events = this.rolling.events
    events.push({ ...e, at: e.at })
    if (events.length > 512) events.shift()
  }
  accept(f: Snapshot, now: number, reconnect = false) {
    if (reconnect || this.round !== f.round || (this.finished && (f.phase === 'buy' || f.phase === 'live'))) {
      this.reset()
      this.round = f.round
    }
    if (f.phase === 'warmup' || this.finished) return
    const { at, until, poses, hazards, bomb } = f
    const { frames, events } = this.rolling
    if (f.phase === 'buy' || f.phase === 'live') {
      if (frames.at(-1)?.at === at) frames.pop()
      frames.push({ at, until, poses, hazards, bomb })
      const cutoff = at - LENGTH - MAX_REWIND - 100
      while (frames[0].at < cutoff || frames.length > 200) frames.shift()
      while (events.length && events[0].at < cutoff) events.shift()
      // The fuse lasts 40 seconds. Retain the successful plant even if its
      // author is eliminated or leaves before detonation.
      if (bomb?.site && !this.planted) this.planted = { frames: frames.slice(), events: events.slice() }
      return
    }
    this.finished = true
    const play = f.clutch
    if (!play || !frames.length) return
    const source = play.play === 'plant' ? this.planted : this.rolling
    if (!source || !source.frames.some(s => s.poses.some(p => p[0] === play.id && p[3]))) return
    const last = frames.at(-1)!
    if (play.play !== 'plant') {
      // The first result frame includes the trigger angles and the actual
      // death. Use the previous scene's charge and smoke until impact.
      if (last.at === play.at) frames.pop()
      frames.push({ ...last, at: play.at, poses })
    }
    const end = source.frames.at(-1)!.at
    const start = Math.max(end - LENGTH, source.frames[0].at)
    if (end <= start || f.until - f.at < end - start + LEAD + HOLD + SLOW) return
    this.clip = { ...source, play, start, end, begin: now + LEAD, cursor: start - 1 }
  }
  draw(now: number): ReplayFrame | undefined {
    const c = this.clip
    if (!c || now < c.begin) return
    const elapsed = now - c.begin, span = c.end - c.start
    const slow = Math.min(span, SLOW)
    if (elapsed > span + slow + HOLD) { this.clip = undefined; return }
    // Half speed through the decisive action, then a short hold on the result.
    const at = Math.min(c.end, c.start + elapsed - Math.max(0, elapsed - span + slow) * .5)
    const final = at >= c.end
    const frame = sample(c.frames, at)
    const actor = frame.poses.find(p => p.id === c.play.id)
    if (!actor) return
    // Replay the target positions used by lag compensation as seen by the shooter.
    if (!final && c.play.rewind) frame.poses = sample(c.frames, at - c.play.rewind).poses
    if (final && c.play.play === 'kill') {
      const shot = c.events.findLast(e => e.t === 'shot' && e.id === actor.id && e.at === c.end)
      if (shot?.t === 'shot' && shot.aim) actor.aim = true
    }
    const events = c.events.filter(e => e.at > c.cursor && e.at <= at)
    c.cursor = at
    return { ...frame, at, actor, events, play: c.play, progress: clip((at - c.start) / span, 0, 1), final }
  }
}
