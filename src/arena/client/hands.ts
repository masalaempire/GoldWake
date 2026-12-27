import * as T from 'three'
import { Batch, cached, type V } from './batch.ts'
import { CLOTH } from './surface.ts'

const seam = 0x342327, leather = 0x60382e, hide = 0x784431, pad = 0x452a25
const brass = 0xe4a044, wool = 0x135367
type Section = [x: number, y: number, z: number, width: number, thickness?: number]

// Sew an oval cross-section along each row of knuckles. Measurements are in
// millimetres. The whole glove is one mesh, including its curled fingertips.
function loft(b: Batch, across: V, sections: Section[], color = leather) {
  const rings: V[][] = []
  const along = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3()
  for (let i = 0; i < sections.length; i++) {
    const [x, y, z, w, h = w] = sections[i]
    const a = sections[Math.max(0, i - 1)], f = sections[Math.min(sections.length - 1, i + 1)]
    along.set(f[0] - a[0], f[1] - a[1], f[2] - a[2]).normalize()
    side.set(...across)
    up.crossVectors(along, side).normalize()
    side.crossVectors(up, along)
    const ring: V[] = []
    for (let j = 0; j < 8; j++) {
      const theta = (j + .5) * Math.PI / 4, r = Math.cos(theta) * w, s = Math.sin(theta) * h
      ring.push([(x + side.x * r + up.x * s) / 1000, (y + side.y * r + up.y * s) / 1000,
        (z + side.z * r + up.z * s) / 1000])
    }
    rings.push(ring)
  }
  const first = rings[0], last = rings.at(-1)!
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1], f = rings[i]
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length
      b.quad(a[j], a[k], f[k], f[j], color)
    }
  }
  for (let i = 2; i < first.length; i++) {
    b.tri(first[0], first[i], first[i - 1], color)
    b.tri(last[0], last[i - 1], last[i], color)
  }
}

const x: V = [1, 0, 0], y: V = [0, 1, 0], z: V = [0, 0, 1]

// The knife handle runs up the Y axis. Leave the guard and pommel exposed.
// The back of the hand faces -Z, with fingers curling around onto +Z.
function knifeGrip(b: Batch) {
  loft(b, y, [[95,-144,-39,40,35],[73,-128,-44,62,46],[38,-96,-64,84,43],
    [-12,-84,-69,91,37],[-46,-80,-53,75,28]], pad)
  for (let i = 0; i < 4; i++) {
    const v = -18 - 43 * i, w = [21,22,21,18][i], tip = [24,37,34,23][i]
    loft(b, y, [[-23,v,-66,w],[-46,v,-52,w+4],[-61,v,-26,w+2],[-63,v,5,w],[-52,v,36,w+1],
      [-35,v,53,w-1],[-6,v-2,62,w],[tip-10,v-5,59,w-2],[tip,v-9,53,w-4],[tip+4,v-10,49,w-9]], i === 0 ? hide : leather)
    b.rock([-.035,v/1000,-.073],[.026,.022,.019],pad,[0,0,0],1)
  }
  loft(b, y, [[80,-104,-43,39],[75,-79,-12,36],[77,-51,28,31],[61,-19,62,29],
    [30,-16,89,26],[0,-28,99,24],[-18,-43,101,21],[-26,-51,100,13]], 0x875038)
  b.box([.011,-.078,-.103],[.043,.098,.012],leather,[0,0,.12])
  for (const i of [-1,1]) b.gem([.011 - i*.004,-.078 + i*.032,-.109],[.005,.006,.004],brass)
}

// Independent guard hand. The wrist is the origin, the fingers point along
// -Z and curl down, leaving the thumb on the player's right of this hand.
function guard(b: Batch) {
  loft(b, x, [[0,0,21,44,34],[0,0,-20,67,43],[4,8,-76,84,44],[0,14,-126,85,36],[0,14,-146,67,24]], pad)
  for (let i = 0; i < 4; i++) {
    const u = 57 - i * 38, w = [19,20,19,17][i], len = [284,302,284,249][i]
    const spread = u * .45, drop = 30 + i * 9
    loft(b, x, [[u,12,-117,w],[u,18,-145,w+3],[u+spread*.35,18,-184,w],
      [u+spread*.64,11,-len*.76,w-1],[u+spread*.8,0,-len*.86,w],
      [u+spread*.92,-drop*.5,-len*.95,w-3],[u+spread,-drop,-len,w-4],
      [u+spread,-drop-7,-len-2,w-9]], i % 2 ? leather : hide)
    b.rock([u/1000,.035,-.14],[.018,.013,.024],pad,[0,0,0],1)
  }
  loft(b, z, [[36,-5,-48,41],[70,-18,-70,32],[98,-36,-85,26],[118,-48,-110,22],
    [126,-55,-143,19],[124,-59,-153,11]], hide)
  b.box([0,.045,-.078],[.101,.013,.069],leather,[.1,0,0])
  for (const d of [-1,1]) b.gem([d*.04,.054,-.082],[.005,.004,.007],brass)
}

function triggerGrip(b: Batch) {
  loft(b, y, [[101,-179,106,47,37],[73,-150,73,68,47],[74,-141,25,78,38],
    [68,-138,-14,70,27],[60,-142,-38,56,19]], pad)
  // Index inside the trigger guard, three fingers wrapped below it.
  loft(b, y, [[70,-94,15,22],[73,-81,-34,21],[56,-79,-79,19],[21,-85,-90,18],
    [-7,-90,-91,16],[-30,-90,-86,15],[-43,-91,-69,12]], hide)
  for (let i = 0; i < 3; i++) {
    const v = -119 - 34 * i, f = -38 + i * 13, w = 21 - i
    loft(b, y, [[65,v,f+60,w+2],[68,v,f+27,w+2],[52,v,f+5,w],[22,v,f-3,w],
      [-23,v-2,f,w],[-52,v-2,f+9,w],[-65,v-3,f+42,w],
      [-67,v-6,f+83,w-1],[-63,v-7,f+101,w-5],[-53,v-8,f+111,w-10]], i===1 ? leather : hide)
  }
  loft(b, y, [[67,-140,104,34],[32,-117,126,30],[-24,-106,111,25],[-64,-95,74,23],
    [-74,-85,31,20],[-71,-87,16,11]], leather)
}

