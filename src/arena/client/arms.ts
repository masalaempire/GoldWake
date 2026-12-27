import * as T from 'three'
import { Batch, cached, shaded, type V } from './batch.ts'
import { CATALOG, WEAPONS, isGun, type GunId, type Item, type WeaponId } from '../catalog.ts'
import { skinById, type Skin } from '../skins.ts'
import { enamel, palette } from './finish-art.ts'
import { chargedLacquer, physical, studioLight } from './pbr.ts'
import { outline } from './inspection.ts'

const black = 0x162433, iron = 0x35475c, edge = 0x718692, gold = 0xe4a044, light = 0xffdc88
const leather = 0x592e25, wrap = 0x2e2222, wool = 0x135367, glow = 0x55fff2

// Each piece uses the trigger as its origin. These landmarks also drive
// barrel flashes, the player's support hand and sight alignment.
type Pattern = { front: number; grip: number; radius: number; wood: number; trim: number; sight: number }
const patterns: Record<GunId, Pattern> = {
  flint:   { front: .43,  grip: 0,    radius: .047, wood: 0x99502b, trim: gold, sight: .121 },
  fin:     { front: .31,  grip: 0,    radius: .038, wood: 0x0b697a, trim: edge, sight: .116 },
  mako:    { front: .465, grip: 0,    radius: .042, wood: 0xebce91, trim: 0xc78736, sight: .152 },
  twin:    { front: .365, grip: 0,    radius: .035, wood: 0x782e25, trim: gold, sight: .115 },
  blunder: { front: .71,  grip: .33,  radius: .061, wood: 0x974223, trim: gold, sight: .192 },
  wisp:    { front: .65,  grip: .3,   radius: .032, wood: 0x553b73, trim: 0x84d9d2, sight: .143 },
  riptide: { front: .59,  grip: .365, radius: .041, wood: 0x125365, trim: gold, sight: .133 },
  gale:    { front: .845, grip: .406, radius: .054, wood: 0xb94c21, trim: 0xe0b95a, sight: .15 },
  trident: { front: .765, grip: .375, radius: .036, wood: 0x11667b, trim: 0xf8bd55, sight: .193 },
  ada:     { front: .89,  grip: .445, radius: .047, wood: 0x8b2c2c, trim: 0xf7b84d, sight: .205 },
  bastion: { front: .972, grip: .505, radius: .052, wood: 0x4b633b, trim: 0xefad44, sight: .174 },
  mariner: { front: .965, grip: .447, radius: .037, wood: 0xaf5828, trim: 0xe2ad55, sight: .128 },
  harrier: { front: .925, grip: .46,  radius: .039, wood: 0x804623, trim: edge, sight: .182 },
  kite:    { front: 1.04, grip: .49, radius: .034, wood: 0x286999, trim: 0xb6d8dd, sight: .194 },
  corsair: { front: .815, grip: .438, radius: .043, wood: 0x964523, trim: gold, sight: .138 },
  long:    { front: 1.12, grip: .52,  radius: .046, wood: 0x643124, trim: gold, sight: .202 },
}
export const barrel = (gun: GunId): V => [0, .054, -patterns[gun].front]
export function sight(id: WeaponId) { return isGun(id) ? patterns[id].sight : .1 }

