/**
 * The coaches with the new head (docs/SKATER-REWORK.md): TODAY's man in a suit without his own head and hands, the bought
 * skater's head and neck on him, and hair raised from that head's own scalp. His hands are the officials' bare ones
 * (officialHands.ts). Put together when the game loads: nothing of either model is written anywhere.
 */
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { hairGeometry, type HairSkin } from './manHair'
import { ease, join, pick } from './wholeGoalie'

/** Hair: how far it stands off his skull at its edge and on the crown (ft), and how far below the crown its edge runs (ft: forehead, over the ear, nape). */
export const HAIR = { edge: 0.005, crown: 0.05, front: 0.19, ear: 0.36, nape: 0.62 }

/** Where his shirt shows beside the tie (ft from the middle, below the collar), and how much of today's glove cuff's width his shirt cuff keeps. */
const SHIRT = { x: 0.12, y: 0.06, cuff: 0.72 }

type Three = [number, number, number]

export function wholeCoach(man: AthleteTemplate, suit: AthleteTemplate): AthleteTemplate {
  const own = man.uvOwn!, group = (t: AthleteTemplate, g: OwnerGroup) => t.groups!.find((q) => q.group === g)!
  const cloth = group(suit, 'clothes'), worn = group(suit, 'gear'), gear = group(man, 'gear')
  const leads = (i: number): string => { let k = 0; for (let j = 1; j < 4; j++) if (suit.skinWeight.getComponent(i, j) > suit.skinWeight.getComponent(i, k)) k = j; return BONE_NAMES[suit.skinIndex.getComponent(i, k)] ?? '' }
  const head = pick(gear.start, gear.count, (i) => own.getX(i) < 0.5 && own.getY(i) > 0.5 && man.position.getY(i) > 1)
  // his skull: the hair's edge is measured down from the top of it
  let top = 0, front = -Infinity, back = Infinity, low = Infinity, throat = head[0]!
  const P = man.position, N = man.normal
  for (const i of head) {
    if (P.getY(i) > 5.5) { top = Math.max(top, P.getY(i)); front = Math.max(front, P.getZ(i)); back = Math.min(back, P.getZ(i)) }
    low = Math.min(low, P.getY(i))
  }
  // a plain spot of skin on the front of his neck
  const offThroat = (i: number): number => Math.abs(P.getY(i) - low - 0.4) + Math.abs(P.getX(i)) + (N.getZ(i) > 0.5 ? 0 : 9)
  for (const i of head) if (offThroat(i) < offThroat(throat)) throat = i
  /** Over the hairline: 0 on it, 1 at the top. It is high on the forehead and comes down behind the ears to the nape. */
  const over = (y: number, z: number): number => {
    const t = (front - z) / (front - back)
    const drop = HAIR.front + (HAIR.ear - HAIR.front) * ease(0.2, 0.5, t) + (HAIR.nape - HAIR.ear) * ease(0.62, 0.8, t)
    return (y - (top - drop)) / drop
  }
  /** The hair's corners: each a mix of a face's three, so the hairline can run through the middle of a face. */
  const scalp: number[] = [], faces: Three[] = [], mixes: Three[] = []
  const mid = (a: Three, b: Three, t = 0.5): Three => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  const blend = (at: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, f: Three, m: Three, c: number): number => at.getComponent(f[0], c) * m[0] + at.getComponent(f[1], c) * m[1] + at.getComponent(f[2], c) * m[2]
  const grow = (f: Three, m: [Three, Three, Three], finer: number): void => {
    const h = m.map((q) => over(blend(P, f, q, 1), blend(P, f, q, 2)))
    if (h.every((v) => v <= 0)) return
    if (finer) {
      const [a, b, c] = m, ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      for (const q of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]] as Array<[Three, Three, Three]>) grow(f, q, finer - 1)
      return
    }
    const cut: Three[] = []
    for (let q = 0; q < 3; q++) {
      const p = (q + 1) % 3
      if (h[q]! > 0) cut.push(m[q]!)
      if (h[q]! > 0 !== h[p]! > 0) cut.push(mid(m[q]!, m[p]!, h[q]! / (h[q]! - h[p]!)))
    }
    for (let q = 2; q < cut.length; q++) for (const w of [cut[0]!, cut[q - 1]!, cut[q]!]) {
      // (skinned by the corner it lies nearest to)
      scalp.push(f[w.indexOf(Math.max(...w))]!); faces.push(f); mixes.push(w)
    }
  }
  for (let k = 0; k < head.length; k += 3) {
    const f: Three = [head[k]!, head[k + 1]!, head[k + 2]!]
    // (eyes, teeth and tongue lie under his face: only what faces out from the middle of his skull grows hair)
    if (f.every((i) => P.getX(i) * N.getX(i) + (P.getY(i) - top + 0.45) * N.getY(i) + (P.getZ(i) - (front + back) / 2) * N.getZ(i) > 0.1)) grow(f, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 1)
  }
  // what his open collar shows of today's neck and chest stays, in the new head's skin
  const at = suit.position, breast = pick(cloth.start, cloth.count, () => true).filter((i) => suit.normal.getZ(i) > 0.2 && at.getZ(i) > 0 && at.getY(i) > 4)
  const collar = breast.reduce((y, i) => (Math.abs(at.getX(i)) < 0.05 ? Math.max(y, at.getY(i)) : y), 0)
  const offShirt = (i: number): number => Math.abs(Math.abs(at.getX(i)) - SHIRT.x) + Math.abs(at.getY(i) - collar + SHIRT.y)
  const white = breast.reduce((a, b) => (offShirt(b) < offShirt(a) ? b : a), cloth.start)
  // today's glove cuffs become his shirt's: white, and close round the wrist
  const cuff = pick(worn.start, worn.count, (i) => /^fore(arm|twist)/.test(leads(i)))
  const skin = pick(worn.start, worn.count, (i) => /^(neck|chest|spine)/.test(leads(i)))
  const t = join([
    { from: suit, at: [...pick(cloth.start, cloth.count, () => true), ...cuff], group: 'clothes' },
    { from: suit, at: pick(worn.start, worn.count, (i) => !/^(head|neck|chest|spine|hand|fore)/.test(leads(i))), group: 'gear' },
    { from: man, at: scalp, group: 'visor' }, // (the group his suit's own hair was in)
    { from: man, at: head, group: 'helmet' },
    { from: suit, at: skin, group: 'helmet' },
  ], man)
  const hair = t.groups[2]!, bare = t.groups.pop()!
  t.groups[3]!.count += bare.count
  for (let i = bare.start; i < bare.start + bare.count; i++) { t.uvOwn[i * 2] = t.uv[i * 2] = own.getX(throat) + t.position[i * 3]! * 0.05; t.uvOwn[i * 2 + 1] = t.uv[i * 2 + 1] = own.getY(throat) + (t.position[i * 3 + 1]! - P.getY(throat)) * 0.05 }
  // his neck widens into the shirt, or a gap opens beside it when he leans over the bench
  for (let i = t.groups[3]!.start; i < bare.start; i++) {
    const y = t.position[i * 3 + 1]!, out = 1 + 0.35 * (1 - ease(5.15, 5.5, y))
    t.position[i * 3]! *= out
    t.position[i * 3 + 2] = (t.position[i * 3 + 2]! + 0.05) * out - 0.05
  }
  for (const side of [1, -1]) {
    const mine = cuff.map((i, k) => [i, cloth.count + k] as const).filter(([i]) => at.getX(i) * side > 0)
    if (!mine.length) continue
    const middle = (of: number[]): THREE.Vector3 => of.reduce((v, i) => v.add(new THREE.Vector3(at.getX(i), at.getY(i), at.getZ(i))), new THREE.Vector3()).divideScalar(of.length || 1)
    const c = middle(mine.map(([i]) => i)), axis = c.clone().sub(middle(pick(cloth.start, cloth.count, (i) => /^fore(arm|twist)/.test(leads(i)) && at.getX(i) * side > 0))).normalize()
    for (const [i, to] of mine) {
      const p = new THREE.Vector3(at.getX(i), at.getY(i), at.getZ(i)), on = axis.clone().multiplyScalar(p.clone().sub(c).dot(axis)).add(c)
      p.sub(on).multiplyScalar(SHIRT.cuff).add(on).toArray(t.position, to * 3)
      for (let k = 0; k < 2; k++) t.uv[to * 2 + k] = suit.uvLocal[white * 2 + k]! + (k ? p.dot(axis) - c.dot(axis) : p.z - c.z) * 0.02
    }
  }
  scalp.forEach((_, k) => {
    const f = faces[k]!, m = mixes[k]!, by = HAIR.edge + (HAIR.crown - HAIR.edge) * Math.sqrt(Math.min(1, Math.max(0, over(blend(P, f, m, 1), blend(P, f, m, 2))) * 1.6))
    for (let c = 0; c < 3; c++) {
      const at = (hair.start + k) * 3 + c
      t.normal[at] = blend(N, f, m, c)
      t.position[at] = blend(P, f, m, c) + t.normal[at]! * by
    }
  })
  return {
    ...suit,
    position: new THREE.BufferAttribute(t.position, 3), normal: new THREE.BufferAttribute(t.normal, 3),
    skinIndex: new THREE.BufferAttribute(t.bone, 4), skinWeight: new THREE.BufferAttribute(t.weight, 4),
    uvLocal: t.uv, uvOwn: new THREE.BufferAttribute(t.uvOwn, 2),
    follow: { ...man.follow!, loose: true }, roles: t.roles, groups: t.groups, triangles: t.position.length / 9,
  }
}

