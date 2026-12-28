import { icon } from '../../client/icons.ts'
import { MAX_TOTAL } from '../../shared/account.ts'
import { GUN_GROUPS, WEAPONS } from '../catalog.ts'
import { COLLECTIONS, CRATE_PRICE, RARITY, SKINS, TIERS, skinById,
  type Collection, type CrateBatch, type Locker, type Receipt, type Skin, type SkinAction } from '../skins.ts'
import { $, gold, hide, text } from './ui.ts'
import { collectionName, themes } from './crate-themes.ts'
import { getCrateThumbnail, getSkinThumbnail, lockerPreview, thumbnails } from './locker-preview.ts'

type Options = {
  act: (action: SkinAction) => Promise<Receipt>
  trade: () => void
  signIn: () => void
  refresh: () => void
}
type Tab = 'shop' | 'inventory' | 'crates'
type CrateView = 'all' | 'drops' | 'knife' | 'legendary'
const weaponName = (skin: Skin) => WEAPONS[skin.weapon].name
const label = (skin: Skin) => weaponName(skin) + ' | ' + skin.name
const coins = (amount: number) => {
  const value = gold(amount)
  return '<span class="lkCoins" role="img" aria-label="' + value + ' coins">' + icon('coin') + value + '</span>'
}
const tier = (skin: Skin) => RARITY[skin.tier]
const price = (skin: Skin) => tier(skin).price
const rarityOrder = (a: Skin, b: Skin) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier)
const option = (key: string, name: string) => '<option value="' + key + '">' + name + '</option>'
const crateLabel = (key: Collection, n: number) => collectionName(key) + (n === 1 ? ' crate' : ' crates')

// A stationary compass on the chart, behind the transparent model canvas.
// The four engraved quarters share a single set of bearings.
const chart = `
  <svg class="lkRose" aria-hidden="true" viewBox="-220 -220 440 440" fill="none" stroke="currentColor">
    <defs>
      <g id="lkQuarter">
        <path d="M0 -161V-410 M0 -161L410 -161 M0 -161L410 249 M0 -161L410 9 M0 -161L170 249" opacity=".5"/>
        <path d="M0 -32V-161 M0 -129L-25 -25 0 -11 25 -25Z M0 -129V-11L-25 -25Z"/>
        <path fill="currentColor" d="M0 -125V-11L24 -25Z"/>
        <path transform="rotate(45)" d="M0 -95L-14 -34 0 -20 14 -34Z M0 -95V-20"/>
        <path transform="rotate(45)" fill="currentColor" d="M0 -95V-20L14 -34Z"/>
        <path d="M0 -141V-164" transform="rotate(45)" stroke-width="2"/>
        <path d="M0 -146V-164" transform="rotate(22.5)"/>
        <path d="M0 -146V-164" transform="rotate(67.5)"/>
      </g>
    </defs>
    <circle r="164"/><circle r="160"/><circle r="142"/>
    <circle r="154" stroke-width="9" stroke-dasharray="1 5.7195"/>
    <use href="#lkQuarter"/><use href="#lkQuarter" transform="rotate(90)"/>
    <use href="#lkQuarter" transform="rotate(180)"/><use href="#lkQuarter" transform="rotate(270)"/>
    <circle r="13"/><circle r="7" fill="currentColor"/>
    <path d="M0 -201L-7 -170 0 -174 7 -170Z" fill="#ff9772" stroke="none"/>
    <path d="M-188 0L-170 -5V5Z M188 0L170 -5V5Z M0 188L-5 170H5Z" fill="currentColor"/>
  </svg>`