function firearm(b: Batch, panels: Batch, id: GunId, skin?: Skin) {
  const { front: f, radius: r, sight: h, grip } = patterns[id]
  const ink = skin && palette(skin)
  const wood = ink ? 0xffffff : patterns[id].wood, trim = ink?.metal ?? patterns[id].trim
  const long = !!grip, auto = WEAPONS[id].auto, twin = id === 'twin'
  const width = twin ? .154 : long ? .129 : .113
  const col = ink ? 0xffffff : id === 'fin' || id === 'riptide' || id === 'wisp' || id === 'ada' ? black : iron
  const bore = (x: number, y: number, from: number, to: number, size: number, c: number, end = size) =>
    b.tube([x, y, -from], [x, y, -to], size, c, 12, end)
  const jacket = (x: number, y: number, from: number, to: number, size: number, c: number, end = size) =>
    panels.tube([x, y, -from], [x, y, -to], size, ink ? 0xffffff : c, 12, end)
  // Beveled wood or enamel fore-end with inset inlay and a cheek stock.
  const end = long ? grip + .105 : f - .094
  panels.box([0, -.005, -end / 2 + .031], [width, .099, end + .097], wood)
  b.box([0, ink ? -.042 : .023, -end / 2 + .034], [width + .004, ink ? .005 : .014, end + .094], trim)
  panels.box([0, -.052, -end / 2 + .034], [width - .017, .019, end + .09], shaded(wood, .62))
  if (id === 'wisp' || id === 'kite') {
    const z = id === 'wisp' ? .272 : .356
    b.tube([0, .008, .036], [0, -.037, z], .022, trim)
    b.tube([0, -.105, .04], [0, -.155, z], .021, iron)
    panels.box([0, -.092, z], [.108, .188, .042], wood)
    b.box([0, -.092, z + .025], [.115, .188, .019], black)
    if (id === 'kite') panels.box([0, -.005, .231], [.105, .055, .185], wood, [-.13, 0, 0])
  } else if (long) {
    panels.box([0, -.063, .177], [.128, .143, .34], wood, [-.31, 0, 0])
    b.box([0, -.117, .323], [.145, .192, .033], black, [-.14, 0, 0])
    b.box([0, -.108, .292], [.15, .174, .018], trim, [-.14, 0, 0])
    b.box([0, .001, .185], [.111, .044, .191], leather, [-.24, 0, 0])
    for (let j = 0; j < (ink ? 2 : 5); j++) b.box([0, -.062 + j * .006, .225 - j * .018], [.136, .11, .008], ink ? trim : wrap, [-.31, 0, 0])
  }
  panels.box([0, -.111, .032], [.094, .232, .113], long && !ink ? wrap : wood, [.385, 0, 0])
  for (let k = 0; k < 4; k++) b.box([0, -.085 - k * .03, .023 + k * .012], [.1, .013, .121], leather, [.385, 0, 0])
  b.box([0, -.212, .074], [.116, .027, .126], trim, [.385, 0, 0])
  b.hoop([0, -.075, -.093], .053, .009, trim, [0, Math.PI / 2, 0], 14)
  b.box([0, -.085, -.08], [.016, .052, .015], edge, [-.3, 0, 0])
  const barrels = twin ? [-.036, .036] : [0]
  for (const x of barrels) {
    jacket(x, .054, -.061, f, r * 1.08, col, r * .84)
    bore(x, .054, -.068, .025, r * 1.16, black)
    bore(x, .054, -.072, -.064, r, trim)
    jacket(x, .054, -.073, -.072, r * .72, iron)
    bore(x, .054, .024, .048, r * 1.14, trim)
    if (id === 'blunder') {
      jacket(x, .054, .35, f, r, 0xbe7128, .128)
      bore(x, .054, f - .063, f, .125, trim, .136)
      b.hoop([0, .054, -f], .129, .012, light, [0, 0, 0], 16)
      bore(x, .054, f, f + .002, .111, 0x271c1c)
    } else {
      bore(x, .054, f - .066, f, r * 1.1, trim)
      bore(x, .054, f - .048, f - .023, r * 1.12, id === 'long' ? iron : black)
      bore(x, .054, f, f + .002, r * .73, 0x090c11)
    }
    if (long && id !== 'blunder') {
      jacket(x, .054, grip, grip + .1, r * 1.22, trim)
      jacket(x, .054, grip + .1, f - .115, r * .93, black)
      bore(x, .054, f - .146, f - .134, r * 1.07, trim)
    }
  }
  for (const side of [-1, 1]) {
    const u = side * (width / 2 + .003)
    if (ink) {
      panels.box([u, .018, -.068], [.014, .077, .206], wood)
      b.box([u * 1.1, -.018, -.068], [.005, .006, .206], trim)
    } else {
      b.box([u, .018, -.068], [.014, .077, .206], trim)
      b.box([u * 1.1, .018, -.068], [.012, .052, .174], black)
      b.gem([u * 1.21, .018, -.064], [.012, .029, .052], gold)
      b.gem([u * 1.32, .018, -.064], [.007, .014, .023], glow)
    }
    for (const z of [.006, -.137]) b.tube([u, .018, z], [u * 1.23, .018, z], .01, light, 6)
    if (long) {
      for (let j = 0; j < 5; j++)
        b.box([u, -.005, -grip - j * .026 + .071], [.008, .076, ink ? .005 : .012], ink ? trim : leather, [-.28, 0, 0])
    }
  }
  if (auto || id === 'harrier' || id === 'fin' || id === 'trident' || id === 'kite') {
    const height = id === 'fin' ? .073 : .091, length = id === 'fin' ? .269 : .328
    panels.box([0, .058, .06 - length / 2], [width + .006, height, length], col)
    panels.box([0, .058 + height / 2, .06 - length / 2], [width * .78, .014, length], ink ? wood : black)
    for (let j = 0; j < 6; j++) b.box([0, .061, .041 - j * .019], [width + .013, height + .004, .009], ink ? (j < 2 ? trim : ink.dark) : edge)
    b.box([0, .066, .068], [width * .78, .046, .015], black)
    b.box([0, .066, .077], [.049, .009, .005], trim)
    if (long) {
      if (id !== 'bastion' && id !== 'gale') {
        const len = id === 'harrier' || id === 'kite' ? .128 : id === 'corsair' ? .217 : .267
        const depth = id === 'wisp' ? .067 : id === 'ada' ? .142 : .108
        const angle = id === 'wisp' ? .23 : id === 'trident' ? -.32 : -.171
        panels.box([0, -.053 - len / 2, -.206], [.092, len, depth], ink ? wood : black, [angle, 0, 0])
        b.box([0, -.042 - len, -.206 + len * Math.sin(angle) * .5], [.105, .03, depth + .016], trim, [angle, 0, 0])
        if (id === 'ada' || id === 'trident') for (const x of [-.048, .048])
          for (const z of [-.024, .024]) b.box([x, -.19, -.206 + z], [.01, .18, .012], iron, [angle, 0, 0])
      }
      panels.box([-.036, .034, -.213], [.112, .048, .083], ink ? wood : iron)
      b.tube([-.083, .044, -.196], [-.132, .063, -.196], .014, edge)
      b.gem([-.132, .063, -.196], [.019, .022, .026], trim)
      for (let j = 0; j < 4; j++) bore(0, .054, f - .108 - j * .027, f - .124 - j * .027, r * 1.1, iron)
    }
  } else if (id === 'mako') {
    // Oversized fluted cylinder, brass frame and polished underlug.
    jacket(0, .029, -.014, .142, .088, black)
    for (const z of [-.015, .128]) bore(0, .029, z, z + .016, .091, trim)
    for (let j = 0; j < 6; j++) {
      const a = Math.PI * j / 3
      jacket(Math.cos(a) * .067, .029 + Math.sin(a) * .067, .003, .121, .027, edge)
    }
    b.box([0, .119, -.146], [.092, .02, .324], trim)
    panels.box([0, .003, -.299], [.09, .061, .29], ink ? wood : iron)
    b.box([0, .104, .074], [.031, .087, .03], black, [.47, 0, 0])
  } else if (id === 'mariner') {
    bore(0, -.021, .126, f - .034, .024, iron)
    panels.box([0, .026, -.098], [.147, .122, .252], ink ? wood : trim)
    for (const x of [-.075, .075]) b.gem([x, .018, -.098], [.009, .046, .092], leather)
    for (const z of [grip + .05, f - .145]) b.box([0, .022, -z], [.105, .15, .021], black)
    b.line([[0, -.064, -.106], [0, -.178, -.1], [0, -.261, .075],
      [0, -.216, .145], [0, -.065, .067]], .013, gold, 10)
  } else {
    // External striker, flint, latch and ramrod on the powder weapons.
    const x = -width * .57
    b.tube([x, .033, -.057], [x - .021, .121, .016], .017, iron, 7)
    b.box([x - .021, .126, .001], [.043, .036, .063], trim, [.17, 0, 0])
    b.gem([x - .021, .133, -.036], [.029, .021, .033], edge)
    b.tube([x, .039, -.1], [x - .011, .116, -.119], .013, iron)
    b.box([x - .011, .113, -.112], [.054, .033, .015], trim, [.24, 0, 0])
    bore(0, -.032, .15, f - .063, .014, gold)
    for (const z of [.16, end - .023]) b.box([0, -.003, -z], [width + .017, .116, .025], gold)
  }
  if (id === 'wisp') {
    jacket(0, .054, .383, f, .058, black)
    for (let j = 0; j < 4; j++) bore(0, .054, .4 + j * .064, .412 + j * .064, .06, j === 0 ? trim : iron)
    bore(0, .054, f, f + .004, .035, iron)
    bore(0, .054, f + .004, f + .006, .02, 0x071321)
    panels.box([0, -.094, -.341], [.091, .127, .072], wood, [-.26, 0, 0])
  } else if (id === 'gale') {
    bore(0, -.046, .155, f - .073, .043, black)
    bore(0, -.046, f - .126, f - .073, .046, trim)
    panels.box([0, -.012, -.435], [.16, .161, .26], wood)
    for (let j = 0; j < 6; j++) b.box([0, -.03, -.36 - j * .032], [.167, .14, .012], wrap)
    for (let j = 0; j < 4; j++) {
      const z = .021 - j * .057
      b.tube([-.087, -.039, z], [-.087, .079, z], .025, 0xbe3428, 8)
      b.tube([-.087, .066, z], [-.087, .09, z], .027, gold, 8)
    }
  } else if (id === 'trident') {
    b.line([[0, .09, .038], [0, .145, -.011], [0, .145, -.233], [0, .07, -.307]], .024, black, 8)
    for (let j = 0; j < 3; j++) b.box([0, .021, -.226 - .029 * j], [.142, .123, .013], trim, [-.33, 0, 0])
    jacket(0, .054, .498, .657, .049, wood)
  } else if (id === 'ada') {
    // A slab-sided shroud with two sighting marks that echo the HUD.
    panels.box([0, .052, -.424], [.151, .142, .364], wood)
    panels.box([0, .124, -.412], [.097, .019, .406], ink ? wood : black)
    for (let j = 0; j < 7; j++) b.box([0, .078, -.356 - j * .035], [.156, .034, .022], black)
    for (const z of [.263, .307]) b.box([0, .044, -z], [.162, .159, .018], trim, [-.22, 0, 0])
    jacket(0, .054, .731, f, .067, black)
    for (let j = 0; j < 3; j++) bore(0, .054, .743 + j * .049, .763 + j * .049, .069, edge)
    bore(0, .054, f, f + .003, .037, 0x060e18)
  } else if (id === 'bastion') {
    const axle = (from: number, to: number, radius: number, color: number) =>
      b.tube([from, -.154, -.251], [to, -.154, -.251], radius, color, 16)
    axle(-.114, .114, .134, black)
    for (const s of [-1, 1]) {
      axle(s * .114, s * .124, .123, trim)
      panels.tube([s * .124, -.154, -.251], [s * .129, -.154, -.251], .108, wood, 16)
      axle(s * .129, s * .134, .044, iron)
      b.tube([s * .048, .014, -.715], [s * .1, -.153, -.898], .013, black)
      b.box([s * .1, -.154, -.898], [.044, .027, .062], iron)
    }
    panels.box([0, .046, -.351], [.17, .154, .315], wood)
    for (let j = 0; j < 6; j++) bore(0, .054, .581 + j * .025, .596 + j * .025, .079, iron)
    for (let j = 0; j < 6; j++) {
      const x = -.085 - .017 * Math.sin(j * .65), y = .069 - j * .028
      bore(x, y, .19, .316, .013, gold)
    }
  }
  if (id === 'harrier' || id === 'ada') {
    // Compact 2× optic mounted to the receiver, with a recessed eyepiece.
    b.box([0, .116, -.106], [.081, .019, .265], black)
    if (id === 'ada') b.box([0, .139, -.106], [.095, .037, .207], iron)
    jacket(0, h, -.031, .248, .042, iron)
    for (const z of [.03, .194]) {
      b.box([0, .138, -z], [.075, .039, .033], black)
      bore(0, h, z - .015, z + .015, .049, black)
      b.tube([-.041, .132, -z], [.041, .132, -z], .009, trim, 8)
    }
    bore(0, h, -.048, -.006, .057, black, .052)
    bore(0, h, -.042, -.034, .058, trim)
    bore(0, h, -.049, -.048, .044, 0x103644)
    b.gem([-.013, h + .015, .05], [.019, .009, .002], 0x58c3c9)
    bore(0, h, .222, .283, .046, black, .058)
    bore(0, h, .263, .27, .057, trim)
    bore(0, h, .283, .284, .047, 0x103644)
    b.tube([0, h + .036, -.111], [0, h + .061, -.111], .022, black, 10)
    b.tube([0, h + .06, -.111], [0, h + .065, -.111], .023, gold, 10)
  } else if (id === 'kite') {
    for (const z of [.029, .262]) {
      b.box([0, .14, -z], [.062, .091, .032], black)
      bore(0, h, z - .021, z + .021, .057, trim)
    }
    bore(0, h, -.088, .388, .044, black)
    jacket(0, h, .294, .411, .046, wood, .071)
    bore(0, h, -.096, -.038, .057, iron)
    bore(0, h, -.099, -.088, .059, trim)
    bore(0, h, -.101, -.099, .046, 0x0b3043)
    b.gem([-.016, h + .011, .102], [.019, .008, .002], glow)
    b.tube([-.06, .067, .018], [-.143, .098, .068], .015, trim)
    panels.rock([-.143, .098, .068], [.037, .037, .037], wood)
  } else if (id === 'long') {
    for (const z of [-.08, -.33]) b.box([0, .132, z], [.065, .09, .042], black)
    jacket(0, h, -.09, .453, .054, black)
    for (const [u, v, size] of [[-.116, -.021, .072], [.396, .51, .085], [.061, .096, .065], [.312, .351, .065]]) {
      bore(0, h, u, v, size, trim)
      bore(0, h, u + .01, v - .012, size + .001, iron)
    }
    bore(0, h, -.119, -.116, .059, 0x0a2534)
    b.gem([-.018, h + .021, .119], [.026, .013, .003], 0x44b8c9)
    b.tube([0, h, -.17], [0, h + .088, -.17], .035, iron, 9)
    b.tube([0, h + .086, -.17], [0, h + .092, -.17], .037, gold, 9)
  } else {
    // Open rear notch and a bright front bead below the center aim point.
    if (ink) {
      // Small seat plates under the tall posts on these finishes. Keep
      // all decoration below the notch and the original aim markers.
      if (id === 'blunder' || id === 'bastion')
        b.box([0, h - .063, -.083], [.083, .046, .033], black)
      if (id === 'trident' || id === 'bastion')
        b.box([0, h - .075, -f + .052], [.02, .056, .023], black)
    }
    for (const d of [-1, 1]) {
      b.box([d * .031, h - .021, -.083], [.018, .042, .03], black)
      b.box([d * .031, h - .009, -.067], [.008, .008, .003], light)
    }
    b.box([0, h - .029, -f + .052], [.013, .045, .019], black)
    b.gem([0, h - .004, -f + .052], [.009, .009, .01], glow)
  }
}

