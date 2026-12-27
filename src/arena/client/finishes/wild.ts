import type { FinishWeapon } from '../../skins.ts'
import { stamp, blade, type Brush, type FinishArt } from './tools.ts'

export const wild: Record<'viper' | 'sakura' | 'reef' | 'abyss' | 'overgrowth', FinishArt> = {
  viper: {
    colors: {
      flint:   [0x263422, 0x87af4c, 0xf6f7b5, 0xab954c],
      fin:     [0x253227, 0x73d342, 0xfaea69, 0xacb379],
      mako:    [0x141337, 0x86db15, 0xe6ff73, 0xef922a],
      twin:    [0x114e35, 0x4aa244, 0xf9f5be, 0xf4ab45],
      blunder: [0x493523, 0xabbe53, 0xffee98, 0xce7831],
      wisp:    [0x142d29, 0x41be5b, 0xe6f45e, 0x9b9d62],
      riptide: [0x090e19, 0x46ca29, 0xbcff60, 0xc6d6d7],
      gale:    [0x375631, 0x93c63d, 0xe1ea6c, 0xbea059],
      trident: [0x122a25, 0x82b64b, 0xfae994, 0xdd4f32],
      corsair: [0x1e2321, 0xace240, 0xf4e9be, 0xe05131],
      ada:     [0x242445, 0x5fde53, 0xf2ff85, 0xbe5c9d],
      bastion: [0x1f3827, 0x8baf38, 0xe2f479, 0xaa7748],
      mariner: [0x0e1627, 0x63cf44, 0xccff65, 0xffba45],
      harrier: [0x2a3020, 0xc77534, 0xddff88, 0xe8ad6e],
      kite:    [0x0a4027, 0x76da41, 0xefffc6, 0xe8cb52],
      long:    [0x253333, 0x7fa040, 0xd1ec7b, 0x97a08d],
      knife:   [0x091c21, 0x5acf19, 0xe7ff4a, 0xf4cb50],
    },
    draw: viper,
  },
  sakura: {
    colors: {
      flint:   [0x241536, 0xe9365e, 0xfff4dd, 0xffb34d],
      fin:     [0x342340, 0xec5073, 0xffeaca, 0xe79642],
      mako:    [0x571f36, 0xd4687e, 0xffeadd, 0xe7ae67],
      twin:    [0x22445a, 0xff6477, 0xffefdc, 0xffb13f],
      blunder: [0x321e30, 0xde3e54, 0xfbe7cf, 0xe39769],
      wisp:    [0x484464, 0xf397b7, 0xe7fff6, 0xf1c2a5],
      riptide: [0xf7d9c9, 0xde5579, 0xfff8ec, 0x933354],
      gale:    [0x17153b, 0xf465b0, 0xffeedf, 0xe8ac60],
      trident: [0x5f3041, 0xc87a78, 0xf6e9bd, 0xe5af70],
      corsair: [0x203350, 0xe94770, 0xfff5e3, 0xf59c6a],
      ada:     [0x2d223a, 0xbe5674, 0xffdadd, 0xc27955],
      bastion: [0x41263e, 0xc83a52, 0xffe7bd, 0xe2b571],
      mariner: [0xffe2d4, 0xd56982, 0xfffaf2, 0x552f4b],
      harrier: [0x4d263f, 0xf999b6, 0xfff4d8, 0xc68963],
      kite:    [0x30102e, 0xfb3960, 0xffe3d2, 0xfbc456],
      long:    [0x43405d, 0xc77592, 0xffffed, 0xe5b796],
      knife:   [0x312141, 0xf63781, 0xffe8eb, 0xffc272],
    },
    draw: sakura,
  },
  reef: {
    colors: {
      flint:   [0x113d56, 0xff6651, 0x60ffe6, 0xffb84a],
      fin:     [0x15556c, 0x29d7b7, 0xfff3c4, 0xff8b70],
      mako:    [0x16576a, 0xff796a, 0xb7fadb, 0xf9a379],
      twin:    [0x163f47, 0xf78829, 0xfff6dc, 0x3fc1bb],
      blunder: [0x2c294a, 0xff5645, 0xffeabd, 0x52d3c6],
      wisp:    [0x155653, 0x3dbda6, 0xffeee0, 0xffaca2],
      riptide: [0x124d66, 0x28c69c, 0xe6ff8b, 0xe1ac5b],
      gale:    [0x134d57, 0x11cba1, 0xafffd9, 0xf96e67],
      trident: [0x185367, 0xe96b57, 0xffeaaf, 0xed9f6f],
      corsair: [0x0b163b, 0x00c9c6, 0xe0fff6, 0xff815d],
      ada:     [0x133e59, 0x49ce87, 0xe2f69c, 0xe7a245],
      bastion: [0x116574, 0x56cab9, 0xfdf5ce, 0xda9856],
      mariner: [0x0e3059, 0x1398d4, 0xffea75, 0x72f2cf],
      harrier: [0x124453, 0xf88665, 0xffedc3, 0x52d8cc],
      kite:    [0x16556e, 0x2ed4d3, 0xfff1b1, 0xfcb16e],
      long:    [0x17375f, 0x4be2d1, 0xfbed82, 0xf9715e],
      knife:   [0x062a46, 0xff513f, 0x5dffee, 0xffb56b],
    },
    draw: reef,
  },
  abyss: {
    colors: {
      flint:   [0x111936, 0x5a5bb2, 0x78dde7, 0x8183ae],
      fin:     [0x151728, 0x834cc9, 0xcc94ff, 0x6ba2b3],
      mako:    [0x17163b, 0x5a85ce, 0x99ffba, 0xcd80ec],
      twin:    [0x121339, 0x493db6, 0xd77dfe, 0xa395c5],
      blunder: [0x150b2c, 0x9034b9, 0xa9ffed, 0xed4b86],
      wisp:    [0x0a0933, 0x9c4efa, 0x66f4ff, 0xf998ed],
      riptide: [0x090920, 0x8743f6, 0x44ffef, 0xff4fa6],
      gale:    [0x0c2345, 0x563caf, 0x60e2fa, 0x988bd0],
      trident: [0x0a143e, 0x5167ff, 0xb3f8fa, 0xed75db],
      corsair: [0x0f1133, 0xa048e9, 0x75ffe2, 0xf67396],
      ada:     [0x2a1640, 0x6d56ad, 0xdbb0ff, 0x5ac2d7],
      bastion: [0x17152d, 0x46388c, 0x87dbf3, 0x9b8d96],
      mariner: [0x140e35, 0xb830d7, 0xff86eb, 0x38d3f2],
      harrier: [0x141736, 0x5062ac, 0x9ad6e3, 0xb093d3],
      kite:    [0x1e1036, 0x7142ba, 0xe78afa, 0x4bc7de],
      long:    [0x0f1b33, 0x5748a3, 0x50d3dc, 0x8179b2],
      knife:   [0x0b0829, 0x6d24e5, 0x67f9ff, 0xde58ff],
    },
    draw: abyss,
  },
  overgrowth: {
    colors: {
      flint:   [0x324324, 0x72a645, 0xe0e981, 0xc98639],
      fin:     [0x194335, 0x55b45c, 0xffed9c, 0xe4a141],
      mako:    [0x372d17, 0xe79424, 0xffde63, 0xd6a843],
      twin:    [0x082b30, 0x12c498, 0xffef80, 0xff6941],
      blunder: [0x134935, 0xe9592f, 0xffe78e, 0xf1aa26],
      wisp:    [0x143b32, 0x2ab9be, 0xfbea6d, 0xe79a32],
      riptide: [0x184238, 0x43ac6e, 0xd5e88c, 0xbc8640],
      gale:    [0x282019, 0xcb7620, 0xffdf92, 0xac873e],
      trident: [0x21412b, 0x458e46, 0xc4dd71, 0xc69350],
      corsair: [0x0a3239, 0x69c435, 0xfdeb52, 0x12bda2],
      ada:     [0x111f27, 0xf2ac29, 0x8cffb7, 0xd66c17],
      bastion: [0x122c37, 0x0ab6c7, 0xa0fdd4, 0xedb44d],
      mariner: [0x1c392e, 0x3e9459, 0xbad97c, 0xdaae56],
      harrier: [0x124344, 0x2c967c, 0x9df0ab, 0xb5ae72],
      kite:    [0x103937, 0x04afa3, 0xf3dc6e, 0xe59440],
      long:    [0x0c2734, 0x05c880, 0xccff75, 0xff533e],
      knife:   [0x081f29, 0x00bf7a, 0xff4865, 0xffce68],
    },
    draw: overgrowth,
  },
}

