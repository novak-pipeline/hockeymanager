/**
 * Cuts the lighter versions of him again once his sleeves are hung (sleeves.py bake): lighter.mjs only saw the plain sleeve, so
 * its versions had no points where the folds are. Same points, same file; only the shorter lists of triangles change.
 *   node scripts/blender/skater/relight.mjs <whole_skater.bin> <whole_sleeves.bin>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const { MeshoptSimplifier } = await import(pathToFileURL(createRequire('K:/Hockey Game/package.json').resolve('meshoptimizer')).href)
await MeshoptSimplifier.ready
/** Share of the triangles to keep, how far his surface may move for it (ft), and in how many hung poses the folds are looked at. */
const LEVELS = [{ keep: 0.42, off: 0.012 }, { keep: 0.14, off: 0.05 }], LOOK = 4, FOLD = 5

const open = (f) => { const b = readFileSync(f), n = b.readUInt32LE(0); return { b, at: 4 + n, head: JSON.parse(b.subarray(4, 4 + n).toString()) } }
const { b, at, head } = open(process.argv[2]), s = open(process.argv[3]), u = head.unique, c = head.count
const floats = (from, k) => new Float32Array(b.buffer.slice(b.byteOffset + from, b.byteOffset + from + u * k * 4))
const P = floats(at, 3), N = floats(at + u * 12, 3), own = floats(at + u * 24, 2), kit = floats(at + u * 32, 2), W = floats(at + u * 40, 4)
const old = head.levels.flat().reduce((a, g) => a + g.count, 0), index = new Uint32Array(b.buffer.slice(b.byteOffset + at + u * 56, b.byteOffset + at + u * 56 + c * 4)), bone = b.subarray(at + u * 56 + (c + old) * 4)
const row = new Uint16Array(s.b.buffer.slice(s.b.byteOffset + s.at, s.b.byteOffset + s.at + u * 2)), K = s.head.poses, half = s.at + Math.ceil(u / 2) * 4
const f16 = (o) => { const h = s.b.readUInt16LE(half + o * 2), e = (h >> 10) & 31, m = h & 1023; return (h >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }
const T = s.head.trunk, folds = half + s.head.cloth * K * 16, fold = T ? new Uint16Array(s.b.buffer.slice(s.b.byteOffset + folds + T.cloth * T.poses * 16, s.b.byteOffset + folds + T.cloth * T.poses * 16 + u * 2)) : null
const side = (x) => { const n = head.bones[x] ?? 'stick'; return [/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(n) ? 1 : 0, /Leg|Foot|Toes/.test(n) ? 1 : 0, /Lower|Hand|Foot|Toes/.test(n) ? 1 : 0] }
const E = 10 + LOOK * 3, extra = new Float32Array(u * E)
for (let i = 0; i < u; i++) {
  extra.set([...N.subarray(i * 3, i * 3 + 3), ...kit.subarray(i * 2, i * 2 + 2), ...own.subarray(i * 2, i * 2 + 2)], i * E)
  for (let k = 0; k < 4; k++) side(bone[i * 4 + k]).forEach((v, a) => { extra[i * E + 7 + a] += v * W[i * 4 + k] })
  if (row[i]) for (let q = 0; q < LOOK; q++) for (let k = 0; k < 3; k++) extra[i * E + 10 + q * 3 + k] = f16(((row[i] - 1) * K + Math.floor((q * K) / LOOK)) * 8 + k)
  if (fold?.[i]) for (let q = 0; q < LOOK; q++) for (let k = 0; k < 3; k++) extra[i * E + 10 + q * 3 + k] += f16((folds - half) / 2 + ((fold[i] - 1) * T.poses + Math.floor((q * T.poses) / LOOK)) * 8 + k)
}
const WEIGH = [0.35, 0.35, 0.35, 1.5, 1.5, 0.5, 0.5, 0.5, 0.5, 0.5, ...Array(LOOK * 3).fill(FOLD)], lists = []
head.levels = LEVELS.map(({ keep, off }) => {
  let start = lists.reduce((a, l) => a + l.length, 0)
  return head.groups.map((g) => {
    const all = index.slice(g.start, g.start + g.count), [list] = MeshoptSimplifier.simplifyWithAttributes(all, P, 3, extra, E, WEIGH, null, Math.floor((all.length * keep) / 3) * 3, off, ['ErrorAbsolute', 'Prune'])
    lists.push(list); const o = { group: g.group, start, count: list.length }; start += list.length
    return o
  })
})
let text = Buffer.from(JSON.stringify(head)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)])
const size = Buffer.alloc(4), raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength); size.writeUInt32LE(text.length)
const body = Buffer.from(b.subarray(at, at + u * 56 + c * 4)), bones = Buffer.from(bone)
writeFileSync(process.argv[2], Buffer.concat([size, text, body, ...lists.map(raw), bones]))
console.log('LIGHTER again; triangles', c / 3, ...head.levels.map((l) => l.reduce((a, g) => a + g.count, 0) / 3))