// Hardware added over the base shapes. Everything stays below the sight line.
function hardware(b: Batch, id: GunId, trim: number) {
  const { front: f, radius: r, grip, sight: h } = patterns[id], long = !!grip
  const stocked = long && id !== 'wisp' && id !== 'kite'
  // Place a point in the tilted frame of a part, as Batch.box would.
  const tilt = (c: V, angle: number, x: number, y: number, z: number): V =>
    [c[0] + x, c[1] + y * Math.cos(angle) - z * Math.sin(angle), c[2] + y * Math.sin(angle) + z * Math.cos(angle)]
  const half = (id === 'twin' ? .154 : long ? .129 : .113) / 2, end = long ? grip + .105 : f - .094
  const screw = (x: number, y: number, z: number, size: number, turn: number) => {
    const s = Math.sign(x)
    b.tube([x - s * .002, y, z], [x + s * .004, y, z], size, edge, 14, size * .86)
    b.box([x + s * .0042, y, z], [.0022, size * 1.5, size * .28], 0x0b1119, [turn, 0, 0])
  }
  for (const s of [-1, 1]) {
    screw(s * (half + .003), -.03, .028, .0095, s * .6)
    screw(s * (half + .003), -.03, -.156, .0095, s * 1.2)
    for (const z of [-.25, -end + .07]) if (-z < end - .03 && z < -.2) screw(s * (half + .001), .001, z, .0075, z * 9)
    // Engraved scrollwork inlaid along the lock plate.
    const scroll: V[] = []
    for (let i = 0; i <= 22; i++) {
      const t = i / 22
      scroll.push([s * (half + .0118), .018 + Math.sin(t * Math.PI * 4) * .0165, .024 - t * .182])
    }
    b.line(scroll, .0014, light, 6)
    if (stocked) {
      // Stitching around the cheek leather and two screws in the butt plate.
      for (let i = 0; i < 10; i++) b.box(tilt([0, -.063, .177], -.31, s * .0645, .055, -.1 + i * .021), [.002, .0028, .012], 0xe8cda0, [-.31, 0, 0])
      screw(s * .0665, -.085, .25, .011, .4)
    }
    // Checkered grip panels.
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++)
      b.gem(tilt([0, -.111, .032], .385, s * .0475, .05 - i * .021, -.03 + j * .02), [.004, .0095, .0085], leather, [.385, 0, 0])
  }
  // A curved trigger, ribbed guard and bore.
  b.line([[0, -.052, -.078], [0, -.072, -.084], [0, -.09, -.08], [0, -.103, -.069]], .0065, edge, 8)
  const bores = id === 'twin' ? [-.036, .036] : [0]
  for (const x of bores) {
    b.hoop([x, .054, -f - .001], id === 'blunder' ? .12 : r * .92, .0045, trim)
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, k = id === 'blunder' ? .1 : r * .62
      b.box([x + Math.cos(a) * k, .054 + Math.sin(a) * k, -f - .0015], [.004, .004, .002], iron, [0, 0, a])
    }
    for (let i = 0; i < 3; i++) b.hoop([x, .054, -f + .075 + i * .011], r * 1.06, .0028, i === 1 ? light : trim)
  }
  if (long) {
    for (const z of stocked ? [.27, -grip - .02] : [-grip - .02]) {
      const y = z > 0 ? -.19 : -.069
      b.tube([0, y + .022, z], [0, y, z], .007, edge, 10)
      b.hoop([0, y - .014, z], .017, .0038, edge, [0, Math.PI / 2, 0])
    }
    for (let i = 0; i < 9; i++) b.box([0, -.0625, -.235 - i * .021], [half * 1.35, .006, .009], black)
    // Ejection port with a brass casing seated inside.
    if (WEAPONS[id].auto) {
      b.box([half + .005, .064, -.105], [.006, .034, .078], 0x0b1119)
      b.tube([half + .0055, .062, -.135], [half + .0055, .062, -.082], .0095, gold, 14)
      b.tube([half + .0055, .062, -.146], [half + .0055, .062, -.135], .0045, 0xb47734, 12, .0092)
    }
  }
  if (h > .17) for (let i = 0; i < 16; i++) {
    // Knurling on the elevation turret.
    const a = i * Math.PI / 8, top = id === 'long' ? h + .07 : id === 'kite' ? h : h + .048
    if (id !== 'kite' && (id === 'long' || id === 'harrier' || id === 'ada')) {
      const k = id === 'long' ? .0355 : .0225, z = id === 'long' ? -.17 : -.111
      b.box([Math.cos(a) * k, top, z + Math.sin(a) * k], [.0032, .018, .0032], edge, [0, -a, 0])
    }
  }
}