function radial(c: CanvasRenderingContext2D, count: number, draw: (index: number) => void) {
  c.save()
  for (let i = 0; i < count; i++) {
    draw(i)
    c.rotate(Math.PI * 2 / count)
  }
  c.restore()
}

function viper(weapon: FinishWeapon, b: Brush) {
  const { c, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, sparks } = b
  const eye = (x: number, y: number, scale: number, tilt = 0) => stamp(c, x, y, scale, tilt, () => {
    path(base, 'M-58 -25 Q-17 -38 54 -2 Q17 50 -58 -25')
    path(gleam, 'M-44 -19 Q-18 -25 41 1 Q12 34 -44 -19')
    path(base, 'M0 -18 Q16 0 0 18 Q-12 0 0 -18')
    dot(11, -2, 3, base)
  })
  const scales = (x0: number, x1: number, y0: number, y1: number, size: number) => {
    for (let y = y0, row = 0; y < y1; y += size, row++)
      for (let x = x0 + row % 2 * size; x < x1; x += size * 2)
        stamp(c, x, y, size / 25, 0, () => {
          path(roll() < .72 ? ink : trim, 'M-23 0 L0 -22 23 0 Q0 41 -23 0')
          path(base, 'M-7 -6 L0 -15 7 -6 0 13Z')
        })
  }
  switch (weapon) {
    case 'flint':
      scales(-180, 470, -159, 237, 36)
      bands(-90, 400, 178, 19, -.46, base)
      bands(-87, 400, 178, 4, -.46, gleam)
      break
    case 'fin':
      bands(-260, 470, 87, 43, .38, ink)
      for (let x = -110; x < 340; x += 87)
        for (let y = -98; y < 212; y += 36) {
          const pos = x + y * .38
          dot(pos, y, 14, base)
          dot(pos - 2, y + 1, 6, gleam)
        }
      break
    case 'mako':
      // Keep both eyes on the cylinder, between the brass collars.
      bands(-260, 540, 55, 6, -.54, trim)
      path(base, 'M-117 29 Q-128 -119 115 -96 Q352 -116 390 -10 Q234 49 128 42 L-67 207Z')
      path(ink, 'M-59 -19 Q-67 -79 42 -58 L66 -18 99 -65 Q230 -81 343 -31 L107 -39 75 28 39 22 8 -24Z')
      path(trim, 'M5 -50 L-8 -90 41 -72 66 -104 88 -72 135 -87 113 -50 65 -42Z')
      edge(gleam, 5, 'M-74 -28 Q-12 -77 47 -16 M81 -16 Q151 -83 379 -40')
      eye(32, -30, .58)
      stamp(c, 96, -30, .58, 0, () => { c.scale(-1, 1); eye(0, 0, 1) })
      path(gleam, 'M33 -10 L51 -6 48 28Z M77 -6 L95 -10 83 29Z')
      star(65, -60, 17)
      for (let x = 171; x < 366; x += 52) path(trim, 'M' + x + ' -26 l27 4 11 51Z')
      break
    case 'twin':
      bands(-235, 532, 108, 61, -.21, ink)
      for (const x of [-151, 57, 258]) stamp(c, x, -56, 1, -.1, () => {
        path(base, 'M-50 0 Q20 -54 148 0 L101 27 0 28Z')
        for (const d of [0, 85]) {
          path(gleam, 'M' + d + ' -3 q-8 72 49 113 q-33 -59 -14 -117Z')
          edge(trim, 7, 'M' + (d + 7) + ' 0 q-5 57 33 98')
        }
      })
      break
    case 'blunder':
      for (let i = 0; i < 12; i++) stamp(c, -347 + i * 89, 53 - i * 9, .58 + i * .052, -.12, () => {
        path(base, 'M-34 -117 Q155 -39 16 102 Q-158 0 -34 -117')
        path(ink, 'M-27 -101 Q136 -39 16 89 Q-136 0 -27 -101')
        edge(trim, 18, 'M-8 -80 Q89 -42 2 57')
        edge(gleam, 9, 'M-13 -81 Q69 -42 -2 39')
      })
      break
    case 'wisp':
      for (let y = -239; y < 348; y += 57) {
        const d = 'M-387 ' + y + ' q51 -69 102 0 t102 0 t102 0 t102 0 t102 0 t102 0 t102 0 t102 0 t102 0 t102 0 t102 0'
        edge(ink, 30, d)
        edge(gleam, 5, d)
      }
      break
    case 'riptide':
      c.save()
      c.globalAlpha = .68
      scales(-340, 584, -155, 321, 43)
      c.restore()
      path(base, 'M-344 78 Q-43 126 60 -40 L-44 -123 198 -91 428 -52 346 -12 155 -24 282 19 389 -3 323 63 198 165 33 14 -325 209Z')
      path(ink, 'M-329 150 Q-34 55 99 -62 L231 -77 425 -55 284 -47 146 -27 61 62 73 -3Z')
      path(gleam, 'M231 -31 L264 -34 249 11Z M277 -31 L307 -30 291 9Z')
      edge(trim, 6, 'M-335 114 Q-137 113 62 -37 M221 16 L306 37 390 -3')
      edge(gleam, 4, 'M227 -7 L397 -22 505 -67 M397 -22 L533 -32')
      eye(116, -57, 1.1, -.1)
      break
    case 'gale':
      for (let y = -175; y < 269; y += 138) {
        const d = 'M-402 ' + y + ' l89 -75 91 79 91 -79 91 79 91 -79 91 79 91 -79 91 79 91 -79 91 79 91 -79 91 79 91 -79 91 79'
        edge(ink, 69, d)
        edge(base, 36, d)
        edge(gleam, 10, d)
      }
      break
    case 'trident':
      bands(-560, 981, 96, 13, .49, ink)
      for (const y of [-75, 0, 75]) stamp(c, 0, y, 1, -.07, () => {
        path(trim, 'M-422 0 Q-92 64 173 -3 L403 -28 286 -1 811 -25 329 19 166 36 -414 44Z')
        edge(gleam, 5, 'M-341 29 Q-37 61 182 8 L347 -2')
      })
      break
    case 'corsair':
      bands(-573, 1117, 160, 95, -.37, gleam)
      bands(-563, 1117, 160, 75, -.37, trim)
      bands(-465, 1117, 160, 39, -.37, ink)
      break
    case 'ada':
      for (const [x, y] of [[-219, 84], [116, -25], [436, -37], [758, -49], [202, 222]]) {
        for (let i = 0; i < 6; i++) ring(x, y, i * 17 + 46, i % 2 ? trim : ink, 12)
        eye(x, y, 1)
      }
      break
    case 'bastion':
      bands(-385, 1020, 89, 52, -.49, ink)
      for (let i = 0; i < 5; i++) {
        const radius = 157 - i * 25
        ring(251, 154, radius, base, 30)
        ring(251, 154, radius, i % 2 ? trim : gleam, 15)
      }
      break
    case 'mariner':
      // Gilded Gorgon mask. Six snakes weave through the cheek stock and barrel.
      sparks(113, trim)
      for (const [d, x, y, tilt] of [
        ['M194 -74 C102 -168 104 -14 16 -35 S-74 49 -170 49', -170, 49, 3.3],
        ['M183 -31 C110 40 116 -56 8 -4 S-43 136 -257 111', -257, 111, 3.4],
        ['M216 3 C140 207 130 -75 -46 34 S-140 166 -204 160', -204, 160, 3],
        ['M223 -49 Q252 -107 371 -40 T551 -40 T755 -52 T880 -42', 880, -42, .14],
        ['M230 -56 C354 -84 332 54 462 -19 S600 -26 672 -65', 672, -65, -.2],
        ['M211 4 Q258 -66 322 0 T453 19', 453, 19, -.42],
      ] as const) {
        edge(base, 46, d)
        edge(ink, 34, d)
        c.setLineDash([5, 16])
        edge(gleam, 8, d)
        c.setLineDash([])
        stamp(c, x, y, 1, tilt, () => {
          path(trim, 'M-29 6 L-8 -28 30 -22 61 1 27 -3 42 14 12 10Z')
          eye(17, -10, .47)
        })
      }
      // The raised leather inlay covers the first 145 mm of the receiver.
      stamp(c, 86, -3, .91, 0, () => {
        path(base, 'M92 -81 L211 -111 314 -84 267 12 204 59 142 14Z')
        path(trim, 'M118 -72 L164 -46 207 -87 246 -47 300 -73 249 3 205 39 157 -4Z')
        path(base, 'M177 -9 L204 -81 234 -10 206 9Z M178 11 L230 11 203 23Z')
        eye(167, -31, .79)
        stamp(c, 245, -31, .79, 0, () => { c.scale(-1, 1); eye(0, 0, 1) })
        star(205, -56, 23)
      })
      break
    case 'harrier':
      for (let x = -325; x < 1010; x += 138) {
        stamp(c, x, -27, 1, -.25, () => {
          path(ink, 'M-76 -154 Q62 12 -60 188 H73 Q-30 9 54 -154Z')
          edge(trim, 8, 'M-73 -154 Q55 12 -60 188 M73 188 Q-30 9 54 -154')
          dot(8, -28, 11, gleam)
        })
      }
      break
    case 'kite':
      scales(-385, 1100, -228, 227, 49)
      for (let x = -389; x < 1040; x += 207) {
        edge(base, 15, 'M' + x + ' 28 l86 -77 77 31 44 -33')
        edge(gleam, 7, 'M' + x + ' 28 l86 -77 77 31 44 -33')
        dot(x + 86, -49, 14, gleam)
      }
      break
    case 'long':
      bands(-466, 1274, 47, 9, .74, ink)
      bands(-467, 1274, 47, 9, -.74, ink)
      for (let x = -383; x < 1146; x += 141) ring(x, -46, 21, gleam, 8)
      break
    case 'knife':
      blade(c, () => {
        scales(-7, 432, -48, 67, 24)
        path(base, 'M-3 -37 L112 -17 162 -26 228 -7 174 0 256 9 113 24 0 16Z')
        path(ink, 'M-5 16 L52 -34 177 -14 85 -7 123 22 52 8Z')
        path(trim, 'M119 -5 L178 -16 222 -4 166 -3 201 11 155 7Z')
        path(gleam, 'M146 -1 H165 L154 19Z M176 -1 H191 L183 14Z')
        edge(gleam, 4, 'M2 31 L58 13 96 23 M178 3 L246 -4 302 1 411 0 M302 1 L376 -5')
        edge(trim, 3, 'M4 -32 L51 -20 111 -31 145 -20')
        eye(93, -2, 1, -.12)
      })
      break
  }
}

