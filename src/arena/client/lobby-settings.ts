import { WEAPONS, mapName, type ArenaMode } from '../catalog.ts'
import { defaults, formatRounds, halftime, loadouts, readRules, timers, type Rules } from '../rules.ts'
import { $, hide, text, time } from './ui.ts'

type Access = 'create' | 'host' | 'guest' | 'locked' | 'hidden'

export function lobbySettings(change: (rules: Rules) => void) {
  const select = (id: string) => $<HTMLSelectElement>(id)
  const map = select('arenaMap'), rounds = select('roundCount'), seconds = select('roundTime')
  const loadout = select('loadout'), damage = select('damageRule'), ammo = select('ammoRule')
  const speed = $<HTMLInputElement>('moveSpeed'), fields = $<HTMLFieldSetElement>('ruleFields')
  const panel = $<HTMLDetailsElement>('lobbySettings')
  let mode: ArenaMode = 'elimination', signature = ''
  rounds.add(new Option('', '0'))
  for (let n = 1; n <= 30; n++) rounds.add(new Option(formatRounds(mode, n), String(n)))
  for (const n of timers) seconds.add(new Option(time(n), String(n)))
  for (const id of loadouts) loadout.add(new Option(id === 'shop' ? 'Armory' : WEAPONS[id].name, id))
  speed.oninput = () => text('moveSpeedOut', speed.value + '×')
  fields.onchange = () => {
    const rules = readRules({ map: map.value, rounds: Number(rounds.value), seconds: Number(seconds.value),
      speed: Number(speed.value), loadout: loadout.value, damage: damage.value, infinite: ammo.value === 'infinite' })
    if (rules && !fields.disabled) change(rules)
  }
  $('defaultRules').onclick = () => change(defaults(mode))
  $('knifeRush').onclick = () => change({ ...defaults(mode), map: 'breakwater', rounds: 5, seconds: 30, speed: 2, loadout: 'knife' })
  $('oneShot').onclick = () => change({ ...defaults(mode), map: 'foundry', rounds: 7, seconds: 45, loadout: 'harrier', damage: 'lethal', infinite: true })

  return {
    open() { panel.open = true },
    refresh(game: ArenaMode, access: Access, rules: Rules, force = false) {
      const key = game + access + JSON.stringify(rules)
      if (!force && key === signature) return
      signature = key
      mode = game
      const count = formatRounds(mode, rules.rounds)
      const swap = mode === 'defusal' && rules.rounds !== 1 ? ' Sides swap after round ' + halftime(rules.rounds) + '.' : ''
      text('matchRules', (rules.rounds === 1 ? 'The match lasts one round.' :
        rules.rounds ? 'Play all ' + count + '. The team with more wins takes the match.' :
        count + ' wins.' + (mode === 'defusal' ? ' A 12–12 tie ends the match.' : '')) + swap)
      hide('economyGuide', rules.loadout !== 'shop')
      hide('lobbySettings', access === 'hidden')
      if (access === 'hidden') { panel.open = false; return }
      fields.disabled = access === 'guest' || access === 'locked'
      hide('presets', fields.disabled)
      rounds.options[0].text = formatRounds(mode)
      rounds.value = String(rules.rounds)
      seconds.value = String(rules.seconds)
      map.value = rules.map
      speed.value = String(rules.speed)
      text('moveSpeedOut', speed.value + '×')
      loadout.value = rules.loadout
      damage.value = rules.damage
      ammo.value = rules.infinite ? 'infinite' : 'normal'
      ammo.disabled = rules.loadout === 'knife'
      text('ruleSummary', mapName(mode, rules.map) + ' · ' + count + ' · ' + speed.value + '×')
      const hint = access === 'locked' ? 'Settings are locked until warm-up.' :
        access === 'guest' ? 'Only the host can change these settings.' :
        access === 'host' ? 'Changes apply immediately and respawn everyone.' : 'Everyone joins with these rules. You can change them in warm-up.'
      text('rulesHint', hint + (rules.rounds > 1 ? ' Play all ' + count + '.' : '') + swap)
    },
  }
}