function equipment(b: Batch, panels: Batch, id: Item, skin?: Skin) {
  if (id === 'knife') {
    const ink = skin && palette(skin), trim = ink?.metal ?? gold
    b.tube([0, -.205, 0], [0, .056, 0], .039, ink?.accent ?? leather)
    for (let j = 0; j < 6; j++) b.tube([0, -.169 + j * .032, 0], [0, -.152 + j * .032, 0], .043, ink?.dark ?? wrap)
    b.tube([-.093, .052, 0], [.093, .052, 0], .019, trim)
    b.gem([0, -.222, 0], [.05, .058, .051], trim)
    if (ink) b.tube([0, .013, 0], [0, .032, 0], .049, trim)
    const tip: V = [.067, .491, -.058]
    for (const d of [-1, 1]) {
      const ridge: V = [0, .062, d * .026]
      if (ink) {
        // The cutting edge is bare steel on both sides of the blade.
        panels.tri(ridge, [-.045, .066, 0], tip, 0xd9e6ef)
        panels.tri(ridge, [.045, .064, d * .007], tip, 0xffffff)
        b.tri([.045, .064, d * .007], [.056, .064, 0], tip, ink.light)
        b.tri([-.045, .066, 0], [-.047, .066, 0], tip, trim)
        b.gem([.089 * d, .052, 0], [.022, .03, .022], ink.dark)
      } else {
        b.tri(ridge, [-.047, .066, 0], tip, edge)
        b.tri(ridge, [.056, .064, 0], tip, 0xe7f2f4)
      }
      b.gem([0, .104, d * .023], [.012, .04, .006], trim)
    }
  } else if (id === 'vest') {
    b.tube([0, -.23, 0], [0, .169, 0], .186, wool, 8, .233)
    for (let j = 0; j < 4; j++) b.box([0, -.167 + j * .085, .174], [.351 + j * .012, .076, .06], iron)
    for (const d of [-1, 1]) b.box([d * .134, .125, .067], [.069, .239, .27], leather, [0, 0, d * -.24])
    b.gem([0, .025, .208], [.057, .086, .016], gold)
  } else if (id === 'helmet') {
    b.rock([0, .031, 0], [.254, .206, .274], iron, [0, 0, 0], 1)
    b.tube([0, -.048, 0], [0, .016, 0], .274, gold, 12, .258)
    b.box([0, -.089, .244], [.034, .164, .033], gold)
    for (const d of [-1, 1]) b.box([d * .179, -.117, .066], [.055, .183, .195], black, [0, d * .28, 0])
  } else {
    const bomb = id === 'bomb'
    if (bomb) b.rock([0, .015, 0], [.123, .127, .123], iron, [0, .1, 0], 1)
    else b.tube([0, -.114, 0], [0, .146, 0], .085, 0x267f8a, 10)
    for (const y of [-.066, .067]) b.tube([0, y, 0], [0, y + .027, 0], bomb ? .116 : .091, gold, 10)
    b.tube([0, .116, 0], [0, .176, 0], .038, leather)
    b.hoop([.036, .186, 0], .037, .008, edge)
    b.gem([0, .019, bomb ? .121 : .083], [.028, .048, .014], bomb ? 0xff6c3c : glow)
  }
}

