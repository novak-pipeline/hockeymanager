/**
 * From one look on the bench to the next (docs/handoff/arms.md): calm to a cheer, a cheer to calm, a glove out for the scorer. Each was
 * another pose in the next picture, for the whole bench at once. Here a man starts from however he was last drawn, a moment of his own
 * after it happens: body first, then his arms, up quick and down slow. Each glove's way is looked for once, as he starts: clear of the
 * boards, of the shelf behind them and of his chest, with no elbow folded shut.
 */
import * as THREE from 'three'
import { TRUNK, trunkDepth } from './armTruth'
import type { AthleteRig, BoneName } from './athlete'
import { reach } from './benchArms'
import { benchHash, type BenchMood } from './benchPeople'
import { limbQuats } from './fightPose'
import { setIn } from './pointCelly'
import { inRail, RAIL, TOP, type Rail } from './rail'

/** Seconds: his body's move, how long after it his arms start, and theirs. */
const PACE = { up: { body: 0.45, lag: 0.08, arms: 0.62 }, down: { body: 1.1, lag: 0.15, arms: 1.2 } } as const
/** The last man starts so long after the first (s): on his feet for a goal, and back down again. */
const LATE = { up: 0.45, down: 1.6 } as const
/** No glove comes nearer its shoulder than this on the way (ft): the elbow folds shut. */
const NEAR = 1.1
/** How far a glove goes on past the wrist (ft). */
const GLOVE = 0.45
/** How clear of his chest a forearm stays, and of the boards (ft). */
const CLEAR = 0.05, OVER = 0.08
const BODY: BoneName[] = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulder_L', 'shoulder_R', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R']
const HANDS = ['L', 'R'] as const
type Hand = (typeof HANDS)[number]
const V = (): THREE.Vector3 => new THREE.Vector3(), Q = (): THREE.Quaternion => new THREE.Quaternion(), HINT = { L: new THREE.Vector3(0.5, -0.5, -0.4), R: new THREE.Vector3(-0.5, -0.5, -0.4) }

/** One arm as it is drawn, in the rink's directions and from where he stands: shoulder, wrist, the way the elbow goes, and the hand on its forearm. */
interface Arm { S: THREE.Vector3; W: THREE.Vector3; pole: THREE.Vector3; hand: THREE.Quaternion; placed: number }
/** A stick as it is drawn, in the rink: its heel, which way it lies, and whose glove it is in, if it does not lie by itself. */
interface Stick { held: Hand | null; heel: THREE.Vector3; q: THREE.Quaternion; /** In his glove: how it lies in it, and where on it his palm is. */ inHand: THREE.Quaternion; palm: THREE.Vector3 }
interface Held { stick: Stick | null; strict: number; root: THREE.Vector3; /** Where his spine bends. */ back: THREE.Vector3; yaw: THREE.Quaternion; hips: THREE.Vector3; body: THREE.Quaternion[]; chest: THREE.Matrix4; arms: Record<Hand, Arm> }
export interface BenchMove { from: Held; t0: number; up: boolean; /** He has to be off to the boards: the short search first. */ off?: boolean; hard?: boolean; ways?: Way[]; /** The way he is looking for now. */ search?: Generator<void, Way, void>; /** All he needs to look for it: where he goes over to, and the boards. */ quest?: { rig: AthleteRig; to: Held; rail: Rail | null; head: THREE.Vector3 }; way?: Record<Hand, Way>; rise?: number; /** So much longer than usual: he has to come from his seat. */ slow?: number }
/** A glove's way: where it sets off toward and where it comes in from (from its old and its new place), and which side his elbow is on, moment by moment. */
interface Way { to: THREE.Vector3; c: THREE.Vector3; d: THREE.Vector3; side: THREE.Vector3[]; cost: number; /** The furthest his elbow or wrist goes in one of its steps (ft). */ quick: number }
/** ...and no faster than so far in a second. */
const QUICK = 17
/** No way clear costs over this; then he pushes himself up off the rail on the way (rad), as a man does to change arms. */
const HARD = 2.2, RISE = 0.4

