import { icon } from '../../client/icons.ts'
import { WEAPONS } from '../catalog.ts'
import { COLLECTIONS, RARITY, SKINS, skinById, type Locker, type Offer, type Skin } from '../skins.ts'
import { crateById, crateId, tradeQuantity, type TradeOrder, type TradeState, type TradeUpdate } from '../trade.ts'
import { collectionName, themes } from './crate-themes.ts'
import { thumbnails } from './locker-preview.ts'
import { TradeLink } from './trade-link.ts'
import { $, gold, hide, text, toast } from './ui.ts'

type Invitation = Extract<TradeUpdate, { t: 'invite' }>
const hasItem = (offer: Offer) => Object.keys(offer.items).length > 0
const count = (offer: Offer) => {
  let skins = 0, crates = 0
  for (const [id, n] of Object.entries(offer.items)) {
    if (crateById(id)) crates += n
    else skins += n
  }
  const label = (n: number, unit: string) => n ? gold(n) + ' ' + unit + (n === 1 ? '' : 's') : ''
  return [label(skins, 'skin'), label(crates, 'crate')].filter(Boolean).join(' · ') || (offer.coins ? 'Coins only' : 'Empty')
}

function picture(skin: Skin) {
  const img = document.createElement('img')
  img.dataset.art = skin.id
  img.style.aspectRatio = '5 / 2'
  img.alt = ''
  return img
}