function finish(id: Item, skin?: string) {
  const selected = skinById(skin)
  return selected?.weapon === id ? selected : undefined
}
export function model(id: Item, skin?: string) {
  const selected = finish(id, skin)
  return cached('fps-' + (selected?.id ?? id), () => {
    const b = new Batch(), panels = selected ? new Batch() : b
    if (id !== 'vest' && id !== 'helmet' && isGun(id)) {
      firearm(b, panels, id, selected)
      if (physical) hardware(b, id, selected ? palette(selected).metal : patterns[id].trim)
    }
    else equipment(b, panels, id, selected)
    const piece = b.mesh(undefined, false)
    if (selected) piece.add(enamel(panels, selected, selected.weapon === 'knife' ? 0 : patterns[selected.weapon].front))
    return piece
  })
}

// Cached models share materials between clones. Give remote guns their own
// non-emissive artwork while retaining the preview's geometry and color texture.
export function remoteModel(id: WeaponId, skin?: string) {
  const selected = finish(id, skin)
  if (!selected) return model(id)
  return cached('fps-remote-' + selected.id, () => {
    const piece = model(id, selected.id)
    const panel = piece.getObjectByName('enamel') as T.Mesh<T.BufferGeometry, T.MeshPhysicalMaterial | T.MeshPhongMaterial>
    if (panel.material.emissiveMap) {
      panel.material = panel.material.clone()
      panel.material.emissiveMap = null
      panel.material.emissive.set(0)
    }
    return piece
  })
}

