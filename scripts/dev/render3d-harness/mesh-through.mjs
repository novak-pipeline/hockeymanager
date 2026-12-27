// How often the stick shaft or a forearm passes through the DRAWN body, today's skater against the new one on the very same
// men (clip-through.mjs measures the skeleton's own capsules, which are the same whatever mesh is on it). Both teams; the
// cloth's live swing is left out.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/mesh-through.mjs [--frames=200] [--seeds=5,11,17] [--list=1 (each case)]
//     [--save=<men.json> (keeps the men)] [--men=<men.json> (no game: counts on kept men)] [--skater=<cgt_skater.bin> (another build)]
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { press, pressRegion, PRESS_SLOTS } from '../../../src/render3d/press.ts'
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const pack = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64')
const floats = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }

let kept
if (opt('men', '')) kept = JSON.parse(readFileSync(opt('men'), 'utf8'))
else {
  const { chromium } = createRequire(import.meta.url)('playwright-core')
  const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
  kept = { bodies: null, seeds: [] }
  for (const seed of opt('seeds', '5,11,17').split(',')) {
    const p = await b.newPage({ viewport: { width: 500, height: 400 } })
    await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&arena=0&w=500&h=400&seed=${seed}&engine=agent&model=owner&skater=new&teams=both`)
    await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
    await p.waitForTimeout(2000)
    const r = await p.evaluate((frames) => {
      const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}; R.play()
      let c = performance.now() + 1000, names
      const V = R.camera.position.constructor, M = R.camera.matrixWorld.clone(), a = new V(), e = new V(), nums = [], who = []
      const b64 = (f) => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s) }
      for (let f = 0; f < frames; f++) {
        R.seekFraction(0.05 + 0.9 * f / frames)
        for (let i = 0; i < 40; i++) { c += 1000 / 60; R.animLoop(c) }
        for (const q of [...R.homePoses, ...R.awayPoses]) {
          const rig = q.rig
          if (!rig.visible || rig.goalie || !rig.stick) continue
          rig.root.updateWorldMatrix(true, true)
          const sk = rig.mesh.skeleton, B = rig.bones, n = sk.bones.findIndex((o) => o.name.startsWith('cloth_')), bones = n < 0 ? sk.bones.length : n
          const his = sk.follow?.names ?? [] // (the whole bought model: his own bones after ours, follow.ts)
          names ??= [...sk.bones.slice(0, bones).map((o) => o.name), ...his]
          if (his.length) sk.update()
          for (let i = 0; i < bones; i++) { const m = M.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]).elements; nums.push(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]) }
          for (let i = bones; i < bones + his.length; i++) { const m = sk.boneMatrices.subarray(i * 16, i * 16 + 16); nums.push(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]) }
          a.setFromMatrixPosition(B.stick.matrixWorld); e.set(0, rig.stick.len, 0).applyMatrix4(B.stick.matrixWorld); nums.push(...a.toArray(), ...e.toArray())
          for (const s of ['L', 'R']) { a.setFromMatrixPosition(B[`forearm_${s}`].matrixWorld); e.setFromMatrixPosition(B[`hand_${s}`].matrixWorld); nums.push(...a.toArray(), ...e.toArray()) }
          // his own forearms, or ours again
          for (const [s, side] of [['L', 'Left'], ['R', 'Right']]) for (const [k, n] of [[a, 'LowerArm'], [e, 'Hand']]) {
            const i = his.indexOf(side + n)
            if (i < 0) k.setFromMatrixPosition(B[`${n === 'Hand' ? 'hand' : 'forearm'}_${s}`].matrixWorld)
            else k.set(...sk.follow.joints[i]).applyMatrix4(M.fromArray(sk.boneMatrices, (bones + i) * 16))
            nums.push(...k.toArray())
          }
          // what his cloth gives way to (press.ts), and where his mesh stands
          for (let i = 0; i < 64; i++) nums.push(his.length ? sk.boneMatrices[(bones + his.length) * 16 + i] : 0)
          nums.push(...rig.mesh.matrixWorld.elements)
          who.push([f, q.playerId, q.layer?.playing.join('+') ?? ''])
        }
      }
      const body = (t) => ({ groups: t.groups, position: b64(Float32Array.from(t.position.array)), bone: b64(Float32Array.from(t.skinIndex.array)), weight: b64(Float32Array.from(t.skinWeight.array)), own: t.follow ? b64(Float32Array.from(t.uvOwn.array)) : null })
      return { names, who, nums: b64(Float32Array.from(nums)), bodies: { today: body(R.owner.skater), new: body(R.owner.fresh.template) } }
    }, Number(opt('frames', 200)))
    kept.names = r.names; kept.bodies ??= r.bodies; kept.seeds.push({ seed, who: r.who, nums: r.nums })
    await p.close()
    console.log('seed', seed, 'men', r.who.length)
  }
  await b.close()
  if (opt('save', '')) writeFileSync(opt('save'), JSON.stringify(kept))
}

/** cloth.py / bought.py's file, as far as this needs it. */
function readSkater(path) {
  const buf = readFileSync(path), n = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + n).toString()), c = head.count, at = 4 + n
  const f = (from, k) => new Float32Array(buf.buffer.slice(buf.byteOffset + from, buf.byteOffset + from + c * k * 4))
  const bone = buf.subarray(at + c * 48, at + c * 52)
  return { groups: head.groups, position: pack(f(at, 3)), weight: pack(f(at + c * 32, 4)), bone: pack(Float32Array.from(bone, (x) => kept.names.indexOf(head.bones[x]))) }
}
if (opt('skater', '')) kept.bodies.new = readSkater(opt('skater'))

const NB = kept.names.length, STEP = NB * 12 + 30 + PRESS_SLOTS * 4 + 16
for (const [name, body] of Object.entries(kept.bodies)) {
  const P = floats(body.position), I = floats(body.bone), W = floats(body.weight), trunk = kept.names.map((n) => /^(hips|spine|chest|neck|head|thigh|shin|Hips|Spine|Chest|UpperChest|Neck|Head|(Left|Right)(Upper|Lower)Leg)/.test(n))
  const own = body.own && floats(body.own), region = kept.names.map(pressRegion), cloth = body.groups.find((g) => g.group === 'clothes'), soft = own && !args.includes('--press=0')
  const mine = (i) => { let s = 0; for (let k = 0; k < 4; k++) if (trunk[I[i * 4 + k]]) s += W[i * 4 + k]; return s > 0.9 }
  const tris = []
  for (const g of body.groups) if (g.group === 'clothes' || g.group === 'gear') for (let i = g.start; i < g.start + g.count; i += 3) if (mine(i) && mine(i + 1) && mine(i + 2)) tris.push(i, i + 1, i + 2)
  const id = new Map(), points = [], T = Int32Array.from(tris, (i) => { const k = [own ? own[i * 2] < 0.6665 : 0, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], ...I.subarray(i * 4, i * 4 + 4), ...W.subarray(i * 4, i * 4 + 4)].join(); let n = id.get(k); if (n === undefined) { n = points.length; id.set(k, n); points.push(i) } return n })
  const Q = new Float32Array(points.length * 3), out = { men: 0, shaft: 0, forearm: 0, shaftFt: 0, forearmFt: 0 }, cases = []
  /** Where the line enters and leaves: the longest stretch inside. */
  const inside = (s) => {
    const ax = s[0], ay = s[1], az = s[2], len = Math.hypot(s[3] - ax, s[4] - ay, s[5] - az), dx = (s[3] - ax) / len, dy = (s[4] - ay) / len, dz = (s[5] - az) / len
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < T.length; i += 3) {
      const o = T[i] * 3, p = T[i + 1] * 3, q = T[i + 2] * 3, ox = Q[o], oy = Q[o + 1], oz = Q[o + 2]
      const e1x = Q[p] - ox, e1y = Q[p + 1] - oy, e1z = Q[p + 2] - oz, e2x = Q[q] - ox, e2y = Q[q + 1] - oy, e2z = Q[q + 2] - oz
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz
      if (Math.abs(det) < 1e-10) continue
      const tx = ax - ox, ty = ay - oy, tz = az - oz, u = (tx * px + ty * py + tz * pz) / det
      if (u < 0 || u > 1) continue
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) / det
      if (v < 0 || u + v > 1) continue
      const t = (e2x * qx + e2y * qy + e2z * qz) / det
      if (t > 0 && t < len) { lo = Math.min(lo, t); hi = Math.max(hi, t) }
    }
    return hi > lo ? [hi - lo, ay + dy * (lo + hi) / 2] : [0, 0]
  }
  for (const s of kept.seeds) {
    const nums = floats(s.nums)
    s.who.forEach(([frame, man, play], m) => {
      const M = nums.subarray(m * STEP, (m + 1) * STEP)
      points.forEach((i, n) => {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]
        let a = 0, b = 0, c = 0
        for (let k = 0; k < 4; k++) { const w = W[i * 4 + k]; if (!w) continue; const o = I[i * 4 + k] * 12; a += w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]); b += w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]); c += w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]) }
        if (soft && i >= cloth.start && i < cloth.start + cloth.count) {
          const at = NB * 12 + 30, E = M.subarray(at + PRESS_SLOTS * 4, at + PRESS_SLOTS * 4 + 16), w = [0, 0, 0, 0, 0, 0]
          for (let k = 0; k < 4; k++) { const g = region[I[i * 4 + k]]; if (g >= 0) w[g] += W[i * 4 + k] }
          // (his mesh stands turned and moved, never sheared; its scale is the same all ways)
          const k2 = E[0] ** 2 + E[1] ** 2 + E[2] ** 2, dx = a - E[12], dy = b - E[13], dz = c - E[14]
          const p = [0, 4, 8].map((o) => (E[o] * dx + E[o + 1] * dy + E[o + 2] * dz) / k2)
          press(p, w, M.subarray(at, at + PRESS_SLOTS * 4), own[i * 2] < 0.6665)
          a = E[0] * p[0] + E[4] * p[1] + E[8] * p[2] + E[12]; b = E[1] * p[0] + E[5] * p[1] + E[9] * p[2] + E[13]; c = E[2] * p[0] + E[6] * p[1] + E[10] * p[2] + E[14]
        }
        Q[n * 3] = a; Q[n * 3 + 1] = b; Q[n * 3 + 2] = c
      })
      out.men++
      for (const [k, kind] of ['shaft', 'forearm', 'forearm'].entries()) {
        const at = NB * 12 + (k && name === 'new' ? k + 2 : k) * 6, [deep, up] = inside(M.subarray(at, at + 6))
        if (deep > 0.04) { out[kind]++; out[kind + 'Ft'] += deep; cases.push(`  ${kind} ${deep.toFixed(2)} ft, seed ${s.seed} frame ${frame}, ${man}, ${play}, ${up.toFixed(1)} ft up`) }
      }
    })
  }
  const mean = (k) => (out[k + 'Ft'] / Math.max(1, out[k])).toFixed(2)
  console.log(name, `men ${out.men}: shaft through the drawn body ${out.shaft} (mean ${mean('shaft')} ft, ${out.shaftFt.toFixed(1)} in all), forearm ${out.forearm} (mean ${mean('forearm')} ft)`)
  if (opt('list', '')) console.log(cases.join('\n'))
}