// Both endpoints have matching topology. The GPU uncurls all four fingers
// in one draw call while the support arm reaches back to the fore-end.
function foreGrip(open: boolean) {
  const b = new Batch()
  b.chamfer = false
  loft(b, z, [[-127,-157,65,43,36],[-93,-122,31,64,45],[-47,-108,5,85,43],
    [-7,-98,0,84,36],[20,-92,0,66,28]], pad)
  for (let i = 0; i < 4; i++) {
    const v = -61 + i * 40, w = [20,21,20,18][i], tip = [154,161,153,133][i]
    const curve: Section[] = open ?
      [[78,-91,v*1.09,w],[tip-35,-84,v*1.2,w-1],[tip-10,-75,v*1.3,w-2],[tip,-72,v*1.32,w-7]] :
      [[70,-72,v,w],[85,-45,v,w-1],[87,-12,v,w-2],[84,-3,v,w-7]]
    loft(b,z,[[-19,-104,v,w+2],[13,-95,v,w+2],[43,-87,v,w],...curve],i%2 ? leather : hide)
  }
  loft(b,z,[[-81,-100,16,34],[-89,-62,0,30],open ? [-119,-57,-48,26] : [-89,-24,-24,26],
    open ? [-128,-43,-94,20] : [-87,12,-55,20],open ? [-126,-42,-108,12] : [-86,13,-67,12]], hide)
  return b.mesh(undefined, false)
}

type Grip = 'knife' | 'guard' | 'trigger' | 'support'
function hand(kind: Grip) {
  if (kind === 'support') {
    const mesh = foreGrip(false), open = foreGrip(true)
    const geometry = mesh.geometry
    geometry.morphAttributes.position = [open.geometry.getAttribute('position')]
    geometry.morphAttributes.normal = [open.geometry.getAttribute('normal')]
    geometry.computeBoundingSphere()
    mesh.updateMorphTargets()
    return mesh
  }
  const b = new Batch()
  b.chamfer = false
  if (kind === 'knife') knifeGrip(b)
  else if (kind === 'guard') guard(b)
  else triggerGrip(b)
  return b.mesh(undefined, false)
}

// Root and support move independently. Anchor each cuff at its wrist and
// aim the sleeve at a point below the camera, without inheriting grip roll.
const axis = new T.Vector3(0, 0, 1)
const wrist: Record<Grip, V> = {
  knife:[.034,-.122,-.036], guard:[0,0,0], trigger:[.097,-.178,.126], support:[-.121,-.159,.06],
}
export function glove(group: T.Group, kind: Grip, grip = 0) {
  const left = kind === 'guard' || kind === 'support'
  const handMesh = cached('fps-glove-' + kind, () => hand(kind)) as T.Mesh
  if (kind === 'support') handMesh.position.z = -grip
  const cuff = cached('fps-cuff', () => {
    const b = new Batch()
    b.tube([0,0,-.022],[0,0,.053],.067,leather,10,.079)
    b.tube([0,0,.002],[0,0,.045],.079,seam,10,.082)
    b.tube([0,0,.005],[0,0,.013],.081,brass,10,.082)
    b.tube([0,0,.041],[0,0,.052],.084,brass,10)
    return b.mesh(undefined, false)
  })
  const sleeve = cached('fps-anchored-sleeve', () =>
    new Batch().matter(CLOTH).tube([0,0,0],[0,0,1],.069,wool,10,.125).mesh(undefined,false))
  cuff.position.set(...wrist[kind])
  sleeve.position.z = .038
  cuff.add(sleeve)
  handMesh.add(cuff)
  group.add(handMesh)
  const target = new T.Vector3(), direction = new T.Vector3(), rotation = new T.Quaternion()
  const home = new T.Vector3(left ? -.518 : .197, left ? -.392 : -.354, left ? .399 : .357)
  let resting = false
  return (weight: number, release = 0) => {
    if (handMesh.morphTargetInfluences) handMesh.morphTargetInfluences[0] = release
    if (resting && !weight) return
    resting = !weight
    if (weight) {
      const side = left ? -1 : 1
      handMesh.worldToLocal(target.set(side * .34, -.48, -.14)).lerp(home, 1 - weight)
      // When the receiver rolls over, drop the elbow just far enough
      // to keep the sleeve below the butt plate in the weapon's frame.
      if (kind === 'trigger' && grip)
        target.y = Math.min(target.y, cuff.position.y - .64 * (target.z - cuff.position.z))
    } else target.copy(home)
    // Let the base of the fist roll into the cuff as the wrist turns.
    // Otherwise the forearm cuts through the glove on a backhand.
    if (kind === 'knife') {
      cuff.position.set(...wrist.knife)
      direction.subVectors(target, cuff.position).normalize()
      cuff.position.addScaledVector(direction, .067)
    }
    direction.subVectors(target, cuff.position)
    sleeve.scale.z = Math.max(.001, direction.length() - sleeve.position.z)
    direction.normalize()
    if (weight) {
      handMesh.getWorldQuaternion(rotation)
      cuff.quaternion.setFromUnitVectors(axis, direction.applyQuaternion(rotation)).premultiply(rotation.invert())
    } else cuff.quaternion.setFromUnitVectors(axis, direction)
  }
}