const layers = new WeakMap<AthleteTemplate, THREE.BufferGeometry>()
/** Hair in layers for him (manHair.ts), over the scalp of the head he has: the smooth shell above reads as a painted cap from close. */
export function coachHair(coach: AthleteTemplate): THREE.BufferGeometry {
  let g = layers.get(coach)
  if (g) return g
  const run = coach.groups!.find((q) => q.group === 'helmet')!, P = coach.position, N = coach.normal, J = coach.skinIndex, W = coach.skinWeight, at = new Map<string, number>(), from: number[] = [], tris: number[] = []
  // (his corners are one to a face: put together again, or every one of them would be cut and lifted on its own)
  for (let i = run.start; i < run.start + run.count; i += 3) {
    const t = [i, i + 1, i + 2]
    if (t.some((v) => P.getY(v) < 5.3)) continue
    tris.push(...t.map((v) => {
      const key = [P.getX(v), P.getY(v), P.getZ(v), N.getX(v), N.getY(v), N.getZ(v)].map((x) => x.toFixed(4)).join()
      let k = at.get(key)
      if (k === undefined) { k = from.length; from.push(v); at.set(key, k) }
      return k
    }))
  }
  const all = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, n: number): number[] => from.flatMap((v) => Array.from({ length: n }, (_, c) => a.getComponent(v, c)))
  const skin: HairSkin = { pos: new Float32Array(all(P, 3)), nor: new Float32Array(all(N, 3)), bone: new Uint16Array(all(J, 4)), weight: new Float32Array(all(W, 4)), tris: new Uint32Array(tris), from: new Uint32Array(from) }
  layers.set(coach, (g = hairGeometry(skin)))
  return g
}