function sakura(weapon: FinishWeapon, b: Brush) {
  const { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, ripples } = b
  const porcelain = glow ? trim : gleam
  const bloom = (x: number, y: number, r: number, fill = ink) => stamp(c, x, y, r / 54, roll() * 2, () => {
    radial(c, 5, () => {
      path(fill, 'M0 1 Q-48 -43 -9 -55 L0 -45 11 -55 Q47 -42 0 1')
      edge(fill === ink ? gleam : ink, 3, 'M0 -6 L-10 -27 M0 -4 L8 -25')
      dot(-10, -27, 3.5, trim)
    })
    dot(0, 0, 11, trim)
    dot(0, 0, 6, gleam)
  })
  const petals = (count: number, x: number, w: number, y: number, h: number) => {
    for (let i = 0; i < count; i++) stamp(c, x + roll() * w, y + roll() * h, .35 + roll() * .85, roll() * 6, () =>
      path(i % 3 ? ink : gleam, 'M0 0 Q-20 -16 -4 -26 L0 -21 4 -26 Q18 -12 0 0'))
  }
  switch (weapon) {
    case 'flint':
      // Flying crane above a flowering bough, framed by the rising sun.
      dot(132, -32, 90, ink)
      ring(132, -32, 95, trim, 5)
      edge(trim, 13, 'M-95 241 Q-20 151 1 52 L151 9 M0 61 L-45 -32 M2 56 L53 -9')
      petals(49, -163, 617, -137, 267)
      bloom(-23, 40, 38)
      bloom(-49, 149, 31, porcelain)
      bloom(333, -54, 41)
      path(base, 'M10 -48 L166 9 105 30 42 26 91 11 -8 -10 74 3 -28 -47 89 -13Z')
      path(porcelain, 'M7 -93 Q105 -80 146 -37 Q207 -87 295 -89 L238 -65 274 -68 207 -42 246 -46 172 -12 193 6 94 0 71 -20 118 -15 44 -44 87 -34 23 -71 79 -54Z')
      edge(base, 18, 'M148 -9 Q210 0 207 -36 Q201 -62 244 -51')
      edge(gleam, 10, 'M148 -9 Q210 0 207 -36 Q201 -62 244 -51')
      path(trim, 'M237 -61 L316 -49 239 -44Z')
      dot(237, -54, 12, porcelain)
      dot(237, -61, 6, ink)
      dot(241, -54, 4, base)
      star(128, -73, 20)
      break
    case 'fin':
      for (const [x, y] of [[-44, 97], [84, -34], [187, -5], [271, -53]]) {
        edge(trim, 4, 'M' + x + ' -190 V' + (y + 79))
        stamp(c, x, y, .83, 0, () => {
          path(ink, 'M-24 -50 C-58 -39 -58 36 -24 50 H24 C59 39 59 -37 24 -50Z')
          edge(trim, 12, 'M-28 -50 H28 M-28 50 H28')
          edge(base, 4, 'M-43 -24 H43 M-46 26 H46 M-48 0 H48')
          bloom(0, 1, 23, gleam)
        })
      }
      break
    case 'mako':
      for (let x = -186; x < 522; x += 147) stamp(c, x, 13, 1, -.85, () => {
        for (let i = 0; i < 9; i++) {
          path(i % 2 ? trim : ink, 'M0 0 L-12 -113 12 -113Z')
          edge(gleam, 6, 'M-12 -91 L12 -91')
          c.rotate(.19)
        }
        dot(0, 0, 9, trim)
      })
      break
    case 'twin':
      ripples(ink, -112, 12, 12, 4)
      for (const [x, y, angle] of [[144, -6, -.14], [240, -54, 3.14]]) stamp(c, x, y, .83, angle, () => {
        path(gleam, 'M-19 -8 Q45 -50 92 0 Q55 36 3 11 L-49 21 -36 7 -93 28 -74 -2 -89 -30Z')
        path(ink, 'M45 -20 Q56 0 83 -6 L68 12 36 17 22 -18Z M-42 6 L-6 -17 12 2 -12 14Z')
        dot(71, 3, 6, base)
        edge(trim, 5, 'M80 4 L106 9 M82 -3 L105 -8')
      })
      break
    case 'blunder':
      dot(213, -63, 65, gleam)
      for (const x of [-260, -60, 208, 364, 535]) stamp(c, x, 21, .85, -.1, () => {
        edge(ink, 18, 'M-53 -79 L-65 192 M53 -79 L65 192 M-86 -56 H86 M0 -56 V-98')
        edge(trim, 6, 'M-83 -41 H83')
        path(ink, 'M-107 -127 Q0 -94 107 -127 L91 -102 Q0 -76 -91 -102Z')
      })
      petals(101, -356, 1106, -103, 259)
      break
    case 'wisp':
      bands(-510, 800, 42, 7, -.45, gleam)
      bands(-491, 800, 42, 3, -.45, trim)
      for (const [x, y, r] of [[-260, 69, 43], [128, -18, 67], [231, 212, 54], [419, -42, 44], [571, -54, 30]])
        bloom(x, y, r)
      break
    case 'riptide':
      for (let y = -194; y < 363; y += 99)
        for (let x = -335; x < 652; x += 113)
          bloom(x + y * .42, y, 17 + roll() * 30, roll() < .3 ? trim : ink)
      break
    case 'gale':
      dot(248, -22, 65, porcelain)
      ring(248, -22, 71, trim)
      ring(248, -22, 82, ink, 4)
      edge(base, 19, 'M-390 196 Q-101 40 42 38 L170 -10 242 -26 348 -102 522 -138')
      edge(trim, 5, 'M-384 187 Q-114 37 37 28 L173 -17 242 -30 348 -107 511 -148 M72 14 L36 -35 14 -121 M280 -59 L412 -20 506 -19 615 -62 798 -55 M-201 98 L-247 27')
      for (const [x, y, r] of [[-248, 56, 43], [-108, 62, 54], [20, -64, 39], [36, -27, 31], [86, 1, 49],
        [150, -3, 22], [241, -27, 34], [274, -46, 31], [348, -107, 50], [382, -28, 31], [568, -45, 53], [725, -48, 37]])
        bloom(x, y, r)
      petals(114, -345, 1170, -99, 236)
      break
    case 'trident':
      for (const turn of [0, Math.PI / 3, -Math.PI / 3]) stamp(c, 174, -32, 1, turn, () => {
        bands(-882, 942, 84, 17, 0, ink)
        bands(-881, 942, 84, 4, 0, gleam)
      })
      break
    case 'corsair':
      petals(145, -320, 1156, -132, 320)
      for (const [x, y, size] of [[-195, 71, .87], [151, -22, 1.18], [442, -47, .68], [690, -58, .41], [190, 156, .68]])
        stamp(c, x, y, size, -.12, () => {
          path(gleam, 'M-103 32 L-28 -3 -61 -67 24 -19 99 -61 49 -16 76 -32 119 -12 73 -19 42 15Z')
          path(ink, 'M-86 29 L-14 -10 36 -4Z M-55 -56 L34 -4 1 -33Z M46 -22 L91 -56 41 13Z')
          edge(trim, 4, 'M-103 32 L42 15 61 -25')
        })
      break
    case 'ada':
      for (let y = -235, j = 0; y < 341; y += 68, j++) {
        c.fillStyle = ink
        for (let x = -412 + j % 2 * 68; x < 1063; x += 136)
          c.fillRect(x, y, 68, 68)
      }
      bands(-345, 1121, 136, 6, .5, gleam)
      break
    case 'bastion':
      bands(-452, 1035, 155, 89, -.34, ink)
      for (const [x, y, size] of [[-192, 55, .64], [81, -28, .53], [251, 154, 1.04], [413, -36, .75], [845, -42, .48]])
        stamp(c, x, y, size, 0, () => {
          dot(0, 0, 105, base)
          ring(0, 0, 98, gleam, 7)
          radial(c, 20, () => dot(0, 82, 6, trim))
          bloom(0, 0, 64)
        })
      break
    case 'mariner':
      for (let x = -505; x < 1200; x += 122) stamp(c, x, -22, 1, roll() * .73 - .36, () => {
        edge(trim, 22, 'M0 -227 V-26 M0 -16 V114 M0 123 V284')
        path(trim, 'M0 -15 Q28 -91 130 -51 Q65 -53 0 -15 M0 -15 Q-35 -50 -139 10 Q-42 -45 0 -15')
        path(ink, 'M0 -15 Q55 -23 74 72 Q54 19 0 -15')
      })
      break
    case 'harrier':
      for (let i = 0; i < 5; i++) stamp(c, 0, 38 * i - 86, 1, 0, () => {
        const d = 'M-354 109 Q-257 59 -122 49 T114 -22 T349 -11 T560 -42 T746 -73 T942 -29'
        edge(i % 2 ? trim : ink, 24, d)
        edge(gleam, 4, d)
      })
      break
    case 'kite':
      // Fox mask flanked by nine curling tails.
      for (let i = 0; i < 9; i++) stamp(c, 184, -19, 1, (i < 4 ? Math.PI : 0) + (i % 5 - 2) * .19, () => {
        path(ink, 'M0 0 C137 -102 183 105 424 1 Q311 90 193 29 Q155 11 0 0Z')
        edge(trim, 7, 'M57 -5 C202 -29 226 94 564 4')
        edge(gleam, 5, 'M323 36 Q415 1 553 28')
      })
      petals(88, -352, 1424, -216, 306)
      stamp(c, 118, -12, .87, 0, () => {
        path(base, 'M85 -126 L135 -73 229 -73 289 -126 254 -3 188 57 114 -2Z')
        path(porcelain, 'M104 -101 L155 -60 217 -60 273 -105 246 -9 187 43 124 -11Z')
        path(ink, 'M114 -80 L164 -44 151 -16 126 -38Z M263 -85 L211 -44 227 -18 249 -43Z M173 -51 L188 -61 203 -51 188 -15Z M138 -8 L179 9 156 7Z M239 -8 L198 9 221 7Z')
        path(base, 'M131 -44 Q150 -20 177 -19 Q157 0 131 -44 M246 -44 Q227 -20 200 -19 Q220 0 246 -44 M174 13 L201 13 187 28Z')
        star(188, -43, 11)
      })
      bloom(197, 116, 39)
      break
    case 'long':
      for (let x = -412; x < 1127; x += 241) stamp(c, x, -27, .81 + roll() * .33, 0, () => {
        path(ink, 'M-197 114 L4 -86 201 112Z')
        path(gleam, 'M-82 -1 L4 -86 91 1 36 -25 44 -2 0 -24 -23 -7 -21 -35Z')
      })
      ripples(trim, 47, 6, 6, 4)
      break
    case 'knife':
      blade(c, () => {
        path(ink, 'M0 -43 L98 -8 Q178 -26 228 -6 T429 0 Q176 5 3 45Z')
        path(base, 'M-5 -17 Q99 36 226 -5 T432 1 Q105 8 0 43Z')
        edge(trim, 6, 'M-6 22 L62 10 107 14 188 -6 234 -1 287 -3 M63 10 L82 -10 108 -38 M174 -3 L208 -25')
        edge(gleam, 3, 'M236 2 Q300 -14 428 0 M1 30 L62 21')
        bloom(57, 3, 29, porcelain)
        bloom(96, -13, 24)
        bloom(140, 8, 24)
        bloom(204, -4, 21, porcelain)
        bloom(253, 0, 18)
        for (let i = 0; i < 8; i++)
          stamp(c, 273 + i * 14, Math.sin(i * 2) * 15, .51, 1.4 + Math.cos(i) * .61, () =>
            path(i % 3 ? ink : porcelain, 'M0 0 Q-20 -16 -4 -26 L0 -21 4 -26 Q18 -12 0 0'))
        for (const x of [268, 312, 349, 374]) star(x, Math.cos(x) * 4, (429 - x) * .059)
      })
      break
  }
}