function build(nav: HTMLElement) {
  const dialog = document.createElement('dialog')
  dialog.id = 'lockerDialog'
  dialog.setAttribute('aria-label', 'Weapon finishes')
  dialog.innerHTML = `
    <div class="lkHead">
      <span class="lkBrand"><img src="/pennant.svg" width="36" height="36" alt="">Goldwake</span>
      <nav class="lockerTabs" aria-label="Weapon finishes">${nav.innerHTML}</nav>
      <div id="lkBalance"></div>
      <button class="close" id="lkClose" aria-label="Close weapon finishes">${icon('cross')}</button>
    </div>
    <div class="lkBody">
      <section class="lkCatalog" aria-label="Browse finishes">
        <div class="lkCaption">
          <h3 id="lkHeading"></h3><span id="lkCount"></span>
          <button id="lkDone" hidden>Back to inventory</button>
          <input id="lkSearch" type="search" placeholder="Find a finish" aria-label="Search by finish, weapon or collection" autocomplete="off" hidden>
        </div>
        <div id="lkSealed" role="group" aria-label="Unopened crates" hidden>
          <button id="lkEarlier" class="lkPrev" aria-label="Previous stacks">${icon('chevron')}</button>
          <div id="lkStacks" class="lkCases">
            ${COLLECTIONS.map(key => `<button data-stack="${key}" style="--accent:${themes[key].accent}" hidden>
              <img alt="" data-crate="${key}" draggable="false"><span>${collectionName(key)}<small></small></span>
            </button>`).join('')}
          </div>
          <button id="lkLater" aria-label="Next stacks">${icon('chevron')}</button>
        </div>
        <div class="lkFilters" id="lkFilters">
          <select id="lkCollection" aria-label="Filter by collection">${option('', 'All collections') +
            COLLECTIONS.map(key => option(key, collectionName(key))).join('')}</select>
          <select id="lkWeapon" aria-label="Filter by weapon">${option('', 'All weapons') +
            GUN_GROUPS.flatMap(group => group.items.map(key => option(key, WEAPONS[key].name))).join('') +
            option('knife', WEAPONS.knife.name)}</select>
          <select id="lkTier" aria-label="Filter by rarity">${option('', 'All rarities') +
            TIERS.map(key => option(key, RARITY[key].name)).join('')}</select>
        </div>
        <div class="lkCases" id="lkCases" role="group" aria-label="Crate gallery" hidden>
          <button data-gallery="all">${icon('chest')}All crates</button>
          <button data-gallery="knife">${icon('knife')}Knives</button>
          <button data-gallery="legendary">${icon('rifle')}Legendaries</button>
        </div>
        <div class="lkCases" id="lkBrowse" hidden>
          <button data-gallery="all" class="lkPrev">${icon('chevron')}All crates</button>
          <button id="lkBack" class="lkPrev" aria-label="Previous crate">${icon('chevron')}</button>
          <select id="lkPick" aria-label="Choose a crate">${COLLECTIONS.map(key => option(key, collectionName(key))).join('')}</select>
          <button id="lkNext" aria-label="Next crate">${icon('chevron')}</button>
        </div>
        <div id="lkOdds" aria-label="Drop odds by rarity" hidden>${TIERS.map(key => {
          const r = RARITY[key]
          return '<span style="--rarity:' + r.color + '">' + r.name + ' <b>' + r.chance + '%</b></span>'
        }).join('')}</div>
        <div id="lkList"></div>
      </section>
      <section class="lkDetail" aria-label="Preview">
        <div class="lkChart">
          ${chart}
          <div class="lkDetailTitle">
            <div id="lkTags"></div>
            <h2 id="lkTitle"></h2>
            <div id="lkSubtitle"></div>
          </div>
          <div id="lkStage"><div id="lkCanvas"></div></div>
          <div id="lkControls" role="group" aria-label="3D preview controls">
            <span>Drag to rotate</span>
            <button aria-label="Zoom out" title="Zoom out" id="lkOut">−</button>
            <button aria-label="Reset view" title="Reset view" id="lkReset">${icon('reload')}</button>
            <button aria-label="Zoom in" title="Zoom in" id="lkIn">+</button>
          </div>
        </div>
        <div class="lkFooter">
          <p id="lkStatus" role="status"></p>
          <progress id="lkProgress" aria-label="Crates opened" hidden></progress>
          <div id="lkActions"></div>
        </div>
      </section>
    </div>`
  document.body.append(dialog)
  for (const button of dialog.querySelectorAll('.lockerTabs button:not([data-locker=trade])'))
    button.removeAttribute('aria-haspopup')
  return dialog
}

