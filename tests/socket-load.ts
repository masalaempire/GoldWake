import { SocketPeer, host, percentile, seaCode, until, wait } from './socket-peer.ts'
import assert from 'node:assert/strict'

// Scale checks run against the local Workers runtime by default.
const seconds = Number(process.env.DURATION || 12)
const profiles = process.env.PROFILE?.split(',') || ['crews', 'solo', 'crowd']
for (const profile of profiles) {
  const n = profile === 'crews' ? 40 : 50,
    ships = profile === 'crews' ? 8 : profile === 'solo' ? n : 1
  const sea = seaCode(),
    players = Array.from({ length: n }, () => new SocketPeer())
  try {
    for (let k = 0; k < n; k += 5) {
      await Promise.all(players.slice(k, k + 5).map((p) => p.connect(sea)))
      for (const [j, u] of players.slice(k, k + 5).entries()) {
        const i = k + j
        await u.join(i, i < ships ? 0 : players[(i * i + 1) % ships].ship.id)
      }
    }
    const a = players[0]
    const crews = Math.min(5, Math.floor((50 - n) / 3)),
      bots = crews * 3
    await until(() => players.every((p) => p.frame?.players.filter((q) => !q.bot).length === n), 'room ready')
    assert.equal(a.frame?.players.filter((q) => q.bot).length, bots)
    assert.equal(a.frame?.ships.length, ships + crews)
    const roster = a.frame!.players.map((p) => [p.id, p.name, p.team])
    for (const u of players) {
      assert.deepEqual(
        u.frame!.players.map((p) => [p.id, p.name, p.team]),
        roster,
      )
      assert.deepEqual(u.frame?.loot, a.frame?.loot)
    }
    for (let j = 0; j < ships; j++) players[j].action()
    await until(() => players.slice(0, ships).every((u) => u.me?.station === 1), 'helms occupied')
    players.forEach((p) => {
      p.gaps = []
      p.bytes = 0
    })
    const first = a.frame!.t,
      start = performance.now()
    let tick = 0
    while (performance.now() - start < seconds * 1000) {
      for (let j = 0; j < n; j++) {
        const u = players[j]
        u.drive({
          forward: j < ships ? 1 : 0,
          right: j < ships ? 0.18 * Math.sin(tick / 12 + j) : 0.17 * Math.cos(tick / 6),
          yaw: Math.sin(j + tick * 0.21),
        })
        if (tick % 32 === j % 32) u.ping()
      }
      tick++
      await wait(68)
    }
    const ratio = (a.frame!.t - first) / ((performance.now() - start) / 1000)
    const gaps = players.flatMap((u) => u.gaps)
    const bytes = players.reduce((n, p) => n + p.bytes, 0)
    console.log(
      JSON.stringify({
        host,
        profile,
        clients: n,
        ships,
        bots,
        samples: gaps.length,
        medianMs: percentile(gaps),
        p95Ms: percentile(gaps, 0.95),
        p99Ms: percentile(gaps, 0.99),
        clockRatio: Number(ratio.toFixed(3)),
        meanKiBPerSecond: Math.round(bytes / n / seconds / 1024),
      }),
    )
    assert.ok(players.every((p) => !p.error && p.frame!.players.length === n + bots))
    assert.ok(ratio > 0.9 && percentile(gaps, 0.95) < 180)
  } finally {
    players.forEach((p) => p.close())
  }
  await wait(600)
}
