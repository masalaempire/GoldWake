import * as T from 'three'
import { Batch, cached, shaded, type V } from '../../client/art/batch.ts'
import { CATALOG, WEAPONS, isGun, type GunId, type Item, type WeaponId } from '../catalog.ts'

const black = 0x162433, iron = 0x35475c, edge = 0x718692, gold = 0xe4a044, light = 0xffdc88
const leather = 0x592e25, wrap = 0x2e2222, wool = 0x135367, glow = 0x55fff2

// Each piece uses the trigger as its origin. These landmarks also drive
// barrel flashes, the player's support hand and sight alignment.
type Pattern = { front: number; grip: number; radius: number; wood: number; trim: number; sight: number }
const patterns: Record<GunId, Pattern> = {
  flint:   { front: .43,  grip: 0,    radius: .047, wood: 0x99502b, trim: gold, sight: .121 },
  fin:     { front: .31,  grip: 0,    radius: .038, wood: 0x0b697a, trim: edge, sight: .116 },
  twin:    { front: .365, grip: 0,    radius: .035, wood: 0x782e25, trim: gold, sight: .115 },
  blunder: { front: .71,  grip: .33,  radius: .061, wood: 0x974223, trim: gold, sight: .192 },
  riptide: { front: .59,  grip: .365, radius: .041, wood: 0x125365, trim: gold, sight: .133 },
  harrier: { front: .925, grip: .46,  radius: .039, wood: 0x804623, trim: edge, sight: .182 },
  corsair: { front: .815, grip: .438, radius: .043, wood: 0x964523, trim: gold, sight: .138 },
  long:    { front: 1.12, grip: .52,  radius: .046, wood: 0x643124, trim: gold, sight: .202 },
}
export const barrel = (gun: GunId): V => [0, .054, -patterns[gun].front]
export function sight(id: WeaponId) { return isGun(id) ? patterns[id].sight : .1 }

