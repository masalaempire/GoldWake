import { icon } from '../../client/icons.ts'
import { WEAPONS } from '../catalog.ts'
import { RARITY, SKINS, skinById, type Locker, type Offer, type Skin } from '../skins.ts'
import type { TradeOrder, TradeState, TradeUpdate } from '../trade.ts'
import { thumbnails } from './locker-preview.ts'
import { TradeLink } from './trade-link.ts'
import { $, gold, hide, text, toast } from './ui.ts'

type Invitation = Extract<TradeUpdate, { t: 'invite' }>
const hasItem = (offer: Offer) => Object.keys(offer.items).length > 0
const count = (offer: Offer) => {
  const n = Object.values(offer.items).reduce((a, b) => a + b, 0)
  return gold(n) + (n === 1 ? ' skin' : ' skins')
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
    <div class="trHead">
      <span class="trBadge"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M2 8h18l-5-5m7 13H4l5 5"/></svg></span>
      <div><small id="tradeKicker">FPS Arena</small><h2 id="tradeTitle">Live trade</h2></div>
      <time id="tradeClock"></time>
      <button id="tradeClose" aria-label="Close trade">${icon('cross')}</button>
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
        <section>
          <div class="trBar"><h3>You give</h3><span id="tradeMyBadge"></span></div>
          <div class="trTerms" id="tradeGive"></div>
          <form id="tradeFund" class="trFund">
            <label for="tradeCoins">Offer coins</label>
            <div><input id="tradeCoins" aria-label="Offer coins" type="number" inputmode="numeric" min="0" step="1" required>
            <button id="tradeSet">Set</button></div>
          </form>
        </section>
        <section>
          <div class="trBar"><h3>You receive</h3><span id="tradeOtherBadge"></span></div>
          <div class="trTerms" id="tradeReceive"></div>
        </section>
      </div>
      <div id="tradePicker">
        <div class="trBar"><h3>Add from inventory</h3>
          <span class="trBalance">${icon('coin')}<b id="tradeBalance"></b> available</span>
          <div class="trScroll" hidden id="tradeScroll">
            <button id="tradePrev" aria-label="Previous skins">${icon('chevron')}</button>
            <button id="tradeNext" aria-label="Next skins">${icon('chevron')}</button>
          </div>
        </div>
        <div id="tradeItems"></div>
      </div>
      <p id="tradeWarning" hidden></p>
      <div class="trActions">
        <button id="tradeCancel">Cancel trade</button>
        <button id="tradeEdit" hidden>Edit</button>
        <button class="primary" id="tradeReview">Review trade</button>
      </div>
    </div>
    <p id="tradeStatus" role="status"></p>`
  document.body.append(dialog)
  const pictures = thumbnails(dialog)
  let username: string | undefined, inventory: Locker | undefined
  let invite: Invitation | undefined, state: TradeState | undefined
  let review = false, busy = false, settling = false, timer = 0
  const name = $<HTMLInputElement>('tradeName'), coins = $<HTMLInputElement>('tradeCoins')
  const submit = $<HTMLButtonElement>('tradeReview'), set = $<HTMLButtonElement>('tradeSet')
  const sendInvite = $<HTMLButtonElement>('tradeInvite')
  const holder = $('tradeItems'), prev = $<HTMLButtonElement>('tradePrev'), next = $<HTMLButtonElement>('tradeNext')
  function arrows() {
    const end = holder.scrollWidth - holder.clientWidth
    hide('tradeScroll', end <= 1)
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
    review = busy = settling = false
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
  const status = (s: string) => text('tradeStatus', s)

  function send(m: TradeOrder) {
    if (!link.send(m)) {
      status('Trading is reconnecting. Try again shortly.')
      return
    }
    busy = true
    status('')
    updateButtons()
  }
  function edit(offer: Offer) {
    if (!state || busy || review || settling) return
    send({ t: 'offer', offer, id: state.id, revision: state.revision })
  }
  function changeCount(id: string, delta: number) {
    if (!state || !inventory) return
    const items = { ...state.give.items }
    const qty = (items[id] ?? 0) + delta
    if (qty < 0 || qty > (inventory.owned[id] ?? 0)) return
    if (qty) items[id] = qty
    else delete items[id]
    edit({ ...state.give, items })
  }
  function terms(target: HTMLElement, offer: Offer, editable: boolean) {
    const balance = document.createElement('div')
    balance.className = 'trCoins'
    balance.innerHTML = icon('coin') + gold(offer.coins) + ' coins'
    target.replaceChildren(balance)
    for (const [id, amount] of Object.entries(offer.items)) {
      const skin = skinById(id)!
      const row = document.createElement('div'), tier = RARITY[skin.tier]
      row.className = 'trItem'
      row.style.setProperty('--rarity', tier.color)
      const label = document.createElement('div')
      label.innerHTML = '<small>' + WEAPONS[skin.weapon].name + ' · ' + tier.name +
        '</small><strong>' + skin.name + '</strong>'
      const qty = document.createElement('b')
      qty.textContent = '×' + gold(amount)
      row.append(picture(skin), label, qty)
      if (editable) {
        const remove = document.createElement('button')
        remove.setAttribute('aria-label', 'Remove one ' + skin.name)
        remove.textContent = '−'
        remove.onclick = () => changeCount(id, -1)
        row.append(remove)
      }
      target.append(row)
    }
    if (!hasItem(offer)) {
      const empty = document.createElement('p')
      empty.textContent = offer.coins ? 'Coins only' : 'No skins offered'
      target.append(empty)
    }
  }
  function picker() {
    const scroll = holder.scrollLeft
    holder.replaceChildren()
    for (const s of SKINS) {
      const owned = inventory?.owned[s.id]
      if (!owned) continue
      const available = owned - (state?.give.items[s.id] ?? 0)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'trStock'
      btn.style.setProperty('--rarity', RARITY[s.tier].color)
      btn.disabled = available <= 0
      const label = WEAPONS[s.weapon].name + ' | ' + s.name
      btn.title = label + ' · ' + RARITY[s.tier].name + ' · ' + gold(available) + ' available'
      btn.setAttribute('aria-label', 'Add ' + label)
      btn.innerHTML = '<b>' + s.name + '</b><small>' + WEAPONS[s.weapon].name + '</small><span>×' + gold(available) + '</span>'
      btn.prepend(picture(s))
      btn.onclick = () => changeCount(s.id, 1)
      holder.append(btn)
    }
    if (!holder.childElementCount)
      holder.textContent = inventory ? 'No skins yet. You can still offer coins.' : 'Loading inventory…'
    holder.scrollLeft = scroll
    arrows()
  }

  function updateButtons() {
    sendInvite.disabled = !link.connected || busy
    $<HTMLButtonElement>('tradeAccept').disabled = busy
    if (!state) return
    const { give, receive } = state
    const draft = !review && coins.valueAsNumber !== give.coins
    const ready = (give.coins || hasItem(give)) && (receive.coins || hasItem(receive)) &&
      (hasItem(give) || hasItem(receive))
    const owned = inventory && inventory.coins >= give.coins &&
      Object.entries(give.items).every(([id, n]) => (inventory?.owned[id] ?? 0) >= n)
    set.disabled = !draft || busy
    $('tradeItems').inert = busy
    $('tradeGive').inert = busy
    coins.disabled = busy
    submit.disabled = busy || !ready || !owned || draft || state.confirmed || settling
    submit.textContent = settling ? 'Settling…' : state.confirmed ? 'Confirmed' : review ? 'Confirm trade' : 'Review trade'
    hide('tradeEdit', !(review || state.confirmed) || settling)
    $<HTMLButtonElement>('tradeEdit').disabled = busy
    hide('tradeCancel', settling)
    if (!owned && inventory) status('Your inventory changed. Check your offer.')
    else if (draft) status('Set your coin offer before reviewing.')
    else if (!ready) status('Both players must offer something, including at least one skin between them.')
    else if (state.confirmed) status('Waiting for ' + state.peer + ' to confirm.')
    else if (review) status('Check the quantities and coins. Both confirmations complete the trade.')
    else status('Changing either offer clears both confirmations.')
  }

  function render() {
    pictures.clear()
    clock()
    dialog.classList.toggle('negotiating', !!state)
    hide('tradeIntro', !!state)
    hide('tradeDesk', !state)
    if (!state) {
      text('tradeKicker', 'FPS Arena')
      text('tradeTitle', invite ? (invite.incoming ? 'Trade invitation' : 'Invitation sent') : 'Live trade')
      hide('tradeFind', !!invite)
      hide('tradeInvitation', !invite)
      hide('tradeAccept', !invite?.incoming)
      text('tradeDecline', invite?.incoming ? 'Decline' : 'Cancel invitation')
      text('tradeMessage', invite ? (invite.incoming ? invite.peer + ' wants to trade with you.' :
        'Waiting for ' + invite.peer + ' to join…') : 'Exchange skins and account coins with another player in the FPS lobby.')
      status(!link.connected ? 'Connecting to trading…' : '')
    } else {
      const { peer, give, receive, confirmed, peerConfirmed } = state
      text('tradeKicker', review ? 'Final review' : 'Live trade')
      text('tradeTitle', peer)
      text('tradeMyBadge', confirmed ? 'Confirmed' : count(give))
      text('tradeOtherBadge', peerConfirmed ? 'Confirmed' : count(receive))
      hide('tradeFund', review)
      hide('tradePicker', review)
      text('tradeBalance', gold(inventory?.coins ?? 0))
      terms($('tradeGive'), give, !review)
      terms($('tradeReceive'), receive, false)
      if (!review) {
        coins.max = String(inventory?.coins ?? 0)
        picker()
      }
      const warnings = Object.entries(give.items).flatMap(([id, qty]) => {
        const skin = skinById(id)!
        return inventory && inventory.equipped[skin.weapon] === id && inventory.owned[id] === qty && !receive.items[id]
          ? [skin.name] : []
      })
      hide('tradeWarning', !warnings.length)
      text('tradeWarning', 'Last equipped copy of ' + warnings.join(', ') + '. The default finish will be restored.')
      pictures.load()
    }
    updateButtons()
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
    busy = false
    if (m.t === 'error') {
      if (dialog.open) { render(); status(m.message) }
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
      if (first || revised) review = false
      if (first) holder.scrollLeft = 0
      if (first || state?.give.coins !== m.give.coins) coins.value = String(m.give.coins)
      state = m
      invite = undefined
      render()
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
