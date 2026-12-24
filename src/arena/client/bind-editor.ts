import { KEYBINDS, bindable, groups, keyName, physicalKey, type Action, type Bindings, type Column } from './bindings.ts'
import { $, hide, text } from './ui.ts'

const intro = 'Select a binding to change it. Keys already in use swap places.'
const columns = ['Primary', 'Alternate']
type Target = { action: Action; column: Column; button: HTMLButtonElement }

export function bindEditor(bindings: Bindings, changed: () => void) {
  const dialog = $<HTMLDialogElement>('bindingDialog')
  const rows = $('bindRows'), tabs = $('bindGroups')
  const undo = $<HTMLButtonElement>('undoBind')
  const history: string[] = []
  let listening: Target | undefined
  let slots: Target[] = []
  let swallowClick = false

  function display(message = intro) {
    for (const { action, column, button } of slots) {
      const code = bindings.pair(action)[column]
      const active = listening?.button === button
      button.textContent = active ? 'Press a key…' : keyName(code)
      button.setAttribute('aria-description', active ? 'Press a key, click or scroll.' : code ? keyName(code) : 'Unbound')
      button.setAttribute('aria-pressed', String(active))
      button.classList.toggle('empty', !code)
      button.title = active ? 'Listening for input' : code ? keyName(code) : 'Assign a binding'
    }
    undo.disabled = !history.length
    hide('cancelBind', !listening)
    text('bindStatus', message)
  }
  function save(message: string, before?: string) {
    if (before) {
      history.push(before)
      if (history.length > 32) history.shift()
    }
    try { localStorage.setItem(KEYBINDS, bindings.serialize()) }
    catch { message += ' Saved for this session only.' }
    changed()
    display(message)
  }
  function cancel() {
    listening = undefined
    display()
  }
  function capture(code: string) {
    if (!listening) return
    if (code && !bindable(code)) return display('That key is unavailable. Try another, or press Esc to cancel.')
    const before = bindings.serialize()
    const message = bindings.assign(listening.action, listening.column, code)
    listening = undefined
    if (message) save(message, before)
    else display()
  }
  function section(index: number) {
    listening = undefined
    slots = []
    for (const [i, tab] of [...tabs.children].entries()) tab.setAttribute('aria-pressed', String(i === index))
    rows.replaceChildren()
    for (const [action, title] of groups[index].rows) {
      const row = document.createElement('div')
      row.className = 'bindRow'
      const label = document.createElement('span')
      label.textContent = title
      if (action === 'pause') label.append(' (+ Esc)')
      row.append(label)
      for (const column of [0, 1] as const) {
        const button = document.createElement('button')
        button.dataset.bind = action
        button.setAttribute('aria-label', title + ' · ' + columns[column])
        const target = { action, column, button }
        slots.push(target)
        button.onclick = () => {
          listening = target
          button.focus()
          display('Press a key, click a mouse button or scroll. Backspace clears. Esc cancels.')
        }
        row.append(button)
      }
      rows.append(row)
    }
    rows.scrollTop = 0
    display()
  }
  groups.forEach(({ name }, i) => {
    const tab = document.createElement('button')
    tab.textContent = name
    tab.onclick = () => section(i)
    tabs.append(tab)
  })
  $('editBinds').onclick = () => {
    section(0)
    dialog.showModal()
    $('pause').classList.add('editing')
  }
  $('cancelBind').onclick = cancel
  $('resetBinds').onclick = () => {
    listening = undefined
    const before = bindings.serialize()
    bindings.restore()
    save('Default bindings restored.', before !== bindings.serialize() ? before : undefined)
  }
  undo.onclick = () => {
    const previous = history.pop()
    if (!previous) return
    listening = undefined
    bindings.restore(previous)
    save('Last change undone.')
  }
  $('doneBinds').onclick = $('closeBinds').onclick = () => dialog.close()
  dialog.onclose = () => {
    listening = undefined
    $('pause').classList.remove('editing')
    $('editBinds').focus({ preventScroll: true })
  }
  dialog.oncancel = e => {
    if (listening) { e.preventDefault(); cancel() }
  }
  // Keep the entire modal isolated from match hotkeys, even between
  // captures. Esc first cancels a pending input, then returns to Settings.
  dialog.addEventListener('keydown', e => {
    e.stopPropagation()
    if (!listening) return
    e.preventDefault()
    if (e.repeat || e.isComposing || e.metaKey || e.altKey) return
    if (e.code === 'Escape') return cancel()
    capture(e.code === 'Backspace' || e.code === 'Delete' ? '' : physicalKey(e.code))
  })
  dialog.addEventListener('keyup', e => e.stopPropagation())
  dialog.addEventListener('mousedown', e => {
    swallowClick = false
    if (!listening) return
    const target = e.target instanceof Element ? e.target.closest('button') : null
    if (e.button === 0 && target && target !== listening.button) return
    e.preventDefault()
    swallowClick = true
    capture('Mouse' + e.button)
  })
  // A click after the capturing mousedown would immediately re-arm it.
  dialog.addEventListener('click', e => {
    if (swallowClick && e.detail) { e.preventDefault(); e.stopPropagation() }
    swallowClick = false
  }, true)
  dialog.oncontextmenu = dialog.onauxclick = e => e.preventDefault()
  dialog.addEventListener('mouseup', e => { if (e.button >= 3) e.preventDefault() })
  dialog.addEventListener('wheel', e => {
    if (!listening || !e.deltaY) return
    e.preventDefault()
    capture(e.deltaY < 0 ? 'WheelUp' : 'WheelDown')
  }, { passive: false })
  window.addEventListener('blur', () => { if (listening) cancel() })
  return dialog
}
