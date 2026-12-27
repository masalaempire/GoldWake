import { blade, stamp, type Brush, type FinishArt } from './tools.ts'

const turn = 2 * Math.PI

function snowflake({ c, edge, path, gleam, ink }: Brush, x: number, y: number, r: number) {
  stamp(c, x, y, r / 50, 0, () => {
    for (let i = 0; i < 6; i++) {
      c.rotate(turn / 6)
      path(ink, 'M0 -5 L-6 -16 0 -45 6 -16 Z')
      edge(gleam, 4, 'M0 0 V-50 M-12 -38 L0 -26 12 -38 M-9 -21 L0 -12 9 -21')
    }
  })
}

// Individual shafts of polar light start at the same sinuous horizon.
function auroralCurtain({ c, roll, ink, gleam, trim, edge }: Brush) {
  let horizon = ''
  c.save()
  for (let x = -400; x < 1160; x += 6) {
    const y = 40 * Math.sin(x / 69) + 19 * Math.sin(x / 33)
    horizon += (horizon ? ' L' : 'M') + x + ' ' + y
    c.globalAlpha = .35 + roll() * .65
    c.fillStyle = x % 18 ? ink : trim
    c.fillRect(x, y, 6, -40 - roll() * 150)
    c.fillStyle = gleam
    c.fillRect(x, y, 3, -10 - roll() * 35)
  }
  c.restore()
  edge(gleam, 5, horizon)
}

const aurora: FinishArt = {
  colors: {
    flint:   [0x143252, 0x19a496, 0xc3ffda, 0x66b8c8],
    fin:     [0x113642, 0x5583c9, 0x9bffd8, 0xd5cff0],
    mako:    [0x08224b, 0x469bdb, 0xbffff9, 0x64dfb2],
    twin:    [0x243458, 0x04b088, 0xc5f6ff, 0x9eaae7],
    blunder: [0x1a3f55, 0x76bba3, 0xedffed, 0xbcdbe4],
    wisp:    [0x223554, 0x4d93b8, 0x99ffe9, 0xb1c6f3],
    riptide: [0x062a47, 0x14b99b, 0xafffe1, 0x8993fe],
    gale:    [0x143d4c, 0x217b8a, 0xd0fff7, 0x89c9c3],
    trident: [0x073239, 0x36c4a8, 0xf4ffd1, 0xd9c176],
    corsair: [0x11205e, 0x3dbdc4, 0xdafaff, 0xad89f6],
    ada:     [0x102346, 0x646ec9, 0xbdffe3, 0x4bc8aa],
    bastion: [0x11334d, 0x41cfad, 0xd8fff5, 0x9ca2d5],
    mariner: [0x163753, 0x4874a4, 0xe4fff9, 0x97cedc],
    harrier: [0x092550, 0x0a9f94, 0xb0fff9, 0xdda9fc],
    kite:    [0x122956, 0x44bcbc, 0xf0ffd5, 0x8dadd4],
    long:    [0x17264b, 0x2cc297, 0xecffbe, 0xffb47e],
    knife:   [0x091842, 0x04dca3, 0xc7fff6, 0x996aff],
  },
  draw(weapon, brush) {
    const { c, roll, base, ink, gleam, trim, dot, ring, edge, path, star, sparks, bands, ripples } = brush
    switch (weapon) {
      case 'flint':
        for (let i = 0; i < 4; i++) {
          stamp(c, 0, 17 * i, 1, 0, () =>
            edge(i === 1 ? gleam : ink, 9, 'M-190 156 Q97 -204 131 -55 C176 161 284 -254 475 -51'))
        }
        for (const x of [34, 126, 204, 307]) star(x, -27 + 32 * Math.cos(x / 34), 22)
        break
      case 'fin':
        for (let i = 0; i < 5; i++) {
          stamp(c, 193 + i * 7, -46 + i * 20, 1, 0, () => {
            path(ink, 'M0 0 L-340 -116 -179 -24Z')
            path(gleam, 'M0 0 L-264 -79 -126 -25Z')
          })
        }
        edge(trim, 9, 'M-141 139 L143 -7 223 -91 306 -83')
        snowflake(brush, 175, -40, 34)
        break
      case 'mako':
        bands(-163, 540, 96, 53, .37, ink)
        stamp(c, 64, -29, 1, 0, () => {
          dot(0, 0, 68, base)
          for (let i = 0; i < 12; i++) {
            c.rotate(turn / 12)
            path(i % 2 ? trim : gleam, 'M-5 -18 L0 -69 14 -52 7 -25 Z')
          }
          star(0, 0, 31)
        })
        break
      case 'twin':
        for (const [x, y] of [[76, -14], [208, -40]]) {
          for (const r of [65, 74, 82]) ring(x, y, r, trim, 3)
          dot(x, y, 63, ink)
          dot(x, y, 54, base)
          snowflake(brush, x, y, 50)
        }
        sparks(98, gleam)
        break
      case 'blunder':
        for (let x = -390; x < 750; x += 62) {
          const y = roll() * 103
          path(ink, 'M' + x + ' -223 l106 ' + (191 + y) + ' -83 117Z')
          path(gleam, 'M' + (x + 9) + ' -223 l128 ' + (226 + y) + ' -72 -62Z')
        }
        sparks(192, gleam)
        break
      case 'wisp':
        bands(-455, 820, 86, 6, -.69, ink)
        bands(-455, 820, 86, 6, .69, trim)
        for (let x = -283; x < 681; x += 86) {
          snowflake(brush, x, 0, 30)
          snowflake(brush, x + 43, -62, 17)
        }
        break
      case 'riptide':
        for (let i = 0; i < 6; i++) {
          stamp(c, i * 17, i * 23, 1, 0, () => {
            edge(i % 2 ? ink : trim, 20, 'M-460 19 Q-174 218 -114 -37 T141 -34 T420 -59 T665 -122')
            edge(i % 3 ? base : gleam, 4, 'M-460 19 Q-174 218 -114 -37 T141 -34 T420 -59 T665 -122')
          })
        }
        for (const x of [-100, 37, 186, 409]) star(x, -25, 25)
        break
      case 'gale':
        // A fox runs along the receiver, trailing a fan of luminous tails.
        path(base, 'M-376 -145 H587 L516 -16 329 65 -376 227Z')
        sparks(134, gleam)
        for (let i = 0; i < 4; i++) {
          stamp(c, 196, -9, 1, 0, () => {
            c.rotate(.12 * i)
            path(i % 2 ? trim : ink, 'M0 0 C-215 -88 -267 242 -559 105 C-244 337 -131 -59 0 0Z')
            edge(gleam, 5, 'M-15 0 C-196 -29 -262 235 -488 147')
          })
        }
        path(ink, 'M56 15 L107 -43 182 -38 195 -26 258 -97 266 -52 287 -36 343 -12 298 15 227 9 352 32 238 40 168 14 105 0 13 60Z')
        path(gleam, 'M56 8 L142 -33 183 -19 207 -37 187 -88 250 -56 294 -37 345 -13 277 3 219 -8 182 15 123 -4 75 31 4 42Z')
        path(base, 'M206 -66 L243 -48 221 -42Z M249 -41 L288 -26 265 -18Z M319 -22 L345 -13 323 -6Z')
        star(267, -28, 8, trim)
        edge(gleam, 5, 'M322 23 Q434 81 534 -24 T789 -63')
        for (const x of [-219, -77, 67, 479, 644]) snowflake(brush, x, x < 0 ? 48 : -61, 22)
        break
      case 'trident':
        for (let x = -416; x < 932; x += 192) {
          stamp(c, x, -23, 1, 0, () => {
            path(ink, 'M-93 44 L-76 -52 -39 -11 0 -92 39 -11 76 -52 93 44Z')
            edge(trim, 9, 'M-93 44 L-76 -52 -39 -11 0 -92 39 -11 76 -52 93 44Z')
            star(0, -3, 37)
          })
        }
        break
      case 'corsair':
        auroralCurtain(brush)
        edge(trim, 19, 'M-386 144 C-129 29 18 -148 159 -11 S245 99 392 -34 S705 61 846 -111')
        edge(gleam, 4, 'M-386 144 C-129 29 18 -148 159 -11 S245 99 392 -34 S705 61 846 -111')
        for (const x of [-231, 72, 288, 475, 673]) snowflake(brush, x, x < 0 ? 76 : -18, 28)
        break
      case 'ada':
        for (let y = -248; y < 264; y += 82) {
          for (let x = -380 + Math.abs(y % 164); x < 976; x += 164) {
            stamp(c, x, y, 1, 0, () => {
              path(ink, 'M0 0 L79 -76 153 -5 96 65Z')
              path(trim, 'M0 0 L79 -76 41 -7 96 65Z')
              path(gleam, 'M46 -4 L79 -76 70 -20 147 -5Z')
            })
          }
        }
        break
      case 'bastion':
        bands(-398, 1100, 112, 61, -.42, ink)
        for (const r of [53, 78, 99]) ring(251, 154, r, trim, 10)
        for (const x of [82, 356, 592, 843]) {
          dot(x, -30, 50, base)
          ring(x, -30, 47, trim)
          star(x, -30, 50)
        }
        break
      case 'mariner':
        for (let x = -389; x < 1022; x += 129) {
          stamp(c, x, -38 - roll() * 67, 1, 0, () => {
            path(ink, 'M-110 150 L-47 34 -31 46 0 0 98 150Z')
            path(gleam, 'M-80 95 L-47 34 -31 46 0 0 42 66 -4 35 -42 77 -41 57Z')
          })
        }
        ripples(trim, 11, 6, 12, 5)
        break
      case 'harrier':
        for (let i = 0; i < 96; i++) {
          stamp(c, roll() * 1400 - 389, roll() * 288 - 155, roll() + .4, 0, () => {
            c.rotate(roll() * turn)
            path(ink, 'M-22 -51 L34 -25 53 2 3 50 -41 12Z')
            edge(gleam, 5, 'M-41 12 L-22 -51 34 -25')
          })
        }
        break
      case 'kite':
        for (const x of [78, 183]) {
          dot(x, -38, 54, gleam)
          dot(x, -38, 42, ink)
          dot(x, -38, 23, base)
          star(x - 12, -44, 13)
        }
        path(trim, 'M-48 -118 L131 -59 311 -118 131 -23Z M114 -5 L149 -5 131 33Z')
        for (let x = 266; x < 1000; x += 69) edge(gleam, 10, 'M' + x + ' -135 l52 84 -52 84')
        break
      case 'long':
        auroralCurtain(brush)
        dot(263, -23, 72, base)
        ring(263, -23, 67, gleam)
        dot(263, -23, 58, trim)
        path(base, 'M-408 136 L-259 12 -174 51 -64 -26 29 35 130 -63 226 5 320 -31 352 -8 441 -79 546 -16 671 -63 890 -15 1047 -49 1140 171 -415 304Z')
        edge(gleam, 8, 'M-75 -17 L29 35 130 -63 226 5 320 -31 352 -8 441 -79 546 -16 671 -63')
        ripples(ink, 19, 8, 10, 6)
        sparks(86, gleam)
        break
      case 'knife':
        blade(c, () => {
          c.save()
          c.scale(.37, .32)
          auroralCurtain(brush)
          c.restore()
          edge(trim, 7, 'M0 37 Q93 -12 165 11 T301 -2 T439 0')
          edge(gleam, 2, 'M0 37 Q93 -12 165 11 T301 -2 T439 0')
          for (const x of [79, 158, 216, 282, 337]) {
            const r = (425 - x) * .075
            dot(x, 0, r + 3, base)
            snowflake(brush, x, 0, r)
          }
        })
        break
    }
  },
}

