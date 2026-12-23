/**
 * Rounds off a coarse sweater. The owner sweater has 835 points: up close its hem, sleeves and pants are straight cuts.
 * Every clothes triangle is split and the new points are laid on the curve its corner normals describe (curved PN
 * triangles, Vlachos et al. 2001), so the outline bends where it was cut. Done once when the model loads; UVs and bone
 * weights are carried across, so kits, cloth and animation need nothing new.
 */
import { BufferAttribute, Uint16BufferAttribute, Vector3 } from 'three'
import type { AthleteTemplate } from './gltfAthlete'

/** Pieces per triangle edge on the men on the ice (1 = the model as bought, which the bench wears). */
export const ROUND = { pieces: 3 }

export function roundCloth(t: AthleteTemplate, pieces = ROUND.pieces): AthleteTemplate {
  const g = t.groups?.find((x) => x.group === 'clothes')
  if (!g || pieces < 2) return t
  const n = pieces, out = (g.count / 3) * n * n * 3, count = t.position.count - g.count + out
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  const si = new Uint16Array(count * 4), sw = new Float32Array(count * 4), roles = new Array<string>(count)
  let o = 0
  const keep = (i: number): void => {
    for (let c = 0; c < 3; c++) { pos[o * 3 + c] = t.position.getComponent(i, c); nor[o * 3 + c] = t.normal.getComponent(i, c) }
    uv[o * 2] = t.uvLocal[i * 2]!; uv[o * 2 + 1] = t.uvLocal[i * 2 + 1]!
    for (let c = 0; c < 4; c++) { si[o * 4 + c] = t.skinIndex.getComponent(i, c); sw[o * 4 + c] = t.skinWeight.getComponent(i, c) }
    roles[o++] = t.roles[i]!
  }
  const P = [new Vector3(), new Vector3(), new Vector3()], N = [new Vector3(), new Vector3(), new Vector3()]
  const v = new Vector3(), m = new Vector3(), e = new Vector3()
  // the curve's handle a third of the way from corner a to corner b, in a's tangent plane
  const handle = (a: number, b: number): Vector3 => new Vector3().copy(P[a]!).multiplyScalar(2).add(P[b]!).addScaledVector(N[a]!, -e.copy(P[b]!).sub(P[a]!).dot(N[a]!)).divideScalar(3)
  const round = (tri: number): void => {
    for (let c = 0; c < 3; c++) { P[c]!.fromBufferAttribute(t.position, tri + c); N[c]!.fromBufferAttribute(t.normal, tri + c).normalize() }
    const h = [[0, 1], [1, 0], [1, 2], [2, 1], [2, 0], [0, 2]].map(([a, b]) => handle(a!, b!))
    const mid = h.reduce((s, x) => s.add(x), new Vector3()).divideScalar(6)
    mid.addScaledVector(m.copy(P[0]!).add(P[1]!).add(P[2]!).divideScalar(3).negate().add(mid), 0.5)
    const put = (i: number, j: number): void => {
      const b = i / n, c = j / n, a = 1 - b - c
      v.set(0, 0, 0).addScaledVector(P[0]!, a ** 3).addScaledVector(P[1]!, b ** 3).addScaledVector(P[2]!, c ** 3)
        .addScaledVector(h[0]!, 3 * a * a * b).addScaledVector(h[1]!, 3 * a * b * b).addScaledVector(h[2]!, 3 * b * b * c)
        .addScaledVector(h[3]!, 3 * b * c * c).addScaledVector(h[4]!, 3 * a * c * c).addScaledVector(h[5]!, 3 * a * a * c).addScaledVector(mid, 6 * a * b * c)
      m.set(0, 0, 0).addScaledVector(N[0]!, a).addScaledVector(N[1]!, b).addScaledVector(N[2]!, c).normalize()
      pos.set([v.x, v.y, v.z], o * 3); nor.set([m.x, m.y, m.z], o * 3)
      const w = [a, b, c]
      for (let k = 0; k < 2; k++) uv[o * 2 + k] = w.reduce((s, x, q) => s + x * t.uvLocal[(tri + q) * 2 + k]!, 0)
      const bones = new Map<number, number>()
      for (let q = 0; q < 3; q++) for (let k = 0; k < 4; k++) {
        const x = w[q]! * t.skinWeight.getComponent(tri + q, k)
        if (x > 0) { const id = t.skinIndex.getComponent(tri + q, k); bones.set(id, (bones.get(id) ?? 0) + x) }
      }
      const best = [...bones].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), sum = best.reduce((s, x) => s + x[1], 0) || 1
      best.forEach(([id, x], k) => { si[o * 4 + k] = id; sw[o * 4 + k] = x / sum })
      roles[o++] = t.roles[tri]!
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      put(i, j); put(i + 1, j); put(i, j + 1)
      if (i + j < n - 1) { put(i + 1, j); put(i + 1, j + 1); put(i, j + 1) }
    }
  }
  for (let i = 0; i < g.start; i++) keep(i)
  for (let i = g.start; i < g.start + g.count; i += 3) round(i)
  for (let i = g.start + g.count; i < t.position.count; i++) keep(i)
  return {
    ...t, roles, uvLocal: uv, triangles: count / 3,
    position: new BufferAttribute(pos, 3), normal: new BufferAttribute(nor, 3),
    skinIndex: new Uint16BufferAttribute(si, 4), skinWeight: new BufferAttribute(sw, 4),
    groups: t.groups!.map((x) => (x === g ? { ...x, count: out } : x.start > g.start ? { ...x, start: x.start + out - g.count } : x)),
  }
}