function reef(weapon: FinishWeapon, b: Brush) {
  const { c, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, ripples } = b
  const bubbles = (count: number) => {
    for (let i = 0; i < count; i++) {
      const x = roll() * 1460 - 351, y = roll() * 413 - 177, r = roll() * 14 + 2
      ring(x, y, r, i % 4 ? trim : gleam, 2)
      dot(x - .41 * r, y - .41 * r, r * .18, gleam)
    }
  }
  const coral = (x: number, y: number, size: number, angle: number) => stamp(c, x, y, size, angle, () => {
    c.lineCap = 'round'
    const d = 'M0 33 V-15 L-13 -25 -6 -66 M-12 -35 L-31 -39 -41 -56 M0 5 L27 -7 29 -42 M28 -18 L49 -27 55 -54 M0 18 L-37 4 -49 -13'
    edge(ink, 16, d)
    edge(trim, 5, d)
    for (const [u, v] of [[-6, -66], [-41, -56], [29, -42], [55, -54], [-49, -13]]) dot(u, v, 5, gleam)
  })
  const seaStar = (x: number, y: number, size: number, turn: number) => stamp(c, x, y, size, turn, () => {
    radial(c, 5, () => {
      path(trim, 'M-17 -18 Q-9 -83 4 -57 L20 -17 0 6Z')
      path(ink, 'M0 -58 L19 -17 0 5Z')
      for (let i = 0; i < 3; i++) dot(0, i * 10 - 39, i + 1.5, gleam)
    })
    dot(0, 0, 8, gleam)
  })
  switch (weapon) {
    case 'flint': {
      bubbles(128)
      dot(226, -33, 78, base)
      ring(226, -33, 78, trim)
      ring(226, -33, 71, ink, 6)
      // Crest, cheek and curled tail of a lined seahorse.
      stamp(c, 141, -13, .84, 0, () => {
        const d = 'M110 -61 C68 -42 80 -21 113 -9 C169 11 80 69 73 28 Q71 8 94 14'
        edge(base, 46, d)
        edge(ink, 31, d)
        edge(gleam, 5, d)
        path(trim, 'M43 -105 L92 -73 62 -118 120 -88 144 -59 224 -53 219 -34 133 -40 109 -30 75 -55 40 -66 81 -75Z M69 -22 L36 -40 49 -2 34 11 94 7Z')
        dot(127, -62, 12, base)
        dot(129, -63, 6, gleam)
      })
      seaStar(68, -13, .53, -.21)
      for (const [x, y] of [[-49, 149], [54, -70], [139, -17], [334, -62]]) star(x, y, 15)
      break
    }
    case 'fin':
      for (let i = 0; i < 53; i++) {
        const x = roll() * 466 - 166, y = roll() * 305 - 117, r = 11 + roll() * 34
        dot(x, y, r, trim)
        dot(x, y, r - 4, base)
        dot(x, y + 3, r * .63, ink)
        dot(x - 4, y + 1, r * .19, gleam)
      }
      break
    case 'mako':
      for (const x of [-67, 93, 242, 389]) stamp(c, x, 31, 1, 0, () => {
        for (let i = -5; i < 6; i++) stamp(c, 0, 0, .69 + roll() * .41, i * .187, () => {
          edge(base, 14, 'M0 62 Q0 -56 13 -140')
          edge(ink, 10, 'M0 62 Q0 -56 13 -140')
          edge(trim, 5, 'M6 -67 L-20 -83 M9 -95 L26 -114')
          dot(13, -139, 5, gleam)
        })
      })
      break
    case 'twin':
      bands(-280, 470, 178, 113, -.26, ink)
      for (let x = -191; x < 380; x += 178) {
        const d = 'M' + x + ' -166 q-56 113 -19 147 t18 209'
        edge(base, 61, d)
        edge(gleam, 44, d)
      }
      break
    case 'blunder':
      bubbles(116)
      for (let i = -7; i < 8; i++) stamp(c, 250, -8, .85 + roll() * .51, i * .21, () => {
        path(ink, 'M-18 15 L0 -167 22 -9Z')
        edge(gleam, 5, 'M0 -153 L0 0')
      })
      path(ink, 'M-333 49 Q-46 155 106 -19 Q244 -147 422 -41 L472 -64 440 -34 483 -9 391 -11 Q214 100 120 1 Q-69 25 -289 203Z')
      for (let i = 0; i < 6; i++) stamp(c, 142 + i * 38, -36, 1, i * .11 - .31, () =>
        path(base, 'M-19 -56 Q64 -21 0 88 Q18 8 -19 -56'))
      path(trim, 'M108 -21 Q367 -134 441 -32 Q358 -66 108 -21 M162 22 L312 -16 267 42Z')
      dot(469, -42, 27, base)
      ring(469, -42, 19, gleam, 8)
      star(476, -48, 12)
      edge(ink, 8, 'M455 -13 Q477 1 521 -33')
      for (let i = 0; i < 9; i++) dot(488 + i * 17, -80 + (i % 3) * 21, 5, gleam)
      break
    case 'wisp':
      ripples(ink, -113, 22, 29, 8)
      for (let i = 0; i < 15; i++) {
        const x = i * 66 - 291, y = Math.sin(x / 102) * 51 - 19
        dot(x, y, 28, trim)
        dot(x - 3, y - 1, 20, gleam)
        dot(x + 2, y + 7, 9, ink)
      }
      break
    case 'riptide':
      for (let x = -402; x < 739; x += 31) stamp(c, x, 83, 1, roll() * .36 - .18, () => {
        path(roll() > .77 ? gleam : ink, 'M-9 222 C61 -1 -35 -79 62 -205 Q30 -119 44 -53 Q71 19 13 222Z')
      })
      break
    case 'gale':
      for (let y = -209; y < 211; y += 59) {
        for (let x = -429; x < 951; x += 78) {
          const u = x + y * .64
          dot(u, y, 49, base)
          dot(u, y - 4, 42, trim)
          dot(u, y - 9, 36, ink)
          edge(gleam, 4, 'M' + (u - 23) + ' ' + (y + 10) + ' q23 24 47 0')
        }
      }
      break
    case 'trident':
      for (let y = -34; y < 340; y += 119)
        for (let x = -393; x < 882; x += 124)
          coral(x + roll() * 18, y + roll() * 12, .87 + roll() * .52, roll() * .49 - .26)
      break
    case 'corsair': {
      // Mantas in a current. The long tail crosses onto the stock.
      const ray = (x: number, y: number, size: number, tilt: number) => stamp(c, x, y, size, tilt, () => {
        path(base, 'M-120 -2 Q-81 -24 -66 -67 L-87 -107 Q41 -75 94 -31 L139 -58 128 -14 128 14 139 58 94 31 Q41 75 -87 107 L-66 67 Q-81 24 -120 -2')
        path(ink, 'M-101 0 Q-62 -29 -79 -95 Q40 -68 84 -22 L120 -43 113 -5 113 5 120 43 84 22 Q40 68 -79 95 Q-62 29 -101 0')
        path(base, 'M-83 0 L-53 -48 55 -24 82 0 55 24 -53 48Z')
        for (const d of [-1, 1]) {
          stamp(c, 0, 0, 1, 0, () => {
            c.scale(1, d)
            path(trim, 'M-72 -84 Q-16 -70 56 -37 Q-36 -39 -72 -84')
            edge(gleam, 5, 'M-72 -84 Q-3 -72 77 -22 L116 -39')
            dot(85, -13, 8, base)
            dot(86, -15, 5, gleam)
            for (let i = 0; i < 6; i++) dot(52 - i * 14, -18 + i * 2, 4, gleam)
          })
        }
        star(4, 0, 18, trim)
      })
      path(base, 'M-333 169 Q-157 45 -32 38 Q135 -85 332 -89 L557 -65 358 2 171 26 93 1 -292 211Z')
      bands(-539, 1003, 176, 9, -.68, ink)
      bubbles(115)
      edge(base, 26, 'M-308 147 C-232 -40 -126 119 71 -18 Q154 -68 227 -25')
      edge(gleam, 5, 'M-308 147 C-232 -40 -126 119 71 -18 Q154 -68 227 -25')
      edge(trim, 5, 'M-272 149 Q-183 34 -59 66 T185 -16 M-117 24 Q22 -73 137 -63')
      for (const [x, y] of [[-167, 84], [66, -32], [126, -47], [218, -12], [358, -69]]) star(x, y, 15)
      ray(282, -32, .65, -.12)
      ray(505, -49, .48, -.18)
      ray(650, -59, .37, .12)
      ray(195, 143, .46, -1.49)
      break
    }
    case 'ada':
      bubbles(168)
      for (const [x, y, s, a] of [[-188, 64, .71, -.33], [108, -32, .81, -.24], [425, -39, .71, .24], [712, -49, .45, -.18], [189, 164, .59, -1.36]])
        stamp(c, x, y, s, a, () => {
          path(gleam, 'M27 -4 Q-3 -109 84 -83 L36 -37 16 -6 36 37 84 83 Q-3 109 27 4 M-60 0 L-103 -47 -32 -31 -32 31 -103 47Z')
          dot(79, 0, 26, gleam)
          dot(90, -7, 5, base)
          path(ink, 'M-84 0 Q-28 -95 55 -44 L71 -1 55 44 Q-29 96 -84 0')
          edge(base, 5, 'M-43 0 L-12 -32 27 -24 39 0 27 24 -12 32Z M-81 0 H-43 M27 -24 L55 -41 M27 24 L55 41')
          dot(1, 0, 18, trim)
        })
      break
    case 'bastion':
      for (const [x, y, s] of [[-195, 92, .94], [101, -32, .76], [254, 151, 1.21], [393, -29, .84], [756, -51, .38]]) {
        dot(x, y, 80 * s, ink)
        ring(x, y, 74 * s, gleam)
        seaStar(x, y, s, x / 56)
      }
      break
    case 'mariner':
      bubbles(122)
      for (const [x, y, s] of [[-176, 81, .79], [136, -28, 1.13], [406, -21, .91], [718, -54, .54]])
        stamp(c, x, y, s, -.1, () => {
          path(gleam, 'M-135 -48 L-45 0 -135 48 Q-115 -1 -135 -48')
          path(ink, 'M-95 -1 Q-37 -99 110 -8 Q19 89 -95 -1')
          path(base, 'M-81 0 Q-40 -62 85 -13 Q-8 -24 -19 19 Q-31 -11 -81 0')
          dot(70, -6, 10, base)
          dot(73, -9, 4, trim)
        })
      break
    case 'harrier':
      for (let x = -322; x < 982; x += 175) stamp(c, x, -16 + Math.cos(x) * 34, 1, x, () => {
        dot(0, 0, 82, ink)
        radial(c, 13, () => edge(trim, 5, 'M0 12 Q-25 53 7 76'))
        edge(base, 18, 'M78 0 C78 -74 -59 -92 -59 -4 S59 60 47 -7 S-41 -33 -33 2 Q-23 35 0 0')
        edge(gleam, 8, 'M78 0 C78 -74 -59 -92 -59 -4 S59 60 47 -7 S-41 -33 -33 2 Q-23 35 0 0')
      })
      break
    case 'kite':
      for (let y = -211; y < 266; y += 53)
        for (let x = -373; x < 1056; x += 85)
          stamp(c, x + roll() * 42, y + roll() * 28, .42 + roll() * .56, Math.sin(x / 117) * .39, () =>
            path(roll() < .3 ? gleam : ink, 'M-38 -26 L-15 -4 Q21 -30 45 0 Q13 29 -15 4 L-38 26Z'))
      break
    case 'long': {
      const d = 'M-345 147 Q-208 41 -94 50 T122 -25 T345 -37 T537 -43 T814 -49 T994 -41'
      edge(trim, 72, d)
      edge(ink, 61, d)
      edge(base, 31, d)
      edge(gleam, 9, d)
      path(ink, 'M860 -51 Q918 -93 1044 -61 L988 -53 1009 -38Z')
      dot(963, -61, 9, base)
      dot(965, -63, 4, gleam)
      break
    }
    case 'knife':
      blade(c, () => {
        path(base, 'M-34 -46 H450 V54 H-34Z')
        edge(ink, 17, 'M0 37 Q115 -23 216 21 T427 0')
        edge(gleam, 3, 'M0 35 Q115 -25 216 19 T427 0')
        for (const [x, y, s, a] of [[54, 12, .6, -.56], [152, 15, .65, .5], [241, 14, .66, .21], [334, 7, .5, .4]])
          coral(x, y, s, a)
        for (const [x, y, s, a] of [[91, -4, .5, .4], [191, 4, .42, 1.15], [289, -5, .36, -.74]]) {
          dot(x, y, 55 * s, base)
          seaStar(x, y, s, a)
        }
        for (const x of [129, 224, 325, 370, 397]) star(x, Math.sin(x) * 8, x > 330 ? 5 : 10)
      })
      break
  }
}