export function tradeWindow(refresh: (completed?: boolean) => void, signIn: () => void, changed: () => void) {
  const link = new TradeLink()
  const dialog = document.createElement('dialog')
  dialog.id = 'tradeDialog'
  dialog.setAttribute('aria-labelledby', 'tradeTitle')
  dialog.innerHTML = `
    <div class="panelHead trHead">
      <div><small id="tradeKicker">FPS Arena</small><h2 id="tradeTitle">Live trade</h2></div>
      <time id="tradeClock" title="Time remaining"></time>
      <button class="close" id="tradeClose" aria-label="Close trade">${icon('cross')}</button>
    </div>
    <div id="tradeIntro">
      <p id="tradeMessage"></p>
      <form id="tradeFind">
        <label for="tradeName">Player username</label>
        <div><input id="tradeName" maxlength="36" autocomplete="off" spellcheck="false" autocapitalize="none" required>
        <button id="tradeInvite" class="primary">Invite ${icon('enter')}</button></div>
      </form>
      <div class="trActions" id="tradeInvitation" hidden>
        <button id="tradeDecline"></button><button id="tradeAccept" class="primary">Accept</button>
      </div>
    </div>
    <div id="tradeDesk" hidden>
      <div class="trPanes">
        <section aria-labelledby="tradeGiving">
          <div class="trBar"><h3 id="tradeGiving">You give</h3><span id="tradeMyBadge"></span></div>
          <div class="trTerms" id="tradeGive" tabindex="0" role="group" aria-labelledby="tradeGiving"></div>
        </section>
        <section aria-labelledby="tradeReceiving">
          <div class="trBar"><h3 id="tradeReceiving">You receive</h3><span id="tradeOtherBadge"></span></div>
          <div class="trTerms" id="tradeReceive" tabindex="0" role="group" aria-labelledby="tradeReceiving"></div>
        </section>
      </div>
      <form id="tradeFund">
        <label for="tradeCoins">Offer coins</label>
        <div><input id="tradeCoins" aria-label="Offer coins" type="number" inputmode="numeric" min="0" step="1" required>
        <button id="tradeSet">Set</button></div>
        <span class="trBalance">${icon('coin')}<b id="tradeBalance"></b> available</span>
      </form>
      <div id="tradePicker">
        <div class="trBar"><h3 id="tradeAdd" tabindex="-1">Add from inventory</h3>
          <div id="tradeKinds" role="group" aria-label="Inventory type">
            <button id="tradeSkins" aria-controls="tradeItems" aria-pressed="true">Skins</button>
            <button id="tradeCrates" aria-controls="tradeCrateForm" aria-pressed="false">Crates</button>
          </div>
          <div class="trScroll" hidden id="tradeScroll">
            <button id="tradePrev" aria-label="Previous skins">${icon('chevron')}</button>
            <button id="tradeNext" aria-label="Next skins">${icon('chevron')}</button>
          </div>
        </div>
        <div id="tradeItems" role="toolbar" aria-labelledby="tradeAdd"></div>
        <form id="tradeCrateForm" hidden>
          <p id="tradeCrateNote"></p>
          <div id="tradeStack" hidden>
            <img id="tradeChest" alt="">
            <label>Sealed crates<select id="tradeCollection"></select></label>
            <label>Offer quantity<input type="number" id="tradeQuantity" min="0" step="1" inputmode="numeric" required></label>
            <button type="button" id="tradeMax">Max</button>
            <button type="submit" id="tradeSetCrate">Set</button>
          </div>
        </form>
      </div>
      <p id="tradeWarning" hidden></p>
    </div>
    <div class="trFoot">
      <p id="tradeStatus" role="status"></p>
      <div id="tradeCommit" class="trActions" hidden>
        <button id="tradeCancel">Cancel trade</button>
        <button id="tradeEdit" hidden>Edit</button>
        <button class="primary" id="tradeReview">Review trade</button>
      </div>
    </div>`
  document.body.append(dialog)
  const pictures = thumbnails(dialog)
  let username: string | undefined, inventory: Locker | undefined
  let invite: Invitation | undefined, state: TradeState | undefined
  let review = false, busy = false, settling = false, timer = 0
  let stockIndex = 0, restoreStock = false
  const name = $<HTMLInputElement>('tradeName'), coins = $<HTMLInputElement>('tradeCoins')
  const submit = $<HTMLButtonElement>('tradeReview'), set = $<HTMLButtonElement>('tradeSet')
  const sendInvite = $<HTMLButtonElement>('tradeInvite')
  const holder = $('tradeItems'), prev = $<HTMLButtonElement>('tradePrev'), next = $<HTMLButtonElement>('tradeNext')
  const crateForm = $<HTMLFormElement>('tradeCrateForm'), collection = $<HTMLSelectElement>('tradeCollection')
  const quantity = $<HTMLInputElement>('tradeQuantity'), setCrate = $<HTMLButtonElement>('tradeSetCrate')
  const chest = $<HTMLImageElement>('tradeChest')
  let crates = false
  function arrows() {
    const end = holder.scrollWidth - holder.clientWidth
    hide('tradeScroll', crates || end <= 1)
    prev.disabled = holder.scrollLeft <= 1
    next.disabled = holder.scrollLeft >= end - 1
  }
  prev.onclick = () => { holder.scrollLeft -= holder.clientWidth * .85 }
  next.onclick = () => { holder.scrollLeft += holder.clientWidth * .85 }
  holder.onscroll = arrows
  new ResizeObserver(arrows).observe(holder)
  const finish = (msg: string) => {
    pictures.clear()
    invite = state = undefined
    review = busy = settling = restoreStock = false
    dialog.close()
    clearInterval(timer)
    if (msg) toast(msg)
  }
  function close() {
    const id = state?.id ?? invite?.id
    if (id && !settling) link.send({ t: 'cancel', id })
    finish('')
  }
  function clock() {
    const expiry = state?.expires ?? invite?.expires
    text('tradeClock', expiry && !settling ? Math.max(0, Math.ceil((expiry - Date.now()) / 1000)) + 's' : '')
  }
  function present() {
    if (dialog.open) return
    dialog.showModal()
    clearInterval(timer)
    timer = window.setInterval(clock, 500)
  }
  function status(s: string, warning = false) {
    $('tradeStatus').classList.toggle('warning', warning)
    text('tradeStatus', s)
  }

  function send(m: TradeOrder) {
    if (!link.send(m)) {
      status('Trading is reconnecting. Try again shortly.', true)
      return
    }
    busy = true
    restoreStock = holder.contains(document.activeElement)
    status('')
    updateButtons()
  }
  function edit(offer: Offer) {
    if (!state || busy || review || settling) return
    send({ t: 'offer', offer, id: state.id, revision: state.revision })
  }
  function setCount(id: string, qty: number) {
    if (!state || !inventory) return
    const items = { ...state.give.items }
    if (!Number.isSafeInteger(qty) || qty < 0 || qty > tradeQuantity(inventory, id)) return
    if (qty) items[id] = qty
    else delete items[id]
    edit({ ...state.give, items })
  }
  function changeCount(id: string, delta: number) {
    setCount(id, (state?.give.items[id] ?? 0) + delta)
  }
  function terms(target: HTMLElement, offer: Offer, editable: boolean) {
    const balance = document.createElement('div')
    balance.className = 'trCoins'
    balance.innerHTML = icon('coin') + gold(offer.coins) + ' coins'
    target.replaceChildren(balance)
    for (const [id, amount] of Object.entries(offer.items)) {
      const skin = skinById(id), key = crateById(id)
      const row = document.createElement('div')
      row.className = 'trItem'
      const label = document.createElement('div')
      const img = skin ? picture(skin) : document.createElement('img')
      let name: string
      if (key) {
        name = collectionName(key) + ' crate'
        row.style.setProperty('--rarity', themes[key].accent)
        img.dataset.crate = key
        img.alt = ''
        label.innerHTML = '<small>Sealed</small><strong>' + name + '</strong>'
      } else if (skin) {
        name = skin.name
        const tier = RARITY[skin.tier]
        row.style.setProperty('--rarity', tier.color)
        label.innerHTML = '<small>' + WEAPONS[skin.weapon].name + (skin.tier === 'knife' ? '' : ' · ' + tier.name) +
          '</small><strong>' + name + '</strong>'
      } else {
        // Never hide an item a newer lobby understands but this tab cannot show.
        name = 'Unknown item'
        label.textContent = name
      }
      const qty = document.createElement('b')
      qty.textContent = '×' + gold(amount)
      row.append(img, label, qty)
      if (editable) {
        const remove = document.createElement('button')
        remove.setAttribute('aria-label', 'Remove one ' + name)
        remove.textContent = '−'
        remove.onclick = () => changeCount(id, -1)
        row.append(remove)
      }
      target.append(row)
    }
    if (!hasItem(offer)) {
      const empty = document.createElement('p')
      empty.textContent = offer.coins ? 'Coins only' : 'No items offered'
      target.append(empty)
    }
  }
  // One tab stop for the rack, even with hundreds of owned finishes.
  holder.addEventListener('focusin', e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    const current = holder.querySelector<HTMLButtonElement>('[tabindex="0"]')
    if (current) current.tabIndex = -1
    e.target.tabIndex = 0
    stockIndex = [...holder.children].indexOf(e.target)
  })
  holder.onkeydown = e => {
    if (e.repeat && e.key === 'Enter') return e.preventDefault()
    const items = [...holder.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const index = items.indexOf(e.target as HTMLButtonElement)
    if (index < 0) return
    const next: Record<string, number> = {
      ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: items.length - 1,
    }
    if (!Object.hasOwn(next, e.key)) return
    e.preventDefault()
    items[next[e.key]]?.focus()
  }
  function selectStack() {
    const key = crateById(collection.value)
    if (!state || !inventory || !key) return
    if (chest.dataset.crate !== key) {
      chest.removeAttribute('src')
      chest.dataset.crate = key
    }
    quantity.max = String(inventory.crates[key])
    // Preserve an unsent draft when the other player changes their offer.
    const offered = state.give.items[collection.value] ?? 0
    const selection = key + ':' + offered
    if (quantity.dataset.selection !== selection) {
      quantity.dataset.selection = selection
      quantity.value = String(offered)
    }
    text('tradeCrateNote', gold(inventory.crates[key]) + ' owned · Set 0 to remove.')
  }
  function cratePicker() {
    const keys = COLLECTIONS.filter(key => inventory?.crates[key] || state?.give.items[crateId(key)])
    const available = !!state?.canTradeCrates && !!inventory && keys.length > 0
    hide('tradeStack', !available)
    if (!available) {
      text('tradeCrateNote', !state?.canTradeCrates ? 'Both players need to reload Goldwake to trade crates.' :
        inventory ? 'No sealed crates in your inventory.' : 'Loading inventory…')
      return
    }
    const previous = collection.value
    collection.replaceChildren(...keys.map(key => new Option(collectionName(key), crateId(key))))
    if (keys.some(key => crateId(key) === previous)) collection.value = previous
    selectStack()
  }
  collection.onchange = () => { selectStack(); pictures.load(); updateButtons() }
  quantity.oninput = updateButtons
  quantity.onfocus = () => quantity.select()
  $('tradeMax').onclick = () => { quantity.value = quantity.max; updateButtons() }
  crateForm.onsubmit = e => {
    e.preventDefault()
    if (!setCrate.disabled && !crateForm.hidden && quantity.validity.valid)
      setCount(collection.value, quantity.valueAsNumber)
  }
  function chooseKind(showCrates: boolean) {
    if (!state || busy || review || crates === showCrates) return
    crates = showCrates
    delete quantity.dataset.selection
    render()
  }
  $('tradeSkins').onclick = () => chooseKind(false)
  $('tradeCrates').onclick = () => chooseKind(true)
  function picker() {
    $('tradeCrates').setAttribute('aria-pressed', String(crates))
    $('tradeSkins').setAttribute('aria-pressed', String(!crates))
    holder.hidden = crates
    crateForm.hidden = !crates
    if (crates) { hide('tradeScroll', true); cratePicker(); return }
    const scroll = holder.scrollLeft
    holder.replaceChildren()
    for (const s of SKINS) {
      const owned = inventory?.owned[s.id]
      if (!owned) continue
      const available = owned - (state?.give.items[s.id] ?? 0)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'trStock'
      btn.tabIndex = -1
      btn.style.setProperty('--rarity', RARITY[s.tier].color)
      btn.disabled = available <= 0
      const label = WEAPONS[s.weapon].name + ' | ' + s.name
      btn.title = label + ' · ' + RARITY[s.tier].name + ' · ' + gold(available) + ' available'
      btn.setAttribute('aria-label', 'Add ' + btn.title)
      btn.innerHTML = '<b>' + s.name + '</b><small>' + WEAPONS[s.weapon].name + '</small><span>×' + gold(available) + '</span>'
      btn.prepend(picture(s))
      btn.onclick = () => changeCount(s.id, 1)
      holder.append(btn)
    }
    if (!holder.childElementCount)
      holder.textContent = inventory ? 'No skins yet. You can still offer crates or coins.' : 'Loading inventory…'
    const buttons = [...holder.querySelectorAll('button')]
    const active = buttons.find((b, i) => i >= stockIndex && !b.disabled) ?? buttons.find(b => !b.disabled)
    if (active) active.tabIndex = 0
    holder.scrollLeft = scroll
    arrows()
  }

  function updateButtons() {
    sendInvite.disabled = !link.connected || busy
    $<HTMLButtonElement>('tradeAccept').disabled = busy
    if (!state) return
    const { give, receive } = state
    const draft = !review && coins.valueAsNumber !== give.coins
    const crateDraft = !review && crates && !$('tradeStack').hidden &&
      quantity.valueAsNumber !== (give.items[collection.value] ?? 0)
    const ready = (give.coins || hasItem(give)) && (receive.coins || hasItem(receive)) &&
      (hasItem(give) || hasItem(receive))
    const known = Object.keys(receive.items).every(id => skinById(id) || crateById(id))
    const locker = inventory
    const owned = locker && locker.coins >= give.coins &&
      Object.entries(give.items).every(([id, n]) => tradeQuantity(locker, id) >= n)
    set.disabled = !draft || busy
    setCrate.disabled = !crateDraft || busy || !quantity.validity.valid
    text('tradeSetCrate', crateDraft && quantity.valueAsNumber === 0 ? 'Remove' : 'Set')
    crateForm.inert = $('tradeKinds').inert = busy
    $('tradeItems').inert = busy
    $('tradeGive').inert = busy
    coins.disabled = busy
    submit.disabled = busy || !ready || !known || !owned || draft || crateDraft || state.confirmed || settling
    submit.textContent = settling ? 'Settling…' : state.confirmed ? 'Confirmed' : review ? 'Confirm trade' : 'Review trade'
    hide('tradeEdit', !(review || state.confirmed) || settling)
    $<HTMLButtonElement>('tradeEdit').disabled = busy
    hide('tradeCancel', settling)
    if (!known) status('Unknown trade item. Cancel and reload the game.', true)
    else if (!owned && inventory) status('Your inventory changed. Check your offer.', true)
    else if (draft) status('Set your coin offer before reviewing.')
    else if (crateDraft) status(quantity.validity.valid ? 'Set your crate offer before reviewing.' :
      'Enter a whole quantity from 0 to ' + gold(Number(quantity.max)) + '.', !quantity.validity.valid)
    else if (!ready) status('Both players must offer something. Include a skin or sealed crate.')
    else if (state.confirmed) status('Waiting for ' + state.peer + ' to confirm.')
    else if (review) status('Check the quantities and coins. Both confirmations complete the trade.')
    else status('Changing either offer clears both confirmations.')
  }

  function render() {
    // An offer makes the picker temporarily inert. Restore keyboard position
    // unless the player has moved to a different control in the meantime.
    const refocus = holder.contains(document.activeElement) || (restoreStock && document.activeElement === document.body)
    const enteringReview = review && !dialog.classList.contains('reviewing')
    pictures.clear()
    clock()
    dialog.classList.toggle('negotiating', !!state)
    dialog.classList.toggle('reviewing', review)
    hide('tradeIntro', !!state)
    hide('tradeDesk', !state)
    hide('tradeCommit', !state)
    if (!state) {
      text('tradeKicker', 'FPS Arena')
      text('tradeTitle', invite ? (invite.incoming ? 'Trade invitation' : 'Invitation sent') : 'Live trade')
      hide('tradeFind', !!invite)
      hide('tradeInvitation', !invite)
      hide('tradeAccept', !invite?.incoming)
      text('tradeDecline', invite?.incoming ? 'Decline' : 'Cancel invitation')
      text('tradeMessage', invite ? (invite.incoming ? invite.peer + ' wants to trade with you.' :
        'Waiting for ' + invite.peer + ' to join…') : 'Exchange skins, sealed crates and account coins with another player in the FPS lobby.')
      status(!link.connected ? 'Connecting to trading…' : '')
    } else {
      const { peer, give, receive, confirmed, peerConfirmed } = state
      text('tradeKicker', review ? 'Final review' : 'Live trade')
      text('tradeTitle', peer)
      text('tradeMyBadge', confirmed ? 'Confirmed' : count(give))
      text('tradeOtherBadge', peerConfirmed ? 'Confirmed' : count(receive))
      $('tradeMyBadge').classList.toggle('confirmed', confirmed)
      $('tradeOtherBadge').classList.toggle('confirmed', peerConfirmed)
      hide('tradeFund', review)
      hide('tradePicker', review)
      text('tradeBalance', gold(inventory?.coins ?? 0))
      terms($('tradeGive'), give, !review)
      terms($('tradeReceive'), receive, false)
      if (enteringReview) {
        // Always start final review at the totals and any last-copy warning.
        $('tradeDesk').scrollTop = $('tradeGive').scrollTop = $('tradeReceive').scrollTop = 0
      }
      if (!review) {
        coins.max = String(inventory?.coins ?? 0)
        picker()
      }
      const warnings = Object.entries(give.items).flatMap(([id, qty]) => {
        const skin = skinById(id)
        return skin && inventory && inventory.equipped[skin.weapon] === id && inventory.owned[id] === qty && !receive.items[id]
          ? [skin.name] : []
      })
      hide('tradeWarning', !warnings.length)
      text('tradeWarning', 'Last equipped copy of ' + warnings.join(', ') + '. The default finish will be restored.')
      pictures.load()
    }
    updateButtons()
    if (!busy) {
      restoreStock = false
      if (state && !review && !crates && refocus)
        (holder.querySelector<HTMLButtonElement>('[tabindex="0"]') ?? $('tradeAdd')).focus()
    }
  }

  $<HTMLFormElement>('tradeFind').onsubmit = event => {
    event.preventDefault()
    if (name.value.trim() && !busy) send({ t: 'invite', username: name.value.trim() })
  }
  $('tradeAccept').onclick = () => { if (invite?.incoming) send({ t: 'accept', id: invite.id }) }
  $('tradeClose').onclick = $('tradeDecline').onclick = $('tradeCancel').onclick = close
  dialog.oncancel = e => { e.preventDefault(); close() }
  coins.oninput = updateButtons
  $<HTMLFormElement>('tradeFund').onsubmit = event => {
    event.preventDefault()
    if (state && coins.validity.valid) edit({ ...state.give, coins: coins.valueAsNumber })
  }
  $('tradeEdit').onclick = () => {
    if (!state || busy || settling) return
    if (state.confirmed) {
      send({ t: 'offer', offer: state.give, id: state.id, revision: state.revision })
      return
    }
    review = false
    render()
  }
  submit.onclick = e => {
    if (!state || busy || submit.disabled || e.detail > 1) return
    if (!review) {
      review = true
      render()
      $('tradeEdit').focus({ preventScroll: true })
    } else send({ t: 'confirm', id: state.id, revision: state.revision })
  }

  link.onStatus = (connected, signedOut) => {
    if (signedOut) changed()
    if (!connected && (state || invite)) {
      finish('Trade connection lost. Checking your inventory.')
      refresh()
    }
    busy = false
    if (dialog.open) {
      render()
      if (connected && !state && !invite) link.send({ t: 'sync' })
    }
  }
  link.onMessage = m => {
    const requestedEdit = busy && state?.confirmed
    busy = false
    if (m.t === 'error') {
      if (dialog.open) { render(); status(m.message, true) }
      else toast(m.message)
      return
    }
    if (m.t === 'invite') {
      if (!dialog.open && !m.incoming) { link.send({ t: 'cancel', id: m.id }); return }
      invite = m
      present()
      render()
      $('tradeDecline').focus()
      return
    }
    if (m.t === 'state') {
      if (!dialog.open) { link.send({ t: 'cancel', id: m.id }); return }
      const first = !state, revised = state && state.revision !== m.revision
      const changedDuringReview = revised && review && !requestedEdit
      if (first || revised) review = false
      if (first) {
        holder.scrollLeft = stockIndex = 0
        crates = false
        collection.replaceChildren()
        delete quantity.dataset.selection
      }
      if (first || state?.give.coins !== m.give.coins) coins.value = String(m.give.coins)
      state = m
      invite = undefined
      render()
      if (changedDuringReview) status('The offer changed. Review the new items and coins before confirming.', true)
      if (first) refresh()
      return
    }
    if (m.t === 'settling' || m.t === 'unknown') {
      if (state?.id === m.id) { settling = true; render(); status('Checking the trade receipt…') }
      if (m.t === 'unknown') refresh()
      return
    }
    if (m.t === 'done' || m.t === 'cancelled') {
      const msg = m.t === 'cancelled' ? m.message : 'Trade complete. Inventory updated.'
      if (state?.id === m.id || invite?.id === m.id) finish(msg)
      else if (m.t === 'done' || msg !== 'Trade cancelled.') toast(msg)
      refresh(m.t === 'done')
    }
  }

  return {
    open() {
      if (!username) return signIn()
      present()
      render()
      refresh()
      if (!state && !invite) {
        name.focus()
        link.send({ t: 'sync' })
      }
    },
    sync(user?: string, locker?: Locker) {
      if (user !== username) {
        finish('')
        username = user
        name.value = ''
        link.setUser(user)
      }
      inventory = locker
      if (dialog.open && state) render()
    },
  }
}
