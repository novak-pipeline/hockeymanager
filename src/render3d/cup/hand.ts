/**
 * An arm of the scenes after a game, from the shoulder to the bare palm: the palm on a place, looking a way, its fingers a way, and an
 * elbow and a wrist that can really do it. The turn of a hand is the forearm's, the rest is the wrist's, and neither goes past what a man
 * has. What the hand cannot do from one elbow it may do from another, so the elbow swings (about shoulder and wrist) to where it is easy.
 *
 * "Straight" is a hand lying on along its forearm with the thumb on the side the elbow folds to: an arm that hangs has its palm to the
 * thigh, a forearm held out in front has its thumb up. All angles are from there.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { limbQuats } from '../fightPose'
import { solveTwoBone } from '../pose'

const V = THREE.Vector3, Q = THREE.Quaternion
/** What a wrist does (rad): turned either way, palm or back, to the thumb's or the little finger's side. It comes in softly from three quarters on. */
export const WRIST = { turn: 1.35, flex: 0.98, side: 0.4 } as const
const soft = (x: number, most: number): number => { const a = most * 0.75, m = Math.abs(x); return m <= a ? x : Math.sign(x) * (a + (most - a) * Math.tanh((m - a) / (most - a))) }

/** His hand in its bone's frame: the skin in the middle of the palm, the middle of a fist, and how the hand is turned there. */
export interface HandFrame { palm: THREE.Vector3; fist: THREE.Vector3; turn: THREE.Quaternion }
const frames = new WeakMap<object, Record<'L' | 'R', HandFrame>>()
const basis = (palm: THREE.Vector3, fingers: THREE.Vector3, h: 'L' | 'R'): THREE.Quaternion => {
  const x = palm.clone().multiplyScalar(h === 'L' ? -1 : 1), y = fingers.clone().negate()
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new V().crossVectors(x, y)))
}
/** The bought skater's bare hand hangs on his own bones (fightGear.ts fistsOn: OUT 0.13, SIZE 1.12), so the frame is read off those; any other man's off his glove. */
export function handFrame(rig: AthleteRig, h: 'L' | 'R'): HandFrame {
  const f = (rig.mesh.skeleton as { follow?: { names: string[]; joints: ReadonlyArray<readonly [number, number, number]>; fast: Record<string, [string, number[]]> } }).follow, key = f ?? rig
  let both = frames.get(key)
  if (!both) {
    const one = (k: 'L' | 'R'): HandFrame => {
      const palm = new V(k === 'L' ? -1 : 1, 0, 0), fingers = new V(0, -1, 0), side = k === 'L' ? 'Left' : 'Right', held = f?.fast[`${side}Hand`]
      if (!f || !held) return { palm: rig.gripPalm[k].clone(), fist: rig.gripPalm[k].clone(), turn: basis(palm, fingers, k) }
      const J = (n: string): THREE.Vector3 => new V(...f.joints[f.names.indexOf(side + n)]!), wrist = J('Hand'), M = new THREE.Matrix4(), r = held[1]
      M.set(r[0]!, r[1]!, r[2]!, r[3]!, r[4]!, r[5]!, r[6]!, r[7]!, r[8]!, r[9]!, r[10]!, r[11]!, 0, 0, 0, 1)
      fingers.copy(J('MiddleProximal')).sub(wrist).normalize()
      const thumb = J('IndexProximal').sub(J('LittleProximal'))
      thumb.addScaledVector(fingers, -thumb.dot(fingers)).normalize()
      palm.crossVectors(fingers, thumb).multiplyScalar(k === 'L' ? 1 : -1)
      const at = (down: number, out: number): THREE.Vector3 => wrist.clone().addScaledVector(fingers, 0.13 + 1.12 * down).addScaledVector(palm, 1.12 * out).applyMatrix4(M)
      const p = at(0.2, 0.07), q = at(0.3, 0.085)
      return { palm: p, fist: q, turn: basis(palm.transformDirection(M), fingers.transformDirection(M), k) }
    }
    frames.set(key, (both = { L: one('L'), R: one('R') }))
  }
  return both[h]
}