/** The mood each man is in: they do not all see it at the same moment. `goals`: when, and whether it was theirs. */
export function manMood(goals: ReadonlyArray<{ t: number; ours: boolean }>, id: string, t: number): { mood: BenchMood; t: number } {
  let out: { mood: BenchMood; t: number } = { mood: 'calm', t: 0 }
  const h = benchHash(`${id}#late`)
  for (const g of goals) {
    const from = g.t + LATE.up * h, to = g.t + (g.ours ? 10.5 : 12) - LATE.down * (1 - h)
    if (t >= from && t <= to) out = { mood: g.ours ? 'celebrate' : 'slump', t: t - from }
  }
  return out
}

export interface Bump { hand: Hand; dx: number; until: number }
/** A glove held out to the line going past stays out a moment for the next man, follows him along, and changes hands only once he is well past. `dx`: the nearest of them along the boards, null = nobody near. */
export function stepBump(was: Bump | undefined, dx: number | null, t: number, dt: number): Bump | undefined {
  if (dx === null) return was && t <= was.until && t > was.until - 5 ? was : undefined
  const hand: Hand = was && dx * (was.hand === 'R' ? 1 : -1) > -0.6 ? was.hand : dx >= 0 ? 'R' : 'L', to = Math.max(-1.1, Math.min(1.1, dx))
  return { hand, dx: was && was.hand === hand ? was.dx + (to - was.dx) * (1 - Math.exp(-Math.max(0, dt) / 0.12)) : to, until: t + 0.5 }
}

const ease = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * x * (x * (6 * x - 15) + 10) }
/** How far on his body and his arms are, and whether he is there. */
export function moveAt(m: BenchMove, t: number): { body: number; arms: number; done: boolean } {
  const p = m.up ? PACE.up : PACE.down, s = (t - m.t0) / (m.slow ?? 1)
  return { body: ease(s / p.body), arms: ease((s - p.lag) / p.arms), done: s >= Math.max(p.body, p.lag + p.arms) }
}
/** 0 at either end of his arms' way, 1 between: how strictly the drawn man's elbow keeps to its way. Called off half way, he sets off as strictly as he was held. */
export function onTheWay(m: BenchMove, t: number): number { const { arms } = moveAt(m, t); return Math.min(1, Math.max(12 * arms, m.from.strict), 12 * (1 - arms)) }
/** Where his body is when his arms are so far on their way (0..1 of their time). */
const bodyThen = (up: boolean, k: number): number => { const p = up ? PACE.up : PACE.down; return ease((p.lag + k * p.arms) / p.body) }

const HEAD = { y: 0.45, r: 0.6 }, near = V(), along = V()
/** How deep a forearm is in his trunk or his helmet (ft), under 0 = that far clear. `inv` takes a point into his chest's frame, `head` is where his head bone is there. */
function bodyDepth(inv: THREE.Matrix4, head: THREE.Vector3, E: THREE.Vector3, W: THREE.Vector3): number {
  const e = near.copy(E).applyMatrix4(inv), w = along.copy(W).applyMatrix4(inv).sub(e), x = head.x - e.x, y = head.y + HEAD.y - e.y, z = head.z - e.z
  const k = Math.max(0, Math.min(1, (x * w.x + y * w.y + z * w.z) / (w.lengthSq() || 1)))
  return Math.max(trunkDepth(inv, E, W), HEAD.r - Math.hypot(x - k * w.x, y - k * w.y, z - k * w.z))
}

/** How far a stick turns in a glove round it (rad). */
const GIVES = 0.45
/** The palm of a glove (in the rink). */
const palmOf = (rig: AthleteRig, h: Hand): THREE.Vector3 => rig.bones[`hand_${h}`].localToWorld(rig.gripPalm[h].clone())
function stickNow(rig: AthleteRig): Stick | null {
  const b = rig.bones.stick
  if (b.scale.x < 0.5) return null
  const heel = b.getWorldPosition(V()), q = b.getWorldQuaternion(Q()), held = (b.userData['by'] as Hand | null | undefined) ?? null, h = held ?? 'R'
  return { held, heel, q, inHand: rig.bones[`hand_${h}`].getWorldQuaternion(Q()).invert().multiply(q), palm: palmOf(rig, h).sub(heel).applyQuaternion(q.clone().invert()) }
}
/**
 * His stick on the way, `k` of his arms' way: in his glove from first to last, or put down behind the boards as his hands set off, or
 * taken from there as they come up. It was up over his head in the next picture, with nobody's hand on it, and he reached for it.
 */
