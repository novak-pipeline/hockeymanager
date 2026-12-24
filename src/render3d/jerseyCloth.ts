/**
 * Loose jersey cloth (Max, 2026-12-23: on every skater). The hem, the lower back and the sleeve under the
 * forearm hang on extra bones, each on a spring: they trail when he moves off, swing on past him when he stops, jump
 * when he is hit and lift in the wind at speed. No fabric is simulated and no shader changes, so shadows and motion
 * blur follow by themselves; at rest every cloth bone sits still on its parent and the sweater is the model's own.
 * Owner skaters only (one sweater mesh, hem skinned to the hips).
 */
import { FollowSkeleton } from './follow'
import { Bone, BufferAttribute, type BufferGeometry, Matrix4, Quaternion, Skeleton, Uint16BufferAttribute, Vector3 } from 'three'
import { BONE_NAMES, type AthleteRig, type BoneName } from './athlete'

export const CLOTH = {
  /** Hem height range on the rest pose (ft): fast at the waist, all loose at the edge. */
  waistY: 4.25, hemY: 3.45,
  /** Swing of the cloth (per second) and how fast it dies out (0..1 of critical). */
  hz: 2.1, damp: 0.24,
  /** Ft the hem trails at 25 ft/s, and its flutter there. */
  windFt: 0.12, flutterFt: 0.03,
  /** Furthest off the body, into it, along it, up (ft). */
  outFt: 0.22, inFt: 0.005, alongFt: 0.035, upFt: 0.08,
  sleeveFt: 0.13, backK: 0.4,
}

type Dir = readonly [number, number, number]
interface ClothPiece { parent: BoneName; dir: Dir; at: Dir; k: number; sleeve?: boolean }
const hem = (dir: Dir, at: Dir): ClothPiece => ({ parent: 'hips', dir, at, k: 1 })
const PIECES: ClothPiece[] = [
  hem([0, 0, 1], [0, 3.45, 0.4]), hem([0, 0, -1], [0, 3.45, -0.5]), hem([1, 0, 0], [0.55, 3.45, -0.05]), hem([-1, 0, 0], [-0.55, 3.45, -0.05]),
  { parent: 'spine', dir: [0, 0, -1], at: [0, 4.2, -0.5], k: CLOTH.backK },
  { parent: 'forearm_L', dir: [0, -1, 0], at: [0.7, 3.9, 0], k: 1, sleeve: true },
  { parent: 'forearm_R', dir: [0, -1, 0], at: [-0.7, 3.9, 0], k: 1, sleeve: true },
]

const ramp = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** The sweater's vertices: the piece of the clothes that reaches the shoulders (trousers and socks are another). */
export function sweaterVerts(pos: BufferAttribute, start: number, count: number): Uint8Array {
  const id = new Map<string, number>(), at = new Int32Array(count), up: number[] = [], top: number[] = []
  const find = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x]!]!; x = up[x]! } return x }
  for (let i = 0; i < count; i++) {
    const v = start + i, key = `${pos.getX(v).toFixed(4)},${pos.getY(v).toFixed(4)},${pos.getZ(v).toFixed(4)}`
    let k = id.get(key)
    if (k === undefined) { k = up.length; id.set(key, k); up.push(k); top.push(pos.getY(v)) }
    at[i] = k
  }
  for (let i = 0; i + 2 < count; i += 3) { const a = find(at[i]!); up[find(at[i + 1]!)] = a; up[find(at[i + 2]!)] = a }
  const high = new Map<number, number>()
  top.forEach((y, k) => { const r = find(k); high.set(r, Math.max(high.get(r) ?? -Infinity, y)) })
  return Uint8Array.from(at, (k) => (high.get(find(k))! > 4.8 ? 1 : 0))
}

/** Where this sweater's hem ends (ft): a longer one (dressCloth.ts) loosens over its whole length, not in a stiff band. */
export function hemHeight(geo: BufferGeometry, start: number, sweater: Uint8Array): number {
  const P = geo.getAttribute('position'), I = geo.getAttribute('skinIndex'), W = geo.getAttribute('skinWeight'), hips = BONE_NAMES.indexOf('hips')
  let low = CLOTH.hemY
  for (let k = 0; k < sweater.length; k++) {
    if (!sweater[k] || P.getY(start + k) >= low) continue
    for (let c = 0; c < 4; c++) if (I.getComponent(start + k, c) === hips && W.getComponent(start + k, c) > 0.4) low = P.getY(start + k)
  }
  return low
}