function abyss(weapon: FinishWeapon, b: Brush) {
  const { c, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, sparks } = b
  const tendril = (d: string, size: number) => {
    edge(base, size + 12, d)
    edge(ink, size, d)
    c.save()
    c.lineCap = 'round'
    c.setLineDash([1, size * .73])
    edge(gleam, size * .35, d)
    c.restore()
  }
  const teeth = (x: number, y: number, count: number, drop: number) => {
    for (let i = 0; i < count; i++) {
      const u = x + i * 21, v = y + Math.sin(i / 2) * 7
      path(gleam, 'M' + u + ' ' + v + ' l16 1 -23 ' + (drop * (.37 + roll() * .63)) + 'Z')
    }
  }
  switch (weapon) {
    case 'flint':
      bands(-205, 470, 84, 31, .19, ink)
      for (let y = -163, row = 0; y < 242; y += 27, row++)
        for (let x = -142; x < 440; x += 84) {
          c.fillStyle = row % 3 ? trim : gleam
          c.fillRect(x + y * .19, y, row % 3 ? 22 : 53, 5)
        }
      break
    case 'fin':
      for (let i = 0; i < 92; i++) {
        const x = roll() * 525 - 170, y = roll() * 344 - 130
        dot(x, y, 3 + 29 * roll(), i % 2 ? base : ink)
        if (i % 5 === 0) dot(x, y, 4 + roll() * 5, gleam)
      }
      break
    case 'mako':
      for (const [x, y, r] of [[-37, 110, 58], [85, -31, 72], [227, -31, 52], [345, -56, 33]]) {
        dot(x, y, r, base)
        ring(x, y, r * .9, ink, 6)
        dot(x, y, r * .67, trim)
        dot(x, y, r * .53, gleam)
        dot(x + 7, y - 5, r * .32, base)
        dot(x + 14, y - 13, r * .12, gleam)
      }
      break
    case 'twin':
      for (const x of [-128, 65, 255]) {
        for (let j = 0; j < 7; j++) {
          const start = x + j * 21
          const d = 'M' + start + ' 230 q-41 -92 -6 -192 t0 -173'
          edge(j % 2 ? ink : trim, 17, d)
          edge(base, 7, d)
          dot(start - 6, 38, 6, gleam)
        }
      }
      break
    case 'blunder':
      sparks(113, trim)
      path(ink, 'M-379 109 Q-92 88 36 -49 Q151 -132 353 -68 L675 -154 574 -26 591 87 424 91 259 36 78 12 -291 196Z')
      path(base, 'M107 -21 L244 -51 637 -91 517 2 608 63 332 28 177 5Z')
      teeth(251, -57, 18, 81)
      teeth(282, 19, 14, -56)
      dot(120, -45, 33, base)
      ring(120, -45, 23, trim, 10)
      dot(122, -48, 13, gleam)
      break
    case 'wisp':
      sparks(110, ink)
      for (const [x, y, s, a] of [[-256, 68, .56, 1.15], [410, -57, .57, -1.38], [126, -30, .91, -1.36]])
        stamp(c, x, y, s, a, () => {
          for (let i = 0; i < 6; i++) {
            const d = 'M' + (i * 18 - 44) + ' 0 q38 41 -4 87 t-3 76 t-6 91'
            edge(i % 2 ? trim : ink, 10, d)
            if (i % 2 === 0) edge(gleam, 3, d)
          }
          path(ink, 'M-63 7 C-75 -91 72 -87 63 7 Q-2 34 -63 7')
          edge(gleam, 5, 'M-63 7 C-75 -91 72 -87 63 7 Q-2 34 -63 7')
          edge(trim, 7, 'M-33 12 Q-33 -39 -3 -59 Q33 -39 33 12')
          for (let i = 0; i < 5; i++) dot(i * 21 - 42, -7, 4, gleam)
        })
      tendril('M213 8 Q182 90 212 141 T197 296', 28)
      break
    case 'riptide':
      // An anglerfish pursuing its own luminous lure.
      sparks(135, ink)
      path(ink, 'M-350 38 Q-183 58 -85 -4 L-142 -99 28 -29 Q141 -114 226 -38 L191 5 308 19 203 105 91 37 -41 21 -262 191Z')
      path(trim, 'M-181 69 L-85 -4 0 -2 27 9 -104 39 -213 136Z M-49 -28 L-81 -124 39 -53Z')
      path(base, 'M111 -10 L221 -53 365 -38 244 26 178 40Z M-125 11 L6 -22 -19 0 54 -15 -92 35Z')
      edge(ink, 25, 'M89 -46 Q109 -139 272 -91 T449 -63')
      edge(gleam, 4, 'M92 -51 Q109 -139 272 -91 T449 -63')
      edge(trim, 12, 'M138 -9 L222 -52 M175 26 L307 7')
      teeth(166, -33, 5, 51)
      teeth(200, 15, 5, -37)
      dot(93, -28, 36, base)
      ring(93, -28, 25, trim, 9)
      dot(93, -28, 12, gleam)
      star(99, -32, 15)
      dot(440, -50, 47, base)
      ring(440, -50, 44, ink, 7)
      dot(440, -50, 17, gleam)
      star(440, -50, 50)
      tendril('M150 47 Q244 71 200 168 T190 323', 34)
      break
    case 'gale':
      for (let i = 0; i < 8; i++) stamp(c, 0, i * 22 - 108, 1, 0, () => {
        const d = 'M-359 70 L-193 -7 7 57 166 -21 269 41 301 -7 401 -55 564 16 899 -92'
        edge(i === 4 ? gleam : i % 2 ? ink : trim, i === 4 ? 10 : 7, d)
      })
      break
    case 'trident':
      for (let i = -1; i <= 1; i++) {
        const d = 'M218 ' + (i * 34 - 26) + ' C91 72 -20 -91 -124 26 S-217 98 -344 109'
        tendril(d, 24)
      }
      path(ink, 'M160 -15 L245 -89 336 -61 346 -137 582 -55 364 47 322 2 234 33Z')
      edge(gleam, 6, 'M221 -74 L536 -55 252 22 M309 -35 L499 -54')
      dot(235, -28, 34, base)
      dot(239, -29, 22, trim)
      dot(241, -27, 11, gleam)
      break
    case 'corsair':
      for (let i = 0; i < 41; i++) {
        const x = -378 + i * 30, y = Math.sin(x / 67) * 24 - x * .144 + 6
        stamp(c, x, y, .73 + roll() * .49, Math.cos(x / 67) * .45, () => {
          path(ink, 'M0 10 Q-52 -71 0 -89 Q47 -63 0 10')
          edge(trim, 6, 'M0 -66 Q-24 1 0 22 T-8 130')
          dot(0, -21, 8, gleam)
        })
      }
      tendril('M232 43 Q154 145 199 251', 33)
      break
    case 'ada':
      for (let x = -365; x < 963; x += 67) {
        const d = 'M' + x + ' -221 q110 139 0 236 t0 301'
        edge(base, 78, d)
        edge(ink, 50, d)
        edge(trim, 10, d)
        dot(x + 39, -38, 10, gleam)
      }
      break
    case 'bastion':
      bands(-412, 1065, 84, 45, .14, ink)
      for (const [x, y, s] of [[-168, 77, .56], [126, -28, .59], [251, 154, 1.07], [482, -33, .57], [776, -51, .42]])
        stamp(c, x, y, s, 0, () => {
          dot(0, 0, 103, base)
          ring(0, 0, 90, trim, 25)
          radial(c, 14, () => dot(0, 90, 7, base))
          ring(0, 0, 66, gleam, 5)
          path(ink, 'M-43 -33 Q-10 -63 25 -48 L-32 -8Z')
        })
      break
    case 'mariner':
      sparks(90, trim)
      for (const d of [
        'M161 -18 C-70 -137 -95 117 -332 81', 'M180 -10 C12 -101 -116 154 -297 139',
        'M147 -17 C2 -5 111 146 -77 123', 'M98 16 Q48 31 -91 5 T-229 150',
        'M221 -3 C305 88 379 -84 579 -54 S805 -56 891 -59', 'M176 -9 C325 -98 398 94 502 -16',
        'M190 -18 Q374 -131 496 -42 T676 -53', 'M196 12 Q293 -3 414 -53 T817 -48',
      ]) tendril(d, 26)
      stamp(c, 98, -11, .94, 0, () => {
        path(ink, 'M80 11 C36 -129 294 -144 279 4 L238 27 187 12 132 36Z')
        path(base, 'M76 -55 Q224 2 284 -64 Q240 62 185 0 Q118 45 76 -55')
        for (const x of [137, 228]) {
          dot(x, -20, 19, trim)
          dot(x, -20, 10, base)
          star(x, -20, 18)
        }
        edge(gleam, 5, 'M101 -69 Q172 -114 232 -79')
      })
      break
    case 'harrier':
      bands(-472, 1127, 264, 126, .25, ink)
      for (let x = -397; x < 1039; x += 132) {
        path(trim, 'M' + x + ' -31 l111 -53 0 89Z')
        dot(x, -31, 28, base)
        dot(x, -31, 15, gleam)
      }
      break
    case 'kite':
      for (let i = 0; i < 14; i++) stamp(c, 0, i * 17 - 135, 1, 0, () => {
        const d = 'M-401 151 Q-110 -38 78 -6 T434 -37 T746 -56 T1121 -38'
        edge(i % 2 ? trim : ink, 9, d)
        c.setLineDash([3, 29])
        edge(gleam, 12, d)
      })
      break
    case 'long':
      for (let x = -398; x < 1188; x += 39) {
        const top = roll() * 147 - 193
        edge(ink, 14, 'M' + x + ' ' + top + ' q-41 133 20 257 t9 211')
        dot(x, top, 11, trim)
        dot(x, top, 6, gleam)
      }
      break
    case 'knife':
      blade(c, () => {
        path(ink, 'M-5 -44 L292 -6 426 0 0 43Z')
        path(base, 'M2 0 L39 -37 132 -19 112 2 138 17 54 33Z')
        path(trim, 'M6 0 L56 -32 48 -14 83 -30 124 -15 111 0 51 2 100 20 46 25Z')
        path(base, 'M5 1 L88 6 102 17 31 13Z M104 -12 L80 -7 91 5Z')
        dot(65, -9, 14, base)
        star(65, -9, 12)
        teeth(15, 0, 3, 16)
        for (let i = 0; i < 13; i++) stamp(c, 120 + 20 * i, 0, 1 - i * .064, -.03, () => {
          path(base, 'M-3 0 L20 -27 12 -3 20 27Z')
          edge(gleam, 4, 'M23 -23 L0 0 23 23')
        })
        edge(gleam, 4, 'M115 0 H417')
      })
      break
  }
}

