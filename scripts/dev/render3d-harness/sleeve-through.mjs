// How often the shaft runs through a hung sleeve, and how much of a glove's cuff comes out through it, on real men in play.
// The cloth is taken as the card draws it: hung for the pose (sleeves.ts), then carried by his bones; its live swing is left out.
//   R3D_PORT=5201 node scripts/dev/render3d-harness/sleeve-through.mjs [--frames=60] [--seeds=5,11] [--list=1] [--size=0 (all men the middle size)] [--url=&core=0]
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const sum = { arms: 0, shaft: 0, shaftFt: 0, glove: 0, share: 0 }
for (const seed of opt('seeds', '5,11').split(',')) {
  const p = await b.newPage({ viewport: { width: 500, height: 400 } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&arena=0&w=500&h=400&seed=${seed}&engine=agent&model=owner${opt('url', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await p.waitForTimeout(2000)
  const r = await p.evaluate(async ([frames, sized, press]) => {
    const { pressCuff } = await import(press)
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}; R.play()
    if (!sized) for (const q of [...R.homePoses, ...R.awayPoses]) { const one = { tall: 1, wide: 1 }, set = q.rig.setBuild; q.rig.setBuild = () => set.call(q.rig, one); q.rig.setBuild() }
    const t = R.owner.fresh.template, P = t.position.array, I = t.skinIndex.array, W = t.skinWeight.array, own = t.uvOwn.array, at = t.sleeveAt.array ?? t.sleeveAt, S = t.sleeves, K = S.poses.length, D = S.tex.image.data
    const cloth = t.groups.find((g) => g.group === 'clothes'), gear = t.groups.find((g) => g.group === 'gear')
    const half = (h) => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24) }
    // each arm: its triangles from the elbow out, and as much of the glove's cuff as belongs inside the sleeve (up to 0.05 ft short of its end)
    const arms = [1, -1].map((s) => {
      const T = [], G = new Map(); let hem = 0
      for (let i = cloth.start; i < cloth.start + cloth.count; i += 3) if ([0, 1, 2].every((k) => at[i + k] > 0 && P[(i + k) * 3] * s > 1.4)) { T.push(i, i + 1, i + 2); hem = Math.max(hem, P[i * 3] * s) }
      for (let i = gear.start; i < gear.start + gear.count; i++) { const x = P[i * 3] * s; if (own[i * 2] < 0.5 && own[i * 2 + 1] < 0.5 && x > 1.8 && x < hem - 0.05) G.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]].map((v) => v.toFixed(3)).join(), i) }
      return { s, T, G: [...G.values()] }
    })
    const V = R.camera.position.constructor, out = { arms: 0, shaft: 0, shaftFt: 0, glove: 0, share: 0, list: [], folds: [] }
    /** How many times, and between where, a line of length `len` from a along d crosses the triangles. */
    const cross = (Q, a, d, len) => {
      let n = 0, lo = Infinity, hi = -Infinity
      for (let i = 0; i < Q.length; i += 9) {
        const ox = Q[i], oy = Q[i + 1], oz = Q[i + 2], ax = Q[i + 3] - ox, ay = Q[i + 4] - oy, az = Q[i + 5] - oz, bx = Q[i + 6] - ox, by = Q[i + 7] - oy, bz = Q[i + 8] - oz
        const px = d[1] * bz - d[2] * by, py = d[2] * bx - d[0] * bz, pz = d[0] * by - d[1] * bx, det = ax * px + ay * py + az * pz
        if (Math.abs(det) < 1e-10) continue
        const tx = a[0] - ox, ty = a[1] - oy, tz = a[2] - oz, u = (tx * px + ty * py + tz * pz) / det
        if (u < 0 || u > 1) continue
        const qx = ty * az - tz * ay, qy = tz * ax - tx * az, qz = tx * ay - ty * ax, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det
        if (v < 0 || u + v > 1) continue
        const w = (bx * qx + by * qy + bz * qz) / det
        if (w > 0 && w < len) { n++; lo = Math.min(lo, w); hi = Math.max(hi, w) }
      }
      return [n, n > 1 ? hi - lo : 0]
    }
    let c = performance.now() + 1000
    for (let f = 0; f < frames; f++) {
      R.seekFraction(0.05 + (0.9 * f) / frames)
      for (let i = 0; i < 40; i++) { c += 1000 / 60; R.animLoop(c) }
      for (const q of [...R.homePoses, ...R.awayPoses]) {
        const rig = q.rig
        if (!rig.visible || rig.goalie || !rig.stick) continue
        rig.root.updateWorldMatrix(true, true)
        const sk = rig.mesh.skeleton; sk.update()
        const M = sk.boneMatrices, first = sk.bones.length, names = sk.follow.names, slot = (first + names.length) * 16 + 64
        const place = (i, dx, dy, dz) => { let x = 0, y = 0, z = 0; const a = P[i * 3] + dx, b = P[i * 3 + 1] + dy, d = P[i * 3 + 2] + dz; for (let k = 0; k < 4; k++) { const w = W[i * 4 + k], o = I[i * 4 + k] * 16; if (!w) continue; x += w * (M[o] * a + M[o + 4] * b + M[o + 8] * d + M[o + 12]); y += w * (M[o + 1] * a + M[o + 5] * b + M[o + 9] * d + M[o + 13]); z += w * (M[o + 2] * a + M[o + 6] * b + M[o + 10] * d + M[o + 14]) } return [x, y, z] }
        const butt = new V().setFromMatrixPosition(rig.bones.stick.matrixWorld), end = new V(0, rig.stick.len, 0).applyMatrix4(rig.bones.stick.matrixWorld), len = butt.distanceTo(end), dir = end.clone().sub(butt).divideScalar(len).toArray()
        for (const arm of arms) {
          const own_ = M.subarray((first + names.length) * 16), back = rig.mesh.matrixWorld.clone().invert() // (the cuffs give way in his own space)
          const o = slot + (arm.s > 0 ? 0 : 8), Q = []
          for (const i of arm.T) {
            const m = [0, 0, 0]
            for (let k = 0; k < 4; k++) { const tex = ((at[i] - 1) * K + M[o + k]) * 8, w = M[o + 4 + k]; for (let j = 0; j < 3; j++) m[j] += w * half(D[tex + j]) }
            const at_ = new V(...place(i, ...m)).applyMatrix4(back).toArray(); pressCuff(at_, P[i * 3], own_); Q.push(...new V(...at_).applyMatrix4(rig.mesh.matrixWorld))
          }
          out.arms++
          const [, deep] = cross(Q, butt.toArray(), dir, len)
          if (deep > 0.04) { out.shaft++; out.shaftFt += deep; out.list.push(`shaft ${deep.toFixed(2)} ft, frame ${f}, ${q.playerId}, ${arm.s > 0 ? 'left' : 'right'}`) }
          // a bit of glove is out when nothing lies over it, going straight away from the wrist
          const side = arm.s > 0 ? 'Left' : 'Right', J = sk.follow.joints, joint = (n) => { const i = names.indexOf(side + n), o2 = (first + i) * 16, [x, y, z] = J[i]; return [0, 1, 2].map((k) => M[o2 + k] * x + M[o2 + 4 + k] * y + M[o2 + 8 + k] * z + M[o2 + 12 + k]) }
          const e = joint('LowerArm'), h = joint('Hand'), ax = h.map((v, k) => v - e[k]), al = Math.hypot(...ax)
          // (how far his elbow is folded, 0 straight, and how much of the nearest hung pose is in his sleeve)
          const u = joint('UpperArm'), fold = Math.round((Math.acos(Math.max(-1, Math.min(1, e.reduce((a, v, k) => a + (v - u[k]) * ax[k], 0) / al / Math.hypot(...e.map((v, k) => v - u[k]))))) * 180) / Math.PI), pose = `pose ${M[o]} ${Math.round(M[o + 4] * 100)}%`
          out.folds.push(fold)
          let bare = 0
          for (const i of arm.G) {
            const g = place(i, 0, 0, 0), t2 = g.reduce((a, v, k) => a + (v - e[k]) * ax[k], 0) / al / al, r = g.map((v, k) => v - e[k] - ax[k] * t2), l = Math.hypot(...r)
            if (l > 0.02 && !cross(Q, g, r.map((v) => v / l), 0.6)[0]) bare++
          }
          out.share += bare / arm.G.length
          if (bare / arm.G.length > 0.15) { out.glove++; out.list.push(`glove ${Math.round((bare / arm.G.length) * 100)}% out, frame ${f}, ${q.playerId}, ${arm.s > 0 ? 'left' : 'right'}, elbow ${fold}, ${pose}`) }
        }
      }
    }
    return out
  }, [Number(opt('frames', 60)), opt('size', '1') !== '0', '/@fs/' + fileURLToPath(new URL('../../../src/render3d/press.ts', import.meta.url)).replaceAll('\\', '/')])
  for (const k in sum) sum[k] += r[k]
  if (opt('list', '')) console.log(`elbows folded past 100, 110, 120, 130, 140: ${[100, 110, 120, 130, 140].map((a) => r.folds.filter((f) => f > a).length)} of ${r.folds.length}`)
  if (opt('list', '')) console.log(r.list.map((l) => `seed ${seed} ${l}`).join('\n'))
  await p.close()
}
await b.close()
const pct = (v) => ((100 * v) / sum.arms).toFixed(1)
console.log(`${sum.arms} arms: shaft through a sleeve ${sum.shaft} (${pct(sum.shaft)}%, mean ${(sum.shaftFt / Math.max(1, sum.shaft)).toFixed(2)} ft); more than 15% of the glove's cuff out through it ${sum.glove} (${pct(sum.glove)}%), on average ${pct(sum.share)}% of the cuff`)
