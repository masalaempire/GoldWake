import { COINS_PER_KILL, MAX_PASSWORD, MIN_PASSWORD, TERMS_VERSION, USERNAME_HINT, type AccountState } from '../shared/account.ts'
import { icon } from './icons.ts'
import { cleanName } from '../shared/protocol.ts'
import { adminPanel } from './admin.ts'

type Page = 'login' | 'register' | 'profile' | 'password' | 'delete'
const count = (n: number) => n.toLocaleString('en-US')
export const coinsLabel = (n: number) => count(n) + (n === 1 ? ' coin' : ' coins')
const unavailable = 'Could not reach accounts. Try again or play as a guest.'

async function request<T>(action = '', body?: object): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), action === 'ticket' ? 3200 : 10000)
  try {
    const res = await fetch('/api/account' + (action ? '/' + action : ''), {
      signal: controller.signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
      ...(action && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    }).catch(() => { throw Error(unavailable) })
    const data = await res.json().catch(() => { throw Error(unavailable) })
    if (!res.ok) throw Object.assign(Error(data.error ?? unavailable), { status: res.status })
    return data
  } finally { clearTimeout(timer) }
}

// The same account menu lives in both online lobbies. No credentials or
// profile totals are read from browser storage or sent to a local game.
export function accountMenu(input: HTMLInputElement, onChange?: (state: AccountState, sessionChanged: boolean) => void) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T
  const handle = input.closest('label')!
  const roll = handle.querySelector('button')
  const badge = document.createElement('i')
  badge.className = 'nameBadge'
  input.after(badge)
  const guestLabel = input.getAttribute('aria-label')!
  let guest = input.value, known = false
  function displayName(username?: string) {
    if (!input.readOnly) {
      guest = input.value
      if (username && cleanName(guest).toLowerCase() === username.toLowerCase()) {
        const saved = localStorage.getItem('gw:name') ?? ''
        guest = cleanName(saved).toLowerCase() === username.toLowerCase() ? '' : saved
      }
    }
    input.readOnly = !!username
    input.value = username ?? guest
    input.setAttribute('aria-label', username ? 'Account username' : guestLabel)
    handle.title = username ? 'Your account username is your player name.' : ''
    handle.querySelector('[data-icon]')!.innerHTML = icon(username ? 'account' : 'name')
    if (roll) roll.hidden = !!username
    badge.textContent = username ? 'Account' : 'Guest'
  }
  displayName()
  const button = get<HTMLButtonElement>('account')
  button.innerHTML = icon('account') + '<span id="accountLabel">Sign in</span>' +
    '<span id="accountBalance" hidden>' + icon('coin') + '<span id="accountCoins"></span></span>'
  button.hidden = false
  const dialog = document.createElement('dialog')
  dialog.id = 'accountDialog'
  dialog.setAttribute('aria-labelledby', 'accountTitle')
  dialog.innerHTML = `
    <div class="accountHead"><img src="/mark.svg" alt="" width="36" height="36">
      <div><span id="accountKicker"></span><h2 id="accountTitle"></h2></div>
      <button id="accountClose" aria-label="Close account">${icon('cross')}</button>
    </div>
    <section id="career" hidden>
      <div class="accountWallet">${icon('coin')}<strong id="accountWallet"></strong><span>Account balance</span></div>
      <dl id="careerStats"></dl>
      <p>Earn <b>${coinsLabel(COINS_PER_KILL)}</b> per kill in public and private online FPS matches with standard rules. Warm-up and custom games don’t count.</p>
      <div class="accountActions"><button id="changePassword">Change password</button><button id="deleteAccount">Delete account</button><button id="signOut">Sign out</button></div>
      <div id="termsReview" hidden><p>Our <a href="/legal/terms.html" target="_blank" rel="noopener">Terms</a> and <a href="/legal/privacy.html" target="_blank" rel="noopener">Privacy Notice</a> are new or have changed. Please read them. To keep using your account, accept them. You can delete your account instead.</p><button id="acceptTerms">I am 16 or older and I agree to the Terms</button></div>
    </section>
    <form id="accountForm" method="post">
      <p id="accountIntro"></p>
      <label id="usernameField">Username<input id="accountName" name="username" autocomplete="username"
        autocapitalize="none" spellcheck="false" maxlength="36" required><span id="usernameHint">${USERNAME_HINT}</span></label>
      <label><span id="passwordLabel">Password</span><input type="password" name="password" id="accountPassword"
        autocomplete="current-password" maxlength="${MAX_PASSWORD * 2}" required></label>
      <label id="newField" hidden>New password<input type="password" id="newPassword" name="newPassword"
        autocomplete="new-password" maxlength="${MAX_PASSWORD * 2}"></label>
      <span id="passwordHint">Use ${MIN_PASSWORD}–${MAX_PASSWORD} characters. There’s no email reset, so keep your password safe.</span>
      <label id="confirmField" hidden>Confirm password<input type="password" id="confirmPassword"
        autocomplete="new-password" maxlength="${MAX_PASSWORD * 2}"></label>
      <label id="termsField" hidden><input type="checkbox" id="termsBox"><span>I am 16 or older and I agree to the <a href="/legal/terms.html" target="_blank" rel="noopener">Terms</a>. I have read the <a href="/legal/privacy.html" target="_blank" rel="noopener">Privacy Notice</a>.</span></label>
      <button id="accountSubmit" type="submit"></button>
      <div class="accountSwitch"><span id="switchPrompt"></span><button type="button" id="accountSwitch"></button></div>
    </form>
    <p id="accountStatus" role="status"></p>`
  document.body.append(dialog)
  const form = get<HTMLFormElement>('accountForm'), name = get<HTMLInputElement>('accountName')
  const password = get<HTMLInputElement>('accountPassword'), next = get<HTMLInputElement>('newPassword')
  const confirm = get<HTMLInputElement>('confirmPassword'), status = get('accountStatus')
  const submit = get<HTMLButtonElement>('accountSubmit')
  let page: Page = 'login', state: AccountState = { profile: null, beijing: false }
  let busy = false, version = 0, failed = false, asked = false
  let admin: ReturnType<typeof adminPanel> | undefined
  const text = (id: string, s: string) => { get(id).textContent = s }

  function leaveAdmin() {
    if (!admin) return
    admin.dispose()
    admin = undefined
  }
  const manage = document.createElement('button')
  manage.id = 'openAdmin'
  manage.innerHTML = icon('gear') + 'Admin panel' + icon('chevron')
  manage.onclick = () => {
    if (!state.profile?.admin || admin) return
    get('career').hidden = true
    text('accountKicker', 'Goldwake · Owner')
    text('accountTitle', 'Admin panel')
    status.textContent = ''
    admin = adminPanel(dialog, state.profile.username, request, () => {
      show('profile')
      manage.focus()
      void refresh()
    }, () => void refresh())
  }
  function display() {
    const user = state.profile
    if (user?.admin) {
      if (!manage.isConnected) get('career').querySelector('.accountActions')!.before(manage)
    } else manage.remove()
    text('accountLabel', user?.username ?? 'Sign in')
    button.classList.toggle('signedIn', !!user)
    get('accountBalance').hidden = !user
    text('accountCoins', user ? count(user.coins) : '')
    const label = user ? user.username + ' · ' + coinsLabel(user.coins) + ' · View profile' : 'Sign in or create an account'
    button.title = label
    button.setAttribute('aria-label', label)
    if (!user) {
      text('accountWallet', '')
      get('careerStats').replaceChildren()
      return
    }
    text('accountWallet', coinsLabel(user.coins))
    const { kills, deaths, assists, headshots } = user
    const stats = [
      ['K/D', deaths ? (kills / deaths).toFixed(2) : kills ? '∞' : '—'],
      ['Kills', count(kills)], ['Deaths', count(deaths)], ['Assists', count(assists)],
      ['Headshots', count(headshots)], ['Headshot %', kills ? Math.round(headshots / kills * 100) + '%' : '—'],
    ]
    get('careerStats').replaceChildren(...stats.map(([label, value]) => {
      const cell = document.createElement('div'), title = document.createElement('dt'), number = document.createElement('dd')
      title.textContent = label
      number.textContent = value
      cell.append(title, number)
      return cell
    }))
  }
  function show(which: Page) {
    leaveAdmin()
    page = which
    const profile = page === 'profile', register = page === 'register', changing = page === 'password', erasing = page === 'delete'
    const title = profile ? state.profile!.username : changing ? 'Change password' : erasing ? 'Delete account' : register ? 'Create account' : 'Sign in'
    text('accountKicker', profile ? 'FPS career' : 'Goldwake account')
    text('accountTitle', title)
    get('career').hidden = !profile
    form.hidden = profile
    get('termsField').hidden = !register
    get<HTMLInputElement>('termsBox').required = register
    get<HTMLInputElement>('termsBox').checked = false
    get('termsReview').hidden = !state.profile?.review
    text('accountIntro', erasing ? 'This permanently erases your username, stats, coins, finishes and history. It cannot be undone.' : changing ? 'Changing your password signs you out on other devices.' :
      'Other players see your username. Sign in to save FPS stats and earn coins.')
    get('usernameField').hidden = changing || erasing
    name.disabled = changing || erasing
    get('usernameHint').hidden = !register
    text('passwordLabel', changing ? 'Current password' : 'Password')
    password.autocomplete = register ? 'new-password' : 'current-password'
    next.required = changing
    get('newField').hidden = !changing
    confirm.required = changing || register
    get('confirmField').hidden = get('passwordHint').hidden = !confirm.required
    password.value = next.value = confirm.value = ''
    text('accountSubmit', changing ? 'Save password' : title)
    text('switchPrompt', changing || erasing ? '' : register ? 'Already have an account?' : 'New to Goldwake?')
    text('accountSwitch', changing || erasing ? 'Back to profile' : register ? 'Sign in' : 'Create account')
    status.textContent = failed ? unavailable : ''
    if (dialog.open) (profile ? get('accountClose') : changing || erasing ? password : name).focus({ preventScroll: true })
    dialog.scrollTop = 0
  }
  function apply(data: AccountState, changed = false) {
    const previous = state.profile?.username
    state = data
    failed = false
    const sessionChanged = changed || (known && previous !== state.profile?.username)
    known = true
    if (previous !== state.profile?.username) displayName(state.profile?.username)
    display()
    if (dialog.open && !busy && (previous !== state.profile?.username || (admin && !state.profile?.admin)))
      show(state.profile ? 'profile' : 'login')
    if (status.textContent === unavailable) status.textContent = ''
    onChange?.(state, sessionChanged)
    // Ask once per visit. The profile keeps the notice until it is answered.
    if (state.profile?.review && !asked && !dialog.open && button.offsetWidth) {
      asked = true
      show('profile')
      dialog.showModal()
    }
  }
  async function refresh() {
    if (busy) return
    const check = ++version
    try {
      const data = await request<AccountState>()
      if (version === check) apply(data)
    } catch {
      if (version === check) {
        failed = true
        if (dialog.open) status.textContent = unavailable
      }
    }
  }
  async function change(action: Exclude<Page, 'profile'> | 'logout' | 'accept', body?: object) {
    if (busy) return
    busy = true
    version++
    status.textContent = ''
    form.inert = get('career').inert = true
    button.disabled = true
    submit.textContent = 'Saving…'
    try {
      const data = await request<AccountState>(action, body)
      apply(data, true)
      form.reset()
      if (action === 'logout' || action === 'delete') dialog.close()
      else {
        show('profile')
        if (action === 'password') status.textContent = 'Password updated.'
        if (action === 'accept') status.textContent = 'Thank you. Your choice is saved.'
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : unavailable
      submit.textContent = action === 'password' ? 'Save password' : get('accountTitle').textContent
    } finally {
      busy = false
      button.disabled = false
      form.inert = get('career').inert = false
    }
  }
  button.onclick = () => {
    show(state.profile ? 'profile' : 'login')
    dialog.showModal()
    if (!state.profile) name.focus()
    void refresh()
  }
  function closeDialog() {
    leaveAdmin()
    dialog.close()
  }
  get('accountClose').onclick = closeDialog
  dialog.oncancel = () => leaveAdmin()
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closeDialog()
  })
  dialog.onclose = () => { if (!dialog.open) { leaveAdmin(); form.reset() } }
  window.addEventListener('pagehide', () => { if (admin) closeDialog() })
  get('accountSwitch').onclick = () => show(page === 'password' || page === 'delete' ? 'profile' : page === 'register' ? 'login' : 'register')
  get('changePassword').onclick = () => show('password')
  get('deleteAccount').onclick = () => show('delete')
  get('acceptTerms').onclick = () => void change('accept', { terms: TERMS_VERSION })
  get('signOut').onclick = () => void change('logout')
  form.onsubmit = e => {
    e.preventDefault()
    if (page === 'profile') return
    if (confirm.required && confirm.value !== (page === 'password' ? next.value : password.value)) {
      status.textContent = 'Passwords don’t match.'
      confirm.focus()
      return
    }
    void change(page, page === 'password' ? { password: password.value, newPassword: next.value } :
      page === 'delete' ? { password: password.value } :
      { username: name.value, password: password.value, ...(page === 'register' && { terms: TERMS_VERSION }) })
  }
  display()
  const ready = refresh()
  window.addEventListener('focus', () => { if (button.offsetWidth || dialog.open) void refresh() })
  return {
    ready,
    get user() { return state.profile },
    get beijing() { return state.beijing },
    balance(username: string, coins: number) {
      if (state.profile?.username !== username || state.profile.coins === coins) return
      state.profile.coins = coins
      display()
    },
    refresh,
    async playTicket() {
      await ready
      if (!state.profile) return
      if (!state.beijing) throw Error('Beijing cannot verify your account right now. Choose NEA or try again.')
      try { return (await request<{ticket: string}>('ticket')).ticket }
      catch (e) {
        if ((e as {status?: number}).status === 401) throw Error('Please sign in again.')
        throw Error('Beijing could not verify your account. Try again or choose NEA.')
      }
    },
  }
}