function overgrowth(weapon: FinishWeapon, b: Brush) {
  const { c, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, sparks } = b
  const leaf = (x: number, y: number, s: number, tilt: number, fill = ink) => stamp(c, x, y, s, tilt, () => {
    path(fill, 'M0 0 Q-55 -49 0 -114 Q61 -37 0 0')
    edge(fill === ink ? gleam : base, 4, 'M0 9 V-91 M0 -24 L-17 -51 M0 -41 L18 -69')
  })
  const spots = (count: number, x: number, w: number, y: number, h: number) => {
    for (let i = 0; i < count; i++) stamp(c, x + roll() * w, y + roll() * h, .47 + roll() * .77, roll() * 6, () => {
      path(base, 'M-18 0 Q-22 -34 17 -25 Q39 5 19 19 Q-13 34 -18 0')
      path(trim, 'M-8 3 Q1 -24 15 -10 Q21 19 -8 3')
    })
  }
  switch (weapon) {
    case 'flint':
      for (let i = 0; i < 52; i++)
        leaf(roll() * 635 - 176, roll() * 331 - 122, .41 + roll() * .57, roll() * 6, i % 4 ? ink : trim)
      break
    case 'fin':
      dot(145, -33, 72, gleam)
      for (let i = 0; i < 28; i++) {
        const x = roll() * 466 - 161, y = roll() * 68 - 165
        dot(x, y, 68, i % 2 ? ink : base)
        leaf(x, y, roll() * .6 + .59, Math.PI + roll() * 2 - 1, i % 3 ? ink : trim)
      }
      break
    case 'mako':
      for (let i = 0; i < 10; i++) {
        for (let x = -221; x < 525; x += 78) stamp(c, x + i % 2 * 39, i * 66 - 166, 1, 0, () => {
          const d = 'M0 -44 L39 -22 V22 L0 44 -39 22 -39 -22Z'
          path(roll() > .38 ? ink : base, d)
          edge(gleam, 4, d)
        })
      }
      break
    case 'twin':
      // Two macaws meet beak to beak between the barrels.
      for (let i = 0; i < 19; i++) leaf(i * 29 - 155, 34 + roll() * 106, .8 + roll() * .81, .89 - roll() * 1.8)
      dot(140, -30, 97, trim)
      ring(140, -30, 102, gleam, 5)
      for (const side of [-1, 1]) stamp(c, 140, -25, 1.16, 0, () => {
        c.scale(side, 1)
        path(base, 'M2 -21 C63 -129 145 -124 161 -27 L236 14 127 -2 198 72 97 44 29 154 51 35 29 -3 0 31Z')
        path(ink, 'M8 -20 Q84 -125 132 -31 L155 0 111 -9 141 39 93 20 44 89 64 12 37 -23Z')
        path(trim, 'M3 -21 Q30 -31 55 -22 L38 -2 5 22Z M93 -16 Q156 -24 226 22 L146 -6 191 30Z')
        path(gleam, 'M31 -23 Q48 -62 97 -39 L76 -30 91 -27 77 -16 81 -8 47 4Z')
        dot(57, -25, 14, base)
        dot(57, -25, 8, trim)
        dot(57, -25, 4, base)
        dot(60, -28, 3, gleam)
        edge(gleam, 3, 'M59 26 L115 -6 M64 39 L125 12 M73 48 L96 38')
      })
      star(140, 7, 15)
      break
    case 'blunder':
      for (let x = -325; x < 833; x += 127) stamp(c, x, 104, .84 + roll() * .48, .37, () => {
        edge(gleam, 6, 'M0 24 V-268')
        for (let i = 0; i < 7; i++) {
          c.translate(0, -34)
          c.scale(-1, 1)
          path(ink, 'M0 0 Q-38 11 -67 -39 Q-13 -45 0 -14Z')
          path(trim, 'M-67 -39 L-41 -69 -19 -35Z')
        }
      })
      break
    case 'wisp':
      bands(-431, 753, 121, 64, .35, trim)
      edge(ink, 24, 'M41 -56 L84 -97 129 -7 211 15 342 94 254 -61 385 -54')
      path(ink, 'M9 6 L55 -57 Q114 -128 268 -27 L213 30 98 9Z')
      spots(19, 109, 118, -45, 54)
      spots(15, 183, 97, 78, 212)
      dot(93, -60, 34, gleam)
      dot(93, -60, 23, base)
      dot(87, -67, 6, gleam)
      edge(base, 6, 'M13 0 L95 -17')
      for (const [x, y] of [[73, -91], [340, 94], [393, -56]])
        for (let i = -1; i <= 1; i++) dot(x + i * 19, y + Math.abs(i) * 9, 11, gleam)
      break
    case 'riptide':
      for (let i = 0; i < 19; i++) {
        const x = i * 56 - 358, y = Math.sin(x / 68) * 31 - x * .19 + 17
        leaf(x, y, .75 + roll() * .38, .39 + Math.PI * (i % 2))
      }
      edge(trim, 11, 'M-363 82 Q-205 15 -121 19 T38 27 T196 -11 T354 -41 T535 -72')
      leaf(210, 35, 1.18, 3.15)
      leaf(222, 163, 1.19, 3.33)
      break
    case 'gale':
      path(ink, 'M-367 -202 H902 V210 H-396Z')
      for (let x = -430; x < 970; x += 79) stamp(c, x, roll() * 52 - 28, 1, .32, () => {
        path(base, 'M-88 -272 L-20 -87 -41 -111 0 51 15 -52 42 -28 -25 -239Z M27 227 L43 27 77 -23 66 91 81 51 90 214Z')
        edge(gleam, 5, 'M-42 -118 L-8 40')
      })
      break
    case 'trident':
      for (let x = -412; x < 912; x += 228) stamp(c, x, 99, 1, .47, () => {
        edge(gleam, 9, 'M0 153 V-284')
        for (let j = 0; j < 11; j++) {
          c.translate(0, -32)
          path(ink, 'M0 0 Q52 -66 143 -58 Q80 -53 0 23 M0 -13 Q-108 -91 -173 -33 Q-88 -56 0 12')
        }
      })
      break
    case 'corsair':
      leaf(-272, 148, 1.75, .49)
      leaf(436, -61, 1.12, 2.13, trim)
      leaf(147, 211, 1.74, .55)
      edge(ink, 42, 'M153 -49 C-64 -56 -212 148 -75 106 Q-16 82 -77 58')
      path(ink, 'M-12 38 Q52 -133 241 -26 L289 -96 369 -11 312 28 82 11Z')
      for (let x = 28; x < 213; x += 48) path(trim, 'M' + x + ' -61 l45 19 -33 54Z')
      edge(gleam, 8, 'M59 -66 L239 -25 273 -36 M333 5 L533 -47 687 -50')
      dot(282, -31, 36, base)
      ring(282, -31, 23, gleam, 13)
      dot(292, -31, 5, trim)
      break
    case 'ada':
      // Jaguar's eyes straddle the receiver, rosettes continue down the magazine.
      path(ink, 'M-401 -272 H921 V341 H-401Z')
      spots(204, -382, 1328, -159, 328)
      spots(21, 134, 153, 108, 212)
      for (const side of [-1, 1]) stamp(c, 169, -33, .81, 0, () => {
        c.scale(side, 1)
        path(ink, 'M0 -38 L102 -100 159 -55 109 -7 87 44 0 81Z')
        path(base, 'M2 -55 L68 -85 45 -56 115 -61 133 -35 171 -63 118 7 56 11 38 64 0 63 0 38 21 5Z')
        path(gleam, 'M25 -27 L83 -39 121 -34 97 -9 52 -10Z')
        dot(72, -27, 16, base)
        star(81, -33, 7)
        path(trim, 'M0 -23 L36 -7 31 19 2 28Z')
        edge(base, 6, 'M75 28 L218 -14 M89 38 L212 26')
      })
      path(base, 'M135 -7 L204 -7 169 17Z')
      break
    case 'bastion':
      sparks(137, trim)
      for (const [x, y, s, a] of [[-143, 72, .63, .31], [87, -29, .69, -.2], [251, 154, .93, -.2], [398, -21, .77, .3], [780, -47, .49, .13]])
        stamp(c, x, y, s, a, () => {
          for (const side of [1, -1]) {
            c.scale(side, 1)
            path(ink, 'M2 4 Q41 -91 109 -72 Q91 6 46 4 Q98 31 41 74 Q5 58 2 4')
            edge(gleam, 4, 'M7 4 L91 -56 M7 4 L64 0 M7 4 L48 43')
            edge(base, 8, 'M5 4 L76 -22 M5 4 L47 20')
            dot(29, 48, 12, trim)
            dot(29, 48, 6, base)
          }
          edge(trim, 10, 'M0 -37 V44')
        })
      break
    case 'mariner':
      for (let x = -404; x < 1090; x += 186) stamp(c, x, 57, .88, -.35, () => {
        edge(trim, 7, 'M0 173 V-191')
        for (let j = 0; j < 17; j++) {
          c.translate(0, -16)
          c.scale(-1, 1)
          path(ink, 'M0 0 Q24 -75 115 -70 Q93 -26 0 0')
          edge(gleam, 4, 'M0 0 L91 -58')
        }
      })
      break
    case 'harrier':
      bands(-571, 1177, 51, 21, -.42, ink)
      for (let i = 0; i < 116; i++) stamp(c, roll() * 1325 - 363, roll() * 462 - 212, .49 + roll() * .62, .39, () =>
        path(i % 3 ? base : gleam, 'M-7 11 Q0 23 7 11 L0 -58Z'))
      break
    case 'kite':
      for (const [x, y, s] of [[-217, 31, .78], [122, -25, .63], [296, -33, .61], [211, 110, .42], [530, -43, .53], [782, -52, .37], [910, -45, .39]])
        stamp(c, x, y, s, .37 - roll(), () => {
          path(ink, 'M8 -1 Q-9 -77 47 -104 Q83 -95 11 0 Q-4 71 56 102 Q91 102 8 -1 M5 0 Q-58 -122 -91 -65 Q-61 -18 5 0 Q-58 105 -90 65 Q-35 2 5 0')
          edge(trim, 13, 'M-108 0 H46')
          dot(52, 0, 16, gleam)
        })
      break
    case 'long':
      for (const [i, d] of [
        'M-324 152 Q-102 181 78 15 T369 -9', 'M-343 59 Q-225 177 82 -19 T370 13',
        'M-329 105 C-168 184 -50 -55 184 -9 S218 57 326 -3', 'M-288 7 Q-122 149 104 16 T398 -21',
      ].entries()) {
        edge(base, 49, d)
        edge(i === 1 ? trim : ink, 36, d)
        edge(gleam, 5, d)
      }
      path(ink, 'M147 -24 Q314 -143 442 -41 L375 -17 276 9 166 45Z')
      path(trim, 'M211 1 L318 -25 380 -18 337 23 267 29Z M379 -47 L526 -47 398 -27Z')
      path(gleam, 'M178 -16 L231 -48 204 -63 336 -43 232 8 273 -28Z')
      dot(363, -53, 18, base)
      dot(368, -56, 7, gleam)
      for (let x = 551; x < 1075; x += 116) leaf(x, -39, .89, 1.21)
      for (let x = -19; x < 390; x += 71) leaf(x, -184, .69, 1.93)
      break
    case 'knife':
      blade(c, () => {
        path(ink, 'M0 -45 L427 0 0 39Z')
        for (let i = 0; i < 12; i++) {
          const x = i * 27
          path(base, 'M' + x + ' 0 l95 -53 -62 53 62 53Z')
        }
        edge(trim, 6, 'M1 23 Q89 -33 184 -1 T426 0')
        for (const [x, y, s] of [[58, -5, .82], [142, -5, .58], [209, 4, .39]]) stamp(c, x, y, s, -.33, () => {
          radial(c, 5, () => {
            path(gleam, 'M0 0 C-46 -21 -27 -57 -3 -39 Q37 -58 0 0')
            path(base, 'M0 -4 L-9 -29 -1 -21 9 -36Z')
          })
          dot(0, 0, 14, trim)
          dot(0, 0, 6, gleam)
        })
        for (let x = 263; x < 401; x += 24) star(x, 0, (427 - x) * .083)
      })
      break
  }
}
