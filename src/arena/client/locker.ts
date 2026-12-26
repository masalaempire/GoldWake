import { icon } from '../../client/icons.ts'
import { GUN_GROUPS, WEAPONS } from '../catalog.ts'
import { COLLECTIONS, CRATE_PRICE, RARITY, SKINS, TIERS, skinById,
  type Collection, type Locker, type Receipt, type Skin, type SkinAction } from '../skins.ts'
import { $, gold, hide, text } from './ui.ts'
import { getSkinThumbnail, lockerPreview } from './locker-preview.ts'

type Options = {
  act: (action: SkinAction) => Promise<Receipt>
  trade: () => void
  signIn: () => void
  refresh: () => void
}
type Tab = 'shop' | 'inventory' | 'crates'
const names = { breakwater: 'Breakwater', foundry: 'Foundry' }
const mark = (collection: Collection) => icon(collection === 'breakwater' ? 'water' : 'fireshot')
const weaponName = (skin: Skin) => WEAPONS[skin.weapon].name
const label = (skin: Skin) => weaponName(skin) + ' | ' + skin.name
const coins = (amount: number) => '<span class="lkCoins">' + icon('coin') + gold(amount) + '</span>'
const tier = (skin: Skin) => RARITY[skin.tier]
const price = (skin: Skin) => tier(skin).price
const rarityOrder = (a: Skin, b: Skin) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier)
const option = (key: string, name: string) => '<option value="' + key + '">' + name + '</option>'

function build(nav: HTMLElement) {
  const dialog = document.createElement('dialog')
  dialog.id = 'lockerDialog'
  dialog.setAttribute('aria-label', 'Weapon finishes')
  dialog.innerHTML = `
    <div class="lkHead">
      <img src="/mark.svg" width="36" height="36" alt="">
      <nav class="lockerTabs" aria-label="Weapon finishes">${nav.innerHTML}</nav>
      <div id="lkBalance"></div>
      <button class="close" id="lkClose" aria-label="Close weapon finishes">${icon('cross')}</button>
    </div>
    <div class="lkBody">
      <section class="lkCatalog" aria-label="Browse finishes">
        <div class="lkFilters" id="lkFilters">
          <select id="lkCollection" aria-label="Filter by collection">${option('', 'All collections') +
            COLLECTIONS.map(key => option(key, names[key])).join('')}</select>
          <select id="lkWeapon" aria-label="Filter by weapon">${option('', 'All weapons') +
            GUN_GROUPS.flatMap(group => group.items.map(key => option(key, WEAPONS[key].name))).join('') +
            option('knife', WEAPONS.knife.name)}</select>
          <select id="lkTier" aria-label="Filter by rarity">${option('', 'All rarities') +
            TIERS.map(key => option(key, RARITY[key].name)).join('')}</select>
        </div>
        <div class="lkCases" id="lkCases" hidden>
          ${COLLECTIONS.map(key => '<button data-case="' + key + '">' + mark(key) + names[key] + '</button>').join('')}
        </div>
        <div id="lkOdds" aria-label="Drop odds by rarity" hidden>${TIERS.map(key => {
          const r = RARITY[key]
          return '<span style="--rarity:' + r.color + '">' + r.name + ' <b>' + r.chance + '%</b></span>'
        }).join('')}</div>
        <div class="lkCaption"><h3 id="lkHeading"></h3><span id="lkCount"></span></div>
        <div id="lkList"></div>
      </section>
      <section class="lkDetail" aria-label="Preview">
        <div class="lkDetailTitle">
          <div id="lkTags"></div>
          <h2 id="lkTitle"></h2>
          <div id="lkSubtitle"></div>
        </div>
        <div id="lkStage"><div id="lkCanvas"></div></div>
        <div id="lkControls">
          <span>Drag to rotate</span>
          <button aria-label="Zoom out" title="Zoom out" id="lkOut">−</button>
          <button aria-label="Reset view" title="Reset view" id="lkReset">${icon('reload')}</button>
          <button aria-label="Zoom in" title="Zoom in" id="lkIn">+</button>
        </div>
        <div class="lkFooter">
          <p id="lkStatus" role="status"></p>
          <div id="lkActions"></div>
        </div>
      </section>
    </div>`
  document.body.append(dialog)
  return dialog
}

