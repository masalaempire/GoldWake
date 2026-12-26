import test from 'node:test'
import assert from 'node:assert/strict'
import { Bindings, bindable, groups, keyName, physicalKey, slotActions } from '../src/arena/client/bindings.ts'

test('default FPS controls have unique inputs and cover every action', () => {
  const keys = new Bindings(), used = new Set<string>()
  for (const { rows } of groups) {
    for (const [action, , main, alt] of rows) {
      assert.deepEqual(keys.pair(action), [main, alt])
      for (const code of [main, alt].filter(Boolean)) {
        assert.ok(bindable(code))
        assert.equal(used.has(code), false)
        used.add(code)
        assert.equal(keys.action(code), action)
      }
    }
  }
  for (const [i, id] of slotActions.entries()) assert.equal(keys.action('Digit' + (i + 1)), id)
  assert.equal(keys.action('ShiftLeft'), 'sprint')
  assert.equal(keys.action('ShiftRight'), 'sprint')
  assert.equal(keys.action('ControlRight'), 'crouch')
  assert.equal(keys.describe('scope'), 'Right click / Q')
  assert.equal(keys.action('Mouse0'), 'fire')
  assert.equal(keys.action('KeyF'), 'fire')
  assert.equal(keys.action('KeyV'), 'inspect')
  assert.equal(keys.action('KeyI'), 'invite')
})

test('adding Inspect preserves a custom V assignment from a previous release', () => {
  const saved = JSON.parse(new Bindings().serialize())
  delete saved.inspect
  saved.reload = ['KeyV', 'KeyR']
  saved.buy = ['KeyN', '']
  const keys = new Bindings(JSON.stringify(saved))
  assert.equal(keys.action('KeyV'), 'reload')
  assert.equal(keys.action('KeyN'), 'buy')
  assert.equal(keys.describe('inspect'), 'Unbound')
  keys.assign('inspect', 0, 'KeyY')
  const again = new Bindings(keys.serialize())
  assert.equal(again.action('KeyY'), 'inspect')
  assert.equal(again.action('KeyV'), 'reload')
})

test('a conflict swaps inputs across actions or within the same pair', () => {
  const keys = new Bindings()
  keys.assign('forward', 0, 'KeyS')
  assert.equal(keys.action('KeyW'), 'back')
  assert.equal(keys.action('KeyS'), 'forward')
  keys.assign('scope', 0, 'KeyQ')
  assert.deepEqual(keys.pair('scope'), ['KeyQ', 'Mouse2'])
  assert.equal(keys.action('Mouse2'), 'scope')
  assert.equal(keys.action('KeyQ'), 'scope')
  keys.assign('sprint', 0, physicalKey('ControlLeft'))
  assert.equal(keys.action('ControlRight'), 'sprint')
  assert.equal(keys.action('ShiftRight'), 'crouch')
  assert.equal(keys.describe('crouch'), 'C / Shift')
})

test('an empty alternate takes ownership and clearing it releases the input', () => {
  const keys = new Bindings()
  keys.assign('jump', 1, 'WheelDown')
  assert.equal(keys.action('WheelDown'), 'jump')
  assert.equal(keys.describe('next'), 'Unbound')
  assert.equal(keys.label('next'), '—')
  keys.assign('jump', 0, '')
  assert.equal(keys.label('jump'), 'Wheel down')
  assert.equal(keys.action('Space'), undefined)
  keys.assign('jump', 1, '')
  assert.equal(keys.action('WheelDown'), undefined)
  assert.equal(keys.action(''), undefined)
})

test('binding changes round trip, undo and reset without changing other players', () => {
  const keys = new Bindings(), initial = keys.serialize()
  keys.assign('buy', 0, 'KeyN')
  keys.assign('fire', 1, 'Mouse4')
  keys.assign('slot1', 1, 'Numpad1')
  keys.assign('lookDown', 0, '')
  const saved = keys.serialize()
  const loaded = new Bindings(saved)
  assert.equal(loaded.serialize(), saved)
  assert.equal(loaded.action('KeyB'), undefined)
  assert.equal(loaded.action('KeyN'), 'buy')
  assert.equal(loaded.describe('fire'), 'Left click / Mouse 5')
  assert.equal(loaded.describe('slot1'), '1 / Num 1')
  assert.equal(loaded.compact('fire'), 'LMB')
  assert.equal(loaded.compact('next'), 'Wh ↓')
  assert.equal(loaded.action('ArrowDown'), undefined)
  loaded.restore()
  assert.equal(loaded.serialize(), initial)
  loaded.restore(saved)
  assert.equal(loaded.serialize(), saved)
  assert.equal(new Bindings().serialize(), initial)
})

test('reserved keys, unknown inputs and unchanged bindings leave settings untouched', () => {
  const keys = new Bindings(), initial = keys.serialize(), revision = keys.revision
  for (const code of ['Escape', 'Backspace', 'Delete', 'MetaLeft', 'Unidentified', 'constructor', 'Mouse5', 'KeyW']) {
    assert.equal(keys.assign('forward', 0, code), undefined)
  }
  assert.equal(keys.revision, revision)
  assert.equal(keys.serialize(), initial)
  assert.equal(keyName('Mouse1'), 'Middle click')
})

test('damaged, duplicated or invalid saved inputs cannot strand a player', () => {
  const defaults = new Bindings().serialize()
  for (const raw of ['{', 'null', '{"buy":1}', '{"buy":["KeyV"]}', '{"buy":["Escape",""]}',
    '{"buy":["Mouse0",""]}', '{"fire":["Mouse0","Mouse0"]}', '{"forward":["KeyY",""],"scope":[false,""]}']) {
    assert.equal(new Bindings(raw).serialize(), defaults)
  }
})
