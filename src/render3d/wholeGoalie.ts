/**
 * The new skater dressed as a goalie (docs/SKATER-REWORK.md): his head, sweater, pants and socks (wholeSkater.ts), let out for
 * the padding under them, with TODAY's goalie mask, pads, blocker, catcher, skates and stick, which ride on our own bones as
 * they always did. Put together when the game loads: nothing of either model is written anywhere.
 */
import * as THREE from 'three'
import { BONE_NAMES } from './athlete'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'
import { squareChest } from './goalieChest'
import { withWeb } from './goalieWeb'
import { stiffPads } from './goaliePads'

/** How far his sweater's body and sleeves are let out over the padding (ft), the hem more, or he is a barrel; how much of the front hem hangs from his belly instead of his hips (share); and what is drawn in: his upper arms, or they are a strongman's; his legs inside the pads, his skull inside the mask, his forearms inside blocker and catcher (shares). */
export const GOALIE_FIT = { body: 0.045, hem: 0.05, belly: 0.95, breast: 0.85, sleeve: 0, arm: 0, hips: 0.2, shin: 0.45, sock: 0.92, skull: 0.3, cuff: 0.12 }

/** His pants are a goalie's: thick, square and wide, open over the tops of the pads. How far each side of a leg stands out from
 *  its middle against a skater's (outside, inside, front, back), the seat's width,
 *  and all round at the open end (`knee`), which tucks in behind the pad or it comes out through its face in a butterfly. */
export const GOALIE_PANTS = { out: 1.6, in: 1.08, front: 0.9, back: 1.4, seat: 1.14, knee: 0.6 }

/** Which points of a run of triangles to keep, by a test on all three corners. */
export function pick(start: number, count: number, keep: (i: number) => boolean): number[] {
  const out: number[] = []
  for (let i = start; i < start + count; i += 3) if (keep(i) && keep(i + 1) && keep(i + 2)) out.push(i, i + 1, i + 2)
  return out
}

export interface Part { from: AthleteTemplate; at: number[]; group: OwnerGroup }

/** One body out of runs of corners of two: `man` has a picture sheet of his own, the other one uv. */
export function join(parts: Part[], man: AthleteTemplate) {
  const n = parts.reduce((s, p) => s + p.at.length, 0)
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), uvOwn = new Float32Array(n * 2), weight = new Float32Array(n * 4), bone = new Uint16Array(n * 4)
  const groups: NonNullable<AthleteTemplate['groups']> = [], roles: string[] = []
  const row = new Uint16Array(n)
  let to = 0
  for (const p of parts) {
    groups.push({ start: to, count: p.at.length, group: p.group })
    for (const i of p.at) {
      for (let k = 0; k < 3; k++) { position[to * 3 + k] = p.from.position.getComponent(i, k); normal[to * 3 + k] = p.from.normal.getComponent(i, k) }
      for (let k = 0; k < 4; k++) { weight[to * 4 + k] = p.from.skinWeight.getComponent(i, k); bone[to * 4 + k] = p.from.skinIndex.getComponent(i, k) }
      for (let k = 0; k < 2; k++) { uv[to * 2 + k] = p.from.uvLocal[i * 2 + k]!; uvOwn[to * 2 + k] = p.from === man ? man.uvOwn!.getComponent(i, k) : uv[to * 2 + k]! }
      if (p.from === man && man.sleeveAt) row[to] = man.sleeveAt.getX(i)
      roles.push(`own:${p.group}`)
      to++
    }
  }
  return { position, normal, uv, uvOwn, weight, bone, groups, roles, row }
}