function carry(rig: AthleteRig, a: Stick | null, b: Stick | null, k: number): void {
  if (!b) return
  const s = rig.bones.stick, heel = V(), q = Q(), len = rig.dims.stickLen, up = V()
  if (b.held && (!a || a.held)) {
    const from = a ?? b
    q.copy(from.inHand).slerp(b.inHand, k).premultiply(rig.bones[`hand_${b.held}`].getWorldQuaternion(Q()))
    // (and as far as a grip gives, it goes from how it lay to how it will lie by the short way: led by the glove alone its ends swung through the men beside him)
    const short = from.q.clone().slerp(b.q, k), off = q.angleTo(short)
    if (off > 1e-4) q.slerp(short, Math.min(1, GIVES / off))
    heel.copy(palmOf(rig, b.held)).sub(up.copy(from.palm).lerp(b.palm, k).applyQuaternion(q))
  } else {
    const from = a ?? b, u = b.held ? THREE.MathUtils.smoothstep(k, 0.5, 1) : THREE.MathUtils.smoothstep(k, 0, 0.75), end = (x: Stick): THREE.Vector3 => V().set(0, len, 0).applyQuaternion(x.q).add(x.heel)
    q.copy(from.q).slerp(b.q, u)
    // (its knob stays on the floor)
    heel.copy(end(from).lerp(end(b), u)).addScaledVector(up.set(0, 1, 0).applyQuaternion(q), -len)
  }
  const inv = rig.root.matrixWorld.clone().invert()
  q.premultiply(rig.root.getWorldQuaternion(Q()).invert()); heel.applyMatrix4(inv)
  for (const o of [s, rig.bones.stick_blade]) { o.position.copy(heel); o.quaternion.copy(q); o.updateMatrixWorld(true) }
}

/** How he stands now. */
export function hold(rig: AthleteRig): Held {
  rig.root.updateMatrixWorld(true)
  const B = rig.bones, root = rig.root.position.clone(), inv = rig.root.matrixWorld.clone().invert(), rq = rig.root.getWorldQuaternion(Q()), qi = rq.clone().invert()
  const at = (n: BoneName): THREE.Vector3 => V().setFromMatrixPosition(B[n].matrixWorld)
  const stick = stickNow(rig)
  const arm = (h: Hand): Arm => {
    const S = at(`upperarm_${h}`), E = at(`forearm_${h}`), W = at(`hand_${h}`), qf = Q()
    const dir = W.clone().sub(S).normalize(), pole = E.clone().sub(S)
    pole.addScaledVector(dir, -pole.dot(dir))
    if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0)
    limbQuats(S.clone().applyMatrix4(inv), E.applyMatrix4(inv), W.clone().applyMatrix4(inv), HINT[h], 1, Q(), qf)
    return { S: S.sub(root), W: W.sub(root), pole: pole.normalize(), hand: qf.invert().multiply(B[`hand_${h}`].getWorldQuaternion(Q()).premultiply(qi)), placed: stick?.held === h ? 1 : rig.placedAt(h) }
  }
  return { stick, strict: rig.elbowHeld(), root, back: at('spine').sub(root), yaw: rig.root.quaternion.clone(), hips: B.hips.position.clone(), body: BODY.map((n) => B[n].quaternion.clone()), chest: B.chest.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(-root.x, -root.y, -root.z)), arms: { L: arm('L'), R: arm('R') } }
}

/** The curve from `a` to `b` that sets off toward `c` and comes in from `d`. */
const bend = (a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, b: THREE.Vector3, u: number, out = V()): THREE.Vector3 => out.copy(a).multiplyScalar((1 - u) ** 3).addScaledVector(c, 3 * u * (1 - u) ** 2).addScaledVector(d, 3 * u * u * (1 - u)).addScaledVector(b, u ** 3)
/** How a glove may set off or come in: out to his side, up, ahead (ft). */
const SETS: Array<[number, number, number]> = []
for (const o of [0, 0.9, 2]) for (const u of [0, 1, 2.1]) for (const f of [0, 0.9, 1.9, -0.9]) SETS.push([o, u, f])
/** The first few to try for a man who has to be off: up, out and back from the boards. */
const SHORT = SETS.filter(([o, , f]) => o < 1 && f <= 0)
/** A way is looked at in so many moments, an elbow in so many places round the line from shoulder to wrist, and so many of the ways a glove may take are tried with the whole arm. */
const STEPS = 24, ROUND = 24, TRY = 4
/** What a way costs (per ft): in the boards or his body, and an elbow going fast (per ft squared). */
const COST = { deep: 20, trunk: 14, go: 5 } as const

