import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { once } from 'node:events'
import { BEIJING_UPGRADE, GAME_SITE, lines } from '../src/arena/beijing.ts'
import { attachArena } from '../src/server/arena.ts'

test('the relay frames split messages, preserves escaped newlines and limits partial records', () => {
  const messages: string[] = []
  const read = lines(16, line => messages.push(line))
  read('one\nt')
  read('wo\n{"a":"\\n"}\n')
  assert.deepEqual(messages, ['one', 'two', '{"a":"\\n"}'])
  assert.throws(() => read('12345678901234567'))
  assert.throws(() => lines(10, () => {})('bad\rline\n'))
})

test('the dedicated HTTP upgrade accepts Beijing rooms on both exact game origins and answers ping', { timeout: 4000 }, async () => {
  const server = createServer()
  attachArena(server, 'beijing')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const port = address.port
  async function attempt(origin: string, code: string, allowed: boolean) {
    const client = connect(port, '127.0.0.1')
    try {
      await once(client, 'connect')
      client.write([
        'GET /fps-socket?room=' + code + '&size=2 HTTP/1.1', 'Host: localhost', 'Connection: Upgrade',
        'Upgrade: ' + BEIJING_UPGRADE, 'Origin: ' + origin, '', 'pi',
      ].join('\r\n'))
      let received = '', sent = false
      for await (const chunk of client) {
        received += chunk.toString()
        if (!allowed && received.includes('\r\n\r\n')) {
          assert.match(received, /^HTTP\/1.1 403 /)
          return
        }
        if (!sent && received.includes('\r\n\r\n')) {
          assert.match(received, /^HTTP\/1.1 101 /)
          client.write('ng\n')
          sent = true
        }
        if (received.endsWith('\r\n\r\npong\n')) return
      }
      assert.fail('Unexpected disconnect')
    } finally { client.destroy() }
  }
  try {
    await attempt('https://example.org', 'BJ-OPEN', false)
    await attempt('https://goldwakeseas.simonlm.one.example.org', 'BJ-OPEN', false)
    await attempt('http://goldwakeseas.simonlm.one', 'BJ-OPEN', false)
    await attempt('https://goldwakeseas.simonlm.one', 'BJ-OPEN', true)
    await attempt('https://goldwakeseas.simonlm.one', 'BJ-AABCDEFGHID', true)
    await attempt(GAME_SITE, 'OPEN', false)
    await attempt(GAME_SITE, 'BJ-OPEN-D', true)
    await attempt(GAME_SITE, 'BJ-OPEN-M', true)
    await attempt(GAME_SITE, 'BJ-AABCDEFGHIR', true)
    await attempt(GAME_SITE, 'BJ-AABCDEFGHI', true)
  } finally { server.close() }
})
