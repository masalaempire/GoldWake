import { choices, names, onReload, presetOf, presets, save, startup, type Graphics, type Preset } from './graphics.ts'
import { $ } from './ui.ts'

/** The preset picker and one control per effect, kept in step with each other. */
export function graphicsMenu(graphics: Graphics, apply: () => void, inGame: () => boolean) {
  const preset = $<HTMLSelectElement>('quality'), box = $('graphicsOptions'), note = $('graphicsReload')
  const restart = $<HTMLButtonElement>('graphicsRestart'), message = $('graphicsMessage')
  const controls = new Map<keyof Graphics, HTMLSelectElement>()
  function refreshReload() {
    note.hidden = !onReload.some(key => startup[key] !== graphics[key])
    const playing = inGame()
    restart.hidden = restart.disabled = playing
    const hint = playing ? 'Saved. Reload from the lobby after the match. Reloading a Local Wi-Fi host ends the room.'
      : 'Reload to apply the remaining changes.'
    if (message.textContent !== hint) message.textContent = hint
  }
  function show() {
    preset.value = presetOf(graphics) ?? 'custom'
    for (const [key, control] of controls) control.value = String(graphics[key])
    refreshReload()
  }
  function commit() {
    save(graphics)
    show()
    apply()
  }
  for (const key of Object.keys(choices) as (keyof Graphics)[]) {
    const label = document.createElement('label'), control = document.createElement('select')
    control.id = 'graphics-' + key
    label.textContent = names[key]
    for (const [value, text] of choices[key]) control.add(new Option(text, String(value)))
    control.onchange = () => {
      Object.assign(graphics, { [key]: Number(control.value) })
      commit()
    }
    label.append(control)
    box.append(label)
    controls.set(key, control)
  }
  preset.onchange = () => {
    const chosen = presets[preset.value as Preset]
    if (chosen) Object.assign(graphics, chosen)
    commit()
  }
  restart.onclick = () => {
    if (!inGame() && !note.hidden) location.reload()
  }
  show()
  return refreshReload
}
