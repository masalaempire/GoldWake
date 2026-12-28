import { counters, MAX_PASSWORD, MAX_TOTAL, type AdminAccess, type AdminTarget, type Totals } from '../shared/account.ts'
import { icon } from './icons.ts'

const labels = { coins: 'Coins', kills: 'Kills', deaths: 'Deaths', assists: 'Assists', headshots: 'Headshots' }
const count = (n: number) => n.toLocaleString('en-US')
const changes = (before: Totals, after: Totals) => counters.filter(field => before[field] !== after[field])
  .map(field => labels[field] + ' ' + count(before[field]) + ' → ' + count(after[field]))
type Post = <T>(action: string, body?: object) => Promise<T>

// Mounted only for the owner. The unlock proof lives in this instance until
// closing, locking or expiry. The Worker checks it alongside the login cookie.
export function adminPanel(dialog: HTMLDialogElement, owner: string, post: Post, back: () => void, refresh: () => void) {
  const root = document.createElement('section')
  root.id = 'accountAdmin'
  const amount = (field: keyof Totals) => `<input id="edit-${field}" type="number" inputmode="numeric"
    required min="0" max="${MAX_TOTAL}" step="1" autocomplete="off">`
  root.innerHTML = `
    <form id="adminUnlock" method="post">
      <p>Enter your password to manage player accounts. The panel locks after five minutes.</p>
      <input id="adminIdentity" name="username" autocomplete="username" readonly hidden>
      <label>Current password<input type="password" id="adminPassword" name="password"
        autocomplete="current-password" maxlength="${MAX_PASSWORD * 2}" required></label>
      <button class="adminPrimary primary" type="submit">Unlock panel</button>
    </form>
    <div id="adminWorkspace" hidden>
      <form id="adminSearch" method="post" autocomplete="off">
        <input id="adminQuery" aria-label="Player username" placeholder="Username" maxlength="36"
          autocapitalize="none" spellcheck="false" required>
        <button>Find</button><button type="button" id="adminSelf">My account</button>
      </form>
      <div class="adminPlayer"><span>${icon('account')}<strong id="adminTarget"></strong></span>
        <button id="adminReload">Reload player</button></div>
      <form id="adminEditor" method="post">
        <div class="adminBalance">
          <div>${icon('coin')}<span>Account coins</span><output id="balancePreview" for="edit-coins coinMode"></output></div>
          <div><select id="coinMode" aria-label="Coin action">
            <option value="set">Set balance</option><option value="add">Add coins</option><option value="remove">Remove coins</option>
          </select><label>${amount('coins')}</label></div>
        </div>
        <div class="adminStats">${counters.slice(1).map(k => `<label>${labels[k]}${amount(k)}</label>`).join('')}</div>
        <div id="adminRatios"></div>
        <button class="adminPrimary primary" type="submit" id="adminReview">Review changes</button>
      </form>
      <section id="adminConfirm" hidden>
        <p>Review these changes before saving.</p>
        <ul id="adminDiff"></ul>
        <div><button id="adminCancel">Back to editing</button><button id="adminSave" class="adminPrimary primary">Save changes</button></div>
      </section>
      <details id="adminHistory"><summary>Recent edits</summary><div id="adminLog"></div></details>
    </div>
    <p id="adminStatus" role="status"></p>
    <div class="adminFoot"><button id="adminBack">Back to profile</button><span id="adminTime"></span></div>`
  dialog.insertBefore(root, dialog.querySelector('#accountStatus'))
  const get = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!
  const input = (id: string) => get<HTMLInputElement>(id)
  const form = (id: string) => get<HTMLFormElement>(id)
  const login = form('adminUnlock'), workspace = get('adminWorkspace')
  const password = input('adminPassword'), query = input('adminQuery')
  const mode = get<HTMLSelectElement>('coinMode'), coins = input('edit-coins')
  const status = get('adminStatus'), editor = form('adminEditor'), review = get('adminConfirm')
  const history = get<HTMLDetailsElement>('adminHistory')
  input('adminIdentity').value = owner
  coins.setAttribute('aria-label', 'Coin amount')
  let proof = '', generation = 0, timer = 0, deadline = 0
  let target: AdminTarget | undefined, pending: Totals | undefined
  function message(value: string, success = false) {
    status.textContent = value
    status.classList.toggle('saved', success)
    if (value) status.scrollIntoView({ block: 'nearest' })
  }
  function revoke(token: string) {
    if (token) void post('admin/lock', { proof: token }).catch(() => {})
  }
  function lock() {
    generation++
    clearInterval(timer)
    revoke(proof)
    proof = ''
    pending = target = undefined
    dialog.classList.remove('adminWide')
    root.inert = false
    login.hidden = false
    workspace.hidden = true
    for (const f of [login, editor, form('adminSearch')]) f.reset()
    for (const id of ['adminLog', 'adminTarget', 'adminTime', 'adminDiff', 'balancePreview', 'adminRatios'])
      get(id).replaceChildren()
  }
  function clock() {
    const left = Math.ceil((deadline - Date.now()) / 1000)
    if (left <= 0) {
      lock()
      message('Panel locked. Enter your password to continue.')
      password.focus()
      return
    }
    get('adminTime').textContent = 'Locks in ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
  }
  function values() {
    const result = {} as Totals
    for (const field of counters) result[field] = input('edit-' + field).valueAsNumber
    if (mode.value !== 'set') result.coins = target!.profile.coins + result.coins * (mode.value === 'add' ? 1 : -1)
    return result
  }
  function preview() {
    if (!target) return
    const draft = values(), old = target.profile
    const valid = counters.every(k => Number.isSafeInteger(draft[k]) && draft[k] >= 0 && draft[k] <= MAX_TOTAL)
    get('balancePreview').textContent = count(old.coins) + (old.coins !== draft.coins && Number.isFinite(draft.coins)
      ? ' → ' + count(draft.coins) : '')
    const ratio = draft.deaths ? (draft.kills / draft.deaths).toFixed(2) : draft.kills ? '∞' : '—'
    const heads = draft.kills ? Math.round(100 * draft.headshots / draft.kills) + '%' : '—'
    get('adminRatios').textContent = valid ? 'K/D ' + ratio + '   ·   Headshots ' + heads : ''
    get<HTMLButtonElement>('adminReview').disabled = !changes(old, draft).length
  }
  function editing(edit: boolean) {
    editor.hidden = !edit
    review.hidden = edit
    form('adminSearch').hidden = !edit
    get('adminReload').hidden = !edit
    history.hidden = !edit
    if (edit) pending = undefined
  }
  function display(next: AdminTarget) {
    target = next
    const user = next.profile
    login.hidden = true
    workspace.hidden = false
    dialog.classList.add('adminWide')
    editing(true)
    query.value = ''
    get('adminTarget').textContent = user.username + (user.username === owner ? ' · You' : '')
    mode.value = 'set'
    for (const field of counters) input('edit-' + field).value = String(user[field])
    preview()
    history.open = false
    const log = get('adminLog')
    log.replaceChildren()
    if (!next.history.length) log.textContent = 'No admin edits yet.'
    for (const entry of next.history) {
      const row = document.createElement('p'), time = document.createElement('time')
      time.textContent = new Date(entry.at).toLocaleString()
      row.append(time, changes(entry.previous, entry.updated).join(' · '))
      log.append(row)
    }
    dialog.scrollTop = 0
  }
  async function run<T>(action: string, body: object, complete: (data: T) => void) {
    if (root.inert) return
    const id = generation
    root.inert = true
    message(action === 'save' ? 'Saving…' : 'Checking…')
    try {
      const data = await post<T>('admin/' + action, { ...body, proof })
      if (id !== generation) {
        if (action === 'unlock') revoke((data as AdminAccess).proof)
        return
      }
      root.inert = false
      message('')
      complete(data)
    } catch (error) {
      if (id !== generation) return
      root.inert = false
      const code = (error as { status?: number }).status
      if (code === 403) lock()
      else if (action === 'save') editing(true)
      message(error instanceof Error ? error.message : 'Could not complete the request.')
      if (!login.hidden) password.focus()
    }
  }
  login.onsubmit = e => {
    e.preventDefault()
    const value = password.value
    password.value = ''
    const start = Date.now()
    void run<AdminAccess>('unlock', { password: value }, data => {
      proof = data.proof
      deadline = start + data.validFor
      display(data.target)
      timer = window.setInterval(clock, 1000)
      clock()
      query.focus({ preventScroll: true })
    })
  }
  const lookup = (username: string) => run<AdminTarget>('lookup', { username }, display)
  form('adminSearch').onsubmit = e => { e.preventDefault(); void lookup(query.value) }
  get('adminSelf').onclick = () => void lookup(owner)
  get('adminReload').onclick = () => { if (target) void lookup(target.profile.username) }
  mode.onchange = () => {
    coins.value = mode.value === 'set' ? String(target!.profile.coins) : '0'
    coins.select()
    preview()
  }
  editor.oninput = () => { message(''); preview() }
  editor.onsubmit = e => {
    e.preventDefault()
    if (!target || root.inert) return
    const draft = values()
    if (draft.coins < 0 || draft.coins > MAX_TOTAL) return message('The new balance must be between 0 and 2,147,483,647 coins.')
    if (draft.headshots > draft.kills) return message('Headshots cannot exceed kills.')
    const diff = changes(target.profile, draft)
    if (!diff.length) return
    pending = draft
    get('adminDiff').replaceChildren(...diff.map(line => {
      const item = document.createElement('li')
      item.textContent = line
      return item
    }))
    editing(false)
    message('')
    get('adminCancel').focus()
  }
  get('adminCancel').onclick = () => { editing(true); message(''); coins.focus() }
  get('adminSave').onclick = () => {
    if (!target || !pending) return
    const username = target.profile.username
    void run<AdminTarget>('save', { username, version: target.version, values: pending }, saved => {
      display(saved)
      message('Saved changes for ' + saved.profile.username + '.', true)
      if (username === owner) refresh()
    })
  }
  get('adminBack').onclick = back
  password.focus()
  dialog.scrollTop = 0
  return { dispose() { lock(); root.remove() } }
}
