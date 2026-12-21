/** Final world pose in metres and degrees. Supply world velocity.
 * Push measures the trailing ankle from the hips relative to travel.
 * Read it at extension. A recovery or crossover is not a push.
 * The palm normal follows the same rest convention as fitHeldStick.
 */
export function strideSample(r, vx, vz, inspect = false) {
  const b = r.bones
  const v = (x = 0, y = 0, z = 0) => r.root.position.clone().set(x, y, z)
  const at = name => v().setFromMatrixPosition(b[name].matrixWorld)
  const top = r.topHand === b.hand_R ? 'R' : 'L'
  const low = top === 'R' ? 'L' : 'R'
  const palm = s => b['hand_' + s].localToWorld(r.gripPalm[s].clone())
  const elbow = s => {
    const e = at('forearm_' + s)
    return at('upperarm_' + s).sub(e).angleTo(at('hand_' + s).sub(e)) * 180 / Math.PI
  }
  const hip = at('hips'), torso = at('chest').sub(hip), hand = palm(top).sub(hip)
  const t = Math.min(1, Math.max(0, hand.dot(torso) / torso.lengthSq()))
  const f = v(vx, 0, vz).normalize(), cross = v(f.z, 0, -f.x)
  const l = at('foot_L').sub(hip), h = at('foot_R').sub(hip)
  const foot = l.dot(f) < h.dot(f) ? 'L' : 'R'
  const rear = foot === 'L' ? l : h
  const knee = s => {
    const joint = at('shin_' + s)
    return at('thigh_' + s).sub(joint).angleTo(at('foot_' + s).sub(joint)) * 180 / Math.PI
  }
  const up = v(0, 1, 0).transformDirection(b['foot_' + foot].matrixWorld)
  const normal = s => {
    const n = v(s === 'R' ? 1 : -1)
    const axis = r.gripAxis[s]
    if (axis) n.addScaledVector(axis, -axis.dot(n)).normalize()
    return n.transformDirection(b['hand_' + s].matrixWorld).y
  }
  const back = -rear.dot(f)
  const shoulders = at('upperarm_L').sub(at('upperarm_R'))
  const bottom = elbow(low)
  const out = {
    shoulderTurn: Math.atan2(shoulders.dot(f), shoulders.dot(cross)) * 180 / Math.PI,
    elbowOut: Math.abs(at('forearm_' + top).sub(hip).dot(cross)) * 0.3048,
    forward: palm(top).sub(hip).dot(f) * 0.3048,
    inRange: bottom >= 100 && bottom <= 140,
    knob: palm(top).distanceTo(b.stick.localToWorld(v(0, r.dims.stickLen))) * 0.3048,
    torso: hand.addScaledVector(torso, -t).length() * 0.3048,
    spacing: palm(top).distanceTo(palm(low)) * 0.3048,
    top: elbow(top), bottom, topPalmY: normal(top), bottomPalmY: normal(low),
    width: Math.abs(l.clone().sub(h).dot(cross)) * 0.3048,
    rearKnee: knee(foot), leadKnee: knee(foot === 'L' ? 'R' : 'L'),
    foot, back: back * 0.3048,
    push: back > 0 ? Math.atan2(Math.abs(rear.dot(cross)), back) * 180 / Math.PI : null,
    edge: Math.atan2(up.dot(cross)*(foot === 'L' ? -1 : 1), up.y) * 180 / Math.PI
  }
  // Scan only once per model. Measure the lower shell separately because
  // the raised tendon guard can project behind the heel.
  if (inspect) {
    // Estimate sole height at the first shell vertex at least 4 cm
    // off the blade centreline. The holder and runner are much narrower.
    let sole = Infinity
    let min = Infinity, max = -Infinity, floor = Infinity, heel = Infinity, toe = -Infinity
    r.root.traverse(m => {
      if (!m.isSkinnedMesh) return
      const id = m.skeleton.bones.indexOf(b.foot_L)
      if (id < 0) return
      const { skinIndex, skinWeight, position } = m.geometry.attributes
      const inv = b.foot_L.matrixWorld.clone().invert().multiply(m.matrixWorld)
      const p = v()
      for (let i = 0; i < position.count; i++) {
        if (skinIndex.getX(i) !== id || skinWeight.getX(i) < 0.9) continue
        m.getVertexPosition(i, p).applyMatrix4(inv)
        if (p.y < 0) {
          if (Math.abs(p.x) * 0.3048 >= 0.04) sole = Math.min(sole, p.y)
          heel = Math.min(heel, p.z)
          toe = Math.max(toe, p.z)
        }
        min = Math.min(min, p.z)
        max = Math.max(max, p.z)
        floor = Math.min(floor, p.y)
      }
    })
    out.boot = Number.isFinite(toe) ? (toe - heel) * 0.3048 : null
    out.withCuff = Number.isFinite(max) ? (max - min) * 0.3048 : null
    out.ankleHeight = Number.isFinite(floor) ? -floor * 0.3048 : null
    out.holderHeight = Number.isFinite(sole) ? (sole - floor) * 0.3048 : null
  }
  return out
}
