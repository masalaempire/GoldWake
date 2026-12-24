// One shared race for the main URL. A short reservation covers the time
// between choosing a route and the first browser completing its handshake.
// The directory serializes this decision, never game inputs or snapshots.
export type Reservation = { code: string; until: number }
export async function publicRace(
  last: Reservation | undefined, preference: string, now: number,
  occupied: (code: string) => Promise<boolean>, reserve: (value: Reservation) => Promise<void>,
) {
  if (last && last.until > now) return last.code
  // Respect people still playing the original Open sea during the upgrade.
  const current = last?.code ?? 'OPEN'
  if (await occupied(current)) return current
  if (!preference) return ''
  await reserve({ code: preference, until: now + 20000 })
  return preference
}
