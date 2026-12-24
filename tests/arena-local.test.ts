import assert from 'node:assert/strict'
import test from 'node:test'
import { BUY_TIME, ROUND_TIME, START_CASH, localCode, newLocalRoom, readLocalCode, roomKey, type Side } from '../src/arena/catalog.ts'
import { Arena } from '../src/arena/game.ts'
import { ArenaHost, type Peer } from '../src/arena/host.ts'
import { Introductions } from '../src/arena/introductions.ts'

test('only a private host starts an uneven game, with both sides connected', () => {
  const publicGame = new ArenaHost(5, 'QABCDEFGH2').game
  publicGame.join(1, 'First')
  publicGame.join(2, 'Second')
  assert.ok(publicGame.start(1))
  assert.equal(publicGame.board.phase, 'warmup')
  const a = new ArenaHost(5, 'LABCD2345').game
  a.join(1, 'Host', 0)
  a.join(2, 'Gull', 0)
  assert.ok(a.start(1))
  a.join(3, 'Pearl', 1)
  assert.ok(a.start(2))
  a.online(1, false)
  assert.equal(a.host, 1)
  assert.ok(a.start(1))
  a.remove(1)
  assert.equal(a.sample()(2, true).host, 2)
  assert.ok(a.start(1))
  assert.equal(a.start(2), undefined)
  assert.equal(a.sample()(2, true).host, undefined)
})

for (const [aSize, bSize] of [[1, 2], [2, 3], [3, 1]]) {
  test(aSize + 'v' + bSize + ' preserves teams, resets warm-up and scores rounds', () => {
    const a = new Arena(5, true)
    const sides = Array.from({ length: aSize + bSize }, (_, n): Side => n < aSize ? 0 : 1)
    sides.forEach((side, i) => a.join(i + 1, 'Player ' + i, side))
    const p = a.players.get(1)!
    a.buy(1, 'long', p.body.life)
    p.score.kills = 8
    const before = p.body.life
    assert.equal(a.start(1), undefined)
    assert.notEqual(p.body.life, before)
    assert.equal(p.body.gun, 'flint')
    assert.equal(p.score.kills, 0)
    assert.equal(p.cash, START_CASH)
    assert.deepEqual([...a.players.values()].map(q => q.body.side), sides)
    assert.ok(a.start(1))
    assert.ok(a.change(1, 1))
    assert.equal(a.board.round, 1)
    a.advance(BUY_TIME)
    a.advance(ROUND_TIME)
    assert.deepEqual(a.board.scores, aSize > bSize ? [1, 0] : [0, 1])
    a.advance(3700)
    assert.equal(a.board.round, 2)
  })
}

test('LAN codes round trip and do not overlap private or public matches', () => {
  assert.equal(localCode('LABCD2345'), 'ABCD-2345')
  assert.equal(readLocalCode(' abcd-2345 '), 'LABCD2345')
  assert.equal(readLocalCode('LABCD2345'), 'LABCD2345')
  assert.equal(readLocalCode('ＡＢＣＤ–２３４５'), 'LABCD2345')
  assert.equal(readLocalCode('https://example.test/fps/?room=LABCD2345&size=5'), 'LABCD2345')
  const code = newLocalRoom()
  assert.match(code, /^L[ABCDEFGHJKMNPQRSTUVWXYZ234567]{8}$/)
  assert.equal(readLocalCode(localCode(code)), code)
  assert.equal(roomKey('LABCD2345', 5), '5:LABCD2345')
  assert.equal(roomKey('LABCD2345', 2), '')
  assert.equal(roomKey('LABCD23450', 5), '')
  assert.equal(roomKey('LAAAA/..A', 5), '')
})

function directory() {
  const lobby = new Introductions()
  function socket() {
    const messages: string[] = []
    let code = 0
    const ws: Peer = { readyState: 1, bufferedAmount: 0, send: data => messages.push(data),
      close(c) { code = c; ws.readyState = 3; lobby.close(ws) } }
    lobby.open(ws)
    return { ws, messages, get closed() { return code }, send: (m: unknown) => lobby.message(ws, JSON.stringify(m)) }
  }
  return socket
}
const sdp = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'