function firearm(b: Batch, id: GunId) {
  const { front: f, radius: r, wood, trim, sight: h, grip } = patterns[id]
  const long = !!grip, auto = WEAPONS[id].auto, twin = id === 'twin'
  const width = twin ? .154 : long ? .129 : .113
  const col = id === 'fin' || id === 'riptide' ? black : iron
  const bore = (x: number, y: number, from: number, to: number, size: number, c: number, end = size) =>
    b.tube([x, y, -from], [x, y, -to], size, c, 12, end)
  // Beveled wood or enamel fore-end with inset inlay and a cheek stock.
  const end = long ? grip + .105 : f - .094
  b.box([0, -.005, -end / 2 + .031], [width, .099, end + .097], wood)
  b.box([0, .023, -end / 2 + .034], [width + .004, .014, end + .094], trim)
  b.box([0, -.052, -end / 2 + .034], [width - .017, .019, end + .09], shaded(wood, .62))
  if (long) {
    b.box([0, -.063, .177], [.128, .143, .34], wood, [-.31, 0, 0])
    b.box([0, -.117, .323], [.145, .192, .033], black, [-.14, 0, 0])
    b.box([0, -.108, .292], [.15, .174, .018], trim, [-.14, 0, 0])
    b.box([0, .001, .185], [.111, .044, .191], leather, [-.24, 0, 0])
    for (let j = 0; j < 5; j++) b.box([0, -.062 + j * .006, .225 - j * .018], [.136, .11, .008], wrap, [-.31, 0, 0])
  }
  b.box([0, -.111, .032], [.094, .232, .113], long ? wrap : wood, [.385, 0, 0])
  for (let k = 0; k < 4; k++) b.box([0, -.085 - k * .03, .023 + k * .012], [.1, .013, .121], leather, [.385, 0, 0])
  b.box([0, -.212, .074], [.116, .027, .126], trim, [.385, 0, 0])
  b.hoop([0, -.075, -.093], .053, .009, trim, [0, Math.PI / 2, 0], 14)
  b.box([0, -.085, -.08], [.016, .052, .015], edge, [-.3, 0, 0])
  const barrels = twin ? [-.036, .036] : [0]
  for (const x of barrels) {
    bore(x, .054, -.061, f, r * 1.08, col, r * .84)
    bore(x, .054, -.068, .025, r * 1.16, black)
    bore(x, .054, -.072, -.064, r, trim)
    bore(x, .054, -.073, -.072, r * .72, iron)
    bore(x, .054, .024, .048, r * 1.14, trim)
    if (id === 'blunder') {
      bore(x, .054, .35, f, r, 0xbe7128, .128)
      bore(x, .054, f - .063, f, .125, gold, .136)
      b.hoop([0, .054, -f], .129, .012, light, [0, 0, 0], 16)
      bore(x, .054, f, f + .002, .111, 0x271c1c)
    } else {
      bore(x, .054, f - .066, f, r * 1.1, trim)
      bore(x, .054, f - .048, f - .023, r * 1.12, id === 'long' ? iron : black)
      bore(x, .054, f, f + .002, r * .73, 0x090c11)
    }
    if (long && id !== 'blunder') {
      bore(x, .054, grip, grip + .1, r * 1.22, trim)
      bore(x, .054, grip + .1, f - .115, r * .93, black)
      bore(x, .054, f - .146, f - .134, r * 1.07, trim)
    }
  }
  for (const side of [-1, 1]) {
    const u = side * (width / 2 + .003)
    b.box([u, .018, -.068], [.014, .077, .206], trim)
    b.box([u * 1.1, .018, -.068], [.012, .052, .174], black)
    b.gem([u * 1.21, .018, -.064], [.012, .029, .052], gold)
    b.gem([u * 1.32, .018, -.064], [.007, .014, .023], glow)
    for (const z of [.006, -.137]) b.tube([u, .018, z], [u * 1.23, .018, z], .01, light, 6)
    if (long) {
      for (let j = 0; j < 5; j++)
        b.box([u, -.005, -grip - j * .026 + .071], [.008, .076, .012], leather, [-.28, 0, 0])
    }
  }
  if (auto || id === 'harrier' || id === 'fin') {
    const height = id === 'fin' ? .073 : .091, length = id === 'fin' ? .269 : .328
    b.box([0, .058, .06 - length / 2], [width + .006, height, length], col)
    b.box([0, .058 + height / 2, .06 - length / 2], [width * .78, .014, length], black)
    for (let j = 0; j < 6; j++) b.box([0, .061, .041 - j * .019], [width + .013, height + .004, .009], edge)
    b.box([0, .066, .068], [width * .78, .046, .015], black)
    b.box([0, .066, .077], [.049, .009, .005], trim)
    if (long) {
      const len = id === 'harrier' ? .128 : id === 'corsair' ? .217 : .267
      b.box([0, -.053 - len / 2, -.206], [.092, len, .108], black, [-.171, 0, 0])
      b.box([0, -.042 - len, -.206 - len * .085], [.105, .03, .124], trim, [-.171, 0, 0])
      b.box([-.036, .034, -.213], [.112, .048, .083], iron)
      b.tube([-.083, .044, -.196], [-.132, .063, -.196], .014, edge)
      b.gem([-.132, .063, -.196], [.019, .022, .026], trim)
      for (let j = 0; j < 4; j++) bore(0, .054, f - .108 - j * .027, f - .124 - j * .027, r * 1.1, iron)
    }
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
  if (id === 'harrier') {
    // Compact 2× optic mounted to the receiver, with a recessed eyepiece.
    b.box([0, .116, -.106], [.081, .019, .265], black)
    bore(0, h, -.031, .248, .042, iron)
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
  } else if (id === 'long') {
    for (const z of [-.08, -.33]) b.box([0, .132, z], [.065, .09, .042], black)
    bore(0, h, -.09, .453, .054, black)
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
    for (const d of [-1, 1]) {
      b.box([d * .031, h - .021, -.083], [.018, .042, .03], black)
      b.box([d * .031, h - .009, -.067], [.008, .008, .003], light)
    }
    b.box([0, h - .029, -f + .052], [.013, .045, .019], black)
    b.gem([0, h - .004, -f + .052], [.009, .009, .01], glow)
  }
}

function equipment(b: Batch, id: Item) {
  if (id === 'knife') {
    b.tube([0, -.205, 0], [0, .056, 0], .039, leather)
    for (let j = 0; j < 6; j++) b.tube([0, -.169 + j * .032, 0], [0, -.152 + j * .032, 0], .043, wrap)
    b.tube([-.093, .052, 0], [.093, .052, 0], .019, gold)
    b.gem([0, -.222, 0], [.05, .058, .051], gold)
    const tip: V = [.067, .491, -.058]
    for (const d of [-1, 1]) {
      b.tri([0, .062, d * .026], [-.047, .066, 0], tip, edge)
      b.tri([0, .062, d * .026], [.056, .064, 0], tip, 0xe7f2f4)
      b.gem([0, .104, d * .023], [.012, .04, .006], gold)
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

export function model(id: Item) {
  return cached('fps-' + id, () => {
    const b = new Batch()
    if (id !== 'vest' && id !== 'helmet' && isGun(id)) firearm(b, id)
    else equipment(b, id)
    return b.mesh(undefined, false)
  })
}

function glove(b: Batch, support: boolean, z: number, color: number) {
  const s = support ? -1 : 1
  const o: V = support ? [-.058, -.102, -z] : [.034, -.126, .047]
  const p = (x: number, y: number, z: number): V => [o[0] + s * x, o[1] + y, o[2] + z]
  const elbow = p(support ? .46 : .163, support ? -.29 : -.228, support ? .399 : .31)
  b.tube(elbow, p(.063, -.057, .06), .125, color, 9, .086)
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
}
export function firstPerson(id: WeaponId) {
  const root = new T.Group(), support = new T.Group(), b = new Batch()
  glove(b, false, 0, wool)
  if (isGun(id) && patterns[id].grip) {
    const arm = new Batch()
    glove(arm, true, patterns[id].grip, wool)
    support.add(arm.mesh(undefined, false))
  }
  root.add(b.mesh(undefined, false), model(id), support)
  return { root, support }
}

export function lightArms(scene: T.Scene) {
  const light = new T.DirectionalLight(0xffefcb, 2.65)
  light.position.set(-1, 2, 1)
  const rim = new T.DirectionalLight(0xabf5ff, 1.45)
  rim.position.set(2, 1, -1)
  scene.add(light, rim, new T.HemisphereLight(0xfff8ea, 0xc6b1ae, 1.93))
}

// Draw the actual loadouts once into transparent shop thumbnails, then reuse
// the image URLs in the buy menu, belt and kill feed. No live shop renderer.
export function illustrations(renderer: T.WebGLRenderer) {
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, .4, -.4, .01, 8)
  lightArms(scene)
  const urls = {} as Record<Item, string>
  renderer.setPixelRatio(1)
  renderer.setSize(420, 168, false)
  renderer.setClearColor(0, 0)
  for (const id of Object.keys(CATALOG) as Item[]) {
    const m = model(id)
    if (id === 'vest' || id === 'helmet' || id === 'smoke' || id === 'bomb') m.rotation.y = -.54
    else if (id === 'knife') m.rotation.z = -1.21
    else m.rotation.set(.1, Math.PI / 2 + .13, .025)
    const bounds = new T.Box3().setFromObject(m), dims = bounds.getSize(new T.Vector3())
    m.position.sub(bounds.getCenter(new T.Vector3()))
    camera.position.set(0, .36, 3)
    camera.lookAt(0, 0, 0)
    camera.zoom = Math.min(1.88 / dims.x, .713 / (dims.y + dims.z * .12))
    camera.updateProjectionMatrix()
    scene.add(m)
    renderer.clear()
    renderer.render(scene, camera)
    urls[id] = renderer.domElement.toDataURL()
    scene.remove(m)
  }
  return urls
}
