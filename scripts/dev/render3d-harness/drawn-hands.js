// The hands as they are DRAWN in the scenes after a game (run in the page: cup-hands.mjs, cup-close.mjs). His own bones, not ours: where
// the bare palm is, which way it looks, where the thumb is, and what the wrist does against the forearm that is in the picture.
window.__drawnHands = (R) => {
  const V = R.camera.position.constructor, M = R.camera.matrixWorld.constructor, out = []
  const deg = (r) => (r * 180) / Math.PI, m = new M()
  for (const p of [...R.homePoses, ...R.awayPoses]) {
    const sk = p.rig.mesh.skeleton, f = sk.follow
    if (!p.rig.visible || !p.playerId || !f) continue
    p.rig.root.updateMatrixWorld(true); sk.update()
    const first = sk.bones.length, at = (n) => f.names.indexOf(n), W = p.rig.mesh.matrixWorld
    for (const [side, h] of [['Left', 'L'], ['Right', 'R']]) {
      const J = (n) => new V(...f.joints[at(side + n)]), wrist = J('Hand'), down = J('MiddleProximal').sub(wrist).normalize(), thumb = J('IndexProximal').sub(J('LittleProximal'))
      thumb.addScaledVector(down, -thumb.dot(down)).normalize()
      // (fistsOn: a left hand has fingers -y, thumb +x, palm +z; the right one is its mirror)
      const palm = new V().crossVectors(down, thumb).multiplyScalar(h === 'L' ? 1 : -1)
      m.fromArray(sk.boneMatrices, (first + at(side + 'Hand')) * 16)
      // the middle of the palm's skin: fightGear.ts OUT 0.13, SIZE 1.12, on the shape at y -0.2, z +0.07
      const mid = wrist.clone().addScaledVector(down, 0.13 + 1.12 * 0.2).addScaledVector(palm, 1.12 * 0.07).applyMatrix4(m)
      const D = down.transformDirection(m), T = thumb.transformDirection(m), P = palm.transformDirection(m), b = sk.armBones(h, true), S = b.S.applyMatrix4(W), E = b.E.applyMatrix4(W), C = b.W.applyMatrix4(W)
      const fore = C.clone().sub(E).normalize(), crook = S.clone().sub(E); crook.addScaledVector(fore, -crook.dot(fore)); const bend = deg(Math.asin(Math.min(1, crook.length() / S.distanceTo(E)))); crook.normalize()
      // straight wrist: fingers on along the forearm. Neutral turn: the thumb on the side the elbow folds to. + = the palm turned up/back to him (supinated)
      const flex = deg(Math.asin(Math.max(-1, Math.min(1, D.dot(new V().crossVectors(T, fore).multiplyScalar(h === 'L' ? -1 : 1).normalize()))))), side_ = deg(Math.asin(Math.max(-1, Math.min(1, D.dot(T.clone().addScaledVector(fore, -T.dot(fore)).normalize())))))
      const o = sk.armBones(h, false), oE = o.E.applyMatrix4(W), oS = o.S.applyMatrix4(W), oW = o.W.applyMatrix4(W)
      const t = T.clone().addScaledVector(fore, -T.dot(fore)).normalize(), turn = deg(Math.atan2(new V().crossVectors(crook, t).dot(fore), crook.dot(t))) * (h === 'L' ? -1 : 1)
      const hold = p.rig.root.userData.holds?.[h]
      out.push({ id: p.playerId, h, mid, palm: P, thumb: T, down: D, S, E, W: C, turn, flex, side: side_, bend, gap: { S: S.distanceTo(oS), E: E.distanceTo(oE), W: C.distanceTo(oW), dE: E.clone().sub(oE).toArray(), our: [oS.distanceTo(oE), oE.distanceTo(oW)], his: [S.distanceTo(E), E.distanceTo(C)] }, hold: hold && { p: hold.p, off: mid.distanceTo(new V(...hold.p)), face: hold.palm ? deg(P.angleTo(new V(...hold.palm))) : 0, closed: !!hold.closed }, pose: p })
    }
  }
  return out
}
