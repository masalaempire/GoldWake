// Exercise the real locker with deterministic receipts. No account or Worker needed.
import { locker } from '../src/arena/client/locker.ts'
import { COLLECTIONS, CRATE_PRICE, SKINS, skinById, type Locker, type Receipt } from '../src/arena/skins.ts'

function check(ok: unknown, message: string) {
  if (!ok) throw Error(message)
}
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!
const action = (key: string) => button('[data-act="' + key + '"]').click()
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function run() {
  const crates = Object.fromEntries(COLLECTIONS.map(key => [key, 0])) as Locker['crates']
  const state: Locker = { username: 'Test', coins: 910, owned: { 'relic-knife':2 }, crates, equipped: { knife:'relic-knife' } }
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
  const cards = () => document.querySelectorAll<HTMLButtonElement>('#lkList [data-skin]')
  const title = () => document.querySelector('#lkTitle')!.textContent
  check(document.querySelectorAll('#lkList [data-case]').length === COLLECTIONS.length, 'missing crates')
  for (const tier of ['legendary', 'knife']) {
    button('[data-gallery=' + tier + ']').click()
    check(cards().length === COLLECTIONS.length && [...cards()].every(b => skinById(b.dataset.skin)?.tier === tier), 'wrong ' + tier + ' gallery')
  }
  button('[data-skin=relic-knife]').click()
  check(document.querySelector('#lkSubtitle')!.textContent.includes('1,200'), 'missing knife resale')
  action('case')
  check(title() === 'Relic crate' && cards().length === 17, 'wrong exclusive source')
  button('#lkNext').click()
  check(title() === 'Breakwater crate', 'next must wrap to first crate')
  button('#lkBack').click()
  check(title() === 'Relic crate', 'previous must wrap to last crate')
  button('#lkBrowse [data-gallery=all]').click()
  button('[data-case=neon]').click()
  check([...cards()].every(b => skinById(b.dataset.skin)?.collection === 'neon'), 'other collections leaked into crate')
  const choose = document.querySelector<HTMLSelectElement>('#lkPick')!
  choose.value = 'breakwater'
  choose.dispatchEvent(new Event('change'))
  check(title() === 'Breakwater crate', 'wrong selected crate')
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
  button('#lkDone').click()
  state.crates.relic = 3
  state.crates.viper = 7
  menu.sync(state.username, state)
  check(document.querySelectorAll('#lkStacks button:not([hidden])').length === 3, 'empty stacks should be hidden')
  button('[data-stack=relic]').click()
  check(title() === 'Relic crate', 'stack preview belongs to wrong collection')
  const search = document.querySelector<HTMLInputElement>('#lkSearch')!
  search.value = "death's HEAD"
  search.dispatchEvent(new Event('input'))
  check(cards().length === 1 && cards()[0].dataset.skin === 'relic-knife', 'finish search failed')
  action('sell')
  check(document.querySelector('#lkTotal')!.textContent.includes('1,200'), 'wrong knife resale')
  enter('2')
  check(document.querySelector('#lkTotal')!.textContent.includes('2,400'), 'wrong duplicate resale')
  check(document.querySelector('#lkWarning')!.textContent.includes('last equipped copy'), 'missing last copy warning')
  button('#lkCancel').click()
  button('#lockerDialog [data-locker=shop]').click()
  check(cards().length === SKINS.filter(s => !['legendary', 'knife'].includes(s.tier)).length, 'shop must exclude crate exclusives')
  search.value = 'Aurora'
  search.dispatchEvent(new Event('input'))
  check(cards().length === 15 && [...cards()].every(b => b.dataset.skin?.startsWith('aurora-')), 'collection search failed')
  button('#lockerDialog [data-locker=inventory]').click()
  const listText = () => document.querySelector('#lkList')!.textContent
  menu.sync(state.username, undefined)
  check(listText().includes('Loading'), 'loading must be distinct from an empty inventory')
  menu.sync(state.username, undefined, 'unavailable')
  check(listText().includes('unavailable') && !button('[data-act=refresh]').disabled, 'a failed request must offer a retry')
  action('refresh')
  check(listText().includes('Loading'), 'refresh did not show loading')
  menu.sync(state.username, { ...state, owned: {}, equipped: {} })
  check(listText().includes('No finishes yet'), 'empty inventory after recovery')
  menu.sync(state.username, state)
  check(cards().length > 0, 'inventory did not recover')
  menu.close()
}

const result = document.getElementById('result')!
run().then(() => { result.textContent = 'PASS' }, error => { result.textContent = String(error) })
