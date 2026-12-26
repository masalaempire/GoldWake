import { choices, names, onReload, presetOf, presets, save, type Graphics, type Preset } from './graphics.ts'
import { $ } from './ui.ts'

/** The preset picker and one control per effect, kept in step with each other. */
export function graphicsMenu(graphics: Graphics, apply: () => void) {
  const preset = $<HTMLSelectElement>('quality'), box = $('graphicsOptions'), note = $('graphicsReload')
  const started = { ...graphics }, controls = new Map<keyof Graphics, HTMLSelectElement>()
  function show() {
    preset.value = presetOf(graphics) ?? 'custom'
    for (const [key, control] of controls) control.value = String(graphics[key])
    note.hidden = !onReload.some(key => started[key] !== graphics[key])
  }
  function commit() {
    save(graphics)
    show()
    apply()
  }
  for (const key of Object.keys(choices) as (keyof Graphics)[]) {
    const label = document.createElement('label'), control = document.createElement('select')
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
  $('graphicsRestart').onclick = () => location.reload()
  show()
}