/** The best way over for a glove and its elbow. Points are from where he stands; the boards move with him. */
function* plan(rig: AthleteRig, head: THREE.Vector3, h: Hand, a: Held, b: Held, up: boolean, rail: Rail | null, rise: number, short: boolean): Generator<void, Way, void> {
  const s = h === 'L' ? 1 : -1, A = a.arms[h], B = b.arms[h], la = rig.dims.upperArm, lb = rig.dims.forearm, most = 0.97 * (la + lb)
  const side = new THREE.Vector3(s, 0, 0).applyQuaternion(b.yaw), front = new THREE.Vector3(0, 0, 1).applyQuaternion(b.yaw), low = new THREE.Vector3(0.7 * s, -0.75, -0.2).applyQuaternion(b.yaw)
  // his shoulder, his chest and the boards at every moment
  const chestA = [V(), Q(), V()] as const, chestB = [V(), Q(), V()] as const
  a.chest.decompose(...chestA); b.chest.decompose(...chestB)
  const across = new THREE.Vector3(1, 0, 0).applyQuaternion(b.yaw)
  const then = Array.from({ length: STEPS + 1 }, (_, i) => {
    const body = bodyThen(up, i / STEPS), r: Rail | null = rail && { at: rail.at.clone().sub(a.root.clone().lerp(b.root, body)), across: rail.across }
    // (pushed up off the rail: all of him over the small of his back)
    const S = A.S.clone().lerp(B.S, body), at = chestA[0].clone().lerp(chestB[0], body), lift = Q().setFromAxisAngle(across, -rise * Math.sin(Math.PI * ease(i / STEPS))), back = a.back.clone().lerp(b.back, body)
    for (const v of [S, at]) v.sub(back).applyQuaternion(lift).add(back)
    return { u: ease(i / STEPS), S, r, inv: new THREE.Matrix4().compose(at, chestA[1].clone().slerp(chestB[1], body).premultiply(lift), chestB[2]).invert() }
  })
  const P = V(), tip = V()
  // the wrist alone, for every way there is: over the boards and the shelf, out of his body, no elbow folded shut
  let cheap = Infinity
  const looks = then.flatMap((k, i) => (i % 2 || i === 0 || i === STEPS ? [] : [{ i, u: k.u, S: k.S, r: k.r, m: k.inv.elements, over: 0.3 * Math.sin((Math.PI * i) / STEPS), b: [(1 - k.u) ** 3, 3 * k.u * (1 - k.u) ** 2, 3 * k.u * k.u * (1 - k.u), k.u ** 3] as const }]))
  // (from the middle out: most ways that are no good end there)
  looks.sort((x, y) => Math.abs(x.i - STEPS / 2) - Math.abs(y.i - STEPS / 2))
  const alone = (c: THREE.Vector3, d: THREE.Vector3): number => {
    let sum = 0
    for (const k of looks) {
      if (sum > cheap + 2) return Infinity
      const [p, q, v, w] = k.b, x = p * A.W.x + q * c.x + v * d.x + w * B.W.x, y = p * A.W.y + q * c.y + v * d.y + w * B.W.y, z = p * A.W.z + q * c.z + v * d.z + w * B.W.z
      const away = Math.hypot(x - k.S.x, y - k.S.y, z - k.S.z)
      sum += 8 * Math.max(0, NEAR - away, away - most)
      if (k.r) {
        const ahead = (x - k.r.at.x) * k.r.across.x + (z - k.r.at.z) * k.r.across.z, h = y - k.r.at.y
        sum += 4 * Math.max(0, Math.min(RAIL + k.over - h, ahead + TOP.back + RAIL + k.over)) + 2 * Math.max(0, Math.min(-0.1 - h, ahead + TOP.shelf + 0.1))
      }
      const m = k.m, cx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, cy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, cz = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!
      sum += 3 * Math.max(0, 0.15 + HEAD.r - Math.hypot(cx - head.x, cy - head.y - HEAD.y, cz - head.z), cy < -1.1 || cy > 0.75 ? 0 : 0.15 + (1 - Math.hypot(cx / TRUNK.a, (cz - TRUNK.z) / TRUNK.b)) * TRUNK.b)
    }
    cheap = Math.min(cheap, sum)
    return sum + 0.12 * (c.distanceTo(A.W) + c.distanceTo(d) + d.distanceTo(B.W))
  }
  const sets = short ? SHORT : SETS, from = sets.map(([o, u, f]) => A.W.clone().addScaledVector(side, o).addScaledVector(front, f).setY(A.W.y + u)), into = sets.map(([o, u, f]) => B.W.clone().addScaledVector(side, o).addScaledVector(front, f).setY(B.W.y + u))
  const ways: Array<{ c: THREE.Vector3; d: THREE.Vector3; cost: number }> = []
  for (const [i, c] of from.entries()) {
    if (!short && i === from.length / 2) yield
    for (const d of into) { const cost = alone(c, d); if (cost < Infinity) ways.push({ c, d, cost }) }
  }
  yield
  ways.sort((x, y) => x.cost - y.cost)
  let best: Way | null = null, least = Infinity
  // (each of them another way: the first few in a row were all the same one)
  const tried: THREE.Vector3[] = []
  for (const w of ways) {
    if (tried.length >= (short ? TRY / 2 : TRY)) break
    const half = bend(A.W, w.c, w.d, B.W, 0.5)
    if (tried.some((t) => t.distanceToSquared(half) < 0.12)) continue
    tried.push(half)
    const e = elbows(w)
    if (e && e.cost < least) { least = e.cost; best = { to: B.W.clone(), c: w.c.clone().sub(A.W), d: w.d.clone().sub(B.W), side: e.side, cost: e.cost, quick: e.quick } }
    yield
  }
  return best!

  /** The way round for his elbow along a glove's way: of all there are, the one that is clear and goes no quicker than it must. */
  function elbows(w: { c: THREE.Vector3; d: THREE.Vector3; cost: number }): { cost: number; quick: number; side: THREE.Vector3[] } | null {
    const X = V(), Y = V(), D = V(), F = V(), turn = Q(), was = V(), dirs: THREE.Vector3[] = [], xs: THREE.Vector3[] = [], ys: THREE.Vector3[] = [], E: THREE.Vector3[][] = [], back: Int16Array[] = []
    let sums = new Float64Array(ROUND)
    for (let i = 0; i <= STEPS; i++) {
      const k = then[i]!
      bend(A.W, w.c, w.d, B.W, k.u, P)
      D.copy(P).sub(k.S)
      const d = Math.min(most, Math.max(0.3, D.length())), dir = D.normalize().clone()
      if (i === 0) X.copy(A.pole); else X.applyQuaternion(turn.setFromUnitVectors(was, dir))
      X.addScaledVector(dir, -X.dot(dir)).normalize(); Y.crossVectors(dir, X); was.copy(dir)
      dirs.push(dir); xs.push(X.clone()); ys.push(Y.clone())
      const cos = Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d))), out = la * Math.sqrt(1 - cos * cos), row: THREE.Vector3[] = [], next = new Float64Array(ROUND), from = new Int16Array(ROUND)
      const W = k.S.clone().addScaledVector(dir, d)
      for (let n = 0; n < ROUND; n++) {
        const g = (2 * Math.PI * n) / ROUND, e = k.S.clone().addScaledVector(dir, la * cos).addScaledVector(X, out * Math.cos(g)).addScaledVector(Y, out * Math.sin(g))
        row.push(e)
        let cost = 0
        if (i === 0) cost = n ? 1e6 : 0
        else if (i < STEPS) {
          // (an arm all over the boards, or all behind them, is out of them)
          const r = k.r, behind = r ? (p: THREE.Vector3): number => -(p.x - r.at.x) * r.across.x - (p.z - r.at.z) * r.across.z : null
          if (r && behind && Math.min(e.y, W.y) - r.at.y < 1 && Math.min(behind(W), behind(e)) < 1.4) {
            // (the glove goes on past the wrist, and the drawn man's sleeve is not quite where ours is)
            F.copy(W).sub(e).normalize(); tip.copy(W).addScaledVector(F, GLOVE)
            const ahead = (tip.x - r.at.x) * r.across.x + (tip.z - r.at.z) * r.across.z
            cost += COST.deep * (Math.max(0, inRail(r, k.S, e, W) + OVER * Math.sin((Math.PI * i) / STEPS)) + Math.max(0, Math.min(0.2 - (tip.y - r.at.y), ahead + TOP.back + 0.2, TOP.front + 0.2 - ahead)))
          }
          cost += COST.trunk * Math.max(0, bodyDepth(k.inv, head, e, W) + CLEAR) + 0.12 * (1 - F.copy(e).sub(k.S).normalize().dot(low))
        } else cost = -4 * F.copy(X).multiplyScalar(Math.cos(g)).addScaledVector(Y, Math.sin(g)).dot(B.pole)
        if (i === 0) { next[n] = cost; continue }
        let q = Infinity
        for (let m = -3; m <= 3; m++) {
          const o = (n + m + ROUND) % ROUND, t = sums[o]! + COST.go * E[i - 1]![o]!.distanceToSquared(e)
          if (t < q) { q = t; from[n] = o }
        }
        next[n] = q + cost
      }
      E.push(row); back.push(from); sums = next
      // (dearer already than one that is known, whatever is left of it)
      let floor = Infinity
      for (let n = 0; n < ROUND; n++) floor = Math.min(floor, next[n]!)
      if (floor + w.cost - 4 > least) return null
    }
    let n = 0
    for (let m = 1; m < ROUND; m++) if (sums[m]! < sums[n]!) n = m
    const cost = sums[n]! + w.cost, turns = new Float64Array(STEPS + 1)
    for (let i = STEPS; i >= 0; i--) { turns[i] = n; n = back[i]![n]! }
    // (one count without a seam, evened out: it came in steps of a 24th of a turn; at its ends it is where he was and will be)
    for (let i = 1; i <= STEPS; i++) turns[i] = turns[i]! - ROUND * Math.round((turns[i]! - turns[i - 1]!) / ROUND)
    const last = (Math.atan2(B.pole.dot(ys[STEPS]!), B.pole.dot(xs[STEPS]!)) / (2 * Math.PI)) * ROUND
    turns[STEPS] = last + ROUND * Math.round((turns[STEPS]! - last) / ROUND)
    for (let o = 0; o < 3; o++) { const t = turns.slice(); for (let i = 1; i < STEPS; i++) turns[i] = (t[i - 1]! + 2 * t[i]! + t[i + 1]!) / 4 }
    let quick = 0
    const e = V(), w0 = V()
    for (let i = 0; i <= STEPS; i++) {
      const g = turns[i]!, n = Math.floor(g), row = E[i]!, q = V().copy(row[((n % ROUND) + ROUND) % ROUND]!).lerp(row[(((n + 1) % ROUND) + ROUND) % ROUND]!, g - n)
      bend(A.W, w.c, w.d, B.W, then[i]!.u, P)
      if (i) quick = Math.max(quick, q.distanceTo(e), P.distanceTo(w0))
      e.copy(q); w0.copy(P)
    }
    return { cost, quick, side: dirs.map((_, i) => { const g = (2 * Math.PI * turns[i]!) / ROUND; return xs[i]!.clone().multiplyScalar(Math.cos(g)).addScaledVector(ys[i]!, Math.sin(g)) }) }
  }
}