function confirmation() {
  const dialog = document.createElement('dialog')
  dialog.id = 'lockerConfirm'
  dialog.setAttribute('aria-labelledby', 'lkConfirmTitle')
  dialog.innerHTML = `
    <div class="panelHead"><div><small id="lkConfirmType"></small><h2 id="lkConfirmTitle"></h2></div></div>
    <div class="lkSlip"><img alt="" id="lkConfirmImage"></div>
    <div id="lkQuantity">
      <label for="lkCopies" id="lkUnit">Copies</label><button id="lkMinus" aria-label="Decrease quantity">−</button>
      <input type="number" id="lkCopies" inputmode="numeric" min="1" step="1" required aria-describedby="lkWarning">
      <button id="lkPlus" aria-label="Increase quantity">+</button>
      <button id="lkMax" aria-label="Maximum affordable quantity">Max</button>
    </div>
    <div id="lkBatch" class="segment" role="group" aria-label="Auto open batch size" hidden>
      <button id="lkAutoOne">1 at a time</button>
      <button id="lkAutoTen">10 at a time</button>
    </div>
    <div id="lkTotal" aria-live="polite"></div>
    <p id="lkWarning" role="status"></p>
    <div class="lkConfirmButtons">
      <button id="lkCancel" autofocus>Cancel</button>
      <button class="primary" id="lkConfirm"></button>
    </div>`
  document.body.append(dialog)
  const copies = $<HTMLInputElement>('lkCopies'), confirm = $<HTMLButtonElement>('lkConfirm')
  const plus = $<HTMLButtonElement>('lkPlus'), minus = $<HTMLButtonElement>('lkMinus')
  const max = $<HTMLButtonElement>('lkMax'), ten = $<HTMLButtonElement>('lkAutoTen')
  copies.onfocus = () => copies.select()
  $('lkCancel').onclick = () => dialog.close()
  function show(item: Skin | Collection, operation: string, submit: string) {
    text('lkConfirmType', operation)
    text('lkConfirm', submit)
    $<HTMLImageElement>('lkConfirmImage').src = typeof item === 'string' ? getCrateThumbnail(item) : getSkinThumbnail(item)
    dialog.showModal()
  }
  return {
    dialog,
    open(item: Collection, mode: 'openTen' | 'auto', available: number, proceed: (batch: CrateBatch, limit: number) => void) {
      const automatic = mode === 'auto'
      hide('lkQuantity', true)
      hide('lkBatch', !automatic)
      ten.disabled = available < 10
      function choose(batch: CrateBatch) {
        const limit = automatic ? available - available % batch : batch
        const left = available - limit
        $('lkAutoOne').setAttribute('aria-pressed', String(batch === 1))
        ten.setAttribute('aria-pressed', String(batch === 10))
        text('lkConfirmTitle', gold(limit) + ' ' + crateLabel(item, limit))
        let summary = 'One random finish per crate'
        if (automatic && batch === 10) {
          summary = gold(limit / 10) + (limit === 10 ? ' batch' : ' batches') + ' of 10'
          if (left) summary += ' · ' + gold(left) + ' left sealed'
        }
        text('lkTotal', summary)
        text('lkWarning', automatic ? 'Stop after any ' + (batch === 10 ? 'batch' : 'crate') + '. No new crates will be bought.' :
          'All ten open together. Opened crates cannot be refunded.')
        confirm.disabled = available < batch
        confirm.onclick = () => {
          dialog.close()
          proceed(batch, limit)
        }
      }
      $('lkAutoOne').onclick = () => choose(1)
      ten.onclick = () => choose(10)
      choose(automatic ? 1 : 10)
      show(item, automatic ? 'Auto open' : 'Open crates', automatic ? 'Start auto open' : 'Open 10')
    },
    order(item: Skin | Collection, kind: 'buy' | 'sell', amount: number, proceed: (n: number) => void,
      { equipped = false, balance = 0 } = {}) {
      const crate = typeof item === 'string', sale = kind === 'sell', buyingCrates = crate && !sale
      const cost = crate ? CRATE_PRICE : sale ? tier(item).resale : price(item)!
      const limit = buyingCrates ? Math.floor(Math.min(balance, MAX_TOTAL) / CRATE_PRICE) : amount
      text('lkConfirmTitle', crate ? crateLabel(item, 1) : label(item))
      hide('lkQuantity', !sale && !crate)
      hide('lkMax', !buyingCrates)
      hide('lkBatch', true)
      text('lkUnit', crate ? 'Crates' : 'Copies')
      copies.max = String(limit)
      copies.value = buyingCrates ? String(amount) : '1'
      function update() {
        const n = copies.valueAsNumber, valid = copies.validity.valid
        minus.disabled = !valid || n === 1
        plus.disabled = !valid || n === limit
        max.disabled = n === limit
        confirm.disabled = !valid
        $('lkTotal').innerHTML = (sale ? 'You receive' : 'You pay') + (valid ? coins(n * cost) : ' —')
        const left = balance - n * cost
        text('lkWarning', !valid ? 'Enter a whole number from 1 to ' + gold(limit) + '.' :
          sale && equipped && n === amount ? 'This is your last equipped copy. Your weapon will return to its default finish.' :
          buyingCrates ? cost + ' coins each · ' + gold(left) + (left === 1 ? ' coin' : ' coins') + ' left after purchase' : '')
      }
      plus.onclick = () => { copies.stepUp(); update() }
      minus.onclick = () => { copies.stepDown(); update() }
      max.onclick = () => { copies.value = String(limit); update() }
      copies.oninput = update
      confirm.onclick = () => {
        if (!copies.checkValidity()) return
        dialog.close()
        proceed(copies.valueAsNumber)
      }
      update()
      show(item, sale ? 'Sell back to the shop' : crate ? 'Buy sealed crates' : 'Buy a finish',
        sale ? 'Confirm sale' : 'Confirm purchase')
    },
  }
}