function corona({ c, ink, gleam, trim, base, dot, ring, path, star }: Brush, x: number, y: number, r: number) {
  stamp(c, x, y, r / 50, 0, () => {
    for (let i = 0; i < 24; i++) {
      c.rotate(turn / 24)
      path(i % 3 ? ink : trim, i % 3 ? 'M-6 -46 L0 -74 6 -46Z' : 'M-6 -50 L0 -94 6 -50Z')
    }
    dot(0, 0, 52, base)
    ring(0, 0, 50, gleam, 7)
    ring(0, 0, 42, ink, 3)
    star(45, -22, 18)
  })
}

const eclipse: FinishArt = {
  colors: {
    flint:   [0x260b27, 0xc72045, 0xffc98c, 0xff8849],
    fin:     [0x190c21, 0xfb173b, 0xffe998, 0xff9b2e],
    mako:    [0x20172a, 0xbb1234, 0xf9d5bc, 0xc88242],
    twin:    [0x101826, 0xed6544, 0xf8cec1, 0xc79a64],
    blunder: [0x331020, 0xfa4320, 0xffd34b, 0xca804c],
    wisp:    [0x201329, 0x8d164f, 0xff9c89, 0xeeb875],
    riptide: [0x171d30, 0xaa2a39, 0xffc278, 0xb77972],
    gale:    [0x311524, 0xd74b40, 0xffbda5, 0xcd867b],
    trident: [0x210d19, 0xe02b20, 0xffec9a, 0xffb521],
    corsair: [0x121723, 0xb8092a, 0xffad67, 0xdb9e58],
    ada:     [0x271427, 0xad0e35, 0xff7b62, 0xcb7258],
    bastion: [0x11152b, 0xe54048, 0xfbf7c5, 0xe0b767],
    mariner: [0x340d22, 0xe95522, 0xffdcc1, 0xda9463],
    harrier: [0x271023, 0xff2d39, 0xffdc55, 0xd25338],
    kite:    [0x211522, 0xb81b2a, 0xffb88e, 0xe4bf86],
    long:    [0x170e2a, 0x8b1748, 0xff8b6c, 0xbe7a68],
    knife:   [0x100917, 0xfa102b, 0xffdb85, 0xf9a72e],
  },
  draw(weapon, brush) {
    const { c, roll, base, ink, gleam, trim, dot, ring, edge, path, star, sparks, bands } = brush
    switch (weapon) {
      case 'flint':
        path(ink, 'M-214 68 L128 -71 482 -20 354 31 129 -30 -188 202Z')
        for (let i = 0; i < 6; i++) {
          const x = -111 + i * 89, y = 112 - i * 52
          edge(trim, 4, 'M' + (x - 117) + ' ' + (y + 56) + ' l234 -112')
        }
        corona(brush, 116, -29, 44)
        for (const x of [216, 273, 330]) star(x, -53, 16)
        sparks(57, gleam)
        break
      case 'fin':
        // Gilded phoenix emerging from the eclipsed sun on the slide.
        corona(brush, 133, -22, 63)
        for (let i = 0; i < 4; i++) {
          stamp(c, 124, -11, 1, 0, () => {
            c.rotate(.26 * i)
            path(i % 2 ? ink : trim, 'M0 0 Q-116 2 -277 157 L-180 21 -156 39 -109 -4 -102 6 -77 -11Z')
            edge(gleam, 3, 'M0 0 Q-136 0 -237 114')
          })
        }
        path(ink, 'M49 22 L112 -34 76 -81 137 -56 132 -73 190 -40 165 -13 147 2 155 24 113 12 34 57Z')
        path(trim, 'M97 24 L145 -24 174 -44 Q224 -55 214 7 Q204 -23 163 -20Z')
        path(base, 'M108 -45 L171 -40 149 -24 134 -36Z')
        path(gleam, 'M31 -82 L154 -51 186 -40 145 -44Z M123 8 L204 28 144 28Z')
        star(150, -35, 9)
        sparks(76, trim)
        break
      case 'mako':
        path(ink, 'M-122 14 L67 -95 471 6 151 -1 67 38Z')
        path(trim, 'M-12 -28 Q60 -107 146 -28 Q61 44 -12 -28Z')
        dot(65, -28, 36, base)
        star(65, -28, 34)
        edge(gleam, 5, 'M144 -28 L440 -59 M145 -28 L433 -3')
        break
      case 'twin':
        path(ink, 'M-197 -175 H459 V-24 H-197Z')
        for (const x of [61, 220]) {
          dot(x, -24, 53, trim)
          dot(x, -24, 44, gleam)
          dot(x + (x > 100 ? 15 : -15), -24, 41, base)
        }
        edge(trim, 4, 'M-186 -24 H401')
        break
      case 'blunder':
        path(ink, 'M-364 103 L671 -160 729 14 -351 165Z')
        for (let i = 0; i < 74; i++) {
          const x = roll() * 1040 - 365, y = 80 - x * .21 + roll() * 115 - 111, r = 7 + roll() * 16
          dot(x, y, r, base)
          ring(x, y, r + 1, trim, 3)
        }
        corona(brush, 544, -50, 64)
        break
      case 'wisp':
        for (let x = -310; x < 730; x += 130) {
          dot(x, -33, 61, ink)
          dot(x + 7, -33, 50, trim)
          dot(x + 21, -33, 48, base)
          dot(x + 31, -33, 6, gleam)
        }
        break
      case 'riptide':
        for (let x = -374; x < 640; x += 78) {
          stamp(c, x, -38, 1, 0, () => {
            c.transform(1, 0, -.63, 1, 0, 0)
            ring(0, 0, 62, ink, 26)
            ring(0, 0, 42, trim, 6)
          })
        }
        edge(gleam, 5, 'M-389 -38 H627')
        break
      case 'gale':
        for (let i = -7; i < 8; i++) {
          path(i % 2 ? trim : ink, 'M393 -32 L-395 ' + (10 + i * 58) + ' v28Z')
        }
        edge(ink, 38, 'M389 -32 L881 -58')
        edge(gleam, 5, 'M389 -32 L881 -58')
        dot(389, -32, 32, gleam)
        break
      case 'trident':
        // Long central spear flanked by two narrow tines and a sun guard.
        bands(-414, 1038, 81, 8, -.42, ink)
        path(ink, 'M-386 120 L111 -17 365 -70 737 -52 416 14 97 10Z')
        path(trim, 'M-362 122 L172 -16 496 -57 444 -92 727 -52 409 -2 453 -32 177 -5Z')
        path(gleam, 'M-362 117 L200 -20 669 -53 213 -7Z M201 -17 L377 -82 341 -100 526 -90 390 -73Z M126 -10 L369 14 354 34 523 11 399 6Z')
        corona(brush, 139, -18, 46)
        star(139, -18, 26)
        sparks(128, trim)
        break
      case 'corsair':
        path(ink, 'M-396 102 L211 -98 849 -63 211 22 -396 185Z')
        for (const x of [-222, 4, 230, 456, 682]) {
          const y = x < 0 ? 65 : -42
          dot(x, y, 58, base)
          ring(x, y, 54, trim, 5)
          ring(x, y, 41, gleam, 2)
        }
        break
      case 'ada':
        for (let x = -376, gap = 17; x < 920; x += gap, gap += 5) {
          edge(ink, gap * .7, 'M' + x + ' -294 l-127 615')
          edge(gleam, 3, 'M' + (x - gap * .36) + ' -294 l-127 615')
        }
        break
      case 'bastion':
        for (const r of [69, 98, 139, 176, 211, 242, 285, 348]) {
          ring(251, 154, r, trim, 5)
          const angle = r * .083
          const x = 251 + Math.cos(angle) * r, y = 154 + Math.sin(angle) * r
          dot(x, y, 26, ink)
          ring(x, y, 26, gleam)
        }
        corona(brush, 383, -32, 41)
        sparks(148, gleam)
        break
      case 'mariner':
        stamp(c, 166, 9, 1, 0, () => {
          dot(0, 0, 79, ink)
          for (let i = 0; i < 16; i++) {
            c.rotate(turn / 32)
            path(i % 3 ? trim : gleam, 'M-74 0 L-860 55 -862 -62Z')
          }
        })
        edge(gleam, 9, 'M-393 7 H973')
        break
      case 'harrier':
        for (const x of [-174, 140, 448, 756]) {
          const y = x < 0 ? 63 : -34
          stamp(c, x, y, 1, 0, () => {
            for (let i = 0; i < 23; i++) {
              c.rotate(turn / 23)
              path(ink, 'M-16 -57 Q-48 -117 41 -133 Q3 -112 8 -69Z')
              edge(trim, 6, 'M-9 -71 Q-19 -101 16 -112')
            }
            ring(0, 0, 61, gleam, 9)
          })
        }
        break
      case 'kite':
        for (const x of [125, 483, 841]) {
          stamp(c, x, -31, 1, 0, () => {
            dot(0, 0, 76, base)
            ring(0, 0, 78, ink, 11)
            for (let i = 0; i < 24; i++) {
              c.rotate(turn / 24)
              edge(trim, i % 6 ? 4 : 10, 'M0 -49 V-69')
            }
            edge(gleam, 6, 'M-29 -19 L0 0 39 -30')
          })
        }
        break
      case 'long':
        for (let y = -137; y < 230; y += 42) {
          edge(ink, 29, 'M-400 ' + y + ' q143 108 333 -3 t362 -18 t460 12 t407 -11')
          edge(trim, 4, 'M-400 ' + (y + 18) + ' q143 108 333 -3 t362 -18 t460 12 t407 -11')
        }
        sparks(108, gleam)
        break
      case 'knife':
        blade(c, () => {
          path(ink, 'M-10 -45 L102 -11 419 0 102 11 -10 45Z')
          path(trim, 'M-12 -25 L115 -7 392 0 115 7 -12 25Z')
          edge(gleam, 2.5, 'M-5 0 H436')
          for (const r of [52, 63, 97]) ring(107, 0, r, trim, 2)
          for (const x of [192, 236, 280, 324]) {
            const r = (430 - x) * .047
            dot(x, 0, r, base)
            ring(x, 0, r, gleam, 2)
          }
          corona(brush, 107, 0, 26)
          star(84, 12, 13)
        })
        break
    }
  },
}