/** Hand part of each sweater vertex's weight from its bone to the cloth bones on that bone. Sums stay 1. */
export function clothWeights(geo: BufferGeometry, first: number): { skinIndex: Uint16BufferAttribute; skinWeight: BufferAttribute; moved: number } {
  const P = geo.getAttribute('position') as BufferAttribute, N = geo.getAttribute('normal') as BufferAttribute
  const I = geo.getAttribute('skinIndex'), W = geo.getAttribute('skinWeight')
  const si = new Uint16Array(I.count * 4), sw = new Float32Array(I.count * 4)
  for (let i = 0; i < I.count; i++) for (let c = 0; c < 4; c++) { si[i * 4 + c] = I.getComponent(i, c); sw[i * 4 + c] = W.getComponent(i, c) }
  const clothes = geo.groups.find((g) => g.materialIndex === 0)
  let moved = 0
  if (clothes) {
    const sweater = sweaterVerts(P, clothes.start, clothes.count)
    const hemY = hemHeight(geo, clothes.start, sweater)
    for (let k = 0; k < clothes.count; k++) {
      if (!sweater[k]) continue
      const i = clothes.start + k
      const has = new Map<number, number>()
      for (let c = 0; c < 4; c++) if (sw[i * 4 + c]! > 0) has.set(si[i * 4 + c]!, (has.get(si[i * 4 + c]!) ?? 0) + sw[i * 4 + c]!)
      const y = P.getY(i), loose = ramp(CLOTH.waistY, hemY, y), flat = Math.hypot(P.getX(i) / 0.55, (P.getZ(i) + 0.06) / 0.46) || 1
      const ox = P.getX(i) / 0.55 / flat, oz = (P.getZ(i) + 0.06) / 0.46 / flat
      PIECES.forEach((p, b) => {
        const from = BONE_NAMES.indexOf(p.parent), w = has.get(from) ?? 0
        if (w <= 0) return
        let share = 0
        // (each side of the hem by where it hangs round the body; squares, so the four add up to one)
        if (p.parent === 'hips') { const d = p.dir[0] * ox + p.dir[2] * oz; share = d > 0 ? loose * d * d : 0 }
        else if (p.parent === 'spine') share = oz < 0 ? oz * oz * ramp(4.9, 4.2, y) : 0
        else share = Math.max(0, -N.getY(i))
        if (share > 0.02) has.set(first + b, w * share)
      })
      let taken = 0
      for (const [b, w] of has) if (b >= first) { const from = BONE_NAMES.indexOf(PIECES[b - first]!.parent); has.set(from, has.get(from)! - w); taken += w }
      if (!taken) continue
      moved++
      // Four bones a point is all there is. Too many: the smallest cloth share goes back to its own bone (or a neighbour
      // on it), never a body bone out, so the sweater at rest is exactly the model's own.
      for (;;) {
        for (const [b, w] of has) if (w <= 1e-4) has.delete(b)
        if (has.size <= 4) break
        const [b, w] = [...has].filter((x) => x[0] >= first).sort((a, c) => a[1] - c[1])[0]!
        const from = PIECES[b - first]!.parent, home = BONE_NAMES.indexOf(from)
        has.delete(b)
        const to = has.has(home) ? home : [...has.keys()].find((x) => x >= first && PIECES[x - first]!.parent === from) ?? home
        has.set(to, (has.get(to) ?? 0) + w)
      }
      const best = [...has].filter((x) => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4)
      const sum = best.reduce((s, x) => s + x[1], 0)
      for (let c = 0; c < 4; c++) { si[i * 4 + c] = best[c]?.[0] ?? 0; sw[i * 4 + c] = (best[c]?.[1] ?? 0) / sum }
    }
  }
  return { skinIndex: new Uint16BufferAttribute(si, 4), skinWeight: new BufferAttribute(sw, 4), moved }
}

const shared = new WeakMap<object, ReturnType<typeof clothWeights>>()
const _p = new Vector3(), _v = new Vector3(), _a = new Vector3(), _o = new Vector3(), _q = new Quaternion(), _m = new Matrix4()

interface Hang { piece: ClothPiece; bone: Bone; parent: Bone; rest: Vector3; was: Vector3; vel: Vector3; off: Vector3; rate: Vector3; fresh: number }

export class JerseyCloth {
  private readonly hangs: Hang[] = []
  private t = 0

  private constructor(readonly rig: AthleteRig) {}

