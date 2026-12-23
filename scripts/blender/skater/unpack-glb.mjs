// A meshopt-packed .glb (as Tripo exports them) to a plain .obj Blender can read: node unpack-glb.mjs in.glb out.obj
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const three = dirname(dirname(createRequire(import.meta.url).resolve('three')))
const { MeshoptDecoder } = await import(pathToFileURL(join(three, 'examples/jsm/libs/meshopt_decoder.module.js')).href)
await MeshoptDecoder.ready
const f = readFileSync(process.argv[2]), jl = f.readUInt32LE(12), g = JSON.parse(f.subarray(20, 20 + jl)), bin = f.subarray(28 + jl)
const view = (i) => {
  const v = g.bufferViews[i], m = v.extensions?.EXT_meshopt_compression
  if (!m) return { d: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), stride: v.byteStride }
  const out = new Uint8Array(m.count * m.byteStride)
  MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, bin.subarray(m.byteOffset ?? 0, (m.byteOffset ?? 0) + m.byteLength), m.mode, m.filter)
  return { d: out, stride: m.byteStride }
}
const R = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] }
const read = (i, raw) => {
  const a = g.accessors[i], { d, stride } = view(a.bufferView), [fn, size, max] = R[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), st = stride ?? size * n
  return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => dv[fn]((a.byteOffset ?? 0) + k * st + c * size, true) / (a.normalized && !raw ? max : 1)))
}
const lines = []
let base = 1
const walk = (i, up) => {
  const n = g.nodes[i], s = n.scale ?? [1, 1, 1], t = n.translation ?? [0, 0, 0]
  if (n.rotation || n.matrix) console.log('note: node turn ignored', n.rotation ?? n.matrix)
  const at = (p) => up(p.map((x, k) => x * s[k] + t[k]))
  if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
    const P = read(p.attributes.POSITION), I = read(p.indices, true).flat()
    for (const q of P) lines.push('v ' + at(q).map((x) => x.toFixed(6)).join(' '))
    for (let k = 0; k < I.length; k += 3) lines.push(`f ${I[k] + base} ${I[k + 1] + base} ${I[k + 2] + base}`)
    base += P.length
    console.log('points', P.length, 'triangles', I.length / 3)
  }
  for (const c of n.children ?? []) walk(c, at)
}
for (const r of g.scenes[g.scene ?? 0].nodes) walk(r, (p) => p)
writeFileSync(process.argv[3], lines.join('\n'))
