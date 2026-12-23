/**
 * The hung sweater: swaps the bought skin-tight sweater for the one scripts/blender/dress_player.py cuts and hangs on him
 * (straight and loose from the pads down, a real hem, folds from the pose he plays in). Same unwrap, same bones, so kits,
 * animation and the loose-cloth springs need nothing new. The file is built locally next to the owner models and never
 * committed; without it he wears the bought sweater, rounded (roundCloth.ts).
 */
import { BufferAttribute, Uint16BufferAttribute } from 'three'
import type { AthleteTemplate } from './gltfAthlete'
import { BONE_NAMES, type BoneName } from './athlete'
import { sweaterVerts } from './jerseyCloth'

export const DRESS = {
  /** off = the bought sweater. */
  on: true,
  /** The pants' waist is drawn in under the hem by this much, from `from` ft up, so a turning hip does not come through. */
  tuck: 0.14,
  from: 3.02,
  full: 3.35,
}

/** The hung sweater, triangle by triangle, in the rest pose. */
export interface Dress {
  count: number
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  weight: Float32Array
  /** Bone indices in BONE_NAMES order. */
  joint: Uint16Array
}

export function readDress(buf: ArrayBuffer): Dress {
  const size = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as { count: number; bones: string[] }
  let at = 4 + size
  const take = (per: number): Float32Array => { const a = new Float32Array(buf, at, head.count * per); at += a.byteLength; return a }
  const position = take(3), normal = take(3), uv = take(2), weight = take(4)
  const map = head.bones.map((n) => Math.max(0, BONE_NAMES.indexOf(n as BoneName)))
  return { count: head.count, position, normal, uv, weight, joint: Uint16Array.from(new Uint8Array(buf, at, head.count * 4), (j) => map[j] ?? 0) }
}

/** The template with its sweater swapped for the hung one. Gear, pants and socks are untouched. */
export function dressAthlete(t: AthleteTemplate, d: Dress | null): AthleteTemplate {
  const g = t.groups?.find((x) => x.group === 'clothes')
  if (!g || !d || !DRESS.on) return t
  const old = sweaterVerts(t.position, g.start, g.count)
  const from: number[] = []
  for (let i = 0; i < t.position.count; i++) if (i < g.start || i >= g.start + g.count || !old[i - g.start]) from.push(i)
  const dropped = t.position.count - from.length
  if (!dropped) return t
  // the sweater first, then everything that was not it
  const count = d.count + from.length
  const attr = (per: number, sweater: ArrayLike<number>, get: (i: number, c: number) => number): Float32Array => {
    const a = new Float32Array(count * per)
    a.set(sweater)
    from.forEach((i, k) => { for (let c = 0; c < per; c++) a[(d.count + k) * per + c] = get(i, c) })
    return a
  }
  const si = new Uint16Array(count * 4)
  si.set(d.joint)
  from.forEach((i, k) => { for (let c = 0; c < 4; c++) si[(d.count + k) * 4 + c] = t.skinIndex.getComponent(i, c) })
  const role = t.roles[g.start]!
  // (the clothes group must come first for the sweater to lead it; the importer orders the groups so)
  if (g.start !== 0) return t
  return {
    ...t,
    position: new BufferAttribute(attr(3, d.position, (i, c) => {
      const p = t.position.getComponent(i, c)
      if (c === 1 || i < g.start || i >= g.start + g.count) return p
      const k = Math.min(1, Math.max(0, (t.position.getY(i) - DRESS.from) / (DRESS.full - DRESS.from))) * DRESS.tuck
      return p + ((c === 0 ? 0 : -0.07) - p) * k
    }), 3),
    normal: new BufferAttribute(attr(3, d.normal, (i, c) => t.normal.getComponent(i, c)), 3),
    uvLocal: attr(2, d.uv, (i, c) => t.uvLocal[i * 2 + c]!),
    skinWeight: new BufferAttribute(attr(4, d.weight, (i, c) => t.skinWeight.getComponent(i, c)), 4),
    skinIndex: new Uint16BufferAttribute(si, 4),
    roles: [...new Array<string>(d.count).fill(role), ...from.map((i) => t.roles[i]!)],
    triangles: count / 3,
    groups: t.groups!.map((x) => (x === g ? { ...x, count: x.count + d.count - dropped } : { ...x, start: x.start + d.count - dropped })),
  }
}