function glove(group: T.Group, support: boolean, z: number) {
  const b = new Batch()
  const s = support ? -1 : 1
  const o: V = support ? [-.058, -.102, -z] : [.034, -.126, .047]
  const p = (x: number, y: number, z: number): V => [o[0] + s * x, o[1] + y, o[2] + z]
  b.tube(p(.091, -.079, .094), p(.061, -.047, .055), .098, leather, 9, .09)
  b.tube(p(.068, -.054, .06), p(.052, -.045, .045), .095, gold, 9, .091)
  b.rock(o, [.085, .085, .098], wrap, [.34, 0, 0], 1)
  if (support) {
    b.rock(p(.014, .041, .012), [.055, .072, .099], leather, [.19, .142, 0], 1)
    for (let j = 0; j < 4; j++) {
      b.box(p(-.039, .022, -.069 + j * .042), [.133, .041, .04], j % 2 ? leather : wrap, [0, 0, .25])
      b.box(p(-.107, .045, -.069 + j * .042), [.044, .07, .04], 0x93553a, [0, 0, -.25])
    }
    b.tube(p(.032, .068, .04), p(.038, .109, -.041), .025, 0xbc7550, 8)
  } else {
    for (let j = 0; j < 3; j++)
      b.box(p(-.058, .038 - j * .033, -.048), [.111, .031, .061], leather, [0, .22, .1])
    b.tube(p(-.007, .071, .013), p(-.066, .072, -.028), .028, 0xbd7553, 8)
    b.tube(p(.02, .043, -.042), p(-.012, .056, -.12), .023, 0xa86644, 8)
  }
  const hand = b.mesh(undefined, false)
  group.add(hand)
  // Keep the fingers fixed on the grip. Bend the tapered sleeve at the
  // wrist so the elbow stays below the camera as the weapon turns.
  const sleeve = cached('fps-sleeve', () => new Batch().tube([0, 0, 0], [0, 1, 0], .086, wool, 9, .125).mesh(undefined, false))
  const elbow = new T.Vector3(...p(support ? .46 : .163, support ? -.29 : -.228, support ? .399 : .31))
  const axis = new T.Vector3(0, 1, 0), toElbow = new T.Vector3()
  sleeve.position.set(...p(.063, -.057, .06))
  hand.add(sleeve)
  let resting = false
  return (lift: number) => {
    if (!lift && resting) return
    resting = !lift
    if (lift) {
      group.worldToLocal(toElbow.set(s * .35, -.48, -.14))
      toElbow.lerp(elbow, 1 - lift)
    } else toElbow.copy(elbow)
    toElbow.sub(sleeve.position)
    sleeve.scale.y = toElbow.length()
    sleeve.quaternion.setFromUnitVectors(axis, toElbow.normalize())
  }
}
export function firstPerson(id: WeaponId, skin?: string) {
  const root = new T.Group(), support = new T.Group()
  const pattern = isGun(id) ? patterns[id] : undefined
  const right = glove(root, false, 0)
  const left = pattern?.grip ? glove(support, true, pattern.grip) : undefined
  const piece = model(id, skin)
  const charge = new T.Uniform(0)
  const panel = piece.getObjectByName('enamel')
  if (panel instanceof T.Mesh && panel.material instanceof T.MeshPhysicalMaterial && panel.material.emissiveMap)
    panel.material = chargedLacquer(panel.material, charge)
  root.add(piece, support)
  const sleeves = (lift: number) => { right(lift); left?.(lift) }
  sleeves(0)
  return { root, support, sleeves, charge, front: pattern?.front ?? 0, contour: outline(piece, id === 'knife') }
}

