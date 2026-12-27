import { sky } from './skins/sky.ts'
import { wild } from './skins/wild.ts'
import { vault } from './skins/vault.ts'
import type { GunId } from './catalog.ts'

// Stable IDs are stored in D1. The compact, explicitly assigned codes travel
// with public poses. Neither identifier depends on display order or names.
export type FinishWeapon = GunId | 'knife'
export const TIERS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'knife'] as const
export type Tier = typeof TIERS[number]
export const CRATE_PRICE = 20
export const RARITY: Record<Tier, { name: string; chance: number; price: number | null; resale: number; color: string }> = {
  common:    { name: 'Common',    chance: 55.5, price: 25,   resale: 3,    color: '#c6d4d7' },
  uncommon:  { name: 'Uncommon',  chance: 25,   price: 45,   resale: 6,    color: '#7edba6' },
  rare:      { name: 'Rare',      chance: 12,   price: 80,   resale: 20,   color: '#68b7ff' },
  epic:      { name: 'Epic',      chance: 5,    price: 140,  resale: 50,   color: '#c49aff' },
  legendary: { name: 'Legendary', chance: 2,    price: null, resale: 250,  color: '#ff8569' },
  knife:     { name: 'Knife',     chance: 0.5,  price: null, resale: 1200, color: '#ffd66d' },
}

export type SkinRow = [code: number, weapon: FinishWeapon, name: string, tier: Tier]
const catalog = {
  breakwater: [
    [1, 'flint', 'Sea Glass', 'common'],
    [2, 'fin', 'Pilot Light', 'uncommon'],
    [3, 'mako', 'Tiger Reef', 'rare'],
    [4, 'twin', 'Port & Starboard', 'common'],
    [5, 'blunder', 'Barnacle', 'common'],
    [6, 'wisp', 'Ghost Net', 'uncommon'],
    [7, 'riptide', 'Kingfisher', 'epic'],
    [8, 'gale', 'Whitecaps', 'common'],
    [9, 'trident', 'Sounding Line', 'uncommon'],
    [10, 'corsair', 'High Tide', 'epic'],
    [11, 'ada', 'Sea Smoke', 'rare'],
    [12, 'bastion', 'Dry Dock', 'common'],
    [13, 'mariner', 'Chart Room', 'uncommon'],
    [14, 'harrier', 'Moonpool', 'rare'],
    [15, 'kite', 'Saltwind', 'common'],
    [16, 'long', 'Leviathan', 'legendary'],
    [17, 'knife', 'Undertow', 'knife'],
  ],
  foundry: [
    [18, 'flint', 'Striker', 'uncommon'],
    [19, 'fin', 'Red Scale', 'common'],
    [20, 'mako', 'Sunforge', 'epic'],
    [21, 'twin', 'Tongs', 'common'],
    [22, 'blunder', 'Crucible', 'rare'],
    [23, 'wisp', 'Cinder', 'common'],
    [24, 'riptide', 'Flywheel', 'uncommon'],
    [25, 'gale', 'Blast Gate', 'rare'],
    [26, 'trident', 'Three Sparks', 'epic'],
    [27, 'corsair', 'Cast Iron', 'common'],
    [28, 'ada', 'Fault Line', 'legendary'],
    [29, 'bastion', 'Boilerplate', 'uncommon'],
    [30, 'mariner', 'Rivet', 'common'],
    [31, 'harrier', 'Graphite', 'common'],
    [32, 'kite', 'Tempered', 'rare'],
    [33, 'long', 'Kiln Mark', 'uncommon'],
    [34, 'knife', 'Hammerfall', 'knife'],
  ],
  ...sky,
  ...wild,
  ...vault,
} satisfies Record<string, SkinRow[]>

export type Collection = keyof typeof catalog
export const COLLECTIONS = Object.keys(catalog) as readonly Collection[]
export type Skin = {
  id: string; code: number; collection: Collection; weapon: FinishWeapon; name: string; tier: Tier
}
export const SKINS: readonly Skin[] = COLLECTIONS.flatMap(collection => {
  const rows: SkinRow[] = catalog[collection]
  return rows.map(([code, weapon, name, tier]) => ({ id: collection + '-' + weapon, code, collection, weapon, name, tier }))
})
const byId = new Map(SKINS.map(s => [s.id, s]))
const byCode = new Map(SKINS.map(s => [s.code, s]))
export const skinById = (id: unknown) => typeof id === 'string' ? byId.get(id) : undefined
export const skinByCode = (code: number) => byCode.get(code)
export type Loadout = Partial<Record<FinishWeapon, string>>
export function readLoadout(value: unknown): Loadout | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const result: Loadout = {}
  for (const [weapon, id] of Object.entries(value)) {
    const skin = skinById(id)
    if (skin && skin.weapon === weapon) result[skin.weapon] = skin.id
  }
  if (Object.keys(result).length) return result
}
export function heldSkin(equipped: Loadout | undefined, gun: string) {
  return equipped?.[gun as FinishWeapon]
}
export type Offer = { coins: number; items: Record<string, number> }
export type CrateBatch = 1 | 10
export type SkinAction =
  | { kind: 'buyCrate'; collection: Collection; quantity: number }
  | { kind: 'open'; collection: Collection; quantity: CrateBatch }
  | { kind: 'sellCrate'; collection: Collection; quantity: number }
  | { kind: 'buy'; skin: string }
  | { kind: 'sell'; skin: string; quantity: number }
  | { kind: 'equip'; weapon: FinishWeapon; skin: string | null }
export type Receipt = {
  id: string; kind: SkinAction['kind'] | 'trade'; give: Offer; receive: Offer; at: number
  peer?: string; weapon?: FinishWeapon; skin?: string | null; drops?: string[]
}
export type Locker = {
  username: string; coins: number; owned: Record<string, number>; crates: Record<Collection, number>
  equipped: Loadout; last?: Receipt
}
