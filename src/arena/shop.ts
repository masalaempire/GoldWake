import { CATALOG, WEAPONS, type Item, type Phase, type Slot } from './catalog.ts'
import type { Self } from './protocol.ts'
import { equip, load, type Body } from './sim.ts'
import type { Rules } from './rules.ts'

function group(id: Item) {
  return id === 'vest' || id === 'helmet' ? id : WEAPONS[id].slot
}

export function restricted(id: Item, rules?: Rules) {
  if (rules && rules.loadout !== 'shop') return 'This lobby has a fixed loadout.'
  if (rules?.damage === 'heads' && (id === 'bomb' || id === 'vest')) return 'Disabled for headshots only.'
  if (rules?.damage === 'lethal' && (id === 'helmet' || id === 'vest')) return 'Armor is disabled for one hit kills.'
  return ''
}

export function offer(p: Self, id: Item, phase: Phase, rules?: Rules) {
  const b = p.body, key = group(id), warm = phase === 'warmup'
  const previous = p.purchases.find(k => group(k) === key)
  const owned = key === 'vest' ? b.armor >= 50 : key === 'helmet' ? b.helmet : b.belt[key]?.id === id
  const refund = !warm && previous === id
  const cost = warm ? 0 : (refund ? 0 : CATALOG[id].price) - (previous ? CATALOG[previous].price : 0)
  const error = restricted(id, rules) || (!b.alive ? 'Wait for the next round.' :
    phase !== 'buy' && !warm ? 'The armory opens before each round.' :
    id === 'knife' || (owned && !warm && !refund) ? 'Already equipped.' :
    cost > p.cash ? 'Not enough gold.' : '')
  return { error, cost, refund, owned, previous }
}

// Only this buy phase's purchases have trade-in value. Selling restores the
// exact item (or damaged armor) carried into the round, without minting cash.
export function purchase(p: Self, base: Body, id: Item, phase: Phase, rules?: Rules) {
  const { error, cost, refund, previous } = offer(p, id, phase, rules)
  if (error) return error
  const b = p.body
  p.cash -= cost
  if (previous) p.purchases.splice(p.purchases.indexOf(previous), 1)
  if (phase === 'buy' && !refund) p.purchases.push(id)
  if (id === 'vest') b.armor = refund ? base.armor : 50
  else if (id === 'helmet') b.helmet = refund ? base.helmet : true
  else {
    const s: Slot = WEAPONS[id].slot
    const next = refund ? base.belt[s] : load(id)
    if (next) b.belt[s] = { ...next }
    else delete b.belt[s]
    if (next && !refund) equip(b, id, true)
    else if (WEAPONS[b.gun].slot === s) equip(b, (next ?? b.belt[1] ?? b.belt[2])!.id, true)
  }
}