export function lightArms(scene: T.Scene) {
  const light = new T.DirectionalLight(0xffefcb, 2.65)
  light.position.set(-1, 2, 1)
  const rim = new T.DirectionalLight(0xabf5ff, 1.45)
  rim.position.set(2, 1, -1)
  scene.add(light, rim, new T.HemisphereLight(0xfff8ea, 0xc6b1ae, physical ? .55 : 1.93))
}

// One reusable surface for the whole catalog. Rendering an image never
// resizes or clears the game canvas, even when an equipped finish changes.
function studio(r: T.WebGLRenderer) {
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, .4, -.4, .01, 8)
  lightArms(scene)
  if (physical) scene.environment = studioLight(r)
  const tile = document.createElement('canvas')
  const w = tile.width = 420, h = tile.height = 168
  const target = new T.WebGLRenderTarget(w, h, { samples: 4, colorSpace: T.SRGBColorSpace })
  const ctx = tile.getContext('2d')!, image = ctx.createImageData(w, h)
  return { scene, camera, target, ctx, image, pixels: new Uint8Array(w * h * 4) }
}
const studios = new WeakMap<T.WebGLRenderer, ReturnType<typeof studio>>()
const pictures = new Map<string, string>()
export function illustration(renderer: T.WebGLRenderer, id: Item, skin?: string) {
  const key = finish(id, skin)?.id ?? id
  return thumbnail(renderer, key, () => {
    const m = model(id, skin)
    if (id === 'vest' || id === 'helmet' || id === 'smoke' || id === 'bomb') m.rotation.y = -.54
    else if (id === 'knife') m.rotation.z = -1.21
    else m.rotation.set(.1, Math.PI / 2 + .13, .025)
    return m
  })
}
export function thumbnail(renderer: T.WebGLRenderer, key: string, create: () => T.Object3D) {
  const ready = pictures.get(key)
  if (ready) return ready
  // Render targets belong to a single GL context. Only the final PNG can
  // be shared safely between the locker preview and the game renderer.
  let set = studios.get(renderer)
  if (!set) studios.set(renderer, set = studio(renderer))
  const { scene, camera, target, ctx, image, pixels } = set
  const { width: w, height: h } = target
  const m = create()
  const bounds = new T.Box3().setFromObject(m), dims = bounds.getSize(new T.Vector3())
  m.position.sub(bounds.getCenter(new T.Vector3()))
  camera.position.set(0, .36, 3)
  camera.lookAt(0, 0, 0)
  camera.zoom = Math.min(1.88 / dims.x, .713 / (dims.y + dims.z * .12))
  camera.updateProjectionMatrix()
  scene.add(m)
  const old = renderer.getRenderTarget(), color = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha()
  try {
    renderer.setRenderTarget(target)
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels)
  } finally {
    renderer.setRenderTarget(old)
    renderer.setClearColor(color, alpha)
    scene.remove(m)
  }
  for (let y = 0; y < h; y++)
    image.data.set(pixels.subarray(y * w * 4, (y + 1) * w * 4), (h - y - 1) * w * 4)
  ctx.putImageData(image, 0, 0)
  const url = ctx.canvas.toDataURL()
  pictures.set(key, url)
  return url
}
export function illustrations(renderer: T.WebGLRenderer) {
  const urls = {} as Record<Item, string>
  for (const id of Object.keys(CATALOG) as Item[]) urls[id] = illustration(renderer, id)
  return urls
}
