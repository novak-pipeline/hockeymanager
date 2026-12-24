// How often the stick shaft or a forearm passes through the DRAWN body (clip-through.mjs measures the skeleton's own
// capsules, which are the same whatever mesh is on it). Same frozen frames for every variant; the hem's live swing is left out.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/mesh-through.mjs --v=before: --v=after:skater=new [--frames=60] [--seed=3] [--list=1 (each case)]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const variants = args.filter((a) => a.startsWith('--v=')).map((a) => { const s = a.slice(4), i = s.indexOf(':'); return [s.slice(0, i), s.slice(i + 1)] })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const [name, q] of variants) {
  const p = await b.newPage({ viewport: { width: 500, height: 400 } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&arena=0&w=500&h=400&seed=${opt('seed', 3)}&engine=agent&model=owner&${q}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await p.waitForTimeout(2000)
  const r = await p.evaluate((frames) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}; R.play()
    let c = performance.now() + 1000
    const V = R.camera.position.constructor, cache = new Map(), out = { men: 0, shaft: 0, forearm: 0, shaftFt: 0, forearmFt: 0, cases: [] }
    const partsOf = (rig) => {
      const g = rig.mesh.geometry, key = g.getAttribute('position')
      let t = cache.get(key)
      if (!t) {
        const J = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), names = rig.mesh.skeleton.bones.map((o) => o.name), tris = []
        const body = (i) => { let s = 0; for (let k = 0; k < 4; k++) if (/^(hips|spine|chest|neck|head|thigh|shin)/.test(names[J.getComponent(i, k)])) s += W.getComponent(i, k); return s > 0.9 }
        for (const gr of g.groups) if (gr.materialIndex < 2) for (let i = gr.start; i < gr.start + gr.count; i += 3) if (body(i) && body(i + 1) && body(i + 2)) tris.push(i)
        cache.set(key, (t = tris))
      }
      return t
    }
    const hits = (P, a, d, len) => { // where the line enters and leaves: the longest stretch inside
      const at = []
      for (let i = 0; i < P.length; i += 9) {
        const e1x = P[i + 3] - P[i], e1y = P[i + 4] - P[i + 1], e1z = P[i + 5] - P[i + 2], e2x = P[i + 6] - P[i], e2y = P[i + 7] - P[i + 1], e2z = P[i + 8] - P[i + 2]
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz
        if (Math.abs(det) < 1e-10) continue
        const tx = a.x - P[i], ty = a.y - P[i + 1], tz = a.z - P[i + 2], u = (tx * px + ty * py + tz * pz) / det
        if (u < 0 || u > 1) continue
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d.x * qx + d.y * qy + d.z * qz) / det
        if (v < 0 || u + v > 1) continue
        const t = (e2x * qx + e2y * qy + e2z * qz) / det
        if (t > 0 && t < len) at.push(t)
      }
      at.sort((x, y) => x - y)
      return at.length > 1 ? at[at.length - 1] - at[0] : 0
    }
    const v = new V(), a = new V(), e = new V()
    for (let f = 0; f < frames; f++) {
      R.seekFraction(0.05 + 0.9 * f / frames)
      for (let i = 0; i < 40; i++) { c += 1000 / 60; R.animLoop(c) }
      for (const q of R.homePoses) {
        const rig = q.rig
        if (!rig.visible || rig.goalie || !rig.stick) continue
        rig.root.updateWorldMatrix(true, true); rig.mesh.skeleton.update()
        const tris = partsOf(rig), P = new Float32Array(tris.length * 9), pos = rig.mesh.geometry.getAttribute('position')
        tris.forEach((i, n) => { for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, i + k); rig.mesh.applyBoneTransform(i + k, v); v.applyMatrix4(rig.mesh.matrixWorld); P[n * 9 + k * 3] = v.x; P[n * 9 + k * 3 + 1] = v.y; P[n * 9 + k * 3 + 2] = v.z } })
        out.men++
        const seg = (kind, from, to) => { const d = to.clone().sub(from), len = d.length(); d.normalize(); const deep = hits(P, from, d, len); if (deep > 0.04) { out[kind]++; out[kind + 'Ft'] += deep; const at = from.clone().addScaledVector(d, len / 2); out.cases.push(`${kind} ${deep.toFixed(2)} ft, frame ${f}, ${q.playerId}, ${q.layer?.playing.join('+') ?? ''}, middle ${at.y.toFixed(1)} ft up`) } }
        const B = rig.bones
        a.setFromMatrixPosition(B.stick.matrixWorld); e.set(0, rig.stick.len, 0).applyMatrix4(B.stick.matrixWorld); seg('shaft', a.clone(), e.clone())
        for (const s of ['L', 'R']) { a.setFromMatrixPosition(B[`forearm_${s}`].matrixWorld); e.setFromMatrixPosition(B[`hand_${s}`].matrixWorld); seg('forearm', a.clone(), e.clone()) }
      }
    }
    return out
  }, Number(opt('frames', 60)))
  const pc = (x, n) => `${((100 * x) / n).toFixed(1)}%`
  console.log(name, `men ${r.men}: shaft through the drawn body ${pc(r.shaft, r.men)} (mean ${(r.shaftFt / Math.max(1, r.shaft)).toFixed(2)} ft), forearm line ${pc(r.forearm, r.men * 2)} (mean ${(r.forearmFt / Math.max(1, r.forearm)).toFixed(2)} ft)`)
  if (opt('list', '')) console.log(r.cases.join('\n'))
  await p.close()
}
await b.close()
