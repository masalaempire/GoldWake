import { withMode, type ArenaMode, type Course, type Size } from './catalog.ts'

// Only the current filling room needs discovery. Once full it remains
// reachable by its own invite. Private rooms never enter this directory.
export type Filling = { code: string; until: number }
export function fill(last: Filling | undefined, seats: number, size: Size, now: number, mode: ArenaMode = 'elimination',
  prefix: '' | 'BJ-' | 'NEA-' = '', course?: Course): Filling {
  if (last && seats < size * 2 && (seats > 0 || now < last.until)) return last
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return { code: withMode(prefix + 'Q' + Array.from(bytes, b => alphabet[b & 31]).join(''), mode, course), until: now + 12000 }
}
