/**
 * The arms of the people off the ice (docs/handoff/arms.md). Every look on the bench was the end of a man standing up WITH A STICK,
 * his upper arms turned on top of it: whatever he did, his wrists were still cocked round a shaft that was not there. Here an
 * arm is said outright: where the upper arm and the forearm point, or where the wrist rests and which way the elbow goes, and
 * how the palm is turned. The hand follows the forearm, as a hand does.
 *
 * (out, up, ahead): out to his own side, so left and right are written the same way. Feet off the floor he stands or sits on.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { trunkDepth } from './armTruth'
import { limbQuats } from './fightPose'
import { setIn } from './pointCelly'
import { inRail, RAIL, THICK, TOP, turnClear, type Rail } from './rail'

type V3 = readonly [number, number, number]
export interface BenchArm {
  /** Upper arm and forearm by the way they point... */
  u?: V3; f?: V3
  /** ...or the wrist's place and the side the elbow goes to. */
  at?: V3; pole?: V3
  /** The palm turned from facing in (deg, + = up or to the front), the wrist bent toward it. */
  turn?: number; bend?: number
  /** This hand holds his stick, so high up. */
  shaft?: number
  /** Resting on the boards in front of him, if he can reach them from how he stands; or a fist there straight ahead, so far out to its side, so high over them and so far to the ice (without boards the arm does what `u` and `f` say). */
  board?: true | { out: number; up: number; ahead: number }
}
export interface BenchArms { L: BenchArm; R: BenchArm; /** Which hand holds the stick up (it goes where that hand holds it). */ up?: 'L' | 'R'; /** Bare hands closed. */ fists?: true; /** On the way from this to that. */ to?: BenchArms; w?: number }

/** How far a wrist bends at most for the glove to lie flat (rad). */
const LAID = 0.4
/** Shoulder to wrist with the elbow bent about square (ft). */
const SQUARE = 1.3
/** How far a forearm on the boards stays off his trunk (ft): his sweater is loose. */
const CLEAR = 0.12
/** ...and on its way down from them (as far as one that hangs is, so nothing jumps where it gets there), and how far to his side it goes for that at most. */
const PASS = { clear: 0.22, most: 1.2 } as const
/** Turned this much from square to the boards (sine) his arms begin to go the way he is turned, and at that they do. */
const TURNED = [0.35, 0.9] as const
/** How far over the front of the boards a glove lies at most, from the middle of their top (ft). */
const OVER = 0.6
/** Turned from this much to that (sine), the arm further from the boards is spare: the nearer one carries him. */
const ASIDE = [0.12, 0.6] as const
/** The way the elbow of an arm that hangs goes: out, up, and back from the boards. */
const HANGS = [0.35, -0.5, 0.8] as const
/** An arm that hangs is at least so far behind the middle of the boards (ft): he leans over them, and straight down it would go through them and the shelf. */
const BEHIND = TOP.shelf + 0.2
/** How far a glove reaches past the wrist toward the boards when the arm comes down behind them (ft). */
const TIPS = 0.3
/** The share of its way down an arm spends on top of the boards. */
const ALONG = 0.6
/** From this bend of the elbow (rad) an arm on the boards starts to come down, and at that one it hangs. */
const FOLDED = [1.9, 2.35] as const
/** ...and from this share of a straight arm to that. */
const REACH = [0.86, 1.05] as const
const mixV = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const both = (a: BenchArm, b = a): BenchArms => ({ L: a, R: b })