function lightning({ edge, ink, gleam, trim }: Brush, d: string, width: number) {
  edge(ink, width * 4, d)
  edge(trim, width * 2, d)
  edge(gleam, width, d)
}

function vortex({ c, path, edge, ink, gleam, dot, base }: Brush, x: number, y: number, r: number) {
  stamp(c, x, y, r / 100, 0, () => {
    for (let i = 0; i < 5; i++) {
      c.rotate(turn / 5)
      path(ink, 'M-8 -8 C-32 -42 -16 -109 115 -94 Q-10 -74 9 -13Z')
      edge(gleam, 6, 'M-6 -17 Q-21 -77 72 -89')
    }
    dot(0, 0, 24, base)
    dot(0, 0, 14, gleam)
  })
}

const tempest: FinishArt = {
  colors: {
    flint:   [0x142045, 0x3451d4, 0xabe9ff, 0x7ca8ed],
    fin:     [0x151b43, 0x3355de, 0x9af1ff, 0x6ea7f1],
    mako:    [0x19194e, 0x7542db, 0xd4f5ff, 0x1fcdff],
    twin:    [0x0c133b, 0x014eff, 0x9bffff, 0xf9ae50],
    blunder: [0x062357, 0x1075ee, 0x9dfdff, 0x7e82ed],
    wisp:    [0x172c4f, 0x368ecc, 0xdaedff, 0x75a8ba],
    riptide: [0x121853, 0x5846ff, 0x6affee, 0x78beec],
    gale:    [0x262a41, 0x435eda, 0xe6e2ff, 0x93a9dd],
    trident: [0x090f44, 0x2345ff, 0xa3ffff, 0x968bff],
    corsair: [0x263155, 0x3374b8, 0x95f7ff, 0x7db7f8],
    ada:     [0x101936, 0x0867ed, 0xbff5fe, 0xdd9520],
    bastion: [0x0a2b4b, 0x147de9, 0xaad1fa, 0xc4925c],
    mariner: [0x1d1942, 0x5552e5, 0xbbfffa, 0x8ea0eb],
    harrier: [0x242445, 0x334f98, 0xd6f2ff, 0x87afe7],
    kite:    [0x1d1b36, 0x264bd6, 0xe7f9ff, 0xf8bf68],
    long:    [0x0e1c48, 0x007df9, 0xc1efff, 0x9cc7e8],
    knife:   [0x0a0b38, 0x2843ff, 0xa5fbff, 0x52a2fc],
  },
  draw(weapon, brush) {
    const { c, roll, base, ink, gleam, trim, dot, ring, edge, path, star, sparks, bands } = brush
    switch (weapon) {
      case 'flint':
        for (let x = -212; x < 510; x += 91) {
          path(ink, 'M' + x + ' -161 h42 l-55 129 h62 l-120 177 46 -139 h-43Z')
          edge(gleam, 4, 'M' + (x + 36) + ' -161 l-62 136 h62 l-113 170')
        }
        break
      case 'fin':
        for (let i = 0; i < 138; i++) {
          const x = roll() * 573 - 182, y = roll() * 218 - 116
          edge(i % 5 ? ink : gleam, 4 + roll() * 7, 'M' + x + ' ' + y + ' l49 -77')
        }
        lightning(brush, 'M-156 171 L143 -27 66 -25 364 -148', 8)
        break
      case 'mako':
        bands(-182, 524, 95, 31, -.25, ink)
        dot(63, -29, 66, base)
        ring(63, -29, 65, trim, 7)
        stamp(c, 63, -29, 1, 0, () => {
          for (let i = 0; i < 9; i++) {
            c.rotate(turn / 9)
            lightning(brush, 'M0 0 L-12 -22 8 -34 0 -56', 3)
          }
          dot(0, 0, 18, gleam)
        })
        break
      case 'twin':
        for (const side of [-1, 1]) {
          stamp(c, 92, -24, 1, 0, () => {
            c.scale(1, side)
            const wire = 'M-306 47 C-110 58 -118 -81 0 0 S123 -61 213 -21 T376 0'
            edge(ink, 28, wire)
            edge(side < 0 ? trim : gleam, 8, wire)
          })
        }
        for (const x of [2, 92, 182, 280]) star(x, -24, x === 92 ? 46 : 17)
        sparks(110, gleam)
        break
      case 'blunder':
        vortex(brush, 477, -41, 175)
        vortex(brush, 140, -11, 76)
        vortex(brush, -171, 83, 122)
        for (let i = 0; i < 32; i++) {
          const x = roll() * 1031 - 355
          star(x, roll() * 180 - 112, 6 + roll() * 12, trim)
        }
        break
      case 'wisp':
        for (let y = -149; y < 210; y += 29) {
          for (let x = -388 + Math.abs(y % 58); x < 708; x += 58)
            path(roll() < .25 ? gleam : ink, 'M' + x + ' ' + y + ' l33 -18 16 3 -33 18Z')
        }
        break
      case 'riptide':
        edge(ink, 87, 'M-379 121 H-146 L35 -21 H664')
        for (let x = 25; x < 636; x += 63) {
          edge(trim, 8, 'M' + x + ' -88 l48 67 -48 67')
          path(gleam, 'M' + (x + 2) + ' -54 l28 33 -28 33 10 -33Z')
        }
        break
      case 'gale':
        for (let i = 0; i < 7; i++) {
          stamp(c, i * 38 - 120, i * 18 - 83, 1, 0, () => {
            edge(i === 4 ? gleam : ink, 13, 'M-461 162 L150 0 H360 Q435 0 396 -48 Q362 -81 331 -37 M430 0 L1030 -61')
          })
        }
        break
      case 'trident':
        // A lightning-breathing drake. Its serrated neck runs onto the magazine.
        path(base, 'M-408 -206 H866 V355 H-408Z')
        sparks(145, ink)
        lightning(brush, 'M-370 177 L-247 91 -186 111 -101 36 42 -7 115 -19', 5)
        path(ink, 'M219 358 L134 211 148 189 88 161 100 129 21 123 76 77 13 70 76 22 6 -56 84 -43 32 -95 151 -56 210 -53 266 -27 232 1 161 2 222 36 144 16 164 93 137 124 198 172Z')
        path(trim, 'M37 -98 L139 -72 215 -39 184 -44Z M92 50 L128 26 149 55 129 52 169 109Z M174 175 L144 193 179 214 186 272Z')
        path(base, 'M33 -62 L209 -38 160 -13Z M125 0 L253 -21 220 22Z')
        path(gleam, 'M79 -49 L195 -36 166 -26Z M184 -10 L201 -14 198 5Z M208 -12 L222 -16 212 -1Z M40 18 L111 5 28 62 77 28Z')
        dot(159, -33, 6, gleam)
        edge(trim, 5, 'M158 96 L222 164 161 154 244 219 187 203 251 281')
        lightning(brush, 'M216 -2 L356 -63 335 -29 481 -70 456 -43 606 -58 588 -32 728 -79', 6)
        lightning(brush, 'M317 -44 L343 3 405 17 463 6', 3)
        lightning(brush, 'M430 -53 L495 -145 603 -158', 3)
        break
      case 'corsair':
        bands(-434, 982, 42, 14, -.41, ink)
        for (let x = -347; x < 919; x += 42) {
          const y = -66 + 39 * Math.cos(x / 67)
          edge(gleam, 9, 'M' + x + ' ' + y + ' l-29 71')
        }
        break
      case 'ada':
        for (const x of [122, 321, 520]) {
          stamp(c, x, -36, 1, 0, () => {
            ring(0, 0, 76, trim, 5)
            for (let i = 0; i < 8; i++) {
              c.rotate(turn / 8)
              path(ink, 'M0 -15 L-44 -51 0 -65 13 -18Z')
              edge(gleam, 4, 'M0 -14 L-38 -51')
            }
          })
        }
        break
      case 'bastion':
        bands(-447, 1055, 94, 46, .2, ink)
        for (const r of [62, 81, 98]) ring(251, 154, r, trim, 8)
        edge(gleam, 8, 'M-371 -20 H-46 L-9 34 33 -86 90 35 140 -83 194 -18 H494 L562 -46 H953')
        break
      case 'mariner':
        for (let i = 0; i < 4; i++) {
          const x = i * 302 - 269, y = i ? -52 : 52
          vortex(brush, x, y, 109 - i * 8)
          lightning(brush, 'M' + x + ' ' + y + ' l98 -19 -12 20 131 -21 -21 30 106 -10', 3)
        }
        break
      case 'harrier':
        for (let y = -115; y < 213; y += 68) {
          for (let x = -385; x < 1049; x += 87) {
            const r = 28 + 41 * roll()
            dot(x, y, r, trim)
            dot(x + 8, y + 6, r, y % 3 ? ink : base)
          }
        }
        break
      case 'kite':
        path(ink, 'M-383 -300 H1152 V-65 L493 -41 613 -99 267 -30 361 -81 -73 29 41 -25 -383 110Z')
        edge(trim, 18, 'M-383 110 L41 -25 -73 29 361 -81 267 -30 613 -99 493 -41 1152 -65')
        edge(gleam, 4, 'M-383 110 L41 -25 -73 29 361 -81 267 -30 613 -99 493 -41 1152 -65')
        break
      case 'long':
        for (let x = -403; x < 1149; x += 139) {
          path(ink, 'M' + x + ' -122 h118 l-73 86 56 -7 -151 139 47 -91 -49 3Z')
          edge(gleam, 5, 'M' + (x + 91) + ' -109 l-72 93 41 -7 -115 112')
        }
        break
      case 'knife':
        blade(c, () => {
          path(base, 'M-8 -45 L369 -35 324 -12 425 0 112 14 -8 49Z')
          for (const branch of [
            'M66 -5 L73 -21 112 -32 107 -39 158 -47', 'M133 15 L141 28 193 37',
            'M220 -3 L254 -22 287 -16 328 -27', 'M261 6 L288 16 275 19 345 28',
            'M88 11 L48 29 54 17 1 44', 'M346 0 L362 -19 395 -4',
          ]) lightning(brush, branch, 1.6)
          lightning(brush, 'M-8 28 L43 -9 66 -5 114 -21 92 9 147 -5 133 15 203 -11 187 7 220 -3 261 6 313 -5 307 3 357 -2 427 0', 3.5)
          for (const [x, y] of [[66, -5], [133, 15], [203, -11], [261, 6], [345, 1]]) star(x, y, (427 - x) * .043)
        })
        break
    }
  },
}

