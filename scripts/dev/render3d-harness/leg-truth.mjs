// The legs' half of body-truth.mjs: hips, knees, ankles of the DRAWN man against what a skater's body does. Runs inside the page
// (body-truth.mjs hands it over as text), so it uses nothing from outside itself.

/** [comfortable, the end of it] degrees: a trained adult in a stiff boot, a bit wide on purpose. */
export const LEG_LIM = {
  kneeFold: [115, 135], kneeOver: [2, 6], kneeSide: [6, 12], kneeToe: [22, 38],
  hipBend: [105, 122], hipBack: [22, 32], hipOut: [42, 55], hipAcross: [22, 34], hipTurnIn: [32, 45], hipTurnOut: [45, 60],
  ankleUp: [18, 28], ankleDown: [22, 38], ankleSide: [12, 22], ankleTurn: [12, 22], trunkDown: [62, 78],
}
/** Degrees a second: ordinary play / nobody at all. */
export const LEG_FAST = { thigh: [500, 1000], shin: [650, 1200], foot: [350, 800], pelvis: [250, 500] }
export const LEG_TURN = { thigh_L: ['hips', 'thigh_L'], thigh_R: ['hips', 'thigh_R'], shin_L: ['thigh_L', 'shin_L'], shin_R: ['thigh_R', 'shin_R'], foot_L: ['shin_L', 'foot_L'], foot_R: ['shin_R', 'foot_R'], pelvis: ['root', 'hips'] }

/** Every leg angle of one rig, into `o` (degrees; a bone hangs down its own -Y and faces +Z). */
export function readLegs(rig, o, V, Q) {
  const DEG = 180 / Math.PI, B = rig.bones, c1 = (x) => Math.max(-1, Math.min(1, x))
  const at = (b) => new V().setFromMatrixPosition(b.matrixWorld), wq = (b) => b.getWorldQuaternion(new Q())
  const hipsInv = wq(B.hips).invert()
  o.trunkDown = Math.acos(c1(at(B.neck).sub(at(B.hips)).normalize().y)) * DEG
  for (const h of ['L', 'R']) {
    const s = h === 'L' ? 1 : -1, H = at(B[`thigh_${h}`]), K = at(B[`shin_${h}`]), A = at(B[`foot_${h}`]), a = {}
    const t = K.clone().sub(H).normalize(), n = A.clone().sub(K).normalize()
    // the thigh from the pelvis: forward, back, out, across
    const lt = t.clone().applyQuaternion(hipsInv), fwd = Math.atan2(lt.z, -lt.y) * DEG, side = Math.asin(c1(lt.x * s)) * DEG
    a.hipBend = Math.max(0, fwd); a.hipBack = Math.max(0, -fwd); a.hipOut = Math.max(0, side); a.hipAcross = Math.max(0, -side)
    // the thigh about its own line, the shortest swing taken out: + is out
    const swing = new Q().setFromUnitVectors(new V(0, -1, 0), lt), left = swing.invert().multiply(hipsInv.clone().multiply(wq(B[`thigh_${h}`])))
    let tw = 2 * Math.atan2(left.y, left.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI
    a.hipTurnOut = Math.max(0, tw * s * DEG); a.hipTurnIn = Math.max(0, -tw * s * DEG)
    // the knee is a hinge: the shin goes back from the thigh, never forward or to a side
    const ls = n.clone().applyQuaternion(wq(B[`thigh_${h}`]).invert()), fold = Math.acos(c1(-ls.y)) * DEG
    a.kneeFold = fold; a.kneeOver = ls.z > 0 ? Math.min(fold, Math.asin(c1(ls.z)) * DEG) : 0; a.kneeSide = Math.asin(c1(Math.abs(ls.x))) * DEG
    // where the knee points against where the skate points, seen from above (a leg nearly straight points nowhere)
    const line = A.clone().sub(H).normalize(), out = K.clone().sub(H); out.addScaledVector(line, -out.dot(line))
    const toe = new V(0, 0, 1).applyQuaternion(wq(B[`foot_${h}`])), kf = Math.hypot(out.x, out.z), tf = Math.hypot(toe.x, toe.z)
    a.kneeToe = fold > 25 && kf > 0.12 && tf > 0.4 ? Math.acos(c1((out.x * toe.x + out.z * toe.z) / (kf * tf))) * DEG : 0
    // the boot on the shin
    const q = wq(B[`shin_${h}`]).invert().multiply(wq(B[`foot_${h}`])), { x, y, z, w } = q
    const pitch = Math.asin(c1(2 * (w * x - y * z))) * DEG
    a.ankleUp = Math.max(0, -pitch); a.ankleDown = Math.max(0, pitch)
    a.ankleTurn = Math.abs(Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))) * DEG
    a.ankleSide = Math.abs(Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z))) * DEG
    for (const k in a) o[`${k}_${h}`] = a[k]
  }
  return o
}
