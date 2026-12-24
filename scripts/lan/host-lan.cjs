// This file ships alongside the self-contained server and all web assets.
const { networkInterfaces } = require('node:os')
const { createInterface } = require('node:readline/promises')
const { stdin, stdout } = require('node:process')

async function start() {
  const addresses = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    (list || []).filter(n => n.family === 'IPv4' && !n.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))
      .map(n => ({ name, address: n.address })))
  console.log('\nGoldwake • Local Wi-Fi\nUse a trusted private network. Close this window or press Ctrl+C to stop hosting.\n')
  let host = process.env.HOST
  if (!host) {
    if (!addresses.length) throw Error('Join the Wi-Fi or hotspot first, then open the launcher again.')
    // Put the usual Mac Wi-Fi interfaces before virtual adapters.
    addresses.sort((a, b) => Number(/^en\d+$/.test(b.name)) - Number(/^en\d+$/.test(a.name)))
    if (addresses.length === 1) host = addresses[0].address
    else {
      addresses.forEach((a, i) => console.log(' ' + (i + 1) + '   ' + a.name + '   ' + a.address))
      const prompts = createInterface({ input: stdin, output: stdout })
      try {
        const choice = await prompts.question('\nChoose the number of your shared Wi-Fi interface > ')
        host = addresses[Number(choice) - 1]?.address
      } finally { prompts.close() }
    }
  }
  if (host !== '127.0.0.1' && !addresses.some(a => a.address === host)) throw Error('Choose a private network address.')
  process.env.HOST = host
  const url = (process.env.TLS_KEY_FILE ? 'https' : 'http') + '://' + host + ':' + (process.env.PORT || '4173')
  console.log('Use this link on every device, including the host. Keep this window open.')
  console.log('Open ' + url + '/fps/?mode=local\n')
  console.log('One player selects Host local game. Everyone else enters that player’s code.')
  console.log('Press G to start when each team has a player.\n')
  require('./server.cjs')
}
start().catch(error => { console.error(error.message); process.exitCode = 1 })