/** His stick carried upright beside him, the forearm out level. */
export const CARRIED: BenchArm = { u: [0.34, -0.93, 0.02], f: [0.06, 0.12, 0.98], turn: 0 }
/** The same by a man who reaches over the boards with his other glove: the fist up by his shoulder, all of the stick on his side of them. */
export const KEPT: BenchArm = { u: [0.55, -0.8, -0.25], f: [0.1, 0.52, 0.85], turn: 28 }
/** A glove round the stick stood on the floor, on his feet. */
export const ON_STICK: BenchArm = { shaft: 3.65, pole: [1, -0.5, -0.4] }
/** An arm that hangs, an elbow in it; `swing` ahead (+) or behind as he walks. */
export const hang = (swing = 0): BenchArm => ({ u: [0.24, -0.96, 0.02 + 0.32 * swing], f: [0.1, -0.93, 0.32 + 0.4 * swing], turn: -12 })
/** The forearm up across his belly, the glove in a fist. */
const low: BenchArm = { u: [0.3, -0.92, -0.1], f: [-0.12, -0.05, 0.98], turn: 10, board: { out: 0.12, up: 0, ahead: 0 } }
/** Up in the air: `k` 0 = elbow bent, the fist by the helmet's height, 1 = all the way up, all but straight. */
export const raised = (k: number, wide = 0): BenchArm => ({ u: mixV([0.62 + wide, 0.42, 0.62], [0.36 + wide, 0.92, 0.12], k), f: mixV([-0.02, 0.98, 0.18], [0.14 + wide * 0.6, 0.97, 0.1], k), turn: 40 })
/** A fist driven up from the ribs to over his shoulder: the wrist stays straight behind it. */
export const pump = (k: number): BenchArm => ({ u: mixV([0.42, -0.86, 0.12], [0.44, 0.34, 0.82], k), f: mixV([-0.06, 0.66, 0.74], [0.02, 0.99, 0.08], k), turn: 45 })
/** Banging the top of the boards with a fist. */
const bang = (k: number): BenchArm => ({ u: mixV([0.4, -0.72, 0.5], [0.42, -0.42, 0.8], k), f: mixV([-0.14, -0.3, 0.92], [-0.1, 0.42, 0.9], k), turn: -55, board: { out: 0.1 + 0.15 * k, up: 0.75 * k, ahead: 0.35 * k } })
export const BENCH_ARMS = {
  hang: both(hang()),
  /** Sitting: gloves on his thighs. */
  thighs: both({ at: [0.56, 2.42, 0.86], pole: [1, 0.05, -0.5], turn: -58 }, { at: [0.5, 2.42, 0.98], pole: [1, 0.05, -0.5], turn: -52 }),
  /** Leaning on his knees, the gloves loose between them. */
  knees: both({ at: [0.2, 2.18, 1.52], pole: [1, -0.1, -0.3], turn: -30 }, { at: [0.16, 2.3, 1.44], pole: [1, -0.1, -0.3], turn: -36 }),
  /** The stick stood on its butt between his feet, one glove over the other. */
  stick: both({ shaft: 2.9, pole: [1, -0.5, -0.4] }, { shaft: 3.45, pole: [1, -0.5, -0.4] }),
  /** Forearms on the boards. */
  boards: both({ board: true, pole: [1, -0.2, -0.3], turn: -62 }, { board: true, pole: [1, -0.2, -0.3], turn: -70 }),
  /** Folded across his chest: one hand on the other forearm, the other tucked behind it. */
  folded: { L: { u: [0.3, -0.9, 0.4], f: [-0.9, 0.5, 0.02], turn: 20, bend: 14 }, R: { u: [0.24, -0.78, 0.58], f: [-0.9, 0.22, 0.24], turn: -10, bend: 14 } },
  /** Hands in the pockets of his trousers. */
  pockets: both({ u: [0.42, -0.86, -0.3], f: [-0.2, -0.92, 0.36], turn: 0 }),
  /** Hands on his hips. */
  hips: both({ u: [0.68, -0.68, -0.26], f: [-0.62, -0.5, 0.42], turn: -35, bend: -20 }),
  /** One arm across, the other hand at his chin. */
  chin: { L: { u: [0.3, -0.9, 0.3], f: [-0.9, 0.05, 0.44], turn: -30 }, R: { u: [0.2, -0.84, 0.5], f: [-0.2, 0.96, 0.14], turn: 25 } },
} as const satisfies Record<string, BenchArms>

/** Four ways to be on your feet for a goal. `a`, `b`: two beats of his own, -1..1. */
export const cheer = {
  armsUp: (a: number, b: number): BenchArms => ({ L: raised(0.72 + 0.28 * a, 0.04), R: raised(0.7 + 0.3 * b) }),
  stickUp: (a: number): BenchArms => ({ L: low, R: { u: mixV([0.42, 0.3, 0.86], [0.36, 0.62, 0.7], 0.5 + 0.5 * a), f: mixV([0.06, 0.84, 0.54], [0.06, 0.9, 0.44], 0.5 + 0.5 * a), turn: 42 }, up: 'R' }),
  fistPump: (a: number): BenchArms => ({ L: low, R: pump(0.5 + 0.5 * a), fists: true }),
  glass: (a: number): BenchArms => ({ L: bang(0.5 + 0.5 * a), R: bang(0.5 - 0.5 * a) }),
} as const
/** A coach's arm out at the play. */
export const POINTS: BenchArm = { u: [0.2, -0.1, 0.97], f: [0.02, 0.06, 1], turn: -35 }

