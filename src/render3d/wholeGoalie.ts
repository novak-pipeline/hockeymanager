/**
 * The new skater dressed as a goalie (docs/SKATER-REWORK.md): his head, sweater, pants and socks (wholeSkater.ts), let out for
 * the padding under them, with TODAY's goalie mask, pads, blocker, catcher, skates and stick, which ride on our own bones as
 * they always did. Put together when the game loads: nothing of either model is written anywhere.
 */
import * as THREE from 'three'
import type { AthleteTemplate, OwnerGroup } from './gltfAthlete'

/** How far his sweater's body and sleeves are let out over the padding (ft), and what is drawn in: his legs inside the pads, his skull inside the mask, his forearms inside blocker and catcher (shares). */
export const GOALIE_FIT = { body: 0.045, sleeve: 0.01, thigh: 0.42, shin: 0.45, skull: 0.3, cuff: 0.3 }

/** Which points of a run of triangles to keep, by a test on all three corners. */
function pick(start: number, count: number, keep: (i: number) => boolean): number[] {
  const out: number[] = []
  for (let i = start; i < start + count; i += 3) if (keep(i) && keep(i + 1) && keep(i + 2)) out.push(i, i + 1, i + 2)
  return out
}

export function wholeGoalie(man: AthleteTemplate, today: AthleteTemplate): AthleteTemplate {
  const own = man.uvOwn!, group = (t: AthleteTemplate, g: OwnerGroup) => t.groups!.find((q) => q.group === g)!
  const cloth = group(man, 'clothes'), gear = group(man, 'gear'), worn = group(today, 'gear')
  const parts: Array<{ from: AthleteTemplate; at: number[]; group: OwnerGroup }> = [
    { from: man, at: pick(cloth.start, cloth.count, () => true), group: 'clothes' },
    // (his gear's sheet in quarters: the first is his head; his undershirt is one dark spot in the gloves')
    { from: man, at: pick(gear.start, gear.count, (i) => own.getX(i) < 0.5 && (own.getY(i) > 0.5 || plain(own, i - ((i - gear.start) % 3)))), group: 'gear' },
    // (today's: the upper half is what he wears, the lower his old head, mouth and eyes)
    { from: today, at: pick(worn.start, worn.count, (i) => today.uvLocal[i * 2 + 1]! > 0.5), group: 'helmet' },
  ]
  const n = parts.reduce((s, p) => s + p.at.length, 0)
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), uvOwn = new Float32Array(n * 2), weight = new Float32Array(n * 4), bone = new Uint16Array(n * 4)
  const groups: NonNullable<AthleteTemplate['groups']> = [], roles: string[] = []
  let to = 0
  for (const p of parts) {
    groups.push({ start: to, count: p.at.length, group: p.group })
    for (const i of p.at) {
      for (let k = 0; k < 3; k++) { position[to * 3 + k] = p.from.position.getComponent(i, k); normal[to * 3 + k] = p.from.normal.getComponent(i, k) }
      for (let k = 0; k < 4; k++) { weight[to * 4 + k] = p.from.skinWeight.getComponent(i, k); bone[to * 4 + k] = p.from.skinIndex.getComponent(i, k) }
      for (let k = 0; k < 2; k++) { uv[to * 2 + k] = p.from.uvLocal[i * 2 + k]!; uvOwn[to * 2 + k] = p.from === man ? own.getComponent(i, k) : uv[to * 2 + k]! }
      roles.push(`own:${p.group}`)
      to++
    }
  }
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
  drawIn(position, uvOwn, groups[0]!.count, groups[1]!, f.joints[f.names.indexOf('LeftLowerArm')]!, f.joints[f.names.indexOf('LeftHand')]!)
  return {
    ...today,
    position: new THREE.BufferAttribute(position, 3), normal: new THREE.BufferAttribute(normal, 3),
    skinIndex: new THREE.BufferAttribute(bone, 4), skinWeight: new THREE.BufferAttribute(weight, 4),
    uvLocal: uv, uvOwn: new THREE.BufferAttribute(uvOwn, 2),
    follow: { ...man.follow!, loose: true }, roles, groups, triangles: n / 3, ...(man.index ? { index: Uint32Array.from(index), levels } : {}),
  }
}

const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The triangle from point i lies on a single spot of the sheet. */
const plain = (uv: THREE.BufferAttribute, i: number): boolean => uv.getX(i) === uv.getX(i + 1) && uv.getY(i) === uv.getY(i + 1) && uv.getX(i) === uv.getX(i + 2)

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
    const by = (GOALIE_FIT.body + (GOALIE_FIT.sleeve - GOALIE_FIT.body) * arm) * (1 - ease(neck - 0.45, neck - 0.1, y) * (1 - arm))
    for (let c = 0; c < 3; c++) position[i * 3 + c]! += (s[c]! / long) * by
  })
}

/** His legs go inside today's pads, his skull inside today's mask: neither was made for him. */
function drawIn(position: Float32Array, own: Float32Array, cloth: number, head: { start: number; count: number }, elbow: readonly number[], wrist: readonly number[]): void {
  for (let i = 0; i < cloth; i++) {
    if (own[i * 2]! < 0.6665) {
      const t = Math.min(1, Math.max(0, (Math.abs(position[i * 3]!) - elbow[0]!) / (wrist[0]! - elbow[0]!)))
      for (const c of [1, 2]) position[i * 3 + c]! += (elbow[c]! + (wrist[c]! - elbow[c]!) * t - position[i * 3 + c]!) * GOALIE_FIT.cuff * ease(0, 0.6, t)
      continue
    }
    const y = position[i * 3 + 1]!, side = Math.sign(position[i * 3]!) || 1
    // toward the middle of his leg, none at the hips
    const by = y > 1.7 ? GOALIE_FIT.thigh * (1 - ease(2.5, 3.3, y)) : GOALIE_FIT.shin
    position[i * 3]! += (side * 0.36 - position[i * 3]!) * by
    position[i * 3 + 2]! += (-0.06 - position[i * 3 + 2]!) * by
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
