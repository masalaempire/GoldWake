import { blade, stamp, type FinishArt } from './tools.ts'

const circle = 2 * Math.PI

export const vault: Record<'dynasty' | 'jackpot' | 'neon' | 'relic', FinishArt> = {
  dynasty: {
    colors: {
      flint:   [0x152c5c, 0x4685cb, 0xfff8e4, 0xe0b76b],
      fin:     [0x243e77, 0x9ad8e5, 0xf2faff, 0xb88955],
      mako:    [0x101e58, 0x2175c3, 0xfffbef, 0xe5a53b],
      twin:    [0x162b64, 0x248aa9, 0xfff3e4, 0xe5b75e],
      blunder: [0x072553, 0x2759be, 0xfff8d1, 0xffb848],
      wisp:    [0x233463, 0x657dd0, 0xf2fcff, 0xdfb783],
      riptide: [0x162364, 0x0085be, 0xfff6cd, 0xfcab3d],
      gale:    [0x112c70, 0x5999e3, 0xe2fff7, 0xd29545],
      trident: [0x192e59, 0x397ebb, 0xfff6e7, 0xd6af6f],
      corsair: [0x1f3370, 0x427ece, 0xebfff5, 0xdeb15a],
      ada:     [0x0d1f56, 0x2a5ae6, 0xfaf0d2, 0xf2ac41],
      bastion: [0x203569, 0x3e90ad, 0xe0fdff, 0xc29b55],
      mariner: [0x133966, 0x2fa3a9, 0xfff5d9, 0xdba958],
      harrier: [0x1c284f, 0x3e6dba, 0xf4faff, 0xcd9c56],
      kite:    [0x12285a, 0x3a8fd7, 0xf4ffef, 0xedbb71],
      long:    [0x1a3769, 0x548bda, 0xfffaea, 0xc49b57],
      knife:   [0x070e44, 0x065cee, 0xffe28a, 0xffae2e],
    },
    draw(weapon, brush) {
      const { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, ripples, sparks } = brush
      // Porcelain and the vermilion seals are opaque even on the glowing finishes.
      const ivory = glow ? base : '#fff8df', seal = glow ? '#541614' : '#ed382e'
      const glaze = () => {
        c.fillStyle = ivory
        c.fillRect(-400, -300, 1600, 650)
      }
      const fan = (x: number, y: number, angle: number) => stamp(c, x, y, 1, angle, () => {
        path(ivory, 'M0 0 L-76 -31 Q0 -127 76 -31 Z')
        edge(trim, 6, 'M-76 -31 Q0 -127 76 -31')
        for (let j = -4; j <= 4; j++)
          edge(base, 3, 'M0 0 L' + j * 18 + ' ' + (j * j * 2.8 - 78))
        dot(0, 0, 8, trim)
      })
      const cloud = (x: number, y: number, size: number) => stamp(c, x, y, size, 0, () => {
        const curl = 'M-97 13 H40 C84 13 61 -45 37 -15 C25 2 56 8 47 -9 M-59 -1 H25 Q3 -42 -23 -16 H-78'
        edge(ivory, 11, curl)
        edge(ink, 4, curl)
      })
      switch (weapon) {
        case 'flint':
          glaze()
          for (let y = -132; y <= 202; y += 48) stamp(c, 0, y, 1, 0, () => {
            const thread = 'M-166 42 C-80 99 50 -96 113 -35 S214 108 332 -8 L452 -110'
            edge(base, 29, thread)
            edge(trim, 7, thread)
          })
          ring(81, -28, 28, trim, 7)
          dot(81, -28, 23, base)
          star(81, -28, 24)
          break
        case 'fin':
          for (let row = 0; row < 13; row++) {
            for (let x = -170 + (row % 2) * 34; x < 375; x += 68) {
              const y = -147 + row * 32
              dot(x, y, 43, base)
              dot(x, y, 39, ink)
              ring(x, y, 32, ivory, 5)
              dot(x, y, 24, base)
            }
          }
          break
        case 'mako': {
          // The dragon's eye sits on the fluted cylinder. Its pearl flies
          // ahead on the underlug, clear of the brass band at x = 128.
          glaze()
          cloud(356, -88, .89)
          cloud(12, 107, 1.4)
          const coil = 'M-107 247 C-147 17 35 114 -17 -15 C-43 -83 -92 57 55 -29'
          for (const [color, width] of [[trim, 83], [base, 71], [ink, 49], [gleam, 6]] as const)
            edge(color, width, coil)
          path(trim, 'M93 -54 L13 -138 27 -99 -63 -126 6 -79 -17 -73 65 -45 M17 3 L-58 53 42 34 78 8Z')
          path(base, 'M127 -26 L119 -52 85 -61 44 -88 56 -59 -21 -65 7 -33 -19 16 33 -4 18 32 75 2 91 18 124 12 96 1 87 -16Z')
          path(ink, 'M-4 -49 L54 -34 21 -56 85 -36 68 -26 23 -17 40 -27Z M-6 3 L32 -7 9 22 67 -4 70 7 49 18Z')
          path(gleam, 'M35 -62 L101 -42 73 -40Z M105 -20 L116 -22 109 -8Z M92 -16 L101 -18 98 -5Z')
          dot(70, -28, 13, trim)
          star(70, -28, 19)
          edge(trim, 5, 'M112 -32 C173 -137 217 -4 276 -82 S374 -95 421 -51 M107 -5 C158 81 218 -79 283 11')
          path(ink, 'M336 -28 Q319 -72 173 -74 Q254 -44 282 -4 L215 -14 Q261 43 336 -28')
          dot(330, -28, 48, base)
          ring(330, -28, 41, trim, 6)
          dot(330, -28, 24, seal)
          star(330, -28, 27)
          break
        }
        case 'twin':
          ripples(ink, -114, 13, 18, 10)
          fan(88, 9, -.54)
          fan(166, 13, .47)
          edge(trim, 5, 'M88 9 Q47 46 -19 181 M166 13 Q10 49 -6 195')
          break
        case 'blunder':
          glaze()
          bands(-483, 940, 148, 72, .49, ink)
          bands(-483, 940, 148, 10, .49, base)
          bands(-408, 940, 148, 6, .49, trim)
          break
        case 'wisp':
          for (let i = -3; i <= 6; i++) stamp(c, 0, i * 42, 1, 0, () => {
            const silk = 'M-368 109 C-37 179 -94 -145 101 -32 S305 96 386 -9 S517 -152 708 -71'
            edge(i % 2 ? ink : ivory, 29, silk)
            edge(i % 2 ? trim : base, 4, silk)
          })
          for (const [x, y] of [[72, -31], [189, 53], [321, 3], [490, -81]]) {
            dot(x, y, 18, trim)
            star(x, y, 17, base)
          }
          break
        case 'riptide':
          glaze()
          path(ink, 'M-366 106 Q-102 100 94 -46 L11 -30 424 -141 112 -21 480 -48 -42 156Z')
          path(base, 'M-372 125 L58 -17 -54 54 492 -105 336 -26 725 -94 199 46 55 186 119 66Z')
          for (let i = 0; i < 85; i++) dot(roll() * 1020 - 361, roll() * 285 - 126, 3 + 11 * roll(), i % 5 ? base : trim)
          break
        case 'gale':
          glaze()
          ripples(ink, -3, 12, 22, 7)
          dot(222, -44, 64, seal)
          for (const [x, y, size] of [[-186, 92, 1.26], [222, 26, .95], [518, 6, .72]]) stamp(c, x, y, size, 0, () => {
            edge(trim, 5, 'M0 -157 V0')
            for (let i = 0; i < 3; i++) stamp(c, 0, -i * 41, 1 - i * .14, 0, () => {
              path(base, 'M-108 -38 Q-65 -25 0 -83 Q65 -25 108 -38 L82 -21 H63 V8 H-63 V-21 H-82Z')
              edge(trim, 6, 'M-89 -25 H89')
              for (let u = -40; u <= 40; u += 20) edge(ivory, 9, 'M' + u + ' -17 v19')
            })
          })
          cloud(365, -23, .85)
          break
        case 'trident':
          glaze()
          for (let x = -324; x < 946; x += 328) stamp(c, x, 25, 1, 0, () => {
            path(ink, 'M-80 80 L45 -106 105 -58 176 -140 299 72Z')
            path(base, 'M-75 86 L94 -119 160 -22 216 -82 340 79Z')
            path(ivory, 'M51 -67 L94 -119 124 -74 91 -94 86 -77 78 -87Z')
            cloud(231, -8, .78)
          })
          break
        case 'corsair':
          bands(-556, 1168, 82, 32, 1, ink)
          bands(-639, 1168, 82, 6, -1, ivory)
          bands(-557, 1203, 164, 6, 1, trim)
          for (let x = -323; x < 936; x += 82) dot(x, -31, 10, trim)
          break
        case 'ada':
          glaze()
          ripples(ink, -230, 26, 14, 4)
          for (const [x, y] of [[-170, 105], [101, -39], [426, -39], [752, -39], [210, 146], [111, -193]])
            stamp(c, x, y, 1, 0, () => {
              path(seal, 'M-52 -52 H52 V52 H-52Z')
              edge(ivory, 7, 'M-41 -41 H41 V41 H-41Z M-27 -27 H27 V-9 H8 V27 H27 V6 M-27 -9 H-8 V27 H-27 V6')
              edge(trim, 4, 'M-52 -52 H52 V52 H-52Z')
            })
          break
        case 'bastion': {
          const lotus = (x: number, y: number, scale: number) => stamp(c, x, y, scale, 0, () => {
            dot(0, 0, 110, base)
            for (let i = 0; i < 12; i++) {
              c.rotate(circle / 12)
              const petal = 'M0 -104 Q44 -65 0 -26 Q-44 -65 0 -104Z'
              path(i % 2 ? ivory : ink, petal)
              edge(trim, 4, petal)
              path(i % 2 ? ink : gleam, 'M0 -90 L5 -66 0 -44 -5 -66Z')
            }
            ring(0, 0, 44, trim, 11)
            star(0, 0, 41)
          })
          ripples(ink, -185, 18, 31, 10)
          for (const [x, y, size] of [[-198, 88, .64], [81, -34, .57], [421, -44, .79], [251, 154, 1]]) lotus(x, y, size)
          cloud(644, -58, 1.4)
          break
        }
        case 'mariner':
          glaze()
          ripples(ink, -141, 24, 71, 7)
          for (const [x, y, scale] of [[-194, 79, 1.2], [4, -21, .72], [263, -19, .9], [577, -47, .56], [749, -52, .54]])
            stamp(c, x, y, scale, 0, () => {
              const vase = 'M-30 -74 Q0 -44 -38 -26 Q-82 0 -32 53 H32 Q82 0 38 -26 Q0 -44 30 -74Z'
              path(ivory, vase)
              edge(base, 5, vase)
              edge(trim, 8, 'M-34 -74 H34 M-19 -45 H19 M-38 52 H38')
              path(ink, 'M-49 -9 Q0 -33 49 -9 L49 19 Q0 43 -49 19Z')
              dot(0, 5, 18, base)
              star(0, 5, 15)
            })
          break
        case 'harrier':
          sparks(92, trim)
          dot(260, -36, 61, seal)
          cloud(-86, 114, 1.6)
          cloud(104, -181, 1.46)
          cloud(595, -64, 1.38)
          for (const [x, y, size] of [[-225, 97, .69], [145, -19, 1.12], [445, -39, .56]])
            stamp(c, x, y, size, 0, () => {
              // White wings with ink tips and a red crown on the outstretched neck.
              path(ivory, 'M-61 4 Q-28 -15 2 -12 L-86 -95 0 -80 52 -22 Q52 -56 101 -59 Q68 -23 24 9 L-61 24 -100 18Z')
              path(ivory, 'M4 0 L-71 18 -86 73 -53 56 -61 73 -6 39 34 14Z')
              path(ink, 'M-87 -95 L-16 -57 -27 -74 29 -32 0 -80 Z M-86 73 L-49 12 -56 47 0 6 -6 39Z')
              edge(gleam, 7, 'M-95 18 Q-43 14 3 5 C72 3 43 -39 108 -45')
              dot(107, -45, 11, seal)
              path(trim, 'M109 -46 L162 -36 108 -38 Z M-50 7 L-187 28 -69 10Z')
            })
          break
        case 'kite':
          glaze()
          edge(base, 28, 'M-390 119 Q-102 163 43 -84 T492 -95 Q667 -211 1105 -55')
          for (let x = -364; x < 1110; x += 67) stamp(c, x, -127 + Math.sin(x / 67) * 29, 1, .16, () => {
            edge(ink, 5, 'M0 -178 Q-23 14 12 315')
            for (let y = -71; y < 278; y += 61) {
              path(base, 'M-9 ' + y + ' q-28 4 -25 72 q23 -28 25 -72')
              path(ink, 'M-9 ' + (y + 18) + ' q40 -2 44 58 q-39 -33 -44 -58')
            }
          })
          dot(103, -39, 33, seal)
          break
        case 'long':
          glaze()
          ripples(ink, -261, 23, 26, 12)
          for (let x = -370; x < 1226; x += 269) {
            edge(trim, 9, 'M' + x + ' -285 v640')
            cloud(x + 145, -37, 1.44)
          }
          break
        case 'knife':
          blade(c, () => {
            path(ivory, 'M0 -49 H338 L427 0 346 38 0 48Z')
            path(ink, 'M-4 -43 Q73 -6 159 -19 L427 0 245 -2 Q117 -11 3 59Z')
            // Each curved barb flows into a tapering, gilt central quill.
            for (let i = 0; i < 12; i++) stamp(c, 46 + i * 29, 0, Math.min(1, 1.63 - i * .11), 0, () => {
              path(base, 'M-30 0 Q18 -47 73 -34 Q25 -26 10 0 Q52 30 79 28 Q25 44 -30 0')
              edge(trim, 3, 'M-18 0 Q19 -33 57 -32 M-18 0 Q19 29 59 29')
            })
            edge(base, 14, 'M10 0 Q66 -9 161 -1 T431 0')
            edge(gleam, 4, 'M10 0 Q66 -9 161 -1 T431 0')
            path(trim, 'M24 -2 Q81 -70 158 -1 Q77 66 24 -2Z')
            path(base, 'M35 -2 Q80 -54 143 -1 Q75 48 35 -2Z')
            dot(83, -1, 22, ink)
            ring(83, -1, 15, trim)
            star(83, -1, 23)
            for (const x of [175, 234, 301, 360]) star(x, 0, (430 - x) * .042)
          })
          break
      }
    },
  },
  jackpot: {
    colors: {
      flint:   [0x261625, 0xd62a2e, 0xffecd2, 0xdb993b],
      fin:     [0x211b2b, 0xa31a30, 0xffedcc, 0xcab199],
      mako:    [0x120d20, 0xf31842, 0xffe791, 0xffab38],
      twin:    [0x1a1627, 0xce1034, 0xfff4de, 0xf3c570],
      blunder: [0x231521, 0xe5322b, 0xfbe4bf, 0xcf813b],
      wisp:    [0x291b26, 0xb8324a, 0xffe6cb, 0xa69089],
      riptide: [0x1a2232, 0xfb3142, 0xfff3e9, 0xdbab61],
      gale:    [0x211722, 0xc62b25, 0xffdfa8, 0xc68541],
      trident: [0x1c0b14, 0xf51e2d, 0xffe67d, 0xeb9d31],
      corsair: [0x171925, 0xc90c32, 0xffefc7, 0xd6ad5e],
      ada:     [0x181321, 0xd72152, 0xffeedb, 0xebc987],
      bastion: [0x151720, 0xfc1a37, 0xffe687, 0xffa73e],
      mariner: [0x211b20, 0xa51e30, 0xf2dccd, 0xc6a06c],
      harrier: [0x1c1621, 0xe12847, 0xfff4cd, 0xebc395],
      kite:    [0x1c202b, 0xbc2334, 0xefe7de, 0xd5c0a2],
      long:    [0x0e0c19, 0xe11938, 0xffeef3, 0xe6b164],
      knife:   [0x18061b, 0xef0740, 0xffde72, 0xffad27],
    },
    draw(weapon, brush) {
      const { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, sparks } = brush
      const paper = glow ? base : '#fff2d9'
      const heart = 'M0 32 C-65 -13 -22 -47 0 -19 C22 -47 65 -13 0 32Z'
      const diamond = 'M0 -36 L25 0 0 36 -25 0Z'
      const spade = 'M0 -36 C-59 7 -26 31 -4 14 L-16 31 H16 L4 14 C26 31 59 7 0 -36Z'
      const club = 'M-13 -9 A18 18 0 1 1 13 -9 A18 18 0 1 1 5 15 L16 32 H-16 L-5 15 A18 18 0 1 1 -13 -9Z'
      const crown = () => {
        path(trim, 'M-46 -27 L-19 -7 0 -39 19 -7 46 -27 32 23 -32 23Z')
        edge(gleam, 5, 'M-46 -27 L-19 -7 0 -39 19 -7 46 -27 M-35 14 H35')
        for (const x of [-22, 0, 22]) dot(x, 0, 5, base)
        star(0, 0, 16)
      }
      const chip = (x: number, y: number, scale: number) => stamp(c, x, y, scale, .2, () => {
        dot(0, 0, 47, base)
        ring(0, 0, 38, ink, 16)
        ring(0, 0, 29, trim, 3)
        for (let i = 0; i < 8; i++) {
          c.rotate(circle / 8)
          edge(paper, 12, 'M0 32 V46')
        }
        path(ink, diamond)
      })
      const die = (x: number, y: number, angle: number, six: boolean) => stamp(c, x, y, 1, angle, () => {
        const face = 'M-31 -38 H31 Q38 -38 38 -31 V31 Q38 38 31 38 H-31 Q-38 38 -38 31 V-31 Q-38 -38 -31 -38Z'
        path(paper, face)
        edge(trim, 5, face)
        if (six) {
          for (const u of [-18, 18]) for (const v of [-20, 0, 20]) dot(u, v, 8, base)
        } else dot(0, 0, 15, ink)
      })
      switch (weapon) {
        case 'flint':
          bands(-235, 580, 51, 27, .82, ink)
          path(base, 'M-90 -117 L228 11 54 184Z')
          stamp(c, 86, -53, 1, 0, crown)
          path(paper, 'M39 -31 H124 L113 9 87 28 43 11Z')
          edge(base, 7, 'M41 -29 L124 -4 M53 -7 L77 -14')
          dot(105, -11, 13, base)
          stamp(c, 263, -34, .83, .25, () => path(paper, spade))
          break
        case 'fin':
          for (let j = 0; j < 3; j++) stamp(c, 23 + j * 43, -25, .97, (j - 2) * .24, () => {
            path(j === 2 ? paper : ink, 'M-54 -66 H54 V70 H-54Z')
            edge(trim, 6, 'M-54 -66 H54 V70 H-54Z')
            edge(base, 3, 'M-46 -57 H46 V61 H-46Z')
          })
          stamp(c, 109, -27, 1.38, 0, () => {
            path(base, spade)
            edge(gleam, 3, spade)
            star(0, -4, 17)
          })
          for (const [x, y] of [[204, -48], [204, 6], [-34, 103], [-66, 165]])
            stamp(c, x, y, .61, 0, () => path(ink, diamond))
          break
        case 'mako':
          bands(-209, 565, 92, 22, -.53, ink)
          bands(-173, 565, 92, 5, -.53, trim)
          die(63, -28, -.32, true)
          for (let x = 184; x < 414; x += 37) dot(x, -22, 11, paper)
          break
        case 'twin':
          for (let i = 0; i < 12; i++) stamp(c, 115, -29, 1, i * circle / 12, () =>
            path(ink, 'M0 0 L-63 316 26 316Z'))
          die(72, -28, -.23, false)
          die(166, -20, .26, false)
          for (const [x, y] of [[47, -67], [130, -15], [195, 18], [253, -51]]) star(x, y, 18)
          break
        case 'blunder':
          path(ink, 'M-378 -174 L753 -189 736 -25 -378 168Z')
          edge(trim, 13, 'M-380 141 L738 -54')
          c.setLineDash([12, 9])
          edge(gleam, 4, 'M-381 123 L732 -72')
          c.setLineDash([])
          for (let x = -264; x < 790; x += 128) stamp(c, x, -20 - x * .11, .79, -.17, () => path(base, club))
          break
        case 'wisp':
          // The jester mask spans the unbroken front of the receiver.
          for (let x = -369; x < 763; x += 65) stamp(c, x, -39, 1.25, 0, () => {
            path(ink, diamond)
            edge(trim, 4, diamond)
          })
          path(base, 'M26 -53 Q64 -141 132 -82 Q217 -142 270 -69 Q226 -90 199 -30 L199 31 132 64 67 23 64 -39Z')
          path(ink, 'M29 -52 Q75 -130 132 -78 L132 49 71 13 60 -52Z M177 5 Q170 20 144 20 Q168 31 177 5')
          path(paper, 'M132 -52 L194 -72 184 15 132 49Z')
          path(gleam, 'M70 -47 Q99 -44 118 -12 Q77 -13 70 -47Z')
          path(base, 'M190 -47 Q164 -44 144 -12 Q181 -13 190 -47Z')
          edge(trim, 5, 'M98 2 Q132 31 166 2')
          for (const [x, y] of [[30, -53], [132, -88], [270, -69], [132, 44]]) star(x, y, 17)
          for (let y = 57; y <= 306; y += 58) stamp(c, 223 - y * .2, y, .71, .21, () => path(gleam, diamond))
          break
        case 'riptide':
          for (let x = -381; x < 803; x += 74) {
            edge(ink, 47, 'M' + x + ' -262 l-69 270 108 316')
            edge(paper, 5, 'M' + (x + 28) + ' -262 l-69 270 108 316')
          }
          edge(trim, 6, 'M-402 8 H743')
          break
        case 'gale':
          bands(-436, 1024, 239, 52, -.7, ink)
          for (let i = 0; i < 54; i++) chip(-341 + roll() * 1110, roll() * 307 - 166, .3 + roll() * .57)
          for (const [x, y] of [[-142, 84], [74, -24], [206, -33], [445, -18]]) chip(x, y, 1.19)
          break
        case 'trident':
          edge(ink, 77, 'M-414 -37 H863')
          edge(trim, 5, 'M-414 -82 H863 M-414 8 H863')
          for (const x of [18, 92, 166, 343, 417, 491]) stamp(c, x, -34, 1, 0, () => {
            path(base, 'M-32 -41 H32 V41 H-32Z')
            stamp(c, 0, 0, .81, 0, () => path(gleam, club))
          })
          break
        case 'corsair':
          bands(-492, 1025, 53, 5, -.31, trim)
          bands(-492, 1025, 159, 18, -.31, ink)
          bands(-483, 1025, 159, 3, -.31, paper)
          break
        case 'ada':
          for (let i = -3; i < 9; i++) stamp(c, i * 119, 0, 1, 0, () => {
            path(ink, 'M-36 -80 H36 L9 -44 49 158 0 236 -49 158 -9 -44Z')
            path(paper, 'M-58 -168 V-76 L-28 -26 0 -86 28 -26 58 -76 V-168Z')
            edge(trim, 4, 'M-39 -80 L-9 -44 H9 L39 -80')
          })
          break
        case 'bastion':
          sparks(180, trim)
          edge(ink, 108, 'M-366 128 L102 -30 H832')
          edge(trim, 9, 'M-365 66 L99 -92 H832 M-365 189 L99 32 H832')
          for (const [index, symbol] of [spade, diamond, club, heart].entries())
            stamp(c, 100 + index * 105, -34, 1, 0, () => {
              path(index % 2 ? paper : base, 'M-45 -49 H45 V52 H-45Z')
              edge(trim, 5, 'M-45 -49 H45 V52 H-45Z')
              path(index % 2 ? ink : gleam, symbol)
            })
          stamp(c, -183, 72, 1.35, -.32, crown)
          // Concentric gilded rails encircle the unpainted drum axle.
          stamp(c, 251, 154, 1, 0, () => {
            dot(0, 0, 110, base)
            ring(0, 0, 104, trim, 9)
            ring(0, 0, 50, gleam, 6)
            for (let i = 0; i < 24; i++) {
              c.rotate(circle / 24)
              if (i % 2) path(ink, 'M-13 -99 H13 L8 -59 H-8Z')
              edge(trim, 3, 'M-13 -99 L-8 -59')
              dot(0, -86, 4, gleam)
              if (i === 5) dot(0, -69, 9, paper)
            }
          })
          for (const x of [12, 189, 402, 537, 754]) star(x, -38, 16)
          break
        case 'mariner':
          for (let x = -381; x < 1150; x += 132) stamp(c, x, -32, 1, -.23, () => {
            path(ink, 'M0 -320 H68 V410 H0Z')
            edge(trim, 5, 'M0 -320 V410')
            dot(-32, 0, 15, ink)
            dot(34, 0, 15, base)
          })
          break
        case 'harrier':
          for (let y = -231; y < 243; y += 107)
            for (let x = -360; x < 1069; x += 116) stamp(c, x, y, 1, -.14, () => {
              path(ink, diamond)
              edge(trim, 4, diamond)
              stamp(c, 59, 0, .53, 0, () => path(paper, diamond))
            })
          break
        case 'kite':
          bands(-460, 1204, 171, 64, .52, ink)
          for (let x = -414; x < 1168; x += 36) path(trim, 'M' + x + ' -11 l18 -55 18 55Z')
          edge(paper, 5, 'M-399 -5 H1089')
          break
        case 'long':
          for (let x = -428; x < 1214; x += 240) stamp(c, x, -27, 1, 0, () => {
            path(base, 'M0 -98 L103 0 0 98 -103 0Z')
            path(ink, 'M0 -72 L75 0 0 72 -75 0Z')
            edge(gleam, 6, 'M-42 -51 V-6 A42 42 0 1 0 42 -6 V-51 H21 V-4 A21 21 0 1 1 -21 -4 V-51Z')
            for (const u of [-31, 31]) for (const v of [-33, -8]) dot(u, v, 4, base)
            star(0, -24, 14)
            star(121, -13, 21, trim)
          })
          for (let x = -64; x < 435; x += 89) stamp(c, x, -196, .82, 0, () => path(gleam, diamond))
          break
        case 'knife':
          blade(c, () => {
            path(ink, 'M0 -47 L427 0 0 0Z')
            for (let i = 0; i < 13; i++) stamp(c, i * 29, 0, 1 - i * .072, 0, () => {
              edge(trim, 3, 'M-18 -52 L14 0 -18 52 M-8 -52 L24 0 -8 52')
            })
            path(base, 'M26 0 L95 -35 151 -12 399 0 151 12 95 35Z')
            edge(gleam, 3, 'M44 0 L95 -32 151 -10 412 0 151 10 95 32Z')
            stamp(c, 94, 9, .75, 0, () => {
              path(ink, heart)
              edge(trim, 3, heart)
              edge(gleam, 4, 'M-26 -5 Q-31 -20 -17 -21')
            })
            stamp(c, 94, -14, .37, 0, crown)
            for (const [x, size] of [[157, .37], [204, .29], [248, .23], [289, .17]]) stamp(c, x, 0, size, 0, () => path(gleam, diamond))
            for (const [x, y] of [[166, 21], [210, -17], [255, 22], [301, -16]]) star(x, y, 8, trim)
            star(43, 0, 15)
            star(330, 0, 9)
          })
          break
      }
    },
  },
  neon: {
    colors: {
      flint:   [0x271555, 0xcf389d, 0x79f4ff, 0x9a88df],
      fin:     [0x141f55, 0x00b2dc, 0xff90ee, 0x61d3e6],
      mako:    [0x170d48, 0x962cff, 0x1df2ff, 0xf351c2],
      twin:    [0x281a57, 0xd740ff, 0x8bfff1, 0x49abe4],
      blunder: [0x1a1a50, 0xff416b, 0xffda59, 0xdd6fdb],
      wisp:    [0x1a134a, 0x036cef, 0x4bfff6, 0xe347d7],
      riptide: [0x1a0a42, 0xff0c83, 0x18ffff, 0x9155f5],
      gale:    [0x2b1848, 0xee4790, 0xfef0a6, 0x76d7e9],
      trident: [0x0e1e47, 0x2968fe, 0xff7ebb, 0x62e7ff],
      corsair: [0x191148, 0xf428b6, 0x39fbf2, 0x6968f0],
      ada:     [0x1a0d45, 0x962dff, 0x9bf7ff, 0xff4d9d],
      bastion: [0x251542, 0xe52783, 0x4ffde5, 0x9798e6],
      mariner: [0x1f174a, 0x6954e8, 0x7ae9f6, 0xd878be],
      harrier: [0x121b54, 0x0889de, 0xb7ffed, 0xe37ede],
      kite:    [0x1c195a, 0x5654d2, 0xabe8ff, 0xff78b3],
      long:    [0x1d0e47, 0xf637da, 0x6dfff7, 0x7960ed],
      knife:   [0x180733, 0xfd0d87, 0x39ffff, 0x9652ff],
    },
    draw(weapon, brush) {
      const { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, sparks } = brush
      const horizon = (x: number, y: number, scale: number) => stamp(c, x, y, scale, 0, () => {
        const sunset = c.createLinearGradient(0, -62, 0, 48)
        sunset.addColorStop(0, glow ? '#ffac41' : '#ffef7e')
        sunset.addColorStop(.52, ink)
        sunset.addColorStop(1, trim)
        c.beginPath()
        c.arc(0, 0, 64, 0, circle)
        c.fillStyle = sunset
        c.fill()
        c.fillStyle = base
        for (let row = 0; row < 7; row++) c.fillRect(-65, -13 + row * 11, 130, 2 + row)
      })
      const pixel = (x: number, y: number, size: number, rows: string[]) => {
        rows.forEach((line, j) => {
          for (let i = 0; i < line.length; i++) {
            if (line[i] === '.') continue
            c.fillStyle = line[i] === 'x' ? gleam : line[i] === '+' ? trim : ink
            c.fillRect(x + size * i, y + size * j, size, size)
          }
        })
      }
      switch (weapon) {
        case 'flint':
          horizon(110, -23, 1.4)
          for (let i = 0; i < 31; i++) {
            c.fillStyle = i % 3 ? base : trim
            c.fillRect(-184, i * 12 - 150, 701, 4)
          }
          edge(gleam, 8, 'M-260 195 L53 22 H155 L269 -74 H497')
          break
        case 'fin':
          for (let x = -189; x < 345; x += 27) {
            for (let y = -133; y < 242; y += 27) {
              const v = roll()
              if (v < .42) continue
              c.fillStyle = v > .84 ? gleam : ink
              c.fillRect(x, y, 24, 24)
            }
          }
          break
        case 'mako':
          for (let i = 0; i < 8; i++) stamp(c, 64, -23, 1 + i * .74, i * .26, () => {
            edge(i % 2 ? ink : gleam, 4, 'M0 -56 L48 28 -48 28Z')
          })
          star(64, -23, 27, trim)
          break
        case 'twin': {
          sparks(155, trim)
          edge(ink, 12, 'M-155 158 L54 -61 H359 M-107 191 L61 18 H383')
          const life = ['.ooo.ooo.', 'oxxoooooo', 'oxooooooo', 'ooooooooo', '.ooooooo.', '..ooooo..', '...ooo...', '....o....']
          pixel(31, -54, 8, life)
          pixel(141, -54, 8, life.map(row => row.replaceAll('x', '+').replaceAll('o', 'x')))
          edge(gleam, 5, 'M111 -21 H133 M122 -32 V-10')
          for (const [x, y] of [[-12, 54], [248, -38], [268, -58], [-48, 119]]) star(x, y, 12)
          break
        }
        case 'blunder': {
          // A racing skiff climbs out of the sunset on twin light trails.
          sparks(190, gleam)
          horizon(523, -43, 1.83)
          path(base, 'M401 40 L463 -13 497 14 555 -28 577 -18 673 -84 717 144Z')
          edge(trim, 5, 'M406 41 L463 -13 497 14 555 -28 577 -18 673 -84')
          const wake = 'M-405 151 Q-192 107 2 -8 L172 -21'
          for (const [y, color] of [[-26, ink], [0, gleam], [26, trim]] as const)
            stamp(c, 0, y, 1, 0, () => {
              edge(color, 22, wake)
              edge(base, 5, wake)
            })
          const hull = 'M61 -104 L191 -71 243 -55 418 -52 326 -6 270 -4 194 43 107 43 171 -12 85 -8 142 -41Z'
          path(base, hull)
          edge(trim, 7, hull)
          path(ink, 'M79 -97 L187 -63 237 -51 163 -50Z M124 35 L201 -28 332 -30 262 -10 183 36Z')
          path(gleam, 'M201 -31 L255 -56 351 -54 294 -40Z M173 12 L208 -20 240 -20Z')
          edge(gleam, 5, 'M61 -104 L191 -71 243 -55 M112 43 H194 L270 -4 326 -6 414 -52')
          for (const x of [106, 126, 146]) edge(gleam, 4, 'M' + x + ' -11 l18 -15')
          star(416, -52, 21)
          break
        }
        case 'wisp':
          for (let i = 0; i < 142; i++) {
            const x = -377 + roll() * 1039, y = -133 + roll() * 398, w = roll() * 164 + 18
            c.fillStyle = ink
            c.fillRect(x, y, w, 17)
            c.fillStyle = i % 3 ? trim : gleam
            c.fillRect(x + 27, y - 4, w, 7)
          }
          path(base, 'M46 -102 H168 V-63 H151 V-41 H174 V-10 H141 V27 H61 V-29 H26 V-58 H46Z')
          pixel(56, -85, 16, ['..xxx..', '..xxx..', '.xxx...', '...x...', '.......', '..xx...'])
          break
        case 'riptide':
          for (let x = -427; x < 779; x += 232) {
            path(ink, 'M' + x + ' -123 h79 l97 106 -97 106 h-79 l97 -106Z')
            edge(gleam, 12, 'M' + (x + 99) + ' -123 l97 106 -97 106')
          }
          bands(-412, 807, 232, 11, .47, trim)
          break
        case 'gale':
          for (let i = 0; i < 97; i++) {
            const x = roll() * 1230 - 356, y = roll() * 342 - 155, r = 15 + roll() * 42
            dot(x, y, r, i % 4 ? ink : trim)
            ring(x, y, r, base, 5)
            dot(x - r * .38, y - r * .38, r * .19, gleam)
          }
          break
        case 'trident':
          for (const [i, color] of [trim, ink, gleam].entries())
            stamp(c, 0, i * 33, 1, 0, () => edge(color, 17, 'M-407 58 L-52 -61 H-7'))
          for (const [i, color] of [trim, ink, gleam].entries()) stamp(c, i * 76, 0, 1, 0, () => {
            path(color, 'M-12 -121 L87 -28 -12 65 28 -28Z M208 -122 L319 -30 208 59 254 -30Z')
            path(base, 'M24 -76 L72 -28 24 20 47 -28Z M253 -78 L295 -30 253 16 273 -30Z')
          })
          for (const y of [93, 158, 223]) edge(gleam, 12, 'M188 ' + y + ' l39 33 46 -37')
          edge(trim, 7, 'M505 -68 H800 M521 -41 H767')
          break
        case 'corsair':
          for (let x = -360; x < 916; x += 76) {
            const y = 39 + 59 * Math.sin(x / 91)
            edge(x > 140 ? base : ink, 36, 'M' + x + ' ' + (-69 - y) + ' v' + (91 + y * 2))
            edge(gleam, 13, 'M' + x + ' ' + (-39 - .4 * y) + ' v18')
          }
          edge(trim, 5, 'M-360 -24 H902')
          break
        case 'ada': {
          let wave = 'M-391 -24'
          for (let x = -376; x < 925; x += 15)
            wave += ' L' + x + ' ' + (-34 + (40 + 56 * roll()) * Math.sin(x / 16))
          edge(ink, 29, wave)
          edge(gleam, 6, wave)
          for (let y = -233; y < 340; y += 61) edge(trim, 4, 'M-383 ' + y + ' h1334')
          break
        }
        case 'bastion':
          bands(-502, 1190, 163, 71, -.41, ink)
          bands(-434, 1193, 163, 15, -.41, trim)
          for (const [x, y, scale] of [[-193, 84, .72], [97, -29, .6], [251, 154, 1], [413, -34, .67]])
            stamp(c, x, y, scale, 0, () => {
              dot(0, 0, 108, base)
              for (let i = 0; i < 6; i++) ring(0, 0, 49 + i * 11, i % 2 ? ink : trim)
              path(gleam, 'M-43 -100 L-13 -43 -6 -41 -11 -107Z M36 100 L6 43 14 40 60 89Z')
              dot(0, 0, 40, gleam)
              dot(0, 0, 11, base)
            })
          break
        case 'mariner':
          for (let x = -1040; x < 1540; x += 111)
            edge(ink, 8, 'M' + x + ' -313 L298 0 ' + x + ' 238')
          for (let i = -6; i <= 6; i++)
            edge(gleam, 4, 'M-378 ' + (i * Math.abs(i) * 8) + ' H1056')
          break
        case 'harrier': {
          sparks(154, trim)
          const drone = ['..x...x..', '.xxxxxxx.', 'xx.xxx.xx', 'xx.x.x.xx', 'xxxxxxxxx', '..++.++..', '.++...++.']
          for (const [x, y, size] of [[-257, 38, 13], [62, -89, 15], [72, -212, 8], [280, -66, 9], [425, -70, 8], [578, -73, 8]]) {
            pixel(x + 7, y + 7, size, drone.map(r => r.replaceAll('x', 'o')))
            pixel(x, y, size, drone)
          }
          for (let j = 0; j < 12; j++) {
            pixel(j * 125 - 352, 10, 8, ['x', 'x', 'x'])
            pixel(j * 125 - 305, -52, 8, ['.o.', 'ooo', '.o.'])
          }
          pixel(155, 77, 13, ['...x...', '..xxx..', 'x.x.x.x', 'xxxxxxx', '.+++++.'])
          break
        }
        case 'kite':
          for (let i = 0; i < 356; i++) {
            c.fillStyle = i % 5 ? ink : gleam
            c.fillRect(roll() * 1440 - 361, roll() * 425 - 205, roll() * 97 + 6, 7)
          }
          bands(-436, 1186, 215, 14, .62, trim)
          break
        case 'long':
          for (const [i, color] of [ink, gleam, trim, ink, gleam].entries())
            stamp(c, 0, i * 24, 1, 0, () => edge(color, 12, 'M-401 121 L189 -141 373 -61 1190 -106'))
          break
        case 'knife':
          blade(c, () => {
            // A skyline and its reflections converge on a single vanishing point.
            path(ink, 'M-10 -47 H334 L427 0 0 4Z')
            horizon(87, 2, .48)
            for (let x = 0; x < 362; x += 8) {
              if (x >= 64 && x <= 106) continue
              const h = (8 + 23 * roll()) * Math.min(1, (420 - x) / 159)
              c.fillStyle = base
              c.fillRect(x, -h, 9, h + 2)
              c.fillStyle = x % 16 ? trim : gleam
              c.fillRect(x + 2, 2 - h, 3, 3)
              c.fillRect(x + 2, 7 - h, 3, 2)
            }
            for (let i = 0; i < 4; i++) edge(i % 2 ? ink : trim, 3, 'M-17 ' + (i * 9 + 8) + ' h354 L422 0')
            edge(gleam, 2, 'M0 2 L423 0 M6 37 L87 2 268 37 M58 36 L87 2 138 33 M87 2 L336 25 422 0')
            star(144, -22, 10)
            star(264, -9, 5)
            star(365, 0, 5)
          })
          break
      }
    },
  },
  relic: {
    colors: {
      flint:   [0x16373c, 0x428d74, 0xffde9a, 0xd79b41],
      fin:     [0x173842, 0x248575, 0xfff2ba, 0xb68047],
      mako:    [0x122929, 0x009677, 0xffdf83, 0xdf9927],
      twin:    [0x17373e, 0x33867e, 0xffedaf, 0xb28240],
      blunder: [0x162926, 0x0ab88b, 0xffdf68, 0xe19228],
      wisp:    [0x123534, 0x55a585, 0xe7d59a, 0xac7748],
      riptide: [0x0c373d, 0x078d7c, 0xffe69f, 0xe8ac58],
      gale:    [0x213931, 0x517d5c, 0xe8deaa, 0xbc7a35],
      trident: [0x0f3539, 0x329a88, 0xffe895, 0xcd8b38],
      corsair: [0x091f2d, 0x03c0a0, 0xffed86, 0xed9c23],
      ada:     [0x182c32, 0x248d79, 0xfbe28c, 0xd59234],
      bastion: [0x253331, 0x409380, 0xffeaad, 0xc38454],
      mariner: [0x071f24, 0x00c19a, 0xffdf62, 0xf19722],
      harrier: [0x0e3137, 0x358877, 0xcdf6cb, 0xe8ae50],
      kite:    [0x102e31, 0x2ea587, 0xf4e6b6, 0xcb9037],
      long:    [0x132e35, 0x209183, 0xffe595, 0xe2952f],
      knife:   [0x071c26, 0x00ba90, 0x69ffde, 0xffbe3e],
    },
    draw(weapon, brush) {
      const { c, glow, base, ink, gleam, trim, roll, path, edge, dot, ring, star, bands, ripples, sparks } = brush
      const gold = glow ? '#6a3c0e' : '#ffd772'
      const cut = (x: number, y: number, scale: number) => stamp(c, x, y, scale, 0, () => {
        const jewel = 'M0 -42 L35 0 0 42 -35 0Z'
        path(ink, jewel)
        edge(trim, 6, jewel)
        path(base, 'M-26 0 L0 4 0 30Z M24 -2 L2 -30 8 -10Z')
        path(gleam, 'M-27 -3 L-8 -23 -11 -8Z')
      })
      const compass = (x: number, y: number, scale: number) => stamp(c, x, y, scale, -.22, () => {
        dot(0, 0, 62, base)
        ring(0, 0, 57, trim, 7)
        ring(0, 0, 43, ink, 6)
        for (let i = 0; i < 8; i++) {
          c.rotate(circle / 8)
          const to = i % 2 ? -78 : -38
          path(gleam, 'M0 0 L0 ' + to + ' -11 -10Z')
          path(trim, 'M0 0 L0 ' + to + ' 11 -10Z')
        }
        dot(0, 0, 13, ink)
        star(0, 0, 13)
      })
      const coin = (x: number, y: number, scale: number) => stamp(c, x, y, scale, .23, () => {
        dot(0, 0, 50, trim)
        ring(0, 0, 44, gold, 7)
        for (let j = 0; j < 16; j++) {
          c.rotate(circle / 16)
          dot(0, -35, 3, base)
        }
        path(base, 'M-7 -27 H7 V-9 H25 V5 H7 V25 H-7 V5 H-25 V-9 H-7Z')
      })
      const bone = () => {
        edge(gold, 12, 'M-66 0 H66')
        for (const x of [-66, 66]) for (const y of [-8, 8]) dot(x, y, 10, gold)
      }
      const skull = (x: number, y: number, scale: number) => stamp(c, x, y, scale, 0, () => {
        const head = 'M-36 8 Q-63 -53 0 -53 Q63 -53 36 8 L39 20 24 22 19 45 -19 45 -24 22 -39 20Z'
        path(gold, head)
        edge(base, 4, head)
        path(trim, 'M-19 -41 L4 -16 17 -23 11 -35 24 -28 30 -40 38 -19 31 12 13 24 20 43 0 42 0 23 -19 17Z')
        path(base, 'M0 6 L-8 20 8 20Z M-11 44 V27 H-7 V44 M7 44 V27 H11 V44 M11 -51 L-6 -33 3 -32 -8 -18 10 -32 2 -34 19 -50Z')
        for (const u of [-19, 19]) {
          dot(u, -3, 14, base)
          dot(u, -2, 8, ink)
          star(u, -3, 11)
        }
      })
      switch (weapon) {
        case 'flint':
          for (let i = 0; i < 180; i++) {
            const x = roll() * 610 - 132, y = roll() * 335 - 121
            dot(x, y, 6 + roll() * 25, i % 3 ? ink : trim)
            dot(x + 5, y + 3, 4 + roll() * 9, base)
          }
          bands(-217, 553, 146, 11, -.16, gold)
          break
        case 'fin':
          path(trim, 'M-153 -173 L100 -74 325 -142 169 -34 293 -3 106 14 -142 244 -38 8 -10 -38Z')
          path(ink, 'M-120 -89 Q104 -12 363 -77 L104 2 -99 116Z')
          path(base, 'M-7 -39 Q101 -116 229 -36 Q104 59 -7 -39')
          ring(111, -31, 54, gold, 5)
          cut(111, -31, 1.08)
          for (const x of [18, 201, 243]) star(x, -35, 13)
          break
        case 'mako':
          bands(-171, 532, 118, 31, -.07, ink)
          for (let x = -154; x < 512; x += 111) {
            dot(x, -30, 43, base)
            ring(x, -30, 36, trim, 13)
            ring(x, -30, 28, gleam)
          }
          break
        case 'twin':
          bands(-218, 525, 91, 27, -.28, ink)
          for (const x of [72, 224]) {
            for (const angle of [-.55, .55]) stamp(c, x, -28, .94, angle, bone)
            dot(x, -28, 13, trim)
          }
          break
        case 'blunder':
          for (let i = 0; i < 16; i++) stamp(c, 0, -178 + i * 37, 1, (roll() - .5) * .61, () => {
            path(i % 3 ? ink : trim, 'M-381 0 H-25 L113 -22 89 -10 274 9 338 -4 747 37 381 42 192 24 -67 17Z')
            edge(base, 5, 'M-378 15 L96 -11 356 23 733 40')
          })
          break
        case 'wisp':
          bands(-412, 855, 150, 89, .48, ink)
          bands(-352, 855, 150, 14, .48, trim)
          for (let y = -137; y < 312; y += 54) {
            c.setLineDash([11, 11])
            edge(gleam, 5, 'M-365 ' + y + ' l1100 -135')
          }
          c.setLineDash([])
          break
        case 'riptide':
          ripples(ink, -120, 14, 21, 10)
          for (const [x, y, size] of [[-188, 76, .77], [87, -23, 1.08], [242, -32, .79], [458, -46, .65]])
            stamp(c, x, y, size, 0, () => {
              path(trim, 'M-78 18 H88 L43 51 H-51Z M-6 -86 H0 V26 H-6Z')
              path(gleam, 'M-11 -64 L-11 6 -71 6Z M8 -81 Q77 -40 67 5 H9 Q28 -32 8 -81Z')
              edge(base, 6, 'M-47 31 H51')
              star(-7, -74, 16)
            })
          break
        case 'gale':
          for (const y of [-59, 14, 87]) {
            for (let x = -363; x < 994; x += 91) stamp(c, x + (y % 2) * 45, y, 1, -.26, () => {
              const link = 'M-23 -21 H23 A21 21 0 0 1 23 21 H-23 A21 21 0 0 1 -23 -21Z'
              edge(ink, 30, link)
              edge(trim, 14, link)
              edge(gleam, 6, 'M-57 0 H-28')
            })
          }
          break
        case 'trident':
          edge(trim, 92, 'M-394 123 L42 -25 H848')
          edge(base, 71, 'M-394 123 L42 -25 H848')
          for (let x = -302; x < 890; x += 129) stamp(c, x, x < 0 ? -x / 3 : -28, .85, 0, () => {
            path(gold, 'M-65 -32 L-29 -16 0 -42 29 -16 65 -32 45 30 -45 30Z')
            cut(0, 0, .59)
          })
          break
        case 'corsair':
          bands(-464, 1139, 208, 78, -.18, ink)
          for (const [x, y] of [[-201, 88], [92, -29], [325, -30], [574, -55], [222, 139]]) {
            stamp(c, x, y, .98, -.52, bone)
            stamp(c, x, y, .98, .52, bone)
            skull(x, y, .87)
          }
          break
        case 'ada':
          for (let x = -370; x < 1024; x += 151) {
            edge(ink, 49, 'M' + x + ' -282 v656')
            edge(trim, 13, 'M' + (x + 29) + ' -282 v656')
            for (let y = -209; y < 318; y += 78) dot(x, y, 11, gold)
          }
          break
        case 'bastion':
          bands(-451, 1253, 224, 41, -.43, ink)
          for (const [x, y, size] of [[-203, 89, 1.19], [88, -35, 1.16], [426, -34, 1.38], [251, 154, 2.16]])
            coin(x, y, size)
          break
        case 'mariner':
          sparks(93, trim)
          for (let x = -384; x < 1033; x += 90) {
            edge(ink, 22, 'M' + x + ' -143 v91 h45 v91 h45 v92')
            edge(trim, 7, 'M' + (x + 23) + ' -143 v69 h45 v91 h45 v92')
          }
          for (const [x, y, scale] of [[-190, 88, 1.19], [268, -20, .91], [631, -58, .62]])
            stamp(c, x, y, scale, 0, () => {
              path(gold, 'M-84 -75 L-26 -52 0 -96 26 -52 84 -75 65 30 0 73 -65 30Z')
              path(base, 'M-73 -56 L0 -26 73 -56 49 29 0 64 -49 29Z')
              path(ink, 'M-64 -32 L-13 -10 -19 28 -47 13Z M64 -32 L13 -10 19 28 47 13Z')
              path(gleam, 'M-59 -24 L-19 -7 -29 6 -48 -5Z M59 -24 L19 -7 29 6 48 -5Z')
              edge(trim, 8, 'M-25 33 H25 M0 18 V-23')
              cut(0, -51, .7)
            })
          break
        case 'harrier':
          // Lantern sails above a black hull. The ghost wake wraps onto
          // the stock, the magazine and the narrow end of the barrel.
          sparks(175, gold)
          dot(160, -63, 72, trim)
          dot(169, -62, 62, gold)
          for (let i = -1; i < 6; i++) stamp(c, 0, i * 23, 1, 0, () => {
            const fog = 'M-414 124 Q-266 -21 -173 39 T60 4 Q223 42 366 -33 T627 -31 Q702 44 1027 -134'
            edge(ink, 23, fog)
            edge(i % 2 ? base : gleam, 5, fog)
          })
          path(base, 'M0 -3 L58 -8 79 2 223 -4 322 -36 262 19 203 31 69 25Z')
          edge(trim, 7, 'M3 -3 L67 -7 83 2 223 -4 313 -32')
          for (let x = 71; x < 245; x += 24) dot(x, 12, 5, gleam)
          path(trim, 'M149 -95 Q70 -88 -58 -13 T-297 59 Q-132 105 -48 9 T149 -82Z')
          edge(gleam, 4, 'M147 -87 Q72 -87 -57 -2 T-302 66')
          for (const [x, y, scale] of [[73, -3, .8], [146, 1, 1.1], [221, -7, .84]])
            stamp(c, x, y, scale, 0, () => {
              edge(base, 8, 'M0 0 V-98 M-38 -64 H36 M-31 -33 H46')
              path(base, 'M0 -96 L-52 -83 -30 -81 -45 -74 0 -79Z')
              path(ink, 'M-25 -64 H33 Q56 -49 41 -37 H-17 Q-8 -48 -25 -64 M-21 -31 H44 Q70 -17 51 -5 H-19 Q-7 -19 -21 -31')
              edge(gleam, 5, 'M-22 -64 H33 Q52 -52 41 -37 H-19 M-20 -31 H44 Q63 -20 51 -5 H-19')
            })
          path(ink, 'M246 27 L283 -21 282 3 320 -44 311 -9 369 -29 288 26Z')
          edge(gleam, 5, 'M244 26 L283 -21 282 3 320 -44 311 -9 369 -29')
          for (let i = 0; i < 38; i++) dot(275 + 148 * roll(), -72 + 81 * roll(), 1 + 4 * roll(), gleam)
          for (let x = 503; x < 865; x += 103) {
            edge(base, 17, 'M' + x + ' -125 l-56 156')
            edge(trim, 7, 'M' + x + ' -125 l-56 156')
          }
          compass(113, -182, .61)
          for (const [x, y] of [[-210, 67], [93, -74], [307, -32], [536, -27], [721, -43]]) star(x, y, 22)
          break
        case 'kite':
          ripples(ink, -109, 11, 48, 9)
          for (const [x, y, scale] of [[-184, 12, .76], [126, -23, 1.04], [339, -29, .71], [660, -49, .67]]) {
            stamp(c, x, y, scale, 0, () => {
              dot(0, 0, 79, base)
              ring(0, 0, 76, gold, 6)
              const points = 'M-92 -46 L-41 -16 -28 -49 -13 -24 0 -68 13 -24 28 -49 41 -16 92 -46 66 37 -66 37Z'
              path(trim, points)
              edge(gleam, 4, points)
              edge(base, 10, 'M-71 23 H71')
              cut(0, -3, .87)
              star(0, -65, 19)
              for (const side of [-1, 1]) stamp(c, 0, 0, 1, 0, () => {
                c.scale(side, 1)
                star(92, -46, 15)
                path(gold, 'M75 -24 L151 -57 123 -27 136 -32 103 -7 121 -8 73 15Z')
                cut(47, -2, .33)
              })
            })
          }
          cut(348, -194, 1.08)
          sparks(132, gleam)
          break
        case 'long':
          ripples(ink, -272, 34, 15, 5)
          c.setLineDash([17, 11])
          edge(gold, 8, 'M-391 125 Q-27 -131 95 -27 T370 -24 Q454 -115 572 -45 T1118 -32')
          c.setLineDash([])
          for (const [x, y, size] of [[-181, 64, .92], [98, -25, .98], [210, -194, .76], [372, -23, .74], [573, -44, .52], [868, -46, .48]])
            compass(x, y, size)
          break
        case 'knife':
          blade(c, () => {
            path(trim, 'M0 -49 H325 L427 0 325 49 H0Z')
            path(base, 'M0 -38 Q294 -20 420 0 Q294 20 0 38Z')
            for (const s of [-1, 1]) stamp(c, 0, 0, 1, 0, () => {
              c.scale(1, s)
              path(ink, 'M-2 27 Q61 7 140 20 Q291 21 404 0 Q291 13 153 9 Q60 -12 -2 15Z')
              edge(gleam, 2, 'M0 13 Q67 0 152 10 Q291 13 410 0')
              edge(gold, 4, 'M0 35 Q69 15 119 27 Q134 31 134 19 Q132 9 125 18')
            })
            for (const angle of [-.48, .48]) stamp(c, 81, 0, .71, angle, bone)
            skull(81, 0, .63)
            for (const [x, size] of [[171, .63], [226, .55], [276, .47], [318, .35], [352, .26]]) {
              cut(x, 0, size)
              star(x, 0, 16 * size)
            }
          })
          break
      }
    },
  },
}