export interface ArmGoal {
  /** The place (his own frame, ft), and how much of the hold is a closed fist's (1) or the flat of the hand's (0). */
  at: THREE.Vector3
  closed: number
  /** The way the palm looks, and the fingers (by `fk`; 0 = on along the forearm as far as the palm allows). */
  palm: THREE.Vector3 | null
  fingers: THREE.Vector3 | null
  fk: number
  /** How slack the wrist is (0..1): a hand between two places lies on along its forearm. */
  slack?: number
  /** The way his elbow would go by itself. */
  out: THREE.Vector3
}
export interface ArmSolved { /** His elbow and wrist (his own frame, ft). */ elbow: THREE.Vector3; wrist: THREE.Vector3; upper: THREE.Quaternion; fore: THREE.Quaternion; hand: THREE.Quaternion; /** How far the hand ends from its place (ft), and past which of its limits it was asked to go (rad). */ miss: number; over: number }

/** Swings of the elbow to try (rad). */
const SWINGS = [-1.25, -0.85, -0.45, 0, 0.45, 0.85, 1.25] as const
const D = new V(), B0 = new V(), B1 = new V(), E = new V(), W = new V(), U = new V(), F = new V(), C = new V(), X = new V(), Yv = new V(), Zv = new V(), N = new V(), G = new V(), H = new V(), O = new V(), next = new V()
const qf = new Q(), qh = new Q(), qr = new Q(), qt = new Q(), M = new THREE.Matrix4()
let bent = 0, over = 0

/** One elbow: `theta` round from where it would go. Leaves E, W, qf and qh; `rounds` goes at the wrist (it moves as the hand turns). */
function once(S: THREE.Vector3, g: ArmGoal, a: number, b: number, reach: number, hold: THREE.Vector3, h: 'L' | 'R', theta: number, rounds: number): void {
  const far = (a + b) * reach
  W.copy(g.at).sub(S); W.setLength(Math.min(far, Math.max(0.55, W.length() - 0.33))).add(S)
  for (let it = 0; ; it++) {
    D.subVectors(W, S)
    const d = Math.min(far, Math.max(0.55, D.length()))
    D.normalize()
    B0.copy(g.out).addScaledVector(D, -g.out.dot(D))
    if (B0.lengthSq() < 1e-6) B0.set(0, 0, -1).addScaledVector(D, D.z)
    B0.normalize(); B1.crossVectors(D, B0)
    const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), sin = Math.sqrt(1 - cos * cos)
    E.copy(S).addScaledVector(D, a * cos).addScaledVector(B0, a * sin * Math.cos(theta)).addScaledVector(B1, a * sin * Math.sin(theta))
    W.copy(S).addScaledVector(D, d)
    F.subVectors(W, E).normalize()
    C.subVectors(S, E); C.addScaledVector(F, -C.dot(F)).normalize()
    // the forearm: y back up it, z to the side the elbow folds to
    Yv.copy(F).negate(); X.crossVectors(Yv, C)
    qf.setFromRotationMatrix(M.makeBasis(X, Yv, C))
    over = 0; bent = 0
    qh.copy(qf)
    if (g.palm) {
      N.copy(g.palm).normalize()
      G.copy(F)
      if (g.fingers && g.fk > 0) G.multiplyScalar(1 - g.fk).addScaledVector(H.copy(g.fingers).normalize(), g.fk)
      G.addScaledVector(N, -G.dot(N))
      if (G.lengthSq() < 0.04) G.addScaledVector(C, 0.25).addScaledVector(N, -G.dot(N))
      G.normalize()
      Yv.copy(G).negate(); X.copy(N).multiplyScalar(h === 'L' ? -1 : 1); Zv.crossVectors(X, Yv)
      qr.setFromRotationMatrix(M.makeBasis(X, Yv, Zv)).premultiply(qt.copy(qf).invert())
      // turn about the forearm, then the bend: x to the side, z palm or back
      if (qr.w < 0) qr.set(-qr.x, -qr.y, -qr.z, -qr.w)
      const turn = 2 * Math.atan2(qr.y, qr.w), t = Math.atan2(Math.sin(turn), Math.cos(turn))
      qt.setFromAxisAngle(O.set(0, 1, 0), -t).multiply(qr)
      if (qt.w < 0) qt.set(-qt.x, -qt.y, -qt.z, -qt.w)
      const n = Math.hypot(qt.x, qt.z), k = n > 1e-6 ? (2 * Math.atan2(n, qt.w)) / n : 0, sx = qt.x * k, fz = qt.z * k, held = 1 - (g.slack ?? 0), t1 = soft(t, WRIST.turn) * (0.4 + 0.6 * held), s1 = soft(sx, WRIST.side) * held, f1 = soft(fz, WRIST.flex) * held
      over = Math.max(0, Math.abs(t) - WRIST.turn) + Math.max(0, Math.abs(fz) - WRIST.flex) + Math.max(0, Math.abs(sx) - WRIST.side)
      bent = 0.5 * (t / WRIST.turn) ** 2 + 0.55 * (fz / WRIST.flex) ** 2 + 0.5 * (sx / WRIST.side) ** 2 + 2.5 * over
      const m = Math.hypot(s1, f1)
      qr.setFromAxisAngle(O.set(m > 1e-6 ? s1 / m : 1, 0, m > 1e-6 ? f1 / m : 0), m)
      qh.copy(qf).multiply(qt.setFromAxisAngle(O.set(0, 1, 0), t1)).multiply(qr)
    }
    if (it >= rounds) return
    next.copy(g.at).sub(O.copy(hold).applyQuaternion(qh))
    W.lerp(next, it < 2 ? 1 : 0.7)
  }
}

