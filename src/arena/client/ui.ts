import { icon } from '../../client/icons.ts'
import { CATALOG, SHOP, TEAM, WEAPONS, type Item, type Side } from '../catalog.ts'
import type { Score, Snapshot } from '../protocol.ts'
import { offer, restricted } from '../shop.ts'
import type { Bindings } from './bindings.ts'
import { illustration } from './arms.ts'
import { skinById, type Loadout } from '../skins.ts'
import type { WebGLRenderer } from 'three'

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T
export const hide = (id: string, value: boolean) => { if ($(id).hidden !== value) $(id).hidden = value }
export const text = (id: string, value: string | number) => {
  const n = $(id)
  if (n.textContent !== String(value)) n.textContent = String(value)
}
export const gold = (n: number) => Number(n).toLocaleString('en-US')
export const time = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
export const team = (s: Side) => TEAM[s].name.toLowerCase()
export const safe = (s: string) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export const seconds = (frame: Snapshot) => Math.max(0, Math.ceil((frame.until - frame.at) / 1000))
export function lineup(roster: Score[]) {
  const tide = roster.filter(p => p.side === 0).length, ember = roster.length - tide
  const waiting = roster.some(p => !p.online) ? 'Waiting for reconnect' : !tide || !ember ? 'Waiting for an opponent' : ''
  return { tide, ember, waiting, format: tide + 'v' + ember }
}
export const itemIcon = (id: Item, pictures: Record<Item, string>) => '<img alt="" src="' + pictures[id] + '">'
export function icons() {
  const extra: Record<string, string> = {
    shield: '<path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6L12 2z" fill="currentColor"/>',
    helmet: '<path d="M3 13v-2a9 9 0 1 1 18 0v2h-8v8h-2v-8zm0 0v5l4 2v-7m10 0v7l4-2v-5" fill="currentColor"/>',
  }
  for (const n of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    const key = n.dataset.icon!
    n.innerHTML = extra[key] ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + extra[key] + '</svg>' : icon(key)
  }
}
let notify = 0
export function toast(message: string) {
  clearTimeout(notify)
  text('toast', message)
  hide('toast', false)
  notify = window.setTimeout(() => hide('toast', true), 2800)
}
export class Armory {
  private rules?: Snapshot['rules']
  private bindings: Bindings
  private selected: Item = 'flint'
  private signature = ''
  private buttons = new Map<Item, HTMLButtonElement>()
  private categories = new Map<HTMLElement, HTMLButtonElement>()
  buy: (id: Item) => void = () => {}
  constructor(pictures: Record<Item, string>, bindings: Bindings) {
    this.bindings = bindings
    for (const group of SHOP) {
      const section = document.createElement('section')
      section.innerHTML = '<h3>' + group.name + '</h3>'
      const category = document.createElement('button')
      category.textContent = group.name === 'Equipment' ? 'Gear' : group.name === 'Rifles & LMG' ? 'Rifles' : group.name
      category.setAttribute('aria-label', group.name)
      category.onclick = () => this.inspect(group.items[0])
      this.categories.set(section, category)
      $('categories').append(category)
      for (const item of group.items) {
        const b = document.createElement('button')
        b.dataset.item = item
        b.setAttribute('aria-describedby', 'itemDetail itemStats')
        b.innerHTML = itemIcon(item, pictures) + '<div><b>' + CATALOG[item].name + '</b><small></small></div>'
        this.buttons.set(item, b)
        b.onpointerenter = () => this.inspect(item)
        b.onfocus = () => this.inspect(item)
        b.onclick = () => { this.inspect(item); this.buy(item) }
        section.append(b)
      }
      $('stock').append(section)
    }
    this.inspect('flint')
  }
  loadout(renderer: WebGLRenderer, equipped: Loadout = {}) {
    // The knife is shown on the belt but never sold by the match armory.
    if (equipped.knife) illustration(renderer, 'knife', equipped.knife)
    for (const [id, button] of this.buttons) {
      if (id === 'vest' || id === 'helmet' || id === 'smoke' || id === 'bomb') continue
      const skin = skinById(equipped[id])
      const img = button.querySelector('img')!
      const source = illustration(renderer, id, skin?.id)
      if (img.src !== source) img.src = source
      img.alt = skin?.weapon === id ? skin.name : ''
    }
    this.inspect(this.selected)
  }
  private inspect(id: Item) {
    this.buttons.get(this.selected)!.removeAttribute('aria-current')
    this.selected = id
    const choice = this.buttons.get(id)!
    choice.setAttribute('aria-current', 'true')
    for (const [section, category] of this.categories) {
      const active = choice.parentElement === section
      section.classList.toggle('selected', active)
      category.setAttribute('aria-pressed', String(active))
    }
    const source = choice.querySelector('img')!.src
    const art = $<HTMLImageElement>('armoryArt')
    if (art.src !== source) art.src = source
    const item = CATALOG[id]
    text('itemTitle', item.name)
    text('itemType', item.label)
    text('itemDetail', item.detail)
    let stats = ''
    if (id !== 'vest' && id !== 'helmet' && id !== 'smoke' && id !== 'bomb') {
      const g = WEAPONS[id], mult = g.pellets > 1 ? g.pellets + '×' : ''
      const showReload = !this.rules?.infinite && (g.mag === 1 || id === 'twin')
      const damage = this.rules?.damage
      const values = [
        ['Body', damage === 'heads' ? '0' : damage === 'lethal' ? 'KO' : mult + g.damage],
        ['Head', damage === 'lethal' ? 'KO' : mult + g.head], ['Magazine', this.rules?.infinite ? '∞' : g.mag],
        g.burst ? ['Burst', g.burst.rounds] : showReload ? ['Reload', g.reload / 1000 + 's'] : ['RPM', Math.round(60000 / g.cycle)],
        g.zoom > 1 ? ['Scope', g.zoom + '×'] : ['Range', g.range + ' m'],
      ]
      stats = values.map(([label, value]) =>
        '<span><small>' + label + '</small><b>' + value + '</b></span>').join('')
    }
    $('itemStats').innerHTML = stats
    hide('itemStats', !stats)
  }
  show(f?: Snapshot) {
    this.signature = ''
    this.update(f)
    hide('shop', false)
    $('shop').querySelector('.panel')!.scrollTop = 0
  }
  update(f?: Snapshot) {
    const phase = f?.phase, warm = phase === 'warmup', me = f?.self
    text('buyLabel', warm ? 'Warm-up · free' : phase === 'buy' ? 'Buy time · ' + seconds(f!) + ' s' :
      f ? 'Catalog · Buy phase closed' : 'Weapon catalog')
    const signature = [phase, f?.rules?.damage, f?.rules?.infinite, me?.cash, me?.purchases.join(), me?.body.armor, me?.body.helmet,
      ...Object.values(me?.body.belt ?? {}).map(l => l.id)].join('|')
    if (signature === this.signature) return
    this.signature = signature
    this.rules = f?.rules
    this.inspect(restricted(this.selected, this.rules) ? 'flint' : this.selected)
    const open = !!(me?.body.alive && (warm || phase === 'buy'))
    $('funds').innerHTML = !me ? '' : icon('coin') + (warm ? '∞' : gold(me.cash))
    for (const [item, b] of this.buttons) {
      const info = f ? offer(f.self, item, f.phase, f.rules) : undefined
      const disabled = restricted(item, this.rules)
      b.disabled = !!disabled
      const value = info?.cost ?? CATALOG[item].price
      const label = !open ? (info?.owned ? 'Equipped' : '') : info?.refund ? 'Sell · +' + gold(-value) :
        info?.owned ? (warm ? 'Equipped · Refill' : 'Equipped') : ''
      b.querySelector('small')!.textContent = disabled ? 'Disabled' : label || (warm || !value ? 'Free' : value < 0 ? '+' + gold(-value) : gold(value) + ' gold')
      b.classList.toggle('own', !!info?.owned)
      b.classList.toggle('poor', !!(open && info?.error && !info.owned))
    }
    const buy = this.bindings.label('buy')
    text('shopHint', !f && matchMedia('(pointer: coarse)').matches ? 'Tap a weapon for stats. Tap Buy in warm-up or buy time to equip it.' :
      !f ? 'Select a weapon to see its stats. ' +
      (buy === '—' ? 'Open the shop' : 'Press ' + buy) + ' in warm-up or buy time to equip it.' :
      warm ? 'Try any loadout. Your free gear resets at round one.' :
      open ? 'Select to buy. Select a purchase again for a full refund.' : 'Purchases open before the next round.')
  }
}