// Only render visible thumbnails, in small batches. The same image cache
// supplies the armory, trade window and all three collection views.
function thumbnails(root: HTMLElement) {
  const waiting = new Set<HTMLImageElement>()
  const loaded = new Map<string, string>()
  let frame = 0
  function paint() {
    frame = 0
    let drawn = 0
    for (const img of waiting) {
      waiting.delete(img)
      const skin = skinById(img.dataset.art)
      if (skin) {
        img.src = getSkinThumbnail(skin)
        loaded.set(skin.id, img.src)
      }
      observer.unobserve(img)
      if (++drawn === 2) break
    }
    if (waiting.size) frame = requestAnimationFrame(paint)
  }
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const img = target as HTMLImageElement
      if (isIntersecting && root.contains(img)) waiting.add(img)
      else waiting.delete(img)
    }
    if (waiting.size && !frame) frame = requestAnimationFrame(paint)
  }, { root, rootMargin: '70px' })
  function clear() {
    observer.disconnect()
    waiting.clear()
    cancelAnimationFrame(frame)
    frame = 0
  }
  return {
    clear,
    load() {
      for (const img of root.querySelectorAll('img')) {
        const url = loaded.get(img.dataset.art!)
        if (url) img.src = url
        else observer.observe(img)
      }
    },
  }
}

function confirmation() {
  const dialog = document.createElement('dialog')
  dialog.id = 'lockerConfirm'
  dialog.setAttribute('aria-labelledby', 'lkConfirmTitle')
  dialog.innerHTML = `
    <small id="lkConfirmType"></small><h2 id="lkConfirmTitle"></h2>
    <img alt="" id="lkConfirmImage">
    <div id="lkQuantity">
      <label for="lkCopies">Copies</label><button id="lkMinus" aria-label="Sell one less">−</button>
      <input type="number" id="lkCopies" inputmode="numeric" min="1" step="1" required>
      <button id="lkPlus" aria-label="Sell one more">+</button>
    </div>
    <div id="lkTotal"></div>
    <p id="lkWarning" role="status"></p>
    <div class="lkConfirmButtons">
      <button id="lkCancel" autofocus>Cancel</button>
      <button class="primary" id="lkConfirm"></button>
    </div>`
  document.body.append(dialog)
  const copies = $<HTMLInputElement>('lkCopies'), confirm = $<HTMLButtonElement>('lkConfirm')
  const plus = $<HTMLButtonElement>('lkPlus'), minus = $<HTMLButtonElement>('lkMinus')
  $('lkCancel').onclick = () => dialog.close()
  return {
    dialog,
    show(skin: Skin, sale: boolean, owned: number, equipped: boolean, proceed: (action: SkinAction) => void) {
      text('lkConfirmType', sale ? 'Sell back to the shop' : 'Buy a finish')
      text('lkConfirmTitle', label(skin))
      $<HTMLImageElement>('lkConfirmImage').src = getSkinThumbnail(skin)
      hide('lkQuantity', !sale)
      copies.max = String(sale ? owned : 1)
      copies.value = '1'
      function update() {
        const n = copies.valueAsNumber
        const valid = copies.validity.valid
        minus.disabled = !valid || n === 1
        plus.disabled = !valid || n === owned
        confirm.disabled = !valid
        text('lkConfirm', sale ? 'Confirm sale' : 'Confirm purchase')
        $('lkTotal').innerHTML = valid ? (sale ? 'You receive' : 'You pay') +
          coins(sale ? n * tier(skin).resale : price(skin)!) : ''
        text('lkWarning', !valid ? 'Choose 1 to ' + gold(owned) + ' copies.' :
          sale && equipped && n === owned ? 'This is your last equipped copy. Your weapon will return to its default finish.' : '')
      }
      plus.onclick = () => { copies.stepUp(); update() }
      minus.onclick = () => { copies.stepDown(); update() }
      copies.oninput = update
      confirm.onclick = () => {
        if (!copies.checkValidity()) return
        dialog.close()
        proceed(sale ? { kind: 'sell', skin: skin.id, quantity: copies.valueAsNumber } : { kind: 'buy', skin: skin.id })
      }
      update()
      dialog.showModal()
    },
  }
}

