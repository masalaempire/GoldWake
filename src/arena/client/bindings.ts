export const KEYBINDS = 'gw:fps:keybinds:v1'
export const groups = [
  { name: 'Movement', rows: [
    ['forward', 'Move forward', 'KeyW', ''],
    ['back', 'Move backward', 'KeyS', ''],
    ['left', 'Strafe left', 'KeyA', ''],
    ['right', 'Strafe right', 'KeyD', ''],
    ['jump', 'Jump / spectate', 'Space', ''],
    ['sprint', 'Sprint', 'Shift', ''],
    ['crouch', 'Crouch', 'KeyC', 'Control'],
  ] },
  { name: 'Combat', rows: [
    ['fire', 'Fire / use', 'Mouse0', 'KeyF'],
    ['scope', 'Rifle scope', 'Mouse2', 'KeyQ'],
    ['reload', 'Reload / reset Parkour run', 'KeyR', ''],
    ['use', 'Plant / defuse / pick up charge', 'KeyE', ''],
    ['dropCharge', 'Drop objective charge', 'KeyH', ''],
    ['lookUp', 'Look up', 'ArrowUp', ''],
    ['lookDown', 'Look down', 'ArrowDown', ''],
    ['turnLeft', 'Turn left', 'ArrowLeft', ''],
    ['turnRight', 'Turn right', 'ArrowRight', ''],
  ] },
  { name: 'Weapons', rows: [
    ['slot1', 'Primary weapon', 'Digit1', ''],
    ['slot2', 'Sidearm', 'Digit2', ''],
    ['slot3', 'Knife', 'Digit3', ''],
    ['slot4', 'Powder bomb', 'Digit4', ''],
    ['slot5', 'Smoke flask', 'Digit5', ''],
    ['previous', 'Previous weapon', 'WheelUp', ''],
    ['next', 'Next weapon', 'WheelDown', ''],
    ['inspect', 'Inspect weapon', 'KeyV', ''],
  ] },
  { name: 'Match', rows: [
    ['buy', 'Buy weapons', 'KeyB', ''],
    ['score', 'Scoreboard', 'Tab', ''],
    ['chat', 'All chat', 'Enter', ''],
    ['team', 'Team chat', 'KeyT', ''],
    ['invite', 'Copy invite', 'KeyI', ''],
    ['start', 'Start game / spectate Parkour', 'KeyG', ''],
    ['pause', 'Menu', 'KeyP', ''],
  ] },
] as const
export type Action = typeof groups[number]['rows'][number][0]
export type Column = 0 | 1
type Pair = [string, string]
const all = groups.flatMap(group => [...group.rows])
const names = new Map<Action, string>(all.map(([action, name]) => [action, name]))
export const slotActions = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5'] as const

// Use physical keyboard codes so a layout change never turns a binding
// into a different key. Either side of Shift and Ctrl works by default.
export function physicalKey(code: string) {
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift'
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Control'
  return code
}
const labels: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5',
  WheelUp: 'Wheel up', WheelDown: 'Wheel down', Control: 'Ctrl', Shift: 'Shift', Space: 'Space', Enter: 'Enter',
  Tab: 'Tab', CapsLock: 'Caps lock', PageUp: 'Page up', PageDown: 'Page down', Home: 'Home', End: 'End',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowRight: 'Right', ArrowLeft: 'Left', Insert: 'Insert',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Backslash: '\\', Backquote: '`', IntlBackslash: 'Intl \\',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
}
export function bindable(code: string) {
  return Object.hasOwn(labels, code) || /^(Key[A-Z]|Digit\d|Numpad\d|F[1-9]|F1[0-2])$/.test(code)
}
export function keyName(code: string) {
  return code ? labels[code] ?? code.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ') : '—'
}
// The belt leaves room for just a few characters above each weapon.
const shortNames: Record<string, string> = {
  Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', Mouse3: 'M4', Mouse4: 'M5',
  WheelUp: 'Wh ↑', WheelDown: 'Wh ↓', CapsLock: 'Caps', PageUp: 'PgUp', PageDown: 'PgDn',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Insert: 'Ins',
  NumpadEnter: 'N↵', IntlBackslash: '\\',
}

export class Bindings {
  private keys = new Map<Action, Pair>()
  private owners = new Map<string, Action>()
  revision = 0
  constructor(raw?: string | null) { this.restore(raw) }
  restore(raw?: string | null) {
    let saved: Partial<Record<Action, Pair>> = {}
    if (raw) {
      try { saved = JSON.parse(raw) ?? {} } catch { /* Use defaults if the saved data is unreadable. */ }
    }
    const previous = new Set<string>()
    for (const [action] of all) {
      const pair = saved[action]
      if (Array.isArray(pair)) for (const code of pair) if (typeof code === 'string' && code) previous.add(code)
    }
    this.keys.clear()
    this.owners.clear()
    for (const [action, , primary, secondary] of all) {
      const added = action === 'use' || action === 'dropCharge' || action === 'inspect'
      const pair = saved[action] ?? [primary, secondary].map(code => added && previous.has(code) ? '' : code)
      if (!Array.isArray(pair) || pair.length !== 2) { this.restore(); return }
      for (const code of pair) {
        if (typeof code !== 'string' || (code && (!bindable(code) || this.owners.has(code)))) { this.restore(); return }
        if (code) this.owners.set(code, action)
      }
      this.keys.set(action, [pair[0], pair[1]])
    }
    this.revision++
  }
  serialize() { return JSON.stringify(Object.fromEntries(this.keys)) }
  action(code: string) { return this.owners.get(physicalKey(code)) }
  pair(action: Action): readonly [string, string] { return this.keys.get(action)! }
  label(action: Action) {
    const [main, alt] = this.pair(action)
    return keyName(main || alt)
  }
  compact(action: Action) {
    const [main, alt] = this.pair(action), code = main || alt
    return shortNames[code] ?? keyName(code).replace(/^Num /, 'N')
  }
  describe(action: Action) { return this.pair(action).filter(Boolean).map(keyName).join(' / ') || 'Unbound' }
  assign(action: Action, column: Column, code: string) {
    if (code && !bindable(code)) return
    const pair = this.keys.get(action)!, old = pair[column]
    if (old === code) return
    const other = this.owners.get(code)
    // A physical input belongs to exactly one slot. If it is occupied,
    // put the displaced binding there so remapping WASD can be done in place.
    if (old) this.owners.delete(old)
    if (other) {
      const target = this.keys.get(other)!
      target[target.indexOf(code)] = old
      if (old) this.owners.set(old, other)
    }
    pair[column] = code
    if (code) this.owners.set(code, action)
    this.revision++
    if (other && old) return 'Swapped ' + keyName(old) + ' and ' + keyName(code) + '.'
    if (other) return 'Moved ' + keyName(code) + ' from ' + names.get(other) + ' to ' + names.get(action) + '.'
    return code ? names.get(action) + ' bound to ' + keyName(code) + '.' : 'Cleared ' + keyName(old) + '.'
  }
}
