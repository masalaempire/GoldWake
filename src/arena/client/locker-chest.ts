import * as T from 'three'
import { Batch, cached, canvasTexture, compass, type V } from './batch.ts'
import { themes } from './crate-themes.ts'
import type { Collection } from '../skins.ts'

function stamp(collection: Collection) {
  const { path, accent } = themes[collection]
  const map = canvasTexture(192, 192, c => {
    c.scale(8, 8)
    c.lineCap = c.lineJoin = 'round'
    c.lineWidth = 2.1
    c.strokeStyle = accent
    c.stroke(new Path2D(path))
  })
  return new T.Mesh(new T.PlaneGeometry(.34, .34), new T.MeshBasicMaterial({ map, alphaTest: .4 }))
}

// The lid's local origin is the rear hinge. The clasp has its own pivot on
// the front of the lid, so the lock can release before the chest opens.
function build(collection: Collection) {
  const iron = 0x132634, { planks, trim, edge, enamel } = themes[collection]
  const seal = collection === 'breakwater' || collection === 'foundry' ? undefined : stamp(collection)
  const brass = (part: Batch, x: number, y: number, z: number) =>
    part.tube([x, y, z], [x, y, z + .017], .024, edge, 6)

  const chest = new T.Group(), base = new Batch(), top = new Batch(), lock = new Batch()
  base.box([0, -.53, 0], [2.12, .1, 1.12], iron)
  for (const d of [-1, 1]) {
    base.box([0, -.17, d * .493], [2, .72, .05], iron)
    base.box([d * .98, -.17, 0], [.05, .72, 1.06], iron)
    for (let i = 0; i < 3; i++) {
      const y = -.4 + .231 * i
      base.box([0, y, d * .529], [2.04, .222, .05], planks[i])
      base.box([d * 1.02, y, 0], [.056, .222, 1.05], planks[i])
    }
    base.box([0, .18, d * .52], [2.12, .05, .09], trim)
    base.box([d * 1.02, .18, 0], [.08, .05, 1.08], trim)
    base.box([d * 1.06, -.08, 0], [.03, .24, .44], iron)
    base.tube([d * 1.125, -.11, -.2], [d * 1.125, -.11, .2], .036, edge)
    for (const f of [-1, 1]) {
      base.box([d * 1.02, -.184, f * .514], [.12, .78, .14], trim)
      base.box([d * .73, -.18, f * .56], [.132, .765, .039], iron)
      base.box([d * .73, -.18, f * .575], [.085, .765, .023], trim)
      base.tube([d * 1.06, -.11, f * .2], [d * 1.138, -.11, f * .2], .052, trim)
      base.box([d * .893, -.505, f * .566], [.352, .114, .04], trim)
    }
    for (const x of [.73, 1.023]) for (const y of [.105, -.49]) brass(base, d * x, y, .587)
    if (collection === 'breakwater') {
      // A pair of crested waves follows the front slats.
      for (const y of [-.32, -.21]) {
        const points: V[] = [[.185, .0], [.248, .056], [.36, -.023], [.469, .057], [.57, -.007], [.64, .04]]
          .map(([x, h]) => [d * x, y + h, .563])
        base.line(points, .015, enamel)
      }
    } else if (collection === 'foundry') {
      for (let i = 0; i < 3; i++) base.box([d * (.245 + .133 * i), -.18, .562], [.066, .33, .02], enamel, [0, 0, -d * .45])
    } else {
      const x = d * .425
      base.tube([x, -.2, .55], [x, -.2, .57], .199, trim, 8)
      base.tube([x, -.2, .57], [x, -.2, .581], .176, iron, 8)
      base.box([x, .064, .559], [.411, .014, .012], edge)
      base.box([x, -.463, .559], [.411, .014, .012], edge)
      base.gem([d * .883, -.18, .557], [.053, .135, .023], edge)
    }
  }

  // A low, faceted arch made from five planks with matching straps.
  const profile = [[0, 0], [0, .156], [.19, .328], [.92, .328], [1.11, .156], [1.11, 0]]
  for (let i = 1; i < profile.length; i++) {
    const [z0, y0] = profile[i - 1], [z1, y1] = profile[i]
    const z = (z0 + z1) / 2, y = (y0 + y1) / 2, span = Math.hypot(y1 - y0, z1 - z0)
    const rotation: V = [-Math.atan2(y1 - y0, z1 - z0), 0, 0]
    top.box([0, y, z], [2.1, .053, span + .013], planks[i % 3], rotation)
    for (const d of [-1, 1]) {
      top.tri([d * 1.01, 0, .55], [d * 1.01, y0, z0], [d * 1.01, y1, z1], planks[0])
      for (const x of [.73, 1.02]) top.box([d * x, y, z], [.119, .108, span + .04], trim, rotation)
    }
  }
  top.box([0, .0, .555], [2.12, .04, 1.122], iron)
  // Inlaid rails and a second compass decorate the underside during the reveal.
  top.box([0, -.029, .555], [1.93, .021, .94], planks[0])
  top.hoop([0, -.061, .555], .268, .011, trim, [Math.PI / 2, 0, 0])
  for (const d of [-1, 1]) {
    top.box([0, -.044, .555 + d * .435], [1.877, .014, .019], trim)
    top.box([d * .925, -.044, .555], [.019, .014, .873], trim)
    top.box([d * .572, -.047, .555], [.447, .022, .019], trim)
    top.gem([d * .786, -.063, .555], [.053, .016, .053], edge)
  }
  top.box([0, .033, 1.113], [2.08, .044, .076], edge)
  top.hoop([0, .363, .555], .24, .014, trim, [Math.PI / 2, 0, 0])
  top.tube([-.142, .128, 1.162], [.142, .128, 1.162], .038, edge)
  lock.box([0, -.174, .0], [.244, .354, .058], trim)
  lock.tube([0, -.287, .0], [0, -.287, .082], .192, edge, 8)
  lock.tube([0, -.287, .082], [0, -.287, .09], .154, iron, 8)
  lock.gem([0, -.287, .091], [.069, .131, .031], edge)
  const lid = top.mesh(), clasp = lock.mesh()
  lid.position.set(0, .227, -.555)
  clasp.position.set(0, .128, 1.162)
  lid.add(clasp)
  const inlay = new Batch()
  if (!seal) compass(inlay, [0, 0, -.366], .287, enamel, edge)
  else {
    const coin = new Batch()
    coin.tube([0, .353, .555], [0, .367, .555], .225, iron, 16)
    seal.rotation.x = -Math.PI / 2
    seal.position.set(0, .369, .555)
    seal.scale.setScalar(1.2)
    lid.add(coin.mesh(), seal)
  }
  compass(inlay, [0, 0, .068], .32, enamel, edge)
  const roses = inlay.mesh()
  roses.rotation.x = Math.PI / 2
  roses.position.z = .555
  lid.add(roses)
  chest.add(base.mesh(), lid)
  if (seal) for (const d of [-1, 1]) {
    const emblem = seal.clone()
    emblem.rotation.x = 0
    emblem.scale.setScalar(1)
    emblem.position.set(d * .425, -.2, .583)
    chest.add(emblem)
  }
  return chest
}

export function chestModel(collection: Collection) {
  const chest = cached('locker-' + collection, () => build(collection))
  const lid = chest.children[1], clasp = lid.children[0]
  return { chest, lid, clasp }
}