export function locker(options: Options) {
  const nav = $('lockerNav'), dialog = build(nav), confirm = confirmation()
  const list = $('lkList'), images = thumbnails(list), actions = $('lkActions')
  const stacks = $('lkStacks'), sealedRow = $('lkSealed'), progress = $<HTMLProgressElement>('lkProgress')
  const stackImages = thumbnails(stacks)
  const search = $<HTMLInputElement>('lkSearch'), pick = $<HTMLSelectElement>('lkPick')
  const collection = $<HTMLSelectElement>('lkCollection'), weapon = $<HTMLSelectElement>('lkWeapon')
  const rarity = $<HTMLSelectElement>('lkTier')
  const tabs = dialog.querySelector<HTMLElement>('.lockerTabs')!
  const detail = dialog.querySelector<HTMLElement>('.lkDetail')!
  let preview: ReturnType<typeof lockerPreview> | undefined
  let username: string | undefined, state: Locker | undefined
  let unavailable = false
  let selected: Skin | Collection | undefined, crate: Collection = 'breakwater', tab: Tab = 'shop'
  let gallery: CrateView = 'all'
  let results: { batch: CrateBatch; count: number; items: Record<string, number> } | undefined
  let auto: { batch: CrateBatch; limit: number; timer?: number } | undefined
  let pending = false, revealing = false, generation = 0
  let notice = ''
  const copies = (s: Skin) => state?.owned[s.id] ?? 0
  const sealed = (key: Collection) => state?.crates[key] ?? 0
  const repeatSize = () => results?.batch === 10 && sealed(crate) >= 10 ? 10 : 1
  const equipped = (s: Skin) => state?.equipped[s.weapon] === s.id

  function balance() {
    $('lkBalance').classList.toggle('many', !!state && state.coins >= 1000000)
    const status = !username ? 'Guest' : unavailable ? '—' : 'Syncing…'
    $('lkBalance').innerHTML = state ? coins(state.coins) : status
    $('lkBalance').setAttribute('aria-label', state ? gold(state.coins) + ' account coins' :
      unavailable ? 'Account balance unavailable' : status)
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
    const item = selected, stack = typeof item === 'string', cases = tab === 'crates'
    const skin = revealing || stack ? undefined : item
    const set = skin?.collection ?? (cases || stack || revealing ? crate : collection.value as Collection || crate)
    const qty = skin ? copies(skin) : 0, available = sealed(crate)
    detail.dataset.collection = set
    detail.style.setProperty('--accent', themes[set].accent)
    detail.style.setProperty('--rarity', skin ? tier(skin).color : 'var(--gold)')
    detail.classList.toggle('opening', revealing)
    detail.classList.toggle('reward', !!results && !revealing)
    tabs.inert = (pending || revealing) && !auto
    $('lkFilters').parentElement!.inert = pending || revealing || !!auto
    hide('lkControls', revealing)
    if (!revealing) preview!.show(skin ?? set)
    $('lkTags').innerHTML = !skin && !cases && !stack && !revealing ? icon('chest') + 'Crate preview' :
      themes[set].mark + (skin ? collectionName(set) + '<span>' + tier(skin).name + '</span>' :
        'Collection ' + String(COLLECTIONS.indexOf(set) + 1).padStart(2, '0') + ' / ' + COLLECTIONS.length)
    text('lkTitle', revealing ? (results?.batch === 10 ? 'Opening 10 crates…' : 'Opening crate…') :
      skin ? skin.name : crateLabel(set, 1))
    text('lkSubtitle', revealing ? '' : skin ? weaponName(skin) +
      (cases || results ? ' · Sells for ' + gold(tier(skin).resale) + ' coins' :
        (qty ? ' · ' + gold(qty) + ' owned' : '') + (equipped(skin) ? ' · Equipped' : '')) :
      stack ? gold(available) + ' sealed · ' + CRATE_PRICE + ' coins back each' :
      cases ? CRATE_PRICE + ' coins each · One finish per crate' : '')
    showActions(skin, qty, available)
  }

  function showActions(skin: Skin | undefined, qty: number, available: number) {
    progress.hidden = !auto
    if (auto) {
      const opened = results?.count ?? 0
      progress.max = auto.limit
      progress.value = opened
      text('lkStatus', 'Auto open ×' + auto.batch + ' · ' + gold(opened) + ' / ' + gold(auto.limit) + ' opened · ' + gold(available) + ' left')
      // Keep the stop control focused and clickable throughout every request and reveal.
      if (!actions.querySelector('[data-act=stop]')) {
        actions.replaceChildren()
        action('stop', 'Stop auto open', true)
        actions.querySelector('button')!.focus({ preventScroll: true })
      }
      return
    }
    let hint = ''
    actions.replaceChildren()
    if (pending) action('pending', 'Saving…', true, true)
    else if (revealing) action('skip', 'Skip', true)
    else if (tab === 'crates' && skin) {
      action('case', 'View crate', true)
      hint = 'Possible drop from the ' + crateLabel(crate, 1) + '.'
      if (available) action('stack', 'Owned ×' + gold(available))
    } else if (!username) {
      action('signIn', 'Sign in', true)
      hint = 'Sign in to collect and equip weapon skins.'
    } else if (!state) {
      if (tab !== 'inventory') hint = unavailable ? 'Inventory unavailable. Refresh to try again.' : 'Waiting for your inventory.'
      action('refresh', 'Refresh', true)
    } else if (tab === 'crates') {
      action('buyCrate', 'Buy crates', true, state.coins < CRATE_PRICE)
      action('buyTen', 'Buy 10' + coins(10 * CRATE_PRICE), false, state.coins < 10 * CRATE_PRICE)
      hint = state.coins < CRATE_PRICE ? 'You need ' + gold(CRATE_PRICE - state.coins) + ' more coins.' :
        'Choose a quantity. Open or resell in Inventory.'
      if (available) action('stack', 'Owned ×' + gold(available))
    } else if (typeof selected === 'string') {
      if (available) {
        action('open', 'Open 1', true)
        action('openTen', 'Open 10', false, available < 10)
        action('auto', 'Auto open')
        action('sellCrate', 'Sell' + coins(CRATE_PRICE))
        hint = available < 10 ? 'Each crate gives one random finish.' : 'Auto open one or ten crates at a time.'
      } else {
        hint = 'No sealed ' + crateLabel(crate, 0) + ' left.'
        action('case', 'Browse crates', true)
      }
    } else if (skin && tab === 'shop') {
      const amount = price(skin)!
      if (qty) action('owned', 'Inventory')
      action('buy', 'Buy' + coins(amount), true, state.coins < amount)
      if (state.coins < amount) hint = 'You need ' + gold(amount - state.coins) + ' more coins.'
    } else if (results) {
      hint = !qty ? 'You no longer own this finish' : results.count > 1 ? gold(results.count) + ' finishes added' :
        qty > 1 ? 'Duplicate added to inventory' : 'Added to inventory'
      action('owned', 'Inventory', !qty && !available)
      if (skin && qty) action('equip', equipped(skin) ? 'Use default' : 'Equip', !available)
      if (available) action('again', 'Open ' + repeatSize() + ' more', true)
    } else if (skin && qty) {
      const active = equipped(skin)
      action('sell', 'Sell ' + coins(tier(skin).resale))
      if (!active && state.equipped[skin.weapon]) hint = 'Replaces ' + (skinById(state.equipped[skin.weapon])?.name ?? 'current finish') + '.'
      action('equip', active ? 'Use default' : 'Equip', true)
    } else {
      hint = search.value || weapon.value || rarity.value || collection.value ? 'Try a different filter.' : 'Get your first finish in the shop or open a crate.'
      action('crates', 'Crates')
      action('shop', 'Browse shop', true)
    }
    const remaining = results && !pending && !revealing ? ' · ' + gold(available) + (available === 1 ? ' crate left' : ' crates left') : ''
    text('lkStatus', (notice || hint) + remaining)
  }

  function updateStacks() {
    for (const button of stacks.querySelectorAll('button')) {
      const key = button.dataset.stack as Collection
      button.hidden = !sealed(key)
      button.setAttribute('aria-pressed', String(!button.hidden && (revealing ? crate : selected) === key))
      if (button.hidden) continue
      button.querySelector('small')!.textContent = gold(sealed(key)) + ' sealed'
    }
    sealedRow.dataset.stacks = String(COLLECTIONS.filter(sealed).length)
  }

  function crateCard(key: Collection) {
    const n = sealed(key)
    return `<button class="lkCard lkChest" data-case="${key}" aria-pressed="${key === crate}"
        style="--rarity:${themes[key].accent}" aria-label="${collectionName(key)} crate, view drops">
        <img alt="" data-crate="${key}" draggable="false">
        <strong>${collectionName(key)}</strong>
        ${n ? '<span class="lkBadge">×' + gold(n) + '</span>' : ''}
      </button>`
  }

  function render(reset = false) {
    if (!dialog.open) return
    const cases = tab === 'crates', inventory = tab === 'inventory'
    const overview = cases && gallery === 'all', drops = cases && gallery === 'drops'
    const exclusive = cases && !drops && !overview
    for (const button of tabs.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.locker === tab))
    for (const button of $('lkCases').querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.gallery === gallery))
    stackImages.clear()
    sealedRow.hidden = !inventory || !COLLECTIONS.some(sealed) || !!results
    if (!sealedRow.hidden) {
      if (!selected && !collection.value && !weapon.value && !rarity.value && !search.value)
        selected = crate = COLLECTIONS.find(sealed)!
      updateStacks()
      stackImages.load()
      if (reset) stacks.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    const all = SKINS.filter(s => results ? results.items[s.id] : cases ? (exclusive ? s.tier === gallery : s.collection === crate) :
      inventory ? copies(s) > 0 : price(s) !== null)
    if (inventory && !all.length) collection.value = weapon.value = rarity.value = search.value = ''
    hide('lkFilters', cases || !!results || !all.length)
    search.hidden = cases || !!results || !all.length
    hide('lkDone', !results || !!auto)
    hide('lkCases', !cases || drops)
    hide('lkBrowse', !drops)
    hide('lkOdds', !drops && !overview)
    pick.value = crate
    dialog.dataset.tab = tab
    const query = search.value.trim().toLowerCase().replaceAll('’', "'")
    const choices = all.filter(s => cases || results || ((!collection.value || collection.value === s.collection) &&
      (!weapon.value || weapon.value === s.weapon) && (!rarity.value || rarity.value === s.tier) &&
      (!query || (label(s) + ' ' + s.collection).toLowerCase().replaceAll('’', "'").includes(query)))).sort(rarityOrder)
    if (typeof selected !== 'string' && !choices.some(s => s === selected))
      selected = exclusive ? choices.find(s => s.collection === crate) : cases ? undefined : choices[0]
    text('lkHeading', results ? 'Crate results' : overview ? 'Choose a crate' : drops ? 'Possible drops' :
      exclusive ? (gallery === 'knife' ? 'Boarding knives' : 'Legendary guns') : inventory ? 'Your finishes' : 'Weapon shop')
    text('lkCount', inventory && !state ? '' : results ? gold(results.count) + (results.count === 1 ? ' drop' : ' drops') :
      overview ? COLLECTIONS.length + ' collections' : exclusive ? 'One per collection' :
      cases ? all.length + ' finishes' : choices.length + ' / ' + (inventory ? SKINS.length : all.length))
    images.clear()
    const focused = list.contains(document.activeElement)
    const scroll = reset ? 0 : list.scrollTop
    list.classList.toggle('lkGallery', overview)
    list.innerHTML = overview ? COLLECTIONS.map(crateCard).join('') : choices.map(s => {
      const r = tier(s), qty = results?.items[s.id] ?? copies(s)
      const odds = drops ? r.chance / all.filter(x => x.tier === s.tier).length : r.chance
      const value = cases ? odds + '%' : inventory ? '×' + gold(qty) : coins(r.price!)
      const tag = equipped(s) ? '<span class="lkBadge" aria-label="Equipped" title="Equipped">' + icon('check') + '</span>' :
        qty && !inventory ? '<span class="lkBadge">×' + gold(qty) + '</span>' : ''
      const info = cases ? odds + '% chance' : results ? gold(qty) + ' received' : inventory ? gold(qty) + ' owned' : r.price + ' coins'
      return `<button class="lkCard" data-skin="${s.id}" aria-pressed="${s === selected}" style="--rarity:${r.color}"
          aria-label="${label(s)}, ${r.name}, ${info}${equipped(s) ? ', equipped' : ''}">
          <span class="lkStats"><small>${exclusive ? collectionName(s.collection) : r.name}</small><b>${value}</b></span>
          <img alt="" data-art="${s.id}" draggable="false">
          <span class="lkCardInfo"><span>${weaponName(s)}${tag}</span><strong>${s.name}</strong></span>
        </button>`
    }).join('')
    if (!choices.length) {
      const empty = !all.length && inventory
      const message = !empty ? 'No matching finishes' : !username ? 'Sign in to see your inventory' :
        state ? 'No finishes yet' : unavailable ? 'Inventory unavailable' : 'Loading finishes…'
      list.innerHTML = '<div class="lkEmpty" role="status">' + icon(empty ? 'chest' : 'optics') +
        '<h3>' + message + '</h3>' +
        (empty ? '' : '<button data-clear>Reset filters</button>') + '</div>'
    }
    list.scrollTop = scroll
    const current = list.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? list.querySelector('button')
    for (const card of list.querySelectorAll('button')) card.tabIndex = card === current ? 0 : -1
    images.load()
    if (focused) current?.focus({ preventScroll: true })
    balance()
    showDetail()
  }

  function focusSelection() {
    const selectedStack = !sealedRow.hidden && stacks.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    const target = selectedStack || list.querySelector<HTMLButtonElement>('[tabindex="0"]') ||
      tabs.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    target?.focus()
  }

  function switchTo(next: Tab, item?: Skin | Collection, view: CrateView = 'all') {
    const from = document.activeElement
    const keyboard = dialog.contains(from) && from?.matches(':focus-visible')
    clearAuto()
    tab = next
    gallery = view
    results = undefined
    selected = item
    if (typeof selected === 'string') crate = selected
    collection.value = weapon.value = rarity.value = search.value = notice = ''
    // The shop sells regular finishes. Crate exclusives can be inspected in Crates.
    for (const entry of rarity.options) entry.hidden = tab === 'shop' && ['legendary', 'knife'].includes(entry.value)
    weapon.querySelector<HTMLOptionElement>('option[value=knife]')!.hidden = tab === 'shop'
    render(true)
    if ((item && typeof item !== 'string') || tab === 'crates')
      list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    if (keyboard && (!dialog.contains(from) || from?.closest('[hidden]'))) focusSelection()
  }

  function clearAuto() {
    clearTimeout(auto?.timer)
    auto = undefined
  }
  function stopAuto() {
    if (!auto) return
    clearAuto()
    notice = pending ? 'Finishing the current opening…' : 'Auto open stopped.'
    if (revealing) finishReveal()
    else render()
  }
  function finishReveal() {
    revealing = false
    if (auto && results) {
      if (results.count >= auto.limit || sealed(crate) < auto.batch) clearAuto()
      else {
        // One request at a time, capped at the initial stack. A purchase in
        // another tab must never extend an ongoing run.
        auto.timer = window.setTimeout(() => {
          if (!auto) return
          if (!dialog.open || document.hidden || sealed(crate) < auto.batch || !dialog.contains(document.activeElement)) return stopAuto()
          void apply({ kind: 'open', collection: crate, quantity: auto.batch })
        }, 1100)
      }
    }
    render(true)
    if (!auto && !document.hidden && !document.querySelector('#tradeDialog[open]'))
      actions.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true })
  }

  async function apply(op: SkinAction) {
    if (pending || revealing || !state) return
    const keyboard = actions.contains(document.activeElement) && document.activeElement?.matches(':focus-visible')
    const current = generation
    // Only auto open collects multiple receipts. Stopping during a request
    // still includes its drops, and a failed manual repeat keeps the old view.
    const previous = auto ? results : undefined
    pending = true
    notice = ''
    showDetail()
    let opened = false
    try {
      const receipt = await options.act(op)
      if (current !== generation || !dialog.open) return
      if (op.kind === 'open') {
        const drops = (receipt.drops ?? []).map(skinById).filter(s => !!s)
        if (drops.length !== op.quantity) throw Error('Check your inventory for the results.')
        results = previous ?? { batch: op.quantity, count: 0, items: {} }
        results.count += drops.length
        for (const { id } of drops) results.items[id] = (results.items[id] ?? 0) + 1
        selected = drops.sort(rarityOrder)[0]
        opened = true
        if (!auto) notice = ''
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden) {
          revealing = true
          preview!.reveal(selected, finishReveal)
        }
      } else if (op.kind === 'buyCrate') {
        switchTo('inventory', op.collection)
        notice = gold(op.quantity) + ' sealed ' + crateLabel(op.collection, op.quantity) + ' added.'
      } else if (op.kind === 'buy') {
        switchTo('inventory', skinById(op.skin))
        notice = 'Purchase complete.'
      } else if (op.kind === 'sellCrate') {
        notice = 'Refunded ' + gold(receipt.receive.coins) + ' coins.'
      } else if (op.kind === 'sell') {
        if (!state.owned[op.skin]) collection.value = weapon.value = rarity.value = search.value = ''
        notice = 'Sold for ' + gold(receipt.receive.coins) + ' coins.'
      } else notice = op.skin ? 'Equipped for your next match.' : 'Default finish restored.'
    } catch (error) {
      if (current !== generation) return
      clearAuto()
      notice = error instanceof Error ? error.message : 'Please try again.'
    } finally {
      if (current === generation && dialog.open) {
        pending = false
        if (revealing) {
          balance()
          if (!sealedRow.hidden) updateStacks()
          showDetail()
          actions.querySelector<HTMLButtonElement>('[data-act=skip]')?.focus()
        } else if (opened) finishReveal()
        else {
          render()
          // A receipt replaces the action buttons. Keep the next Tab inside the
          // current collection without focusing another transaction.
          if (keyboard && document.activeElement === document.body && !document.hidden) focusSelection()
        }
      }
    }
  }

  function cancelOpening() {
    generation++
    clearAuto()
    pending = revealing = false
    preview?.clear()
  }
  function close() {
    cancelOpening()
    confirm.dialog.close()
    dialog.close()
    images.clear()
    stackImages.clear()
  }
  function navigate(e: MouseEvent) {
    const next = (e.target as Element).closest('button')?.dataset.locker as Tab | 'trade' | undefined
    if (!next) return
    if (auto) cancelOpening()
    if (revealing || pending) return
    if (next === 'trade') {
      close()
      if (username) options.trade()
      else options.signIn()
      return
    }
    if (!dialog.open) {
      dialog.showModal()
      preview ??= lockerPreview($('lkCanvas'))
      unavailable = false
      if (username) options.refresh()
    }
    switchTo(next)
    tabs.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }
  nav.onclick = tabs.onclick = navigate
  nav.hidden = false
  $('lkClose').onclick = close
  dialog.oncancel = e => {
    e.preventDefault()
    if (auto) stopAuto()
    else if (revealing) finishReveal()
    else close()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAuto() })
  window.addEventListener('pagehide', stopAuto)
  document.addEventListener('focusin', e => {
    if (auto && e.target instanceof Element && !dialog.contains(e.target)) stopAuto()
  })
  dialog.onclick = e => { if (e.target === dialog) close() }
  function browse(key: Collection) {
    crate = key
    switchTo('crates', undefined, 'drops')
  }
  $('lkCases').onclick = e => {
    const view = (e.target as Element).closest('button')?.dataset.gallery as CrateView | undefined
    if (view) switchTo('crates', undefined, view)
  }
  $('lkBrowse').querySelector('button')!.onclick = () => switchTo('crates')
  pick.onchange = () => browse(pick.value as Collection)
  const step = (n: number) => browse(COLLECTIONS[(COLLECTIONS.indexOf(crate) + n + COLLECTIONS.length) % COLLECTIONS.length])
  $('lkBack').onclick = () => step(-1)
  $('lkNext').onclick = () => step(1)
  $('lkEarlier').onclick = () => { stacks.scrollLeft -= stacks.clientWidth }
  $('lkLater').onclick = () => { stacks.scrollLeft += stacks.clientWidth }
  stacks.onclick = e => {
    const key = (e.target as Element).closest('button')?.dataset.stack as Collection | undefined
    if (key) switchTo('inventory', key)
  }
  $('lkDone').onclick = () => switchTo('inventory', sealed(crate) ? crate : selected)
  $('lkFilters').onchange = search.oninput = () => {
    if (typeof selected === 'string') selected = undefined
    notice = ''
    render(true)
  }
  list.onclick = e => {
    const button = (e.target as Element).closest('button')
    if (button?.hasAttribute('data-clear')) {
      weapon.value = rarity.value = collection.value = search.value = ''
      return render(true)
    }
    if (button?.dataset.case) {
      browse(button.dataset.case as Collection)
      pick.focus({ preventScroll: true })
      return
    }
    const skin = skinById(button?.dataset.skin)
    if (!skin) return
    if (tab === 'crates') crate = skin.collection
    selected = skin
    notice = ''
    stacks.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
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
    if (card) {
      card.focus()
      if (card.dataset.case) {
        cards[index].tabIndex = -1
        card.tabIndex = 0
        list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
        card.setAttribute('aria-pressed', 'true')
        crate = card.dataset.case as Collection
        showDetail()
      } else card.click()
    }
  }
  $('lkReset').onclick = () => preview?.reset()
  $('lkIn').onclick = () => preview?.scaleBy(1.2)
  $('lkOut').onclick = () => preview?.scaleBy(1 / 1.2)
  // Focus moves from Skip to Open more. Holding Enter must not start another batch.
  actions.onkeydown = e => { if (e.repeat && e.key === 'Enter') e.preventDefault() }
  actions.onclick = e => {
    const what = (e.target as Element).closest('button')?.dataset.act
    if (what === 'stop') return stopAuto()
    if (what === 'skip') return finishReveal()
    if (pending || revealing || auto) return
    if (what === 'signIn') { close(); return options.signIn() }
    if (what === 'refresh') {
      unavailable = false
      render()
      actions.querySelector('button')?.focus({ preventScroll: true })
      return options.refresh()
    }
    if (what === 'shop' || what === 'crates') return switchTo(what)
    if (what === 'case') return browse(crate)
    if (what === 'stack') return switchTo('inventory', crate)
    if (what === 'buyCrate' || what === 'buyTen') {
      if (!state) return
      return confirm.order(crate, 'buy', what === 'buyTen' ? 10 : 1,
        quantity => void apply({ kind: 'buyCrate', collection: crate, quantity }), { balance: state.coins })
    }
    if (what === 'sellCrate') return confirm.order(crate, 'sell', sealed(crate),
      quantity => void apply({ kind: 'sellCrate', collection: crate, quantity }))
    if (what === 'open') return void apply({ kind: 'open', collection: crate, quantity: 1 })
    if (what === 'again' && results && sealed(crate))
      return void apply({ kind: 'open', collection: crate, quantity: repeatSize() })
    if (what === 'auto' || what === 'openTen') return confirm.open(crate, what, sealed(crate), (batch, limit) => {
      if (what === 'auto') auto = { limit, batch }
      void apply({ kind: 'open', collection: crate, quantity: batch })
    })
    const skin = typeof selected === 'string' ? undefined : selected
    if (!skin) return
    if (what === 'owned') switchTo('inventory', skin)
    if (what === 'equip') void apply({ kind: 'equip', weapon: skin.weapon, skin: equipped(skin) ? null : skin.id })
    if (what === 'buy') confirm.order(skin, 'buy', 1, () => void apply({ kind: 'buy', skin: skin.id }))
    if (what === 'sell') confirm.order(skin, 'sell', copies(skin),
      quantity => void apply({ kind: 'sell', skin: skin.id, quantity }), { equipped: equipped(skin) })
  }
  return {
    close,
    sync(name: string | undefined, data: Locker | undefined, status?: 'unavailable') {
      const changed = username !== name
      if (changed && dialog.open) close()
      username = name
      state = data?.username === name ? data : undefined
      unavailable = status === 'unavailable'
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