/** What tells two poses of the arms apart (the bench is posed again only when something has changed). */
export const armsKey = (p: BenchArms): string => [p.L, p.R].map((a) => [...(a.u ?? a.at ?? []), ...(a.f ?? [])].map((x) => x.toFixed(2)).join()).join('/') + (p.up ?? '') + (p.to ? `>${(p.w ?? 0).toFixed(2)}` : '')
/** What a man's arms do when nothing says so. */
export function restArms(look: { clip: string; at: number; lean: number; standing: boolean; stick: string; hand?: 'L' | 'R' }): BenchArms | null {
  if (look.clip !== 'bench_standup') return null
  // (his gloves slide up the shaft as he gets up)
  const up = 0.8 * Math.min(1, look.at / 1.33), loose = look.standing ? BENCH_ARMS.hang : look.lean > 0.28 ? BENCH_ARMS.knees : BENCH_ARMS.thighs
  if (look.stick !== 'held') return loose
  // (in the left one alone: the other rests)
  if (look.hand === 'L') return { L: { ...BENCH_ARMS.stick.L, shaft: 2.95 + up }, R: loose.R }
  return up < 0.01 ? BENCH_ARMS.stick : { L: { ...BENCH_ARMS.stick.L, shaft: 2.9 + up }, R: { ...BENCH_ARMS.stick.R, shaft: 3.45 + up } }
}

const V = (): THREE.Vector3 => new THREE.Vector3(), Q = (): THREE.Quaternion => new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
/** The stick stood on the floor between his feet: its butt and which way it goes up, so that its blade is out beside his shoulder and not before his face (his right one; the other way for a man who has it in his left alone). */
const STOOD = { butt: [0.24, 0.04, 1.5] as V3, up: new THREE.Vector3(-0.22, 0.97, 0.08).normalize() }
/** The same in both gloves: further out, and back over his shoulder. */
const BOTH = new THREE.Vector3(-0.32, 0.94, -0.1).normalize()
/** As far ahead of his shoulders as leaves his elbows bent, however he sits or stands. */
const stood = (p: BenchArms, shoulders: number): { butt: THREE.Vector3; up: THREE.Vector3 } => {
  const both = p.L.shaft !== undefined && p.R.shaft !== undefined, s = p.L.shaft !== undefined && !both ? -1 : 1, m = new THREE.Vector3(s, 1, 1)
  // (in both gloves, straight up, it stood across his cheek; and any nearer his shoulder than this the upper glove does not get to it)
  return { butt: new THREE.Vector3(...STOOD.butt).multiply(m).setZ(Math.max(1, Math.min(both ? 2.6 : 2.25, shoulders + (both ? 1.3 : 1)))), up: (both ? BOTH : STOOD.up).clone().multiply(m) }
}

