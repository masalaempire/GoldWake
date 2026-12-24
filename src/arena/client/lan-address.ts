// Only use an address entered on this device. Never take it from an invite.
export function privateIPv4(value: string) {
  const parts = value.split('.')
  if (parts.length !== 4 || parts.some(p => !/^(?:0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255)) return false
  const [a, b] = parts.map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

// Keep the advertised ICE port and credentials. The host may have
// advertised a different private interface, or an unresolvable .local name.
export function lanCandidate(candidate: string, address: string) {
  if (!privateIPv4(address)) return
  const fields = candidate.trim().split(/\s+/)
  const advertised = fields[4] ?? ''
  if (!/^candidate:[a-z0-9+/]+$/i.test(fields[0]) || fields[1] !== '1' ||
    fields[2]?.toLowerCase() !== 'udp' || advertised === address ||
    (!/^[a-z0-9-]+\.local\.?$/i.test(advertised) && !privateIPv4(advertised)) ||
    !/^\d{1,5}$/.test(fields[5]) || Number(fields[5]) < 1024 || Number(fields[5]) > 65535 ||
    fields[6] !== 'typ' || fields[7] !== 'host') return
  fields[0] = 'candidate:lan' + fields[5]
  fields[4] = address
  return fields.join(' ')
}

const udpHost = /^candidate:\S+ 1 udp \d+ (\S+) \d+ typ host\b/i

// Give the Wi-Fi path a chance before a public address wins the initial
// checks. Only defer alternatives when we actually have a UDP host route.
// The same rule applies to candidates trickled after the description.
export function initialRoutes(sdp: string, hostIP: string) {
  const lines = sdp.split(/\r?\n/)
  const hosts = lines.filter(l => l.startsWith('a=') && udpHost.test(l.slice(2)))
  const manual = !!hostIP && hosts.some(l => lanCandidate(l.slice(2), hostIP) ||
    (privateIPv4(hostIP) && udpHost.exec(l.slice(2))?.[1] === hostIP))
  const defer = (candidate: string) => {
    if (!hosts.length) return false
    const host = udpHost.exec(candidate)
    return !host || (manual && host[1] !== hostIP)
  }
  const later: string[] = []
  const first = lines.filter(line => {
    const candidate = line === 'a=end-of-candidates' ? '' : line.startsWith('a=candidate:') ? line.slice(2) : undefined
    if (candidate === undefined || !defer(candidate)) return true
    later.push(candidate)
    return false
  })
  return { sdp: later.length ? first.join('\r\n') : sdp, defer, later, manual }
}

// A local-only test. No connection to a STUN server or another player,
// and no candidate data leaves this function.
export async function checkBrowserLAN(): Promise<'available' | 'empty' | 'unknown'> {
  let pc: RTCPeerConnection | undefined
  let timer = 0
  try {
    pc = new RTCPeerConnection({ iceServers: [] })
    const local = pc
    local.createDataChannel('check')
    return await new Promise<'available' | 'empty' | 'unknown'>(resolve => {
      timer = window.setTimeout(() => resolve('unknown'), 2500)
      local.onicecandidate = ({ candidate }) => {
        if (candidate?.type === 'host' && candidate.protocol === 'udp') resolve('available')
        else if (!candidate) {
          const sdp = local.localDescription?.sdp ?? ''
          resolve(/^a=candidate:\S+ 1 udp .+ typ host\b/im.test(sdp) ? 'available' : 'empty')
        }
      }
      void local.createOffer().then(offer => local.setLocalDescription(offer)).catch(() => resolve('unknown'))
    })
  } catch { return 'unknown' }
  finally { clearTimeout(timer); pc?.close() }
}
