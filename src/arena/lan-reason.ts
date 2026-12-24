// The relay request carries only this code. Keep browser errors, addresses
// and the detailed timeline on the device where they were observed.
export const relayReasons = {
  GUEST_RTC: 'WebRTC is unavailable in the guest browser.',
  HOST_RTC: 'WebRTC is unavailable in the host browser.',
  OFFER: 'The guest browser could not prepare a connection request.',
  NO_ANSWER: 'The guest sent a request but received no answer from the host in time.',
  HOST_SETUP: 'The host could not prepare the connection. Check the host log.',
  ANSWER: 'The guest browser could not apply the host’s answer.',
  NO_ROUTES: 'Neither browser offered a direct route. Try Google Chrome on both devices or use the LAN host download.',
  NO_LOCAL: 'The guest browser supplied no addresses. Try another browser on the guest device.',
  NO_REMOTE: 'The host supplied no addresses. Try another browser on the host device.',
  NO_PAIR: 'The guest received addresses but the browser reported no address pairs to check.',
  NO_REPLY: 'The guest’s sampled network checks showed outgoing requests and no replies.',
  ICE_FAILED: 'The browser reported that direct connectivity checks failed.',
  ICE_TIMEOUT: 'Both sides shared addresses, but the direct connection timed out.',
  CHANNEL: 'The browsers found a route but could not establish a working game channel.',
  NO_PONG: 'The game channel opened but the guest received no reply to the test ping.',
} as const
export type RelayReason = keyof typeof relayReasons
export function validReason(value: unknown): value is RelayReason {
  return typeof value === 'string' && Object.hasOwn(relayReasons, value)
}
