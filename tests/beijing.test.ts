import assert from 'node:assert/strict'
import test from 'node:test'
import { arenaMode, courseForRoom, roomKey, withMode } from '../src/arena/catalog.ts'

const page = 'https://goldwakeseas.simonlm.one/fps/'
const calls: FakeSocket[] = []
class FakeSocket {
  url: URL
  readyState = 0
  sent: string[] = []
  onopen?: () => void
  onclose?: (e: { code: number; reason: string }) => void
  onmessage?: (e: { data: string }) => void
  constructor(input: string) {
    this.url = new URL(input)
    calls.push(this)
  }
  send(data: string) { this.sent.push(data) }
  open() { this.readyState = 1; this.onopen?.() }
  close(code = 1006) { this.readyState = 3; this.onclose?.({ code, reason: '' }) }
  receive(message: object) { this.onmessage?.({ data: JSON.stringify(message) }) }
}

// Node isolates test files. Load the production join path with only its browser
// transport substituted, including quick play, invite pinning and cleanup.
Object.assign(globalThis, { ARENA_REGIONS: true, WebSocket: FakeSocket, window: globalThis, location: new URL(page) })
const { Connection } = await import('../src/arena/client/connection.ts')
for (const code of ['OPEN', 'OPEN-D', 'OPEN-R', 'OPEN-M', '', 'BJ-AABCDEFGHI', 'BJ-QABCDEFGHID', 'BJ-QABCDEFGHIR']) {
  test('an immediate Beijing handshake failure keeps the same room and mode via the site: ' + (code || 'private'), async () => {
    calls.length = 0
    const net = new Connection(), errors: string[] = []
    net.onStatus = (message, error) => { if (error) errors.push(message) }
    try {
      await net.join({ code, mode: arenaMode(code), size: 2, name: 'Player', region: code.startsWith('BJ-') ? undefined : 'BJ' })
      const first = calls[0]
      assert.equal(first.url.hostname, '47.94.47.236')
      const room = first.url.searchParams.get('room')!
      assert.ok(roomKey(room, 2))
      assert.equal(courseForRoom(room), courseForRoom(code))
      first.close()
      assert.deepEqual(errors, [])
      assert.equal(calls.length, 2)
      const backup = calls[1]
      assert.equal(backup.url.origin, new URL(page).origin.replace('https:', 'wss:'))
      assert.equal(backup.url.search, first.url.search)
      assert.equal(backup.url.pathname, '/fps-socket')
      assert.equal(first.sent.length, 0)
      backup.open()
      assert.equal(backup.sent.length, 1)
      const assigned = room.includes('OPEN') ? withMode('BJ-QABCDEFGHI', arenaMode(code), courseForRoom(code)) : room
      backup.receive({ t: 'hello', id: 2, room: assigned, resume: 'test-seat', size: 2 })
      assert.equal(net.connected, true)
      assert.equal(new URL(net.url).searchParams.get('room'), assigned)
      assert.equal(new URL(net.url).origin, new URL(page).origin)
      assert.match(net.route, /Beijing.*Cloudflare/)
      assert.equal(calls.length, 2)
    } finally { net.leave() }
  })
}
test('a different Parkour course cannot replace the requested room', async () => {
  calls.length = 0
  const net = new Connection(), errors: string[] = []
  net.onStatus = (message, error) => { if (error) errors.push(message) }
  try {
    await net.join({ code: '', region: 'BJ', mode: 'parkour', course: 'mossfall', size: 5, name: 'Player' })
    calls[0].open()
    assert.equal(courseForRoom(net.room), 'mossfall')
    calls[0].receive({ t: 'hello', id: 1, room: 'BJ-AABCDEFGHIR', resume: 'test-seat', size: 5 })
    assert.equal(net.connected, false)
    assert.match(errors[0], /course changed/)
  } finally { net.leave() }
})
test('a healthy direct join never opens the backup and leaving cancels any fallback', async () => {
  calls.length = 0
  const net = new Connection()
  try {
    await net.join({ code: '', region: 'BJ', size: 5, name: 'Player' })
    calls[0].open()
    calls[0].receive({ t: 'hello', id: 1, room: net.room, resume: 'test-seat', size: 5 })
    assert.equal(net.connected, true)
    assert.equal(calls.length, 1)
    assert.doesNotMatch(net.route, /Cloudflare/)
    net.leave()
    await net.join({ code: '', region: 'BJ', size: 5, name: 'Player' })
    net.leave()
    calls[1].close()
    assert.equal(calls.length, 2)
  } finally { net.leave() }
})
test('a failed backup reports the socket stage without guessing the network configuration', async () => {
  calls.length = 0
  const net = new Connection(), errors: string[] = []
  net.onStatus = (message, error) => { if (error) errors.push(message) }
  try {
    await net.join({ code: 'OPEN', size: 2, name: 'Player', region: 'BJ' })
    calls[0].close(1006)
    calls[1].close(1006)
    assert.equal(errors.length, 1)
    assert.match(errors[0], /before joining.*1006/)
    assert.doesNotMatch(errors[0], /VPN/i)
  } finally { net.leave() }
})
