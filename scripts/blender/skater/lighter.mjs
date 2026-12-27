/**
 * Last step of whole.py: his points are listed once (they came per corner), and two lighter versions of him are cut for
 * when he is small on the screen, for his shadow and for the benches. A lighter version is only a shorter list of triangles over the
 * SAME points, so his pictures, bones, kit and the cloth that gives way (press.ts) fit it as they are.
 *
 *   node scripts/blender/skater/lighter.mjs <in.bin> <out.bin>
 *
 * Uses meshoptimizer (MIT), which the 3D library's own types already bring along; it is not in the game.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const need = createRequire('K:/Hockey Game/package.json')
const { MeshoptSimplifier } = await import(pathToFileURL(need.resolve('meshoptimizer')).href)
await MeshoptSimplifier.ready

/** Share of the triangles to keep, and how far his surface may move for it (ft). */
const LEVELS = [{ keep: 0.42, off: 0.012 }, { keep: 0.14, off: 0.05 }]

const buf = readFileSync(process.argv[2]), n = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + n).toString()), c = head.count
const F = new Float32Array(buf.buffer.slice(buf.byteOffset + 4 + n, buf.byteOffset + 4 + n + c * 56)), B = buf.subarray(4 + n + c * 56, 4 + n + c * 60)
const PARTS = [3, 3, 2, 2, 4], from = PARTS.map((k, i) => c * PARTS.slice(0, i).reduce((a, b) => a + b, 0)) // position, normal, his uv, kit uv, weights
const first = new Map(), index = new Uint32Array(c), pick = []
const groupOf = (i) => head.groups.findIndex((g) => i >= g.start && i < g.start + g.count)
for (let i = 0; i < c; i++) {
  const key = groupOf(i) + '|' + PARTS.map((k, p) => F.subarray(from[p] + i * k, from[p] + (i + 1) * k).join()).join('|') + '|' + B.subarray(i * 4, i * 4 + 4).join()
  if (!first.has(key)) { first.set(key, pick.length); pick.push(i) }
  index[i] = first.get(key)
}
const u = pick.length, part = PARTS.map((k, p) => { const a = new Float32Array(u * k); pick.forEach((i, j) => a.set(F.subarray(from[p] + i * k, from[p] + (i + 1) * k), j * k)); return a })
const bone = new Uint8Array(u * 4); pick.forEach((i, j) => bone.set(B.subarray(i * 4, i * 4 + 4), j * 4))
// what a lighter version must also keep: the way the surface faces, where the kit is on it, and which bones move it
const EXTRA = 3 + 2 + 2 + 3, extra = new Float32Array(u * EXTRA), side = (b) => { const s = head.bones[b] ?? 'stick'; return [/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(s) ? 1 : 0, /Leg|Foot|Toes/.test(s) ? 1 : 0, /Lower|Hand|Foot|Toes/.test(s) ? 1 : 0] }
for (let i = 0; i < u; i++) {
  extra.set(part[1].subarray(i * 3, i * 3 + 3), i * EXTRA)
  extra.set(part[3].subarray(i * 2, i * 2 + 2), i * EXTRA + 3)
  extra.set(part[2].subarray(i * 2, i * 2 + 2), i * EXTRA + 5)
  for (let k = 0; k < 4; k++) side(bone[i * 4 + k]).forEach((v, a) => { extra[i * EXTRA + 7 + a] += v * part[4][i * 4 + k] })
}
const WEIGH = [0.35, 0.35, 0.35, 1.5, 1.5, 0.5, 0.5, 0.5, 0.5, 0.5], lists = []
head.whole = 2; head.unique = u
head.levels = LEVELS.map(({ keep, off }) => {
  let start = lists.reduce((s, l) => s + l.length, 0)
  return head.groups.map((g) => {
    const all = index.subarray(g.start, g.start + g.count)
    const [list, err] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(all), part[0], 3, extra, EXTRA, WEIGH, null, Math.floor(all.length * keep / 3) * 3, off, ['ErrorAbsolute', 'Prune'])
    console.log(g.group, all.length / 3, '->', list.length / 3, 'off by', err.toFixed(4), 'ft')
    lists.push(list); const out = { group: g.group, start, count: list.length }; start += list.length
    return out
  })
})
let text = Buffer.from(JSON.stringify(head)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)])
const size = Buffer.alloc(4); size.writeUInt32LE(text.length)
const raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
writeFileSync(process.argv[3], Buffer.concat([size, text, ...part.map(raw), raw(index), ...lists.map(raw), raw(bone)]))
console.log('LIGHTER', u, 'points for', c, 'corners; triangles', c / 3, ...head.levels.map((l) => l.reduce((s, g) => s + g.count, 0) / 3))
