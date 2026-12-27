import { colorCss } from '../../client/icons.ts'
import type { Collection } from '../skins.ts'

// The same linework is stamped on the chest and drawn beside its name in
// the locker. The first three colours run from the bottom plank to the lid.
function theme(planks: [number, number, number], trim: number, edge: number, enamel: number, path: string) {
  const accent = colorCss(enamel)
  const mark = `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="${accent}"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`
  return { planks, trim, edge, enamel, path, accent, mark }
}

export const themes: Record<Collection, ReturnType<typeof theme>> = {
  breakwater: theme([0x14627a, 0x177992, 0x1e93a1], 0xe7a948, 0xffda82, 0x89e3db,
    'M2 9q2.5-4 5 0t5 0t5 0t5 0M2 16q2.5-4 5 0t5 0t5 0t5 0'),
  foundry: theme([0x343239, 0x443f42, 0x574343], 0xde6b38, 0xffb562, 0xff9c42,
    'M9 21C-2 15 9 8 7 5q3 1 4 5Q15 7 13 2c10 8 9 16 2 19M9 20q-1-4 3-7 5 6 1 8'),
  aurora: theme([0x173965, 0x126b84, 0x19baa3], 0xa3ddec, 0xe1fffc, 0x83ffe0,
    'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1'),
  eclipse: theme([0x1c1523, 0x461729, 0x9c1b2a], 0xd78b3c, 0xffdf84, 0xff8875,
    'M16 5a8 8 0 1 0 0 14 7.5 7.5 0 0 1 0-14ZM18 9v6m-3-3h6'),
  tempest: theme([0x14266a, 0x204ab4, 0x327be7], 0x97baff, 0xd9f4ff, 0x83ceff,
    'M14 2 4 14h7l-1 8 10-13h-7Z'),
  stardust: theme([0x381773, 0x6936a2, 0xb14ecd], 0xe899c9, 0xffecb7, 0xe5b7ff,
    'M10 4l2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM19 2v6m-3-3h6M18 18l2 2'),
  mirage: theme([0x963925, 0xd87537, 0xfeb954], 0x275567, 0xffdd92, 0xffc569,
    'M2 19q7-8 20-3M5 21q7-5 17-2M7 13a5 5 0 0 1 10-1M12 2v2M3 5l2 2m16-2-2 2'),
  viper: theme([0x18261d, 0x2d5125, 0x619729], 0x2c3740, 0xbfe556, 0xc8ff64,
    'M2 4l10 3 10-3-3 10-7 6-7-6ZM7 10l2 2m8-2-2 2m-6 5-1 4m7-4 1 4'),
  sakura: theme([0x962551, 0xda577b, 0xf8b4bb], 0xffcd9b, 0xffecdf, 0xffbcd5,
    'M12 9C6-1 18-1 12 9c8-9 15 1 3 3 12 4 3 13-2 3 0 11-12 6-4-2C-3 12 2 2 12 9ZM12 12h.1'),
  reef: theme([0x075e71, 0x009d9c, 0x36d6bb], 0xf26f4b, 0xffb181, 0x8effd6,
    'M12 21V5M12 13l-6-3V4m6 13 6-3V8M6 9 2 7V5m16 7 4-3V5m-10 2 4-3V2M6 20h12'),
  abyss: theme([0x0d132b, 0x221757, 0x382992], 0x6344cf, 0x5cfcf0, 0xb7a0ff,
    'M4 13C4-1 20-1 20 13q-2-3-5 0-3-3-6 0-3-3-5 0ZM7 16q-3 4 0 5m5-5q3 3 0 6m5-6q-2 2 0 4'),
  overgrowth: theme([0x0e3b29, 0x137047, 0x1c9c5f], 0xda962f, 0xffcf78, 0x8aee96,
    'M5 18Q1 5 21 3 19 22 7 19ZM3 21 16 8m-6 6h6m-5-1V9'),
  dynasty: theme([0x749dd5, 0xb7d4ed, 0xfff9ed], 0x204f96, 0xedb95d, 0xb8dcff,
    'M12 2q-2 5-9 7h18q-7-2-9-7ZM7 9v3l-5 3h20l-5-3V9M6 15v5m12-5v5M3 21h18m-9-6v5'),
  jackpot: theme([0x611329, 0xb61837, 0xef2742], 0x241e33, 0xffd269, 0xff7793,
    'M12 2C7 6 0 10 4 15q3 3 7-1l-3 7h8l-3-7q4 4 7 1c4-5-3-9-8-13Z'),
  neon: theme([0x0f123b, 0x4b1c74, 0xef279d], 0x10d6e6, 0x97ffff, 0xff83e2,
    'M2 4h20L12 21ZM8 8h8l-4 7ZM3 13h2m14 0h2'),
  relic: theme([0x574021, 0xb17b21, 0xeebc42], 0x145651, 0x43eaaa, 0xffdf78,
    'M7 17v-2C-1 12 3 3 12 3s13 9 5 12v5H7ZM10 20v-3m4 3v-3M7 10l2 2 1-2m7 0-2 2-1-2'),
}

export const collectionName = (key: Collection) => key[0].toUpperCase() + key.slice(1)
