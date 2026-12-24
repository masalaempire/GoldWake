import assert from 'node:assert/strict'
import test from 'node:test'
import { errorName, IceTrace, LanLog, pairSummary } from '../src/arena/client/lan-log.ts'

function report(...entries: Record<string, unknown>[]) {
  return new Map(entries.map((entry, i) => [String(i), entry])) as RTCStatsReport
}

test('ICE evidence distinguishes missing statistics from checks with zero replies', () => {
  const pair = { type: 'candidate-pair', state: 'in-progress', requestsSent: 2 }
  assert.equal(pairSummary(report()).noPair, false)
  assert.equal(pairSummary(report({ type: 'local-candidate' })).noPair, true)
  assert.equal(pairSummary(report(pair)).noReply, false)
  assert.match(pairSummary(report(pair)).line, /sent 2 · replies \?/)
  assert.equal(pairSummary(report({ ...pair, responsesReceived: 0 })).noReply, true)
  assert.equal(pairSummary(report({ ...pair, responsesReceived: 0 }, { ...pair, responsesReceived: 1 })).noReply, false)
  assert.equal(pairSummary(report({ ...pair, responsesReceived: 0, state: 'succeeded' })).noReply, false)
})

test('direct connection failures identify the last completed step', () => {
  const trace = new IceTrace(new LanLog(false))
  const pc = new EventTarget() as RTCPeerConnection
  trace.watch(pc)
  assert.equal(trace.failure(), 'OFFER')
  trace.description('Local', 'offer', '')
  assert.equal(trace.failure(), 'NO_ANSWER')
  trace.description('Remote', 'answer', '')
  assert.equal(trace.failure(), 'ANSWER')
  trace.remoteReady(pc)
  assert.equal(trace.failure(), 'NO_ROUTES')
  trace.candidate('Local', 'candidate:1 1 udp 1 10.0.0.2 55000 typ host')
  assert.equal(trace.failure(), 'NO_REMOTE')
  trace.candidate('Remote', 'candidate:2 1 udp 1 device.local 55001 typ host')
  assert.equal(trace.failure(), 'ICE_TIMEOUT')
  trace.stats(report({ type: 'local-candidate' }))
  assert.equal(trace.failure(), 'NO_PAIR')
  trace.stats(report({ type: 'candidate-pair', requestsSent: 6, responsesReceived: 0 }))
  assert.equal(trace.failure(), 'NO_REPLY')
  trace.stats(report({ type: 'candidate-pair', requestsSent: 6, responsesReceived: 1 }))
  Object.assign(pc, { iceConnectionState: 'failed' })
  pc.dispatchEvent(new Event('iceconnectionstatechange'))
  assert.equal(trace.failure(), 'ICE_FAILED')
  trace.stats(report({ type: 'candidate-pair', state: 'succeeded' }))
  assert.equal(trace.failure(), 'CHANNEL')
  trace.channelOpen()
  trace.probe()
  assert.equal(trace.failure(), 'NO_PONG')
})

test('LAN report excludes raw addresses, credentials, ICE details and arbitrary errors', () => {
  const log = new LanLog(true)
  const trace = new IceTrace(log, 4)
  const pc = new EventTarget() as RTCPeerConnection
  trace.watch(pc)
  pc.dispatchEvent(Object.assign(new Event('icecandidateerror'), {
    errorCode: 701, errorText: 'sensitive text', url: 'stun:private.example', address: '192.168.2.8',
  }))
  trace.description('Remote', 'offer', [
    'v=0', 'a=ice-pwd:secret', 'a=candidate:secret 1 udp 1 192.168.2.8 55555 typ host',
    'a=candidate:secret 1 udp 1 sensitive.local 55555 typ host',
    'a=candidate:secret 1 udp 1 2001:db8::8 55555 typ host',
  ].join('\r\n'))
  trace.candidate('Remote', 'candidate:secret 1 sensitive 20 203.0.113.9 55555 typ sensitive')
  trace.stats(report({ type: 'local-candidate', address: '192.168.2.8', candidateType: 'host' },
    { type: 'remote-candidate', address: 'sensitive.local', candidateType: 'sensitive' },
    { type: 'candidate-pair', localCandidateId: '0', remoteCandidateId: '1', requestsSent: 3, responsesReceived: 2 },
    { type: 'transport', selectedCandidatePairId: '2' }))
  trace.note(errorName(new DOMException('sensitive text', 'OperationError')))
  trace.note(errorName(Object.assign(new Error('sensitive'), { name: 'sensitive' })))
  const text = log.report()
  assert.doesNotMatch(text, /secret|sensitive|192\.168|203\.0|db8|55555|private\.example|ice-pwd|candidate:/i)
  for (const marker of ['Guest #4', 'STUN error 701', 'OperationError', 'mDNS', 'private IPv4', 'IPv6', 'selected host → other'])
    assert.ok(text.includes(marker))
})

test('reports cap history and keep separate attempts in the same local session', () => {
  const log = new LanLog(false)
  for (let i = 0; i < 400; i++) log.add('attempt ' + i)
  assert.match(log.report(), /80 earlier events omitted/)
  assert.doesNotMatch(log.report(), /attempt 79\n/)
  assert.match(log.report(), /attempt 399$/)
  assert.doesNotMatch(new LanLog(true).report(), /attempt/)
})

test('guest timing reports distinguish the selected network path from game delays and movement corrections', () => {
  const log = new LanLog(false)
  const trace = new IceTrace(log)
  trace.stats(report({ type: 'local-candidate', candidateType: 'host', address: '192.168.10.43' },
    { type: 'remote-candidate', candidateType: 'srflx', address: '203.0.113.8' },
    { type: 'candidate-pair', localCandidateId: '0', remoteCandidateId: '1', currentRoundTripTime: .0273 },
    { type: 'transport', selectedCandidatePairId: '2' }))
  const timing = { confirmationMs: 43, gapMs: 24 }
  log.frame(100, 34, 0, timing)
  log.correction(.231)
  log.frame(222, 34, 122, timing)
  log.frame(8200, 34, 18, timing)
  const text = log.report()
  assert.match(text, /ICE RTT 27 ms/)
  assert.match(text, /Game ping 34 ms/)
  assert.match(text, /input median 43 ms/)
  assert.match(text, /peak input wait 122 ms/)
  assert.match(text, /update gap p95 24 ms/)
  assert.match(text, /max correction 23 cm/)
  assert.doesNotMatch(text, /192\.168|203\.0/)
  assert.doesNotMatch(pairSummary(report({ type: 'candidate-pair', selected: true })).line, /RTT 0/)
})