test('directory relays just one data offer and answer per legacy guest, allowing only the original host to reconnect', () => {
  const socket = directory()
  const early = socket()
  early.send({ t: 'offer', sdp })
  assert.equal(early.closed, 4005)
  const host = socket(), takeover = socket(), key = crypto.randomUUID()
  host.send({ t: 'host', key })
  takeover.send({ t: 'host', key: crypto.randomUUID() })
  assert.equal(takeover.closed, 4004)
  const fake = socket()
  fake.send({ t: 'input' })
  assert.equal(fake.closed, 4001)
  const video = socket()
  video.send({ t: 'offer', sdp: sdp + 'm=video 9 UDP/TLS/RTP/SAVPF 96\r\n' })
  assert.equal(video.closed, 4001)
  const guest = socket()
  guest.send({ t: 'offer', id: 92, sdp })
  const id = JSON.parse(host.messages[1]).id
  assert.notEqual(id, 92)
  host.send({ t: 'answer', id, sdp })
  assert.equal(guest.closed, 1000)
  assert.equal(guest.messages.length, 1)
  assert.equal(JSON.parse(guest.messages[0]).t, 'answer')
  const again = socket()
  again.send({ t: 'host', key })
  assert.equal(host.closed, 4002)
  assert.equal(JSON.parse(again.messages[0]).t, 'ready')
  again.ws.close(1000, 'Done')
})

test('a waiting guest finds a reconnecting host and can fall back after an unsuccessful direct answer', () => {
  const socket = directory()
  const guest = socket()
  guest.send({ t: 'guest' })
  assert.equal(JSON.parse(guest.messages[0]).t, 'waiting')
  const host = socket()
  host.send({ t: 'host', key: crypto.randomUUID(), bridge: true, rtc: true })
  assert.deepEqual(JSON.parse(guest.messages[1]), { t: 'found', bridge: true, rtc: true })
  guest.send({ t: 'offer', sdp })
  const id = JSON.parse(host.messages[1]).id
  host.send({ t: 'answer', id, sdp })
  assert.equal(guest.closed, 0)
  guest.send({ t: 'relay' })
  assert.deepEqual(JSON.parse(host.messages[2]), { t: 'relay', id })
  assert.deepEqual(JSON.parse(guest.messages[3]), { t: 'relay' })
  guest.ws.close(1000, 'Left')
  assert.deepEqual(JSON.parse(host.messages[3]), { t: 'detach', id })
  host.ws.close(1000, 'Left')
})

test('direct guests leave the directory and relayed packets are isolated per guest', () => {
  const socket = directory()
  const host = socket(), direct = socket(), a = socket(), b = socket()
  host.send({ t: 'host', key: crypto.randomUUID(), bridge: true })
  direct.send({ t: 'guest' })
  direct.send({ t: 'offer', sdp })
  host.send({ t: 'answer', id: JSON.parse(host.messages[1]).id, sdp })
  direct.ws.close(1000, 'Direct link active')
  assert.equal(host.messages.length, 2)
  for (const peer of [a, b]) {
    peer.send({ t: 'guest' })
    peer.send({ t: 'relay' })
  }
  const aid = JSON.parse(host.messages[2]).id, bid = JSON.parse(host.messages[3]).id
  assert.notEqual(aid, bid)
  const data = '{"t":"start"}'
  a.send({ t: 'packet', id: bid, data })
  assert.deepEqual(JSON.parse(host.messages[4]), { t: 'packet', id: aid, data })
  host.send({ t: 'packet', id: bid, data: '{"t":"ping","nonce":17}' })
  assert.equal(a.messages.length, 2)
  assert.equal(b.messages.length, 3)
  host.ws.close(1000, 'Offline')
  assert.equal(a.closed, 4006)
  assert.equal(b.closed, 4006)
  assert.equal(direct.closed, 1000)
})

test('ICE candidates follow the matching offer and stop when a guest uses the relay', () => {
  const socket = directory()
  const host = socket(), guest = socket(), unrelated = socket()
  host.send({ t: 'host', key: crypto.randomUUID(), bridge: true, trickle: true })
  guest.send({ t: 'guest' })
  unrelated.send({ t: 'guest' })
  assert.equal(JSON.parse(guest.messages[0]).trickle, true)
  guest.send({ t: 'offer', sdp, trickle: true })
  const offer = JSON.parse(host.messages[1])
  assert.equal(offer.trickle, true)
  const candidate = 'candidate:1 1 udp 2122260223 192.0.2.1 45678 typ host'
  unrelated.send({ t: 'candidate', id: offer.id, candidate })
  guest.send({ t: 'candidate', candidate: candidate + '\r\ninvalid' })
  assert.equal(host.messages.length, 2)
  guest.send({ t: 'candidate', candidate })
  assert.deepEqual(JSON.parse(host.messages[2]), { t: 'candidate', id: offer.id, candidate })
  host.send({ t: 'answer', id: offer.id, sdp })
  host.send({ t: 'candidate', id: offer.id, candidate })
  assert.deepEqual(JSON.parse(guest.messages.at(-1)!), { t: 'candidate', candidate })
  assert.equal(unrelated.messages.length, 1)
  guest.send({ t: 'relay' })
  guest.send({ t: 'candidate', candidate })
  assert.equal(host.messages.length, 4)
  guest.ws.close(1000, 'Left')
  unrelated.ws.close(1000, 'Left')
  host.ws.close(1000, 'Left')
})

