import type { D1Database } from '@cloudflare/workers-types'
import { acceptTerms, AccountError, deleteAccount, profile, sessionCookie, sessionDigest, signIn, type Derive } from './auth.ts'
import { bridgeReady, playTicket, readIdentity, readReport, recordKill } from './progress.ts'
import { manageAccount } from './admin.ts'
import { arenaIdentity, changeLocker, readLocker } from './locker.ts'

const json = (data: unknown, status = 200, cookie?: string) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    ...(cookie && { 'Set-Cookie': cookie }) },
})

async function readBody(req: Request) {
  const reader = req.body?.getReader()
  if (!reader || req.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    throw new AccountError(415, 'Expected JSON.')
  const decoder = new TextDecoder()
  let size = 0, text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > 4096) {
      await reader.cancel()
      throw new AccountError(413, 'Request too large.')
    }
    text += decoder.decode(value, { stream: true })
  }
}
function object(text: string): Record<string, unknown> {
  let body
  try { body = JSON.parse(text) } catch { /* invalid */ }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AccountError(400, 'Invalid request.')
  return body
}

export async function accountApi(req: Request, db: D1Database, derive: Derive, secret?: string) {
  const url = new URL(req.url), secure = url.protocol === 'https:', path = url.pathname
  const origin = req.headers.get('Origin')
  try {
    if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw new AccountError(403, 'Use HTTPS to access accounts.')
    if (path === '/api/arena/kill' || path === '/api/arena/identity') {
      // The dedicated server signs the exact body. A browser cookie is never sufficient.
      if (!bridgeReady(secret) || req.method !== 'POST' || origin) throw new AccountError(403, 'Forbidden.')
      const payload = await readBody(req), signature = req.headers.get('X-Goldwake-Signature') ?? ''
      if (path === '/api/arena/identity') {
        const request = readIdentity(secret, payload, signature)
        if (!request) throw new AccountError(403, 'Forbidden.')
        const player = await arenaIdentity(db, request.name, request.session)
        if ('error' in player) return json(player, 409)
        return json({ name: player.name, signedIn: !!player.session, equipped: player.equipped })
      }
      const kill = readReport(secret, payload, signature)
      if (!kill) throw new AccountError(403, 'Forbidden.')
      return json({ coins: await recordKill(db, kill) })
    }
    if ((origin && origin !== url.origin) || (req.method === 'POST' && !origin) ||
        req.headers.get('Sec-Fetch-Site') === 'cross-site') throw new AccountError(403, 'Wrong origin.')
    const session = sessionDigest(req), beijing = bridgeReady(secret)
    if (path === '/api/account' && req.method === 'GET') {
      // A stale profile read from another tab must not clear a newer login.
      return json({ profile: await profile(db, session), beijing })
    }
    if (path === '/api/account/locker' && (req.method === 'GET' || req.method === 'POST')) {
      if (!session) throw new AccountError(401, 'Sign in to use your inventory.')
      const receipt = req.method === 'POST' ? await changeLocker(db, session, object(await readBody(req))) : undefined
      return json({ locker: await readLocker(db, session), receipt })
    }
    if (req.method !== 'POST' || !path.startsWith('/api/account/')) throw new AccountError(404, 'Unknown route.')
    const action = path.slice('/api/account/'.length)
    const body = object(await readBody(req))
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local'
    if (action.startsWith('admin/'))
      return json(await manageAccount(db, derive, session, ip, action.slice('admin/'.length), body))
    if (action === 'logout') {
      if (session) await db.prepare('DELETE FROM sessions WHERE digest = ?').bind(session).run()
      return json({ profile: null, beijing }, 200, sessionCookie(secure))
    }
    if (action === 'accept') return json({ profile: await acceptTerms(db, session, body.terms), beijing })
    if (action === 'delete') {
      await deleteAccount(db, derive, session, ip, body.password)
      return json({ profile: null, beijing }, 200, sessionCookie(secure))
    }
    if (action === 'ticket') {
      if (!beijing) throw new AccountError(503, 'Beijing progress is unavailable.')
      if (!session || !await profile(db, session)) throw new AccountError(401, 'Please sign in again.')
      return json({ ticket: playTicket(secret, session) })
    }
    if (action !== 'login' && action !== 'register' && action !== 'password')
      throw new AccountError(404, 'Unknown route.')
    const result = await signIn(db, derive, action, body, ip, session)
    return json({ profile: result.profile, beijing }, 200, sessionCookie(secure, result.token))
  } catch (e) {
    if (e instanceof AccountError) return json({ error: e.message }, e.status)
    // Driver errors can contain SQL parameters. Keep them out of responses and logs.
    return json({ error: 'Accounts are temporarily unavailable. You can still play as a guest.' }, 503)
  }
}