/** The arm for it. `S` his shoulder in his own frame, `a` and `b` the two bones, `reach` the share of their length it may open to, `wrist` where the arm ends in the hand's bone. */
export function solveArm(S: THREE.Vector3, g: ArmGoal, a: number, b: number, reach: number, frame: HandFrame, h: 'L' | 'R', wrist?: THREE.Vector3): ArmSolved {
  // (the hold in the hand's own straight frame)
  const hold = frame.palm.clone().lerp(frame.fist, g.closed).sub(wrist ?? O.set(0, 0, 0)).applyQuaternion(frame.turn.clone().invert()), side = h === 'L' ? 1 : -1
  let theta = 0
  if (g.palm) {
    const cost = SWINGS.map((t) => {
      once(S, g, a, b, reach, hold, h, t, 2)
      const miss = O.copy(hold).applyQuaternion(qh).add(W).distanceTo(g.at), high = Math.max(0, E.y - S.y - 0.15), across = Math.max(0, (S.x - E.x) * side - 0.05)
      return bent + 0.32 * t * t + 1.5 * high * high + 3 * across * across + 6 * miss * miss
    }), least = Math.min(...cost)
    let sum = 0, w = 0
    SWINGS.forEach((t, i) => { const k = Math.exp(-(cost[i]! - least) * 7); sum += t * k; w += k })
    theta = sum / w
  }
  once(S, g, a, b, reach, hold, h, theta, 7)
  const miss = O.copy(hold).applyQuaternion(qh).add(W).distanceTo(g.at)
  // the upper arm hinges where the forearm does
  U.subVectors(E, S).normalize()
  X.set(1, 0, 0).applyQuaternion(qf)
  Yv.copy(U).negate(); Zv.crossVectors(X, Yv).normalize(); X.crossVectors(Yv, Zv)
  return { elbow: E.clone(), wrist: W.clone(), upper: new Q().setFromRotationMatrix(M.makeBasis(X, Yv, Zv)), fore: qf.clone(), hand: qh.clone().multiply(qt.copy(frame.turn).invert()), miss, over }
}
/** Two bones from `S` to a wrist, the elbow out toward `out`. */
export function armTo(S: THREE.Vector3, wrist: THREE.Vector3, out: THREE.Vector3, a: number, b: number): { upper: THREE.Quaternion; fore: THREE.Quaternion } {
  const upper = new Q(), fore = new Q(), { elbow, hand } = solveTwoBone(S, wrist, a, b, out.clone().multiplyScalar(3).add(S))
  limbQuats(S, new V(elbow.x, elbow.y, elbow.z), new V(hand.x, hand.y, hand.z), out, 1, upper, fore)
  return { upper, fore }
}