function planet({ c, base, ink, gleam, trim, dot, path, ring, edge }: Brush, x: number, y: number, r: number) {
  stamp(c, x, y, r / 60, 0, () => {
    c.rotate(-.33)
    dot(0, 0, 63, base)
    ring(0, 0, 58, trim, 5)
    dot(0, 0, 51, ink)
    path(gleam, 'M-41 -13 Q-32 -55 18 -43 Q-18 -41 -41 -13Z')
    const belt = 'M-63 -14 C-230 19 230 19 63 -14'
    edge(base, 18, belt)
    edge(gleam, 8, belt)
    dot(77, -29, 10, trim)
  })
}

function pinwheel({ c, ink, trim, gleam, path, edge, star }: Brush, x: number, y: number, r: number) {
  stamp(c, x, y, r / 100, 0, () => {
    for (let i = 0; i < 6; i++) {
      c.rotate(turn / 6)
      path(i % 2 ? ink : trim, 'M0 0 Q-8 -74 119 -82 Q19 -40 0 0Z')
      edge(gleam, 4, 'M0 0 Q21 -63 93 -72')
    }
    star(0, 0, 35)
  })
}

const stardust: FinishArt = {
  colors: {
    flint:   [0x381758, 0xf459a2, 0xffeda8, 0xb991fc],
    fin:     [0x371346, 0xff258b, 0xffdd97, 0x82ffea],
    mako:    [0x482044, 0xf36481, 0xfff3d1, 0xf5a875],
    twin:    [0x261d56, 0xb348c7, 0xffd9fa, 0xfaa0b7],
    blunder: [0x392461, 0x976ad5, 0xffc2ef, 0xbea8fe],
    wisp:    [0x32145d, 0xff3595, 0xffedc2, 0x5be1ff],
    riptide: [0x30276a, 0xcb43bd, 0x99fdfb, 0xb999ff],
    gale:    [0x441034, 0xff5087, 0xffcc94, 0xf6a5d7],
    trident: [0x361c65, 0x8460cd, 0xf0e4ff, 0xff88d3],
    corsair: [0x311e4d, 0xb84a94, 0xffceec, 0xe2a364],
    ada:     [0x201445, 0x6543a8, 0xdbbfff, 0x7eabfe],
    bastion: [0x181556, 0xf257ac, 0xfaffba, 0x9a82ff],
    mariner: [0x1c2063, 0x7853db, 0xf5d5ff, 0xfe82d2],
    harrier: [0x361c58, 0xd04b9c, 0xe2efff, 0x9cb7ff],
    kite:    [0x311950, 0xc947df, 0x95f7ff, 0xffa6de],
    long:    [0x251950, 0xe54987, 0xfff6e1, 0x9376ee],
    knife:   [0x300940, 0xf81593, 0xffe3aa, 0x8791ff],
  },
  draw(weapon, brush) {
    const { c, roll, base, ink, gleam, trim, dot, ring, edge, path, star, sparks, bands } = brush
    switch (weapon) {
      case 'flint':
        sparks(165, gleam)
        dot(121, -34, 71, trim)
        dot(121, -34, 64, ink)
        for (const [x, y, r] of [[89, -19, 16], [127, -69, 11], [143, -16, 8], [105, -46, 5]]) dot(x, y, r, trim)
        edge(gleam, 6, 'M-148 144 C45 -63 213 -4 339 -69')
        star(207, -39, 36)
        break
      case 'fin':
        path(ink, 'M182 -36 Q-68 -145 -197 23 Q-29 -45 182 -36Z M88 -13 Q-121 -30 -129 224 Q-39 14 88 -13Z')
        for (const x of [86, 179]) {
          const y = x === 86 ? -11 : -42
          dot(x, y, 44, base)
          dot(x, y, 38, ink)
          dot(x - 12, y - 12, 11, gleam)
          edge(trim, 6, 'M' + x + ' ' + (y - 37) + ' Q129 -101 208 -121')
          star(x + 31, y + 21, 18)
        }
        sparks(114, trim)
        break
      case 'mako':
        bands(-267, 592, 66, 29, -.57, ink)
        bands(-256, 603, 66, 10, -.57, gleam)
        dot(65, -29, 71, base)
        pinwheel(brush, 65, -29, 49)
        break
      case 'twin':
        for (const x of [78, 233]) {
          stamp(c, x, -23, 1, 0, () => {
            c.rotate(x === 78 ? -.41 : .41)
            star(0, 0, 90, ink)
            star(0, 0, 66, trim)
            star(0, 0, 42, gleam)
          })
        }
        edge(trim, 5, 'M-194 115 L78 -23 H233 L362 -102')
        sparks(89, gleam)
        break
      case 'blunder':
        for (let x = -301; x < 701; x += 139) {
          const y = 44 * Math.sin(x / 81) - 28
          dot(x, y, 64, ink)
          dot(x + 12, y - 14, 62, base)
          star(x + 8, y - 7, 32)
        }
        break
      case 'wisp':
        // A leaping moon hare framed by a crescent over the magazine.
        sparks(202, trim)
        dot(173, -27, 99, ink)
        dot(197, -43, 88, base)
        edge(trim, 14, 'M-382 149 Q-117 -144 65 -7 T288 7 Q384 -105 647 -41')
        edge(gleam, 4, 'M-328 137 Q-126 -102 61 7 T309 14 Q404 -93 650 -55')
        path(gleam, 'M32 34 Q127 -14 118 1 Q136 -48 196 -36 L225 -51 Q171 -46 160 -82 Q201 -80 238 -58 Q192 -93 210 -102 Q244 -100 251 -66 Q286 -61 291 -34 L266 -25 310 -13 260 -6 219 -13 Q152 30 119 10 L65 43Z')
        path(ink, 'M222 -52 Q187 -59 175 -74Z M245 -61 L217 -95 236 -82Z M131 0 Q165 -36 177 -12Z')
        dot(118, -20, 14, gleam)
        dot(266, -49, 6, base)
        dot(268, -51, 2, gleam)
        for (const x of [40, 105, 204, 345, 445, 565]) star(x, x < 205 ? 9 : -48, 18)
        break
      case 'riptide':
        for (let i = 0; i < 6; i++) {
          const x = i * 163 - 325
          const y = 39 * Math.cos(i * 2) - 11
          path(i % 2 ? trim : ink, 'M' + x + ' ' + y + ' l-244 109 69 -58Z')
          star(x, y, 41)
        }
        break
      case 'gale':
        for (const x of [-209, -61, 109, 348, 511, 714]) {
          stamp(c, x, x < 0 ? 49 : -30, .64 + roll() * .69, 0, () => {
            for (let i = 0; i < 14; i++) {
              c.rotate(turn / 14)
              edge(i % 2 ? ink : trim, 7, 'M0 -17 V-63')
              dot(0, -79, 6, gleam)
            }
            star(0, 0, 31)
          })
        }
        break
      case 'trident':
        sparks(209, ink)
        edge(trim, 5, 'M-228 94 L21 -17 115 -50 212 -7 328 -65 467 -36 604 -63 729 -47')
        for (const [x, y] of [[21, -17], [115, -50], [212, -7], [328, -65], [467, -36], [604, -63], [729, -47]]) {
          dot(x, y, 23, ink)
          star(x, y, 43)
        }
        break
      case 'corsair':
        for (let x = -261; x < 920; x += 190) {
          stamp(c, x, x < 0 ? 44 : -24, 1, 0, () => {
            ring(0, 0, 73, trim, 6)
            for (let i = 0; i < 8; i++) {
              c.rotate(turn / 8)
              edge(ink, 6, 'M-52 -52 Q69 -8 0 -72')
            }
            star(0, 0, 27)
          })
        }
        break
      case 'ada':
        bands(-397, 1000, 183, 42, -.74, ink)
        for (let x = -328; x < 1012; x += 119) {
          const y = Math.sin(x / 85) * 41 - 20
          path(trim, 'M' + x + ' ' + y + ' l77 -46 -31 49 31 31Z')
          edge(gleam, 6, 'M' + x + ' ' + y + ' l46 3')
        }
        break
      case 'bastion':
        sparks(132, gleam)
        planet(brush, 251, 154, 99)
        planet(brush, 359, -37, 86)
        planet(brush, -145, 47, 54)
        planet(brush, 96, -30, 38)
        edge(trim, 6, 'M-306 21 Q86 217 543 -26 T1012 -38')
        for (const x of [-231, 44, 242, 496, 748]) star(x, -48, 22)
        break
      case 'mariner':
        for (let i = 0; i < 60; i++) {
          const x = roll() * 1420 - 430, y = roll() * 382 - 184
          const r = 8 + roll() * 23
          path(i % 3 ? ink : trim, 'M' + x + ' ' + y + ' l202 -92 -114 66Z')
          star(x, y, r)
        }
        break
      case 'harrier':
        for (let x = -341; x < 985; x += 108) {
          const y = -37 * Math.cos(x / 67) - 20
          path(ink, 'M' + x + ' ' + y + ' q-80 -32 6 -124 q66 100 -6 124Z')
          dot(x, y, 29, trim)
          dot(x - 6, y - 5, 21, base)
          star(x - 1, y, 24)
        }
        break
      case 'kite':
        sparks(118, trim)
        for (let x = -152; x < 1045; x += 262) {
          stamp(c, x, x < 0 ? 17 : -37, 1, 0, () => {
            c.rotate(-.33)
            dot(0, 0, 41, trim)
            path(ink, 'M-90 1 Q0 -42 90 1 Q0 51 -90 1Z')
            for (const u of [-49, 0, 49]) dot(u, 2, 9, gleam)
          })
        }
        break
      case 'long':
        sparks(181, gleam)
        for (let x = -187; x < 1101; x += 293) pinwheel(brush, x, x < 0 ? 69 : -35, 103)
        break
      case 'knife':
        blade(c, () => {
          for (let i = 0; i < 9; i++) {
            const y = (i - 4) * 13
            path(i % 2 ? trim : ink, 'M-15 ' + y + ' L100 0 434 ' + (-y * .39) + ' 106 4Z')
          }
          for (let i = 0; i < 74; i++) dot(roll() * 360, roll() * 64 - 32, 1 + roll() * 1.6, gleam)
          for (const r of [57, 50, 43]) ring(113, 0, r, r === 43 ? gleam : trim, 2)
          dot(113, 0, 36, base)
          star(113, 0, 52, ink)
          star(113, 0, 33)
          planet(brush, 279, 2, 22)
          for (const [x, y] of [[42, 5], [180, -7], [204, 12], [344, -8], [391, 0]]) star(x, y, (432 - x) * .046)
        })
        break
    }
  },
}