/**
 * One more step of looking for his arms' ways: one arm at a time, and if they are hard, once more as he pushes himself up. All of an arm's at once took
 * 4 ms and more. Until they are found he waits as he was, and need not be posed for it (posed once, he has all it takes in `quest`).
 */
export function seek(m: BenchMove, t: number): void {
  const q = m.quest, ways = (m.ways ??= [])
  if (!q || m.way) return
  m.t0 = t
  const next = (m.search ??= plan(q.rig, q.head, ways.length % 2 ? 'R' : 'L', m.from, q.to, m.up, q.rail, ways.length < 2 ? 0 : RISE, m.off === true && !m.hard)).next()
  if (!next.done) return
  delete m.search
  // (none of the few is clear: all of them, then)
  if (m.off && !m.hard && next.value.cost > HARD) { m.hard = true; return }
  delete m.hard
  ways.push(next.value)
  const [L, R, L2, R2] = ways
  if (!R2 && !(R && !(q.rail && Math.max(L!.cost, R.cost) > HARD))) return
  const better = R2 !== undefined && L2!.cost + R2.cost < L!.cost + R!.cost - 0.5
  m.way = better ? { L: L2!, R: R2! } : { L: L!, R: R! }
  m.rise = better ? RISE : 0
  // (a long way round takes him longer)
  m.slow = Math.min(2, Math.max(m.slow ?? 1, (Math.max(m.way.L.quick, m.way.R.quick) * STEPS) / ((m.up ? PACE.up : PACE.down).arms * QUICK)))
}

