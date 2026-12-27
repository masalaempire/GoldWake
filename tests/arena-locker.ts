// Exercise the real locker with deterministic receipts. No account or Worker needed.
import { locker } from '../src/arena/client/locker.ts'
import { CRATE_PRICE, type Locker, type Receipt } from '../src/arena/skins.ts'

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message)
}
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const action = (key: string) => button('[data-act="' + key + '"]').click()
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function run() {
  const state: Locker = { username: 'Test', coins: 910, owned: {}, crates: { breakwater: 0, foundry: 0 }, equipped: {} }
  const batches: number[] = []
  const menu = locker({
    async act(op) {
      const receipt: Receipt = { id: crypto.randomUUID(), kind: op.kind, at: Date.now(),
        give: { coins: 0, items: {} }, receive: { coins: 0, items: {} } }
      if (op.kind === 'buyCrate') {
        state.coins -= op.quantity * CRATE_PRICE
        state.crates[op.collection] += op.quantity
      } else if (op.kind === 'open') {
        batches.push(op.quantity)
        state.crates[op.collection] -= op.quantity
        const id = op.collection + '-flint'
        state.owned[id] = (state.owned[id] ?? 0) + op.quantity
        receipt.drops = Array(op.quantity).fill(id)
      } else throw Error('Unexpected locker action')
      menu.sync(state.username, state)
      return receipt
    },
    signIn() {}, refresh() {}, trade() {},
  })
  menu.sync(state.username, state)
  button('#lockerNav [data-locker=crates]').click()
  action('buyCrate')
  const input = document.querySelector<HTMLInputElement>('#lkCopies')!
  const confirm = button('#lkConfirm')
  function enter(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input'))
  }
  for (const invalid of ['', '0', '1.5', '46']) {
    enter(invalid)
    check(confirm.disabled, 'invalid quantity accepted: ' + invalid)
  }
  button('#lkMax').click()
  check(input.value === '45', 'maximum must round down to affordable whole crates')
  enter('43')
  check(document.querySelector('#lkTotal')!.textContent.includes('860'), 'typed quantity must change the total')
  enter('45')
  check(document.querySelector('#lkTotal')!.textContent.includes('900'), 'wrong total')
  confirm.click()
  await wait(0)
  check(state.coins === 10 && state.crates.breakwater === 45, 'wrong purchase quantity')
  action('openTen')
  confirm.click()
  await wait(0)
  action('again')
  await wait(0)
  const count = () => document.querySelector('#lkCount')!.textContent
  check(batches.join() === '10,10' && count() === '10 drops', 'repeat must show only the new batch')
  button('#lkDone').click()
  action('auto')
  button('#lkAutoTen').click()
  check(document.querySelector('#lkTotal')!.textContent.includes('5 left sealed'), 'missing remainder')
  confirm.click()
  await wait(2500)
  check(batches.join() === '10,10,10,10' && count() === '20 drops', 'auto must show the whole run')
  check(state.crates.breakwater === 5 && state.coins === 10, 'auto must only use full batches')
  button('#lkDone').click()
  action('auto')
  check(button('#lkAutoTen').disabled, 'cannot start another ten')
  confirm.click()
  await wait(0)
  action('stop')
  await wait(1300)
  check(batches.join() === '10,10,10,10,1', 'stop must cancel the next opening')
  menu.close()
}

const result = document.getElementById('result')!
run().then(() => { result.textContent = 'PASS' }, error => { result.textContent = String(error) })