function dunes({ path, edge, ink, base, trim }: Brush) {
  path(ink, 'M-400 -121 Q-39 108 223 -54 T792 -21 Q925 -143 1159 -49 V353 H-400Z')
  path(trim, 'M-400 78 Q-189 147 63 -36 T574 -33 Q300 -136 110 -11 Q-137 144 -400 78Z')
  path(base, 'M-400 174 Q26 -63 217 11 T574 -52 Q814 -141 1144 17 V347 H-400Z')
  edge(trim, 4, 'M-400 174 Q26 -63 217 11 T574 -52 Q814 -141 1144 17')
}

function desertPalm({ c, path, edge, base, trim }: Brush, x: number, y: number, scale: number) {
  stamp(c, x, y, scale, 0, () => {
    edge(base, 13, 'M0 0 Q38 50 24 156')
    edge(trim, 4, 'M7 5 Q45 50 31 153')
    c.rotate(-1.52)
    for (let i = 0; i < 6; i++) {
      path(base, 'M0 0 Q33 -72 99 -20 L66 -25 70 -15 28 -19 36 -13Z')
      c.rotate(.59)
    }
  })
}

const mirage: FinishArt = {
  colors: {
    flint:   [0x5a2535, 0xe65e28, 0xffefa3, 0xf3b04f],
    fin:     [0x3d292d, 0xcd622d, 0xffde87, 0xe2b472],
    mako:    [0x102f45, 0x10aea9, 0xffee9a, 0xffaa43],
    twin:    [0x422b38, 0xd67637, 0xffcd89, 0xc7a069],
    blunder: [0x1b4c59, 0xf69844, 0xffebb0, 0x68dbc8],
    wisp:    [0x51353f, 0xc65c2c, 0xffca7b, 0xdb9d60],
    riptide: [0x372233, 0xf18429, 0xffeda6, 0xf4c055],
    gale:    [0x42152f, 0xff5926, 0xffdf8c, 0xffb64b],
    trident: [0x4b2e39, 0xd77029, 0xffc97f, 0xe8a453],
    corsair: [0x143339, 0xc67724, 0xffeba9, 0xeab968],
    ada:     [0x211631, 0xff632d, 0xffeb83, 0x20cfc0],
    bastion: [0x57202b, 0xe86125, 0xffdf87, 0xe9ab5a],
    mariner: [0x5a383c, 0xc78b5c, 0xffebbe, 0xd4b981],
    harrier: [0x253735, 0xef7436, 0xfde9aa, 0xe7bb6c],
    kite:    [0x19223c, 0xf4751a, 0xffef90, 0x38d4ca],
    long:    [0x522a36, 0xf77930, 0xffdfab, 0xf0c756],
    knife:   [0x421339, 0xff6330, 0xfff5a0, 0xffbc34],
  },
  draw(weapon, brush) {
    const { c, roll, base, ink, gleam, trim, dot, ring, edge, path, star, sparks, ripples } = brush
    switch (weapon) {
      case 'flint':
        dot(154, -25, 79, trim)
        dot(154, -25, 57, gleam)
        for (let x = -180; x < 463; x += 37) {
          edge(ink, 16, 'M' + x + ' -135 q44 29 3 74 t0 74 t-2 74 t0 74')
        }
        break
      case 'fin':
        stamp(c, 103, -14, 1, 0, () => {
          ring(0, 0, 84, trim, 12)
          for (let i = 0; i < 16; i++) {
            c.rotate(turn / 16)
            path(i % 4 ? ink : gleam, 'M-11 -72 L0 -239 11 -72Z')
          }
          path(gleam, 'M-49 33 L17 -63 31 25Z')
          path(ink, 'M17 -63 L31 25 65 15Z')
        })
        break
      case 'mako':
        for (const s of [-1, 1]) {
          stamp(c, 64, -26, 1, 0, () => {
            c.scale(s, 1)
            path(ink, 'M9 -20 L224 -117 135 1 38 36Z')
            for (let i = 0; i < 5; i++) edge(trim, 8, 'M' + (39 + i * 21) + ' 34 l-27 -126')
            path(trim, 'M6 -43 Q60 -33 47 22 Q36 52 6 65Z')
          })
        }
        dot(64, -78, 24, gleam)
        edge(base, 6, 'M35 -47 L65 -21 95 -47')
        break
      case 'twin':
        for (let x = -153; x < 477; x += 105) {
          edge(ink, 22, 'M' + x + ' -152 l76 107 -76 107 75 117')
          edge(gleam, 6, 'M' + (x + 76) + ' -152 l-76 107 76 107 -76 117')
        }
        break
      case 'blunder':
        path(ink, 'M-400 -215 H815 V17 H-400Z')
        dot(482, -45, 69, gleam)
        desertPalm(brush, 98, -64, .94)
        desertPalm(brush, 224, -45, .64)
        ripples(trim, 18, 6, 17, 5)
        break
      case 'wisp':
        for (let i = -7; i < 11; i++) {
          const x = 161 + 51 * Math.sin(i * .64)
          stamp(c, x, i * 17, 1, 0, () => {
            c.scale(1, .25)
            ring(0, 0, Math.abs(i) * 32 + 75, i % 3 ? ink : gleam, 13)
          })
        }
        break
      case 'riptide':
        for (let i = 0; i < 67; i++) {
          const x = roll() * 1023 - 366, y = roll() * 211 - 111
          stamp(c, x, y, .4 + roll(), 0, () => {
            c.rotate(roll() * turn)
            path(ink, 'M-41 0 L21 -38 37 -11 17 38Z')
            path(trim, 'M-41 0 L37 -11 17 38Z')
            path(gleam, 'M-41 0 L21 -38 0 -7Z')
          })
        }
        sparks(122, gleam)
        break
      case 'gale':
        path(base, 'M-400 -250 H976 V324 H-400Z')
        dot(273, -45, 52, gleam)
        for (const r of [60, 67, 76]) ring(273, -45, r, trim, 3)
        c.save()
        c.scale(1, .4)
        dunes(brush)
        c.restore()
        edge(gleam, 3, 'M-400 78 Q-120 15 103 12 T458 -17 Q682 -112 923 -24')
        edge(ink, 9, 'M-392 156 Q-87 20 73 95 T409 3 Q600 -33 930 -61')
        for (const x of [-266, -178, -127]) {
          stamp(c, x, 12 - .38 * x, .66, 0, () => {
            path(trim, 'M-28 -3 L-31 -22 -21 -20 Q-17 -51 -2 -28 L11 -27 21 -52 31 -49 32 -43 25 -42 17 -14 21 -1 13 -1 6 -16 -14 -17 -19 -2Z')
          })
        }
        sparks(72, trim)
        break
      case 'trident':
        path(ink, 'M-425 29 L-155 -64 11 -21 37 -65 99 -65 142 21 224 -22 264 -108 318 -108 347 -52 469 -16 507 -83 583 -83 637 -22 816 -112 V278 H-425Z')
        path(trim, 'M-34 37 L37 -65 65 -65 36 61Z M172 32 L264 -108 284 -108 251 39Z M428 -11 L507 -83 531 -83 478 -17Z')
        dot(164, -55, 37, gleam)
        break
      case 'corsair':
        for (let x = -248; x < 976; x += 208) {
          stamp(c, x, x < 0 ? 48 : -25, 1, 0, () => {
            path(ink, 'M-96 0 Q0 -109 96 0 Q0 109 -96 0Z')
            edge(trim, 7, 'M-96 0 Q0 -109 96 0 Q0 109 -96 0Z')
            dot(0, 0, 37, base)
            star(0, 0, 39)
          })
        }
        break
      case 'ada':
        // The hood follows the wide shroud. Scales continue down the magazine.
        for (let i = -3; i < 8; i++) {
          for (let x = -399 + (i % 2) * 29; x < 912; x += 58)
            edge(trim, 4, 'M' + x + ' ' + (i * 37) + ' q29 47 58 0')
        }
        edge(base, 66, 'M-369 108 Q-93 -83 54 24 T247 -11 Q318 -76 404 -54')
        edge(ink, 45, 'M-369 108 Q-93 -83 54 24 T247 -11 Q318 -76 404 -54')
        path(base, 'M336 -38 C241 -118 408 -145 470 -68 L591 -40 496 -32 449 -23 Q353 42 291 16Z')
        path(ink, 'M326 -86 L422 -63 481 -32 420 -44 338 -7 369 -63Z')
        path(gleam, 'M416 -55 L474 -41 431 -36Z M491 -32 L512 -33 499 -9Z')
        edge(gleam, 4, 'M571 -38 L651 -49 691 -62 M651 -49 L694 -43')
        dot(437, -43, 5, base)
        break
      case 'bastion':
        for (let x = -370; x < 1020; x += 132) {
          path(ink, 'M' + x + ' -148 l64 134 -64 127 -64 -127Z')
          edge(trim, 7, 'M' + x + ' -102 l41 88 -41 84 -41 -84Z')
          dot(x, -14, 14, gleam)
        }
        ring(251, 154, 81, trim, 16)
        break
      case 'mariner':
        for (let y = -219; y < 274; y += 81) {
          for (let x = -429 + Math.abs(y % 162); x < 1032; x += 162) {
            path(ink, 'M' + x + ' ' + y + ' l36 -36 h82 l38 36 -38 36 h-82Z')
            edge(gleam, 6, 'M' + x + ' ' + y + ' l36 -36 h82 l38 36')
          }
        }
        break
      case 'harrier':
        path(ink, 'M-386 -185 H1003 V28 L-386 271Z')
        dot(270, -41, 54, gleam)
        for (const x of [-172, 85, 498, 654, 866]) desertPalm(brush, x, x < 0 ? 19 : -55, .73 + roll() * .65)
        break
      case 'kite':
        // A hooked beak and eye fill the stock plate. The turquoise and amber
        // flight feathers are large enough to read on the narrow muzzle.
        sparks(152, trim)
        dot(229, -29, 83, ink)
        ring(229, -29, 78, gleam)
        for (let i = 0; i < 5; i++) {
          stamp(c, 220, -39 + i * 11, 1, 0, () => {
            c.rotate(-i * .09)
            path(i % 2 ? trim : ink, 'M0 0 L-349 -23 -136 17Z')
            edge(gleam, 4, 'M-212 0 H-27')
          })
        }
        path(base, 'M102 -69 Q252 -134 358 -56 L419 -37 317 -7 217 29 142 8 205 -23Z')
        path(gleam, 'M96 -81 L231 -58 266 -77 364 -43 274 -46Z M164 6 L238 -25 287 -27 224 2 114 39Z')
        path(base, 'M352 -52 Q463 -58 443 29 Q421 -21 325 -7Z')
        path(trim, 'M352 -51 Q459 -57 438 10 L416 -30Z')
        dot(317, -31, 13, ink)
        dot(317, -31, 9, base)
        star(317, -31, 10)
        for (let x = 467; x < 1044; x += 97) {
          path(ink, 'M' + x + ' -47 l103 -79 -26 61 -73 42Z')
          edge(gleam, 6, 'M' + x + ' -47 l97 -67')
        }
        break
      case 'long':
        for (let x = -171; x < 1150; x += 342) {
          const y = x < 0 ? 83 : -37
          dot(x, y, 92, ink)
          ring(x, y, 66, trim, 5)
          dot(x, y, 49, gleam)
        }
        for (let y = -44; y < 140; y += 23) edge(base, 7, 'M-427 ' + y + ' H1160')
        break
      case 'knife':
        blade(c, () => {
          for (let i = 0; i < 7; i++) {
            stamp(c, 0, 0, 1, 0, () => {
              c.transform(1, (3 - i) * .027, 0, 1, 0, (i - 3) * 11)
              edge(i % 2 ? ink : trim, 7, 'M-26 18 C89 -48 144 26 222 3 S326 5 432 0')
            })
          }
          for (const x of [84, 167, 241, 304, 359]) {
            stamp(c, x, 0, (424 - x) / 380, 0, () => {
              path(base, 'M-40 0 L0 -33 40 0 0 33Z')
              edge(gleam, 3, 'M-40 0 L0 -33 40 0 0 33Z')
              star(0, 0, 23)
            })
          }
        })
        break
    }
  },
}

export const sky: Record<'aurora' | 'eclipse' | 'tempest' | 'stardust' | 'mirage', FinishArt> = {
  aurora, eclipse, tempest, stardust, mirage,
}