export function locker(options: Options) {
  const nav = $('lockerNav'), dialog = build(nav), confirm = confirmation()
  const list = $('lkList'), images = thumbnails(list), actions = $('lkActions')
  const collection = $<HTMLSelectElement>('lkCollection'), weapon = $<HTMLSelectElement>('lkWeapon')
  const rarity = $<HTMLSelectElement>('lkTier')
  const tabs = dialog.querySelector<HTMLElement>('.lockerTabs')!
  const detail = dialog.querySelector<HTMLElement>('.lkDetail')!
  let preview: ReturnType<typeof lockerPreview> | undefined
  let username: string | undefined, state: Locker | undefined
  let selected: Skin | undefined, prize: Skin | undefined, crate: Collection = 'breakwater', tab: Tab = 'shop'
  let pending = false, revealing = false, generation = 0
  let notice = ''
  const copies = (s: Skin) => state?.owned[s.id] ?? 0
  const equipped = (s: Skin) => state?.equipped[s.weapon] === s.id

  function balance() {
    $('lkBalance').classList.toggle('many', !!state && state.coins >= 1000000)
    $('lkBalance').innerHTML = state ? coins(state.coins) : username ? 'Syncing…' : 'Guest'
    $('lkBalance').setAttribute('aria-label', state ? gold(state.coins) + ' account coins' : username ? 'Syncing' : 'Guest')
  }

  function action(key: string, html: string, primary = false, disabled = false) {
    const button = document.createElement('button')
    button.dataset.act = key
    if (primary) button.className = 'primary'
    button.innerHTML = html
    button.disabled = disabled
    actions.append(button)
  }

  function showDetail() {
    const skin = revealing ? undefined : prize ?? selected
    const shownCase = tab === 'crates' && !prize
    const set = skin?.collection ?? (collection.value as Collection || crate)
    const qty = skin ? copies(skin) : 0
    detail.dataset.collection = set
    detail.style.setProperty('--rarity', skin ? tier(skin).color : 'var(--gold)')
    detail.classList.toggle('opening', revealing)
    detail.classList.toggle('reward', !!prize && !revealing)
    tabs.inert = $('lkFilters').parentElement!.inert = pending || revealing
    hide('lkControls', revealing)
    if (!revealing) preview!.show(skin ?? set)
    $('lkTags').innerHTML = !skin && tab !== 'crates' ? icon('chest') + 'Weapon finishes' :
      mark(set) + names[set] + (skin ? '<span>' + tier(skin).name + '</span>' : '')
    text('lkTitle', revealing ? 'Opening crate…' : skin ? skin.name : tab === 'inventory' ? 'Inventory' :
      shownCase ? names[crate] + ' crate' : 'Weapon shop')
    text('lkSubtitle', revealing ? '' : skin ? weaponName(skin) + (qty ? ' · ' + gold(qty) + ' owned' : '') +
      (equipped(skin) ? ' · Equipped' : '') : shownCase ? CRATE_PRICE + ' coins · One finish per crate' : '')
    let hint = ''
    actions.replaceChildren()
    if (pending) action('pending', 'Saving…', true, true)
    else if (revealing) action('skip', 'Skip', true)
    else if (!username) {
      action('signIn', 'Sign in', true)
      hint = 'Sign in to collect and equip weapon skins.'
    } else if (!state) {
      hint = 'Waiting for your inventory.'
      action('refresh', 'Refresh', true)
    } else if (shownCase || (skin && tab === 'shop')) {
      const amount = shownCase ? CRATE_PRICE : price(skin!)!
      const canBuy = state.coins >= amount
      if (shownCase && skin) action('case', 'View crate')
      if (!shownCase && qty) action('owned', 'Inventory')
      action(shownCase ? 'open' : 'buy', (shownCase ? 'Open crate' : 'Buy') + coins(amount), true, !canBuy)
      if (!canBuy) hint = 'You need ' + gold(amount - state.coins) + ' more coins.'
      else if (shownCase) hint = 'Drops are random and can repeat.'
    } else if (skin && qty) {
      const active = equipped(skin)
      if (prize) action('owned', 'View inventory')
      else action('sell', 'Sell ' + coins(tier(skin).resale))
      action('equip', active ? 'Use default' : 'Equip', true)
      if (prize) hint = qty > 1 ? 'Duplicate added to your inventory.' : 'Added to your inventory.'
      else if (!active && state.equipped[skin.weapon]) hint = 'Replaces ' + (skinById(state.equipped[skin.weapon])?.name ?? 'current finish') + '.'
    } else {
      hint = weapon.value || rarity.value || collection.value ? 'Try a different filter.' : 'Get your first finish in the shop or open a crate.'
      action('crates', 'Crates')
      action('shop', 'Browse shop', true)
    }
    text('lkStatus', notice || hint)
  }

  function render(reset = false) {
    if (!dialog.open) return
    const cases = tab === 'crates', inventory = tab === 'inventory'
    for (const button of tabs.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.locker === tab))
    for (const button of $('lkCases').querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.case === crate))
    const all = SKINS.filter(s => cases ? s.collection === crate : inventory ? copies(s) > 0 : price(s) !== null)
    if (inventory && !all.length) collection.value = weapon.value = rarity.value = ''
    hide('lkFilters', cases || !all.length)
    hide('lkCases', !cases)
    hide('lkOdds', !cases)
    dialog.dataset.tab = tab
    const choices = all.filter(s => cases || ((!collection.value || collection.value === s.collection) &&
      (!weapon.value || weapon.value === s.weapon) && (!rarity.value || rarity.value === s.tier))).sort(rarityOrder)
    if (!choices.some(s => s === selected)) selected = cases ? undefined : choices[0]
    if (prize && !copies(prize) && !revealing) prize = undefined
    text('lkHeading', cases ? 'Possible drops' : inventory ? 'Your finishes' : 'Weapon shop')
    text('lkCount', cases ? all.length + ' finishes' : choices.length + ' / ' + (inventory ? SKINS.length : all.length))
    images.clear()
    const focused = (document.activeElement as HTMLElement)?.dataset.skin
    const scroll = reset ? 0 : list.scrollTop
    list.innerHTML = choices.map(s => {
      const r = tier(s), qty = copies(s)
      const odds = cases ? r.chance / all.filter(x => x.tier === s.tier).length : 0
      const value = cases ? odds + '%' : inventory ? '×' + gold(qty) : coins(r.price!)
      const tag = equipped(s) ? '<span class="lkBadge" aria-label="Equipped" title="Equipped">' + icon('check') + '</span>' :
        qty && !inventory ? '<span class="lkBadge">×' + gold(qty) + '</span>' : ''
      const info = cases ? odds + '% chance' : inventory ? gold(qty) + ' owned' : r.price + ' coins'
      return `<button class="lkCard" data-skin="${s.id}" aria-pressed="${s === (prize ?? selected)}" style="--rarity:${r.color}"
          aria-label="${label(s)}, ${r.name}, ${info}${equipped(s) ? ', equipped' : ''}">
          <span class="lkStats"><small>${r.name}</small><b>${value}</b></span>
          <img alt="" data-art="${s.id}" draggable="false">
          <span class="lkCardInfo"><span>${weaponName(s)}${tag}</span><strong>${s.name}</strong></span>
        </button>`
    }).join('')
    if (!choices.length) {
      const empty = !all.length && inventory
      list.innerHTML = '<div class="lkEmpty">' + icon(empty ? 'chest' : 'optics') +
        '<h3>' + (empty ? (username ? 'No finishes yet' : 'Sign in to see your inventory') : 'No matching finishes') + '</h3>' +
        (empty ? '' : '<button data-clear>Reset filters</button>') + '</div>'
    }
    list.scrollTop = scroll
    const current = list.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? list.querySelector('button')
    for (const card of list.querySelectorAll('button')) card.tabIndex = card === current ? 0 : -1
    images.load()
    if (focused) list.querySelector<HTMLButtonElement>('[data-skin="' + focused + '"]')?.focus({ preventScroll: true })
    balance()
    showDetail()
  }

  function switchTo(next: Tab, skin?: Skin) {
    tab = next
    prize = undefined
    selected = skin
    collection.value = weapon.value = rarity.value = notice = ''
    // The shop sells regular finishes. Crate exclusives can be inspected in Crates.
    for (const entry of rarity.options) entry.hidden = tab === 'shop' && ['legendary', 'knife'].includes(entry.value)
    weapon.querySelector<HTMLOptionElement>('option[value=knife]')!.hidden = tab === 'shop'
    render(true)
    if (skin) list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
  }
  function finishReveal() {
    revealing = false
    render(true)
    actions.querySelector('button.primary')?.scrollIntoView({ block: 'nearest' })
    actions.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true })
  }

  async function apply(op: SkinAction) {
    if (pending || revealing || !state) return
    const current = generation
    pending = true
    notice = ''
    showDetail()
    try {
      const receipt = await options.act(op)
      if (current !== generation || !dialog.open) return
      if (op.kind === 'open') {
        selected = undefined
        prize = skinById(Object.keys(receipt.receive.items)[0])
        if (prize && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          revealing = true
          preview!.reveal(prize, finishReveal)
        }
      } else if (op.kind === 'buy') {
        switchTo('inventory', skinById(op.skin))
        notice = 'Purchase complete.'
      } else if (op.kind === 'sell') {
        if (!state.owned[op.skin]) collection.value = weapon.value = rarity.value = ''
        notice = 'Sold for ' + gold(receipt.receive.coins) + ' coins.'
      }
      else notice = op.skin ? 'Equipped for your next match.' : 'Default finish restored.'
    } catch (error) {
      if (current === generation) notice = error instanceof Error ? error.message : 'Please try again.'
    } finally {
      pending = false
      if (dialog.open) {
        if (revealing) { balance(); showDetail() }
        else render()
        if (revealing) actions.querySelector<HTMLButtonElement>('[data-act=skip]')?.focus()
      }
    }
  }

  function close() {
    generation++
    confirm.dialog.close()
    dialog.close()
    revealing = false
    preview?.clear()
    images.clear()
  }
  function navigate(e: MouseEvent) {
    const next = (e.target as Element).closest('button')?.dataset.locker as Tab | 'trade' | undefined
    if (!next || revealing) return
    if (next === 'trade') {
      close()
      if (username) options.trade()
      else options.signIn()
      return
    }
    if (!dialog.open) {
      dialog.showModal()
      preview ??= lockerPreview($('lkCanvas'))
      if (username) options.refresh()
    }
    switchTo(next)
  }
  nav.onclick = tabs.onclick = navigate
  nav.hidden = false
  $('lkClose').onclick = close
  dialog.oncancel = e => {
    e.preventDefault()
    if (revealing) finishReveal()
    else close()
  }
  dialog.onclick = e => { if (e.target === dialog) close() }
  $('lkCases').onclick = e => {
    const key = (e.target as Element).closest('button')?.dataset.case as Collection | undefined
    if (!key) return
    crate = key
    switchTo('crates')
  }
  $('lkFilters').onchange = () => { notice = ''; render(true) }
  list.onclick = e => {
    const button = (e.target as Element).closest('button')
    if (button?.hasAttribute('data-clear')) return switchTo(tab)
    const skin = skinById(button?.dataset.skin)
    if (!skin) return
    selected = skin
    prize = undefined
    notice = ''
    for (const card of list.querySelectorAll('button')) card.tabIndex = card === button ? 0 : -1
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    button!.setAttribute('aria-pressed', 'true')
    showDetail()
  }
  list.onkeydown = e => {
    const cards = Array.from(list.querySelectorAll<HTMLButtonElement>('.lkCard'))
    const index = cards.indexOf(e.target as HTMLButtonElement)
    if (index < 0) return
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length
    const next: Record<string, number> = {
      ArrowRight: index + 1, ArrowLeft: index - 1, ArrowUp: index - columns,
      ArrowDown: index + columns, Home: 0, End: cards.length - 1,
    }
    if (!Object.hasOwn(next, e.key)) return
    e.preventDefault()
    const card = cards[next[e.key]]
    if (card) { card.focus(); card.click() }
  }
  $('lkReset').onclick = () => preview?.reset()
  $('lkIn').onclick = () => preview?.scaleBy(1.2)
  $('lkOut').onclick = () => preview?.scaleBy(1 / 1.2)
  actions.onclick = e => {
    const what = (e.target as Element).closest('button')?.dataset.act
    const skin = prize ?? selected
    if (what === 'skip') return finishReveal()
    if (what === 'signIn') { close(); options.signIn() }
    if (what === 'refresh') options.refresh()
    if (what === 'shop' || what === 'crates') switchTo(what)
    if (what === 'case') switchTo('crates')
    if (what === 'open') void apply({ kind: 'open', collection: crate })
    if (!skin) return
    if (what === 'owned') switchTo('inventory', skin)
    if (what === 'equip') void apply({ kind: 'equip', weapon: skin.weapon, skin: equipped(skin) ? null : skin.id })
    if (what === 'buy' || what === 'sell')
      confirm.show(skin, what === 'sell', copies(skin), equipped(skin), op => void apply(op))
  }
  return {
    close,
    sync(name: string | undefined, data: Locker | undefined) {
      const changed = username !== name
      if (changed && dialog.open) close()
      username = name
      state = data?.username === name ? data : undefined
      if (dialog.open && !pending && !revealing) {
        if (confirm.dialog.open) {
          confirm.dialog.close()
          notice = 'Inventory updated. Please review the transaction again.'
        }
        render()
      }
    },
  }
}