  /** Hang loose cloth on this skater. Null when his body has no owner sweater. */
  static fit(rig: AthleteRig): JerseyCloth | null {
    const geo = rig.mesh.geometry
    if (rig.goalie || !geo.groups.length || rig.mesh.skeleton instanceof FollowSkeleton || rig.mesh.skeleton.bones.length !== BONE_NAMES.length) return null
    const key = geo.getAttribute('position') as object
    let w = shared.get(key)
    if (!w) shared.set(key, (w = clothWeights(geo, BONE_NAMES.length)))
    if (!w.moved) return null
    const c = new JerseyCloth(rig)
    const old = rig.mesh.skeleton
    const bones = [...old.bones], inverses = old.boneInverses.map((m) => m.clone())
    for (const piece of PIECES) {
      const parent = rig.bones[piece.parent]
      const bone = new Bone()
      bone.name = `cloth_${piece.parent}`
      const inv = old.boneInverses[BONE_NAMES.indexOf(piece.parent)]!
      const rest = new Vector3(...piece.at)
      if (piece.sleeve) rest.setFromMatrixPosition(_m.copy(inv).invert()).add(_v.set(0, -0.25, 0))
      rest.applyMatrix4(inv)
      bone.position.copy(rest)
      parent.add(bone)
      bones.push(bone)
      inverses.push(new Matrix4().makeTranslation(-rest.x, -rest.y, -rest.z).multiply(inv))
      c.hangs.push({ piece, bone, parent, rest, was: new Vector3(), vel: new Vector3(), off: new Vector3(), rate: new Vector3(), fresh: 2 })
    }
    geo.setAttribute('skinIndex', w.skinIndex)
    geo.setAttribute('skinWeight', w.skinWeight)
    old.dispose()
    rig.mesh.bind(new Skeleton(bones, inverses), rig.mesh.bindMatrix)
    return c
  }

  /** Hang still where the model has it. */
  still(): void { for (const h of this.hangs) { h.bone.position.copy(h.rest); h.fresh = 2 } }

  /** After the body's pose for this frame is final. `dt` 0 = the picture is held. */
  step(dt: number): void {
    if (!this.rig.visible) { for (const h of this.hangs) h.fresh = 2; return }
    if (dt <= 0) return
    this.rig.root.updateMatrixWorld(true)
    this.t += dt
    const w = CLOTH.hz * 2 * Math.PI
    for (const [n, h] of this.hangs.entries()) {
      _p.copy(h.rest).applyMatrix4(h.parent.matrixWorld)
      _v.copy(_p).sub(h.was).divideScalar(dt)
      h.was.copy(_p)
      // a cut, a jump in time or his first frames: hang still and start again
      if (h.fresh > 0 || _v.lengthSq() > 70 * 70) {
        h.fresh = _v.lengthSq() > 70 * 70 && h.fresh <= 0 ? 2 : h.fresh - 1
        h.vel.copy(_v).clampLength(0, 40); h.off.set(0, 0, 0); h.rate.set(0, 0, 0); h.bone.position.copy(h.rest)
        continue
      }
      _a.copy(_v).sub(h.vel).divideScalar(dt).clampLength(0, 140)
      h.vel.copy(_v)
      const sp = _v.length(), fast = sp / 25
      const steps = Math.max(1, Math.ceil(dt * 120)), s = dt / steps
      for (let k = 0; k < steps; k++) {
        // left behind by his own acceleration, blown back by the wind, pulled home by the cloth
        const cx = -w * w * h.off.x - 2 * CLOTH.damp * w * h.rate.x - _a.x - w * w * CLOTH.windFt * fast * (_v.x / 25)
        const cy = -w * w * h.off.y - 2 * CLOTH.damp * w * h.rate.y - _a.y
        const cz = -w * w * h.off.z - 2 * CLOTH.damp * w * h.rate.z - _a.z - w * w * CLOTH.windFt * fast * (_v.z / 25)
        h.rate.x += cx * s; h.rate.y += cy * s; h.rate.z += cz * s
        h.off.addScaledVector(h.rate, s)
      }
      h.off.clampLength(0, 0.6)
      // onto his body's own directions: free to swing off it, not into it
      h.parent.getWorldQuaternion(_q).invert()
      _o.copy(h.off).applyQuaternion(_q)
      const p = h.piece
      if (p.sleeve) { const L = _o.length(); if (L > 0) _o.multiplyScalar((CLOTH.sleeveFt * Math.tanh(L / CLOTH.sleeveFt)) / L) }
      else {
        const [dx, , dz] = p.dir
        const flap = CLOTH.flutterFt * Math.min(1.3, fast * fast) * (Math.sin(this.t * 34 + n * 1.9) + 0.6 * Math.sin(this.t * 53 + n * 4.1))
        const out = _o.x * dx + _o.z * dz + flap, along = _o.x * dz - _o.z * dx
        const o = (out > 0 ? CLOTH.outFt * Math.tanh(out / CLOTH.outFt) : CLOTH.inFt * Math.tanh(out / CLOTH.inFt)) * p.k
        const l = CLOTH.alongFt * Math.tanh(along / CLOTH.alongFt) * p.k
        // a hem that swings out swings up with it
        // (the quarters between two panels share both: a panel that slides also bows out, so the corner clears the pants)
        const bow = o + Math.abs(l) * 0.8
        _o.set(bow * dx + l * dz, CLOTH.upFt * Math.tanh((_o.y + Math.max(0, o) * 0.15) / CLOTH.upFt) * p.k, bow * dz - l * dx)
      }
      h.bone.position.copy(h.rest).add(_o)
    }
  }
}
