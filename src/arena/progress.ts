import type { ArenaMode, Course } from './catalog.ts'
import type { Loadout } from './skins.ts'

// Only a trusted online host installs a writer. Participants are opaque session
// digests, never browser-supplied account IDs, names or stat totals.
export type ArenaKill = {
  id: string
  mode: Exclude<ArenaMode, 'parkour'>
  killer?: string
  victim?: string
  helper?: string
  headshot: boolean
}
export type ParkourFinish = { id: string; session: string; elapsedMs: number; course?: Course }
export type Identity = { name: string; session?: string; equipped?: Loadout } | { error: string }
export type Progress = {
  ticket?: (value: string) => string | undefined
  identify: (name: unknown, session?: string) => Identity | Promise<Identity>
  record: (kill: ArenaKill) => Promise<number>
  finish?: (run: ParkourFinish) => Promise<number>
}

// Keep the original event ID even if a response was lost after commit.
export async function retryWrite(write: () => Promise<number>) {
  for (const delay of [0, 350, 1500]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    try { return await write() } catch { /* a slow database must not stall the round */ }
  }
  throw Error('Arena progress unavailable')
}