/** He has just been posed as he will be: takes him back to where he is on his way there. `mayPlan`: whether there is time now for one more step of looking for his arms' ways. */
export function applyMove(rig: AthleteRig, m: BenchMove, t: number, rail: Rail | null, mayPlan: () => boolean = () => true): void {
  if (moveAt(m, t).done) return
  const a = m.from, b = hold(rig), B = rig.bones
  m.slow ??= Math.max(1, Math.min(2, a.root.distanceTo(b.root) / 1.5))
  m.quest ??= { rig, to: b, rail, head: V().setFromMatrixPosition(B.head.matrixWorld).applyMatrix4(B.chest.matrixWorld.clone().invert()) }
  while (!m.way && mayPlan()) seek(m, t)
  if (!m.way) m.t0 = t
  const { body, arms } = moveAt(m, t), p = m.up ? PACE.up : PACE.down, k = Math.max(0, Math.min(1, ((t - m.t0) / m.slow - p.lag) / p.arms)) * STEPS
  // (on his feet and walking he goes at his walk's pace: held back at first, he ran to catch up with it)
  rig.root.position.copy(a.root).sub(m.quest.to.root).multiplyScalar(1 - body).add(b.root)
  rig.root.quaternion.copy(a.yaw).slerp(b.yaw, body)
  B.hips.position.copy(a.hips).lerp(b.hips, body)
  BODY.forEach((n, i) => B[n].quaternion.copy(a.body[i]!).slerp(b.body[i]!, body))
  rig.root.updateMatrixWorld(true)
  if (m.rise) {
    const q = B.spine.getWorldQuaternion(Q()).premultiply(Q().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(b.yaw), -m.rise * Math.sin(Math.PI * arms)))
    B.spine.quaternion.copy(B.spine.parent!.getWorldQuaternion(Q()).invert().multiply(q))
    // (his eyes stay where they were)
    const look = B.head.getWorldQuaternion(Q())
    B.spine.updateMatrixWorld(true)
    B.head.quaternion.copy(B.head.parent!.getWorldQuaternion(Q()).invert().multiply(look))
  }
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert(), root = rig.root.position, la = rig.dims.upperArm, lb = rig.dims.forearm
  for (const h of HANDS) {
    const x = a.arms[h], y = b.arms[h], S = V().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).sub(root), way = m.way?.[h] ?? null, live = THREE.MathUtils.smoothstep(arms, 0.55, 1), W = !way ? x.W.clone() : bend(x.W, x.W.clone().add(way.c), way.to.clone().add(way.d), way.to, arms).addScaledVector(y.W.clone().sub(way.to), live), E = V(), at = V(), i = Math.min(STEPS - 1, Math.floor(k))
    // (what he goes over to is alive, a fist beating: he makes for where it was, and falls in with it at the end)
    const pole = !way ? x.pole.clone() : way.side[i]!.clone().lerp(way.side[i + 1]!, k - i).applyQuaternion(Q().slerp(Q().setFromUnitVectors(way.side[STEPS]!, y.pole), live))
    reach(S, W, pole, la, lb, E, at)
    const qu = Q(), qf = Q()
    for (const q of [S, E, at]) q.add(root).applyMatrix4(inv)
    limbQuats(S, E, at, HINT[h], 1, qu, qf)
    setIn(rig, B[`upperarm_${h}`], qu, 1); setIn(rig, B[`forearm_${h}`], qf, 1); setIn(rig, B[`hand_${h}`], qf.clone().multiply(x.hand.clone().slerp(y.hand, arms)), 1)
    rig.place(h, x.placed + (y.placed - x.placed) * arms)
  }
  rig.settleTwist()
  rig.root.updateMatrixWorld(true)
  carry(rig, a.stick, b.stick, arms)
}