export function wholeGoalie(man: AthleteTemplate, bare: AthleteTemplate): AthleteTemplate {
  const today = withWeb(bare)
  const own = man.uvOwn!, group = (t: AthleteTemplate, g: OwnerGroup) => t.groups!.find((q) => q.group === g)!
  const cloth = group(man, 'clothes'), gear = group(man, 'gear'), worn = group(today, 'gear')
  const parts: Part[] = [
    { from: man, at: pick(cloth.start, cloth.count, () => true), group: 'clothes' },
    // (his gear's sheet in quarters: the first is his head; his undershirt is one dark spot in the gloves')
    { from: man, at: pick(gear.start, gear.count, (i) => own.getX(i) < 0.5 && (own.getY(i) > 0.5 || plain(own, i - ((i - gear.start) % 3)))), group: 'gear' },
    // (today's: the upper half is what he wears, the lower his old head, mouth and eyes)
    { from: today, at: pick(worn.start, worn.count, (i) => today.uvLocal[i * 2 + 1]! > 0.5), group: 'helmet' },
  ]
  const { position, normal, uv, uvOwn, weight, bone, groups, roles, row } = join(parts, man), n = roles.length
  // the same for his lighter versions: what was kept of him, and all of today's gear
  const first = new Map<number, number>(), index: number[] = []
  let at = 0
  for (const p of parts) for (const i of p.at) {
    if (p.from !== man || !man.index) index.push(at)
    else { const s = man.index[i]!; if (!first.has(s)) first.set(s, at); index.push(first.get(s)!) }
    at++
  }
  const levels = (man.levels ?? []).map((level) => groups.map((g, k) => {
    const start = index.length, his = level.find((q) => q.group === g.group), from = parts[k]!.from
    if (from !== man) for (let i = 0; i < g.count; i++) index.push(g.start + i)
    else if (his) for (let i = his.start; i < his.start + his.count; i += 3) {
      const t = [0, 1, 2].map((q) => first.get(man.index![i + q]!))
      if (t.every((q) => q !== undefined)) index.push(...(t as number[]))
    }
    return { group: g.group, start, count: index.length - start }
  }))
  letOut(position, normal, uvOwn, groups[0]!.count, man.joints.neck?.y ?? 5.4)
  const f = man.follow!
  if (today.joints.shin_L) stiffPads(position, weight, bone, groups[2]!.start, groups[2]!.count, today.joints.shin_L.y, uvOwn)
  squareChest(position, normal, 0, groups[0]!.count, (i) => uvOwn[i * 2]! < 0.6665)
  hangFront(position, uvOwn, groups[0]!.count, weight, bone, f.names)
  drawIn(position, uvOwn, groups[0]!.count, groups[1]!, f.joints[f.names.indexOf('LeftLowerArm')]!, f.joints[f.names.indexOf('LeftHand')]!)
  return {
    ...today,
    position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3),
    skinIndex: new THREE.BufferAttribute(bone, 4), skinWeight: new THREE.BufferAttribute(weight, 4),
    uvLocal: uv, uvOwn: new THREE.BufferAttribute(uvOwn, 2),
    ...(man.sleeves ? { sleeves: man.sleeves, sleeveAt: new THREE.BufferAttribute(row, 1) } : {}),
    follow: { ...man.follow!, loose: true }, roles, groups, triangles: n / 3, ...(man.index ? { index: Uint32Array.from(index), levels } : {}),
  }
}

export const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The triangle from point i lies on a single spot of the sheet. */
export const plain = (uv: THREE.BufferAttribute, i: number): boolean => uv.getX(i) === uv.getX(i + 1) && uv.getY(i) === uv.getY(i + 1) && uv.getX(i) === uv.getX(i + 2)

/** Moves the sweater out along its own surface: points that share a place move together, or the seams would open. */
function letOut(position: Float32Array, normal: Float32Array, own: Float32Array, count: number, neck: number): void {
  const sum = new Map<string, [number, number, number]>(), keys: string[] = []
  for (let i = 0; i < count; i++) {
    const k = own[i * 2]! < 0.6665 ? [0, 1, 2].map((c) => Math.round(position[i * 3 + c]! * 2000)).join() : ''
    keys.push(k)
    if (!k) continue
    const s = sum.get(k) ?? [0, 0, 0]
    for (let c = 0; c < 3; c++) s[c]! += normal[i * 3 + c]!
    sum.set(k, s)
  }
  keys.forEach((k, i) => {
    if (!k) return
    const s = sum.get(k)!, long = Math.hypot(...s) || 1, y = position[i * 3 + 1]!, x = Math.abs(position[i * 3]!), arm = ease(0.6, 0.95, x)
    // (not at the collar, nor at the cuffs)
    const by = (GOALIE_FIT.body + GOALIE_FIT.hem * (1 - ease(3.5, 4.5, y)) * (1 - arm) + (GOALIE_FIT.sleeve - GOALIE_FIT.body) * arm) * (1 - ease(neck - 0.45, neck - 0.1, y) * (1 - arm))
    for (let c = 0; c < 3; c++) position[i * 3 + c]! += (s[c]! / long) * by * (c === 1 ? ease(3.7, 4.2, y) : 1) // (the hem goes out, not down)
  })
}