/** Puts both arms (and the stick, if he has it) where the look says. `boards`: the top of the boards in the root's frame: a point on it, and the way across it. */
export function poseBenchArms(rig: AthleteRig, p: BenchArms, boards: Rail | null): void {
  rig.lean(boards)
  one(rig, p, 1, boards)
  if (p.to && p.w) one(rig, p.to, p.w, boards)
  rig.settleTwist()
}
/** Elbow and wrist of an arm from `S` toward `at`, the elbow to the side of `pole`. */
export function reach(S: THREE.Vector3, at: THREE.Vector3, pole: THREE.Vector3, la: number, lb: number, E: THREE.Vector3, W: THREE.Vector3): void {
  const D = at.clone().sub(S), d = Math.min(D.length(), 0.985 * (la + lb)), dir = D.normalize()
  pole.addScaledVector(dir, -pole.dot(dir)).normalize()
  const c = Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d)))
  E.copy(S).addScaledVector(dir, la * c).addScaledVector(pole, la * Math.sqrt(1 - c * c)); W.copy(S).addScaledVector(dir, d)
}
/** The lower shoulder of a man at the boards stays at least so high over them (ft), and how much higher the drawn man's is for every tenth he is taller. */
const OVER_IT = 0.82, TALLER = 0.27
/** How far he leans over the boards, of `lean`: a short man, or one hanging his head, went down until his shoulders lay on them, and no arm had room. `turn` leans him by so much more. */
export function leanOver(rig: AthleteRig, lean: number, top: number, turn: (by: number) => void): void {
  const p = V(), high = (): number => { rig.root.updateMatrixWorld(true); return Math.min(...(['L', 'R'] as const).map((h) => p.setFromMatrixPosition(rig.bones[`upperarm_${h}`].matrixWorld).y)) - top + TALLER * 10 * (rig.build.tall - 1) }
  turn(lean)
  if (high() >= OVER_IT) return
  let on = lean, lo = 0, hi = lean
  for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; turn(m - on); on = m; if (high() < OVER_IT) hi = m; else lo = m }
}
/** A man at the boards turns to the play no faster than this (rad/s): calm, and when something has happened. The play has to be so far past him (rad) before he turns after it. */
const TURN = { calm: 0.5, stirred: 3.5, past: 0.22 } as const
export interface BenchTurn { at: number; v: number }
/** Where he is turned now, on his way to `want`: it was the other side in one picture, all of him and both arms, whenever the puck went by. `play` = where it is from him. */
export function turnAtBoards(was: BenchTurn | undefined, want: number, play: number, calm: boolean, dt: number): BenchTurn {
  if (!was || !(dt > 0) || dt > 0.5) return was && dt === 0 ? was : { at: want, v: 0 }
  const to = calm && was.at * want < 0 && Math.abs(play) < TURN.past ? -want : want, most = calm ? TURN.calm : TURN.stirred
  // (small steps: the same way at any length of a picture)
  const n = Math.ceil(dt / 0.008), h = dt / n
  let { at, v } = was
  for (let i = 0; i < n; i++) { v += (Math.max(-most, Math.min(most, (to - at) * 4)) - v) * (1 - Math.exp(-h * 10)); at += v * h }
  return { at, v }
}
/** Which way an elbow lies from the line between shoulder and wrist, in the root's frame. */
export function elbowSide(rig: AthleteRig, h: 'L' | 'R'): THREE.Vector3 {
  const inv = rig.root.matrixWorld.clone().invert(), at = (n: 'upperarm' | 'forearm' | 'hand'): THREE.Vector3 => V().setFromMatrixPosition(rig.bones[`${n}_${h}`].matrixWorld).applyMatrix4(inv), S = at('upperarm'), dir = at('hand').sub(S).normalize(), e = at('forearm').sub(S)
  return e.addScaledVector(dir, -e.dot(dir)).normalize()
}
/** `pole` turned up round the line from shoulder to wrist, no further than it takes to have the elbow out of the boards. */
function elbowUp(b: Rail, S: THREE.Vector3, at: THREE.Vector3, pole: THREE.Vector3, la: number, lb: number, s: number): THREE.Vector3 {
  const E = V(), W = V(), dir = at.clone().sub(S).normalize(), q = Q()
  const turned = (k: number): THREE.Vector3 => pole.clone().applyQuaternion(q.setFromAxisAngle(dir, k))
  return turned(turnClear((k) => { reach(S, at, turned(k), la, lb, E, W); return inRail(b, S, E, W) }, s > 0 ? 1 : -1))
}
function one(rig: AthleteRig, p: BenchArms, w: number, boards: Rail | null): void {
  const B = rig.bones
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert(), stands = stood(p, (['L', 'R'] as const).reduce((z, h) => z + V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv).z / 2, 0))
  for (const h of ['L', 'R'] as const) {
    const s = h === 'L' ? 1 : -1, a = p[h], v = (x: V3): THREE.Vector3 => new THREE.Vector3(x[0] * s, x[1], x[2])
    const S = V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv), la = rig.dims.upperArm, lb = rig.dims.forearm
    const turn = Q().setFromAxisAngle(Y, ((a.turn ?? 0) * s * Math.PI) / 180).multiply(Q().setFromAxisAngle(Z, (-(a.bend ?? 0) * s * Math.PI) / 180))
    const qu = Q(), qf = Q(), hand = Q()
    let flat = 0, arm: BenchArm = a, at = a.at && !a.board ? v(a.at) : null
    // where a wrist on its way down from the boards, or that hangs, ends up: behind them and their shelf
    const behind = (x: THREE.Vector3): THREE.Vector3 => (boards ? x.addScaledVector(boards.across, -Math.max(0, BEHIND - boards.at.clone().sub(x).dot(boards.across))) : x)
    if (typeof a.board === 'object') {
      if (boards) {
        const along = V().crossVectors(Y, boards.across).normalize(), way = s * (along.x < 0 ? -1 : 1)
        at = S.clone().addScaledVector(boards.across, boards.at.clone().sub(S).dot(boards.across) + a.board.ahead).addScaledVector(along, way * a.board.out).setY(boards.at.y + RAIL + a.board.up)
        arm = { ...a, pole: elbowUp(boards, S, at, v([0.7, -0.6, -0.4]), la, lb, s).multiply(new THREE.Vector3(s, 1, 1)).toArray() as unknown as V3 }
        flat = 1 - THREE.MathUtils.smoothstep(a.board.up, 0, 0.3)
        rig.place(h, w)
      }
    } else if (a.board) {
      at = null; arm = hang()
      if (boards) {
        // The glove lies on top of the boards ahead of him, as far along as leaves his elbow about square: square to them in across him
        // (-s), turned the way he is turned, and between the two little by little. `gap` is how far his shoulder is behind them,
        // `drop` how far above.
        const along = V().crossVectors(Y, boards.across).normalize(), gap = Math.max(0, boards.at.clone().sub(S).dot(boards.across)), drop = S.y - boards.at.y - RAIL
        const far = Math.max(0.3, Math.sqrt(Math.max(0, SQUARE * SQUARE - gap * gap - drop * drop)))
        const spot = (k: number): THREE.Vector3 => S.clone().addScaledVector(boards.across, gap + OVER * (1 - Math.min(1, Math.abs(k)))).setY(boards.at.y + RAIL).addScaledVector(along, far * k)
        const turned = THREE.MathUtils.smoothstep(Math.abs(along.z), TURNED[0], TURNED[1])
        // (close to them, or turned, an arm would go through his chest to get there: it goes as far that way as leaves it clear of him,
        // and the less that is, the further the glove lies out over the front of the boards)
        const toChest = B.chest.matrixWorld.clone().invert().multiply(rig.root.matrixWorld)
        const deep = (k: number): number => { const e = V(), w = V(); reach(S, spot(k), v(a.pole ?? [1, -0.4, -0.4]), la, lb, e, w); return trunkDepth(toChest, e, w) }
        let k = THREE.MathUtils.lerp(-s, Math.sign(along.z), turned), bad = k
        while (k * s < 0.5 && deep(k) > -CLEAR) { bad = k; k += 0.05 * s }
        if (bad !== k) for (let i = 0; i < 6; i++) { const m = (k + bad) / 2; if (deep(m) > -CLEAR) bad = m; else k = m }
        const on = spot(k), d = on.distanceTo(S)
        // (no room for it but folded up against him, or too far to reach: he leans on the other one and this one hangs behind the
        // boards. Little by little: he turns as he watches, and an arm that was either up or down flipped between them)
        const elbow = Math.PI - Math.acos(Math.max(-1, Math.min(1, (la * la + lb * lb - d * d) / (2 * la * lb))))
        // (the arm further from the boards)
        const spare = s * along.z > 0 ? THREE.MathUtils.smoothstep(Math.abs(along.z), ASIDE[0], ASIDE[1]) : 0
        const down = Math.max(THREE.MathUtils.smoothstep(elbow, FOLDED[0], FOLDED[1]), THREE.MathUtils.smoothstep(d / (la + lb), REACH[0], REACH[1]), spare)
        const rest = S.clone().addScaledVector(v(arm.u!).normalize(), la).addScaledVector(v(arm.f!).normalize(), lb)
        behind(rest)
        // (round his shoulder, not straight across: half way there straight, the glove was a hand's breadth from the shoulder and the elbow
        // stood out like a wing; and the elbow comes down with it)
        // Along the top of the boards first, round in front of his shoulder, then down behind them: `edge` is where it comes off them, an arm's bend away from him.
        const edge = S.clone().addScaledVector(boards.across, gap - TOP.back - THICK - TIPS).setY(boards.at.y + RAIL), off = edge.distanceTo(S)
        if (off < 1) edge.addScaledVector(along, (s * (along.x < 0 ? -1 : 1)) * Math.sqrt(1 - off * off))
        const arc = (a: THREE.Vector3, b: THREE.Vector3, k: number): THREE.Vector3 => {
          const from = a.clone().sub(S), to = b.clone().sub(S), len = THREE.MathUtils.lerp(from.length(), to.length(), k)
          return from.clone().normalize().applyQuaternion(Q().slerp(Q().setFromUnitVectors(from.normalize(), to.normalize()), k)).multiplyScalar(len).add(S)
        }
        const round = (a: THREE.Vector3, b: THREE.Vector3, k: number): THREE.Vector3 => {
          const from = a.clone().sub(S), to = b.clone().sub(S), fro = Math.atan2(from.dot(boards.across), from.dot(along)), off = Math.atan2(to.dot(boards.across), to.dot(along))
          // (by the front: from straight ahead, which is a quarter turn, neither end is half a turn away)
          const turn = (x: number): number => { const d = x - Math.PI / 2; return Math.atan2(Math.sin(d), Math.cos(d)) }
          const x = THREE.MathUtils.lerp(turn(fro), turn(off), k) + Math.PI / 2, r = THREE.MathUtils.lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), k)
          return S.clone().addScaledVector(along, r * Math.cos(x)).addScaledVector(boards.across, r * Math.sin(x)).setY(THREE.MathUtils.lerp(a.y, b.y, k))
        }
        const way = down <= 0 ? on.clone() : down < ALONG ? round(on, edge, down / ALONG) : arc(edge, rest, (down - ALONG) / (1 - ALONG))
        const side = new THREE.Vector3(s, 0, 0).transformDirection(toChest.clone().invert())
        const pole = v(a.pole ?? [1, -0.4, -0.4]).lerp(v([HANGS[0], HANGS[1], 0]).addScaledVector(boards.across, -HANGS[2]), down)
        turn.slerp(Q(), down)
        // (half way between the two is in his belly when he is turned: from there it goes out to its own side until it is clear)
        const inHim = (o: number): boolean => { const e = V(), w = V(); reach(S, way.clone().addScaledVector(side, o), pole.clone(), la, lb, e, w); return trunkDepth(toChest, e, w) > -PASS.clear }
        let o = 0, inside = 0
        while (o < PASS.most && inHim(o)) { inside = o; o += 0.06 }
        if (o > 0) for (let i = 0; i < 6; i++) { const m = (o + inside) / 2; if (inHim(m)) inside = m; else o = m }
        // (the drawn man's glove stays there too, and is not left at the end of his own arm, which is not ours: it hung a hand's height over the ledge)
        rig.place(h, (1 - THREE.MathUtils.smoothstep(down, ALONG, 1)) * w); flat = 1 - THREE.MathUtils.smoothstep(down, ALONG, 1)
        at = way.addScaledVector(side, o)
        const up = elbowUp(boards, S, at, pole, la, lb, s)
        arm = { ...a, pole: [up.x * s, up.y, up.z] }
      }
    }
    if (boards && !a.board && a.u && a.f && a.f[1] < -0.5) {
      // an arm that hangs by itself
      const own = S.clone().addScaledVector(v(a.u).normalize(), la).addScaledVector(v(a.f).normalize(), lb), to = behind(own.clone())
      if (to.distanceTo(own) > 1e-4) { at = to; arm = { ...a, pole: v([HANGS[0], HANGS[1], 0]).addScaledVector(boards.across, -HANGS[2]).multiply(new THREE.Vector3(s, 1, 1)).toArray() as unknown as V3 }; rig.place(h, w) }
    }
    const grip = a.shaft !== undefined ? stands.butt.clone().addScaledVector(stands.up, (a.shaft - stands.butt.y) / stands.up.y) : null
    if (grip) at = grip.clone()
    const E = V(), W = V()
    // (a hand on a shaft: the wrist is a palm's length short of it, whichever way the forearm comes)
    for (let i = 0; i < (grip ? 5 : 1); i++) {
      if (at) {
        reach(S, at, v(arm.pole ?? [1, -0.4, -0.4]), la, lb, E, W)
      } else {
        E.copy(S).addScaledVector(v(arm.u!).normalize(), la); W.copy(E).addScaledVector(v(arm.f!).normalize(), lb)
      }
      limbQuats(S, E, W, v([0.5, -0.5, -0.4]), 1, qu, qf)
      hand.copy(qf).multiply(arm === a || arm.board || arm.turn !== undefined && !a.board ? turn : Q())
      if (flat) {
        // (the glove lies flat on the boards, not on down the way the forearm slopes)
        const goes = new THREE.Vector3(0, -1, 0).applyQuaternion(hand), level = goes.clone().setY(0).normalize()
        hand.premultiply(Q().slerp(Q().setFromUnitVectors(goes, level), flat * Math.min(1, LAID / Math.max(1e-3, goes.angleTo(level)))))
      }
      if (grip && at) {
        const lies = rig.gripAxis[h]?.clone().applyQuaternion(hand)
        if (lies) hand.premultiply(Q().setFromUnitVectors(lies.normalize(), lies.dot(stands.up) < 0 ? stands.up.clone().negate() : stands.up))
        at.copy(grip).sub(rig.gripPalm[h].clone().applyQuaternion(hand))
      }
    }
    // (half way between two poses the wrist is half way between its two bends: turned by itself beside the forearm, the hand was bent 29 degrees aside there)
    const was = B[`hand_${h}`].quaternion.clone()
    setIn(rig, B[`upperarm_${h}`], qu, w); setIn(rig, B[`forearm_${h}`], qf, w)
    if (w < 1) { B[`hand_${h}`].quaternion.copy(was).slerp(qf.clone().invert().multiply(hand), w); B[`hand_${h}`].updateMatrixWorld(true) } else setIn(rig, B[`hand_${h}`], hand, w)
  }
  if (B.stick.scale.x < 0.5) return
  const L = rig.dims.stickLen
  if (p.up) {
    // held up near its butt end, as it lies in that fist, tipped toward upright as far as a wrist goes
    const h = p.up, m = B[`hand_${h}`], palm = m.localToWorld(rig.gripPalm[h].clone()).applyMatrix4(inv)
    const lies = (rig.gripAxis[h]?.clone() ?? new THREE.Vector3(0, 0, -1)).transformDirection(m.matrixWorld).transformDirection(inv)
    if (lies.y > 0) lies.negate()
    const tip = lies.angleTo(Y.clone().negate()), up = Q().slerp(Q().setFromUnitVectors(lies, Y.clone().negate()), Math.min(1, 0.4 / Math.max(tip, 1e-3)))
    lies.applyQuaternion(up)
    lay(rig, palm.addScaledVector(lies, -(L * 0.76)), lies)
  } else lay(rig, stands.butt.addScaledVector(stands.up, L), stands.up.clone().negate())
}
/** The stick of a man who leans on the boards: laid down along them, all of it below their top, behind the shelf (all in the rink). `way` +1 or -1: which way along them its blade is. */
export function layStick(rig: AthleteRig, x: number, floor: number, z: number, way: number): void {
  const L = rig.dims.stickLen, up = new THREE.Vector3(way, (2.5 - floor) / L, 0), inv = rig.root.matrixWorld.clone().invert()
  up.x = way * Math.sqrt(1 - up.y ** 2)
  lay(rig, new THREE.Vector3(x - (up.x * L) / 2, floor + 0.04, z).addScaledVector(up, L).applyMatrix4(inv), up.negate().transformDirection(inv))
}
/** The stick with its heel there and its knob that way from it. */
function lay(rig: AthleteRig, heel: THREE.Vector3, knob: THREE.Vector3): void {
  const B = rig.bones, q = rig.stickFrame({ x: knob.x, y: knob.y, z: knob.z }, { x: 0.3, y: 0, z: 0.95 })
  for (const b of [B.stick, B.stick_blade]) { b.quaternion.copy(q); b.position.copy(heel); b.updateMatrixWorld(true) }
}