test('manual LAN route supplements a UDP host name or another private interface', async () => {
  const { lanCandidate, privateIPv4 } = await import('../src/arena/client/lan-address.ts')
  const mdns = 'candidate:123 1 udp 2122260223 host-abc.local 50918 typ host generation 0'
  for (const ip of ['192.168.1.4', '172.20.10.3', '10.13.4.118']) {
    assert.equal(lanCandidate(mdns, ip), 'candidate:lan50918 1 udp 2122260223 ' + ip + ' 50918 typ host generation 0')
  }
  for (const ip of ['', '127.0.0.1', '172.32.0.1', '8.8.8.8', '10.0.0.256', '10.0.0.1:4173', '10.0.0.01']) {
    assert.equal(privateIPv4(ip), false)
    assert.equal(lanCandidate(mdns, ip), undefined)
  }
  for (const c of ['', mdns.replace('udp', 'tcp'), mdns.replace('host-abc.local','10.0.0.1'), mdns.replace('typ host','typ srflx')])
    assert.equal(lanCandidate(c, '10.0.0.1'), undefined)
  const other = mdns.replace('host-abc.local', '10.21.30.5')
  assert.equal(lanCandidate(other, '192.168.3.8'), 'candidate:lan50918 1 udp 2122260223 192.168.3.8 50918 typ host generation 0')
  assert.equal(lanCandidate(mdns.replace('host-abc.local', '203.0.113.1'), '192.168.3.8'), undefined)
})

test('LAN diagnostics correlate a guest with the host and forward only agreed reason codes', () => {
  const socket = directory(), host = socket()
  host.send({ t: 'host', key: crypto.randomUUID(), bridge: true, trickle: true })
  const ids = new Set<number>()
  for (const reason of ['ICE_TIMEOUT', 'NO_REPLY', 'raw 10.10.10.10', '__proto__', 'constructor', { detail: 'arbitrary' }]) {
    const guest = socket()
    guest.send({ t: 'guest' })
    const id = JSON.parse(guest.messages[0]).id
    assert.ok(Number.isInteger(id) && !ids.has(id))
    ids.add(id)
    guest.send({ t: 'relay', id: 999, reason })
    const expected = reason === 'ICE_TIMEOUT' || reason === 'NO_REPLY' ? { reason } : {}
    assert.deepEqual(JSON.parse(host.messages.at(-1)!), { t: 'relay', id, ...expected })
    assert.deepEqual(JSON.parse(guest.messages[1]), { t: 'relay' })
    guest.ws.close(1000, 'Left')
  }
  host.ws.close(1000, 'Left')
})

test('Wi-Fi candidates get a head start without losing the public fallback or end marker', async () => {
  const { initialRoutes } = await import('../src/arena/client/lan-address.ts')
  const host = 'candidate:123 1 udp 2122260223 10.77.0.1 50918 typ host'
  const other = 'candidate:456 1 udp 1686052607 203.0.113.8 50919 typ srflx raddr 0.0.0.0 rport 0'
  const prefix = 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=ice-options:trickle\r\n'
  const suffix = 'a=end-of-candidates\r\n'
  const sdp = prefix + 'a=' + host + '\r\na=' + other + '\r\n' + suffix
  const auto = initialRoutes(sdp, '')
  assert.equal(auto.sdp, prefix + 'a=' + host + '\r\n')
  assert.deepEqual(auto.later, [other, ''])
  const manual = initialRoutes(sdp, '192.168.3.8')
  assert.equal(manual.sdp, prefix)
  assert.deepEqual(manual.later, [host, other, ''])
  assert.deepEqual(initialRoutes(sdp, '10.77.0.1').later, [other, ''])
  const publicOnly = prefix + 'a=' + other + '\r\n' + suffix
  assert.equal(initialRoutes(publicOnly, '').sdp, publicOnly)
  assert.equal(initialRoutes(prefix + suffix, '').sdp, prefix + suffix)
})