/** In his crouch the front of the sweater hangs from his belly: 0.55held by his hips it folded in under him, stripes and all. */
function hangFront(position: Float32Array, own: Float32Array, count: number, weight: Float32Array, bone: Uint16Array, names: string[]): void {
  const first = BONE_NAMES.length, spine = names.indexOf('Spine'), chest = Math.max(names.indexOf('Chest'), spine)
  if (spine < 0) return
  const low = names.map((n) => /^(Hips|Spine$|(Left|Right)UpperLeg)/.test(n))
  for (let i = 0; i < count; i++) {
    if (own[i * 2]! > 0.6665) continue
    const by = GOALIE_FIT.belly * ease(-0.1, 0.3, position[i * 3 + 2]!) * (1 - ease(4.1, 4.5, position[i * 3 + 1]!)) * (1 - ease(1.0, 1.25, Math.abs(position[i * 3]!)))
    if (by <= 0) continue
    // (from his lowest spine bone alone it folded in a lip under the cloth that goes with his chest)
    const on = new Map<number, number>()
    for (let k = 0; k < 4; k++) {
      const b = bone[i * 4 + k]!, w = weight[i * 4 + k]!, go = low[b - first] ? w * by : 0
      on.set(b, (on.get(b) ?? 0) + w - go)
      for (const [to, share] of [[spine, 1 - GOALIE_FIT.breast], [chest, GOALIE_FIT.breast]] as const) if (go > 0) on.set(first + to, (on.get(first + to) ?? 0) + go * share)
    }
    const four = [...on].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = four.reduce((s, q) => s + q[1], 0) || 1
    for (let k = 0; k < 4; k++) { bone[i * 4 + k] = four[k]?.[0] ?? 0; weight[i * 4 + k] = (four[k]?.[1] ?? 0) / sum }
  }
}

/** His legs go inside today's pads, his skull inside today's mask: neither was made for him. */
function drawIn(position: Float32Array, own: Float32Array, cloth: number, head: { start: number; count: number }, elbow: readonly number[], wrist: readonly number[]): void {
  for (let i = 0; i < cloth; i++) {
    if (own[i * 2]! < 0.6665) {
      // (none where the sleeve is sewn on)
      const x = Math.abs(position[i * 3]!), t = Math.min(1, Math.max(0, (x - elbow[0]!) / (wrist[0]! - elbow[0]!)))
      const by = GOALIE_FIT.arm * ease(elbow[0]! - 0.75, elbow[0]! - 0.3, x) + (GOALIE_FIT.cuff - GOALIE_FIT.arm) * ease(0, 0.6, t)
      for (const c of [1, 2]) position[i * 3 + c]! += (elbow[c]! + (wrist[c]! - elbow[c]!) * t - position[i * 3 + c]!) * by
      continue
    }
    const y = position[i * 3 + 1]!, side = Math.sign(position[i * 3]!) || 1, x = position[i * 3]! * side, z = position[i * 3 + 2]!, isSock = own[i * 2 + 1]! < 0.5
    if (!isSock && y > 1.7) {
      const P = GOALIE_PANTS, leg = 1 - ease(2.6, 3.3, y), seat = 1 - leg, full = ease(1.8, 2.6, y), by = (to: number): number => P.knee + (to - P.knee) * full
      // (at the hips the front goes back a little, or in his crouch the pants come out over the hem)
      const wide = (x - 0.36) * by(x > 0.36 ? P.out : P.in) + 0.36, deep = (z + 0.06) * by(z > -0.06 ? P.front : P.back) - 0.06
      position[i * 3] = side * (wide * leg + x * P.seat * seat)
      position[i * 3 + 2] = deep * leg + (z > -0.06 ? z + (-0.06 - z) * GOALIE_FIT.hips : z) * seat
      continue
    }
    // lower down toward the middle of his leg
    // (the top of his sock well inside his pants: the pad no longer covers his knee, and white came through them when it bent)
    const by = GOALIE_FIT.shin + (isSock ? (GOALIE_FIT.sock - GOALIE_FIT.shin) * ease(1.45, 1.75, y) : 0)
    position[i * 3]! += (side * 0.36 - position[i * 3]!) * by
    position[i * 3 + 2]! += (-0.06 - z) * by
  }
  for (let i = head.start; i < head.start + head.count; i++) {
    const y = position[i * 3 + 1]!, z = position[i * 3 + 2]!
    // (his face stays as it is: only what lies behind his ears and over his brow)
    const by = GOALIE_FIT.skull * Math.max(ease(5.2, 5.4, y) * (1 - ease(-0.16, 0.1, z)), ease(6.12, 6.25, y))
    position[i * 3]! *= 1 - by
    position[i * 3 + 1]! += y > 5.8 ? (5.8 - y) * by : 0
    position[i * 3 + 2]! += (0.02 - z) * by
  }
}
