// How different two men look while they do the SAME thing: for every pair in the same move at the same moment, how far apart their hips, legs and
// trunk are (deg, mean over the joints) and their skates (ft, off each man's own spot). Also how alike a man's own strides are. Nothing is drawn.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/variety.mjs [--seed=3] [--at=60,404,1386,2036] [--secs=15] [--q=]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.slice(2).find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&arena=0&w=640&h=360&seed=${opt('seed', 3)}&engine=agent&model=owner&${opt('q', '')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await p.waitForTimeout(1500)
const r = await p.evaluate(({ at, secs }) => {
  const R = window.__r3d, N = ['hips', 'spine', 'chest', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R'], by = {}, gaps = [], share = {}, needs = [], moving = [0, 0], gaits = {}, beat = new Map()
  R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  let now = 1e6
  for (const t of at) {
    R.seekFraction(t / window.__duration); R.play(); const last = new Map()
    for (let i = 0; i < secs * 60; i++) {
      R.animLoop((now += 1000 / 60)); if (i < 40) continue
      const men = []
      for (const m of [...R.homePoses, ...R.awayPoses]) {
        if (!m.playerId || !m.rig.visible || m.rig.goalie || (R.coreOwn.get(m) ?? 0) < 0.95) continue
        const s = R.core.men.get(m.rig); if (!s) continue
        for (const h of ['L', 'R']) { const k = m.playerId + h, l = s.legs[h], was = last.get(k); if (l.kind === 'stride' && l.u >= 0 && (!was || was.u < 0 || was.u > l.u)) { if (was?.t && now - was.t < 2500) gaps.push([m.playerId, now - was.t]); last.set(k, { u: l.u, t: now }) } else if (was) was.u = l.u }
        if (i % 3) continue
        const sg = m.rig.rightHanded ? -1 : 1, q = N.map((n) => { const x = m.rig.bones[sg < 0 ? n.replace(/_([LR])$/, (_, c) => (c === 'L' ? '_R' : '_L')) : n].quaternion.clone(); if (sg < 0) { x.y *= -1; x.z *= -1 } return x })
        const c = Math.cos(m.rig.root.rotation.y), z = Math.sin(m.rig.root.rotation.y), f = ['L', 'R'].map((h) => { const e = m.rig.bones[`foot_${sg < 0 ? (h === 'L' ? 'R' : 'L') : h}`].matrixWorld.elements, x = e[12] - m.rig.root.position.x, y = e[14] - m.rig.root.position.z; return [(x * c - y * z) * sg, x * z + y * c] })
        const mv = R.core.read(m.rig).move; share[mv] = (share[mv] ?? 0) + 1; if (s.v[0] > 6 && !s.back) needs.push(s.need[0]); if (s.v[0] > 6) { moving[0]++; if (s.legs.L.u < 0 && s.legs.R.u < 0) moving[1]++ } (gaits[s.style.gait] ??= new Set()).add(m.playerId)
        // (his average pose with the same leg at the same tenth of the same push: how he does it, whenever he does it)
        const h = s.legs.L.u >= 0 && (s.legs.R.u < 0 || s.legs.L.u < s.legs.R.u) ? 'L' : s.legs.R.u >= 0 ? 'R' : null
        if (h && ['stride', 'cross', 'back'].includes(mv)) {
          const key = `${mv} ${h} ${s.legs[h].kind} ${Math.floor(s.legs[h].u * 10)}`, all = beat.get(key) ?? new Map(); beat.set(key, all)
          const a = all.get(m.playerId); if (!a) all.set(m.playerId, { n: 1, q: q.map((x) => x.clone()) })
          else { a.n++; a.q.forEach((x, j) => { const y = q[j], g = x.x * y.x + x.y * y.y + x.z * y.z + x.w * y.w < 0 ? -1 : 1; x.x += g * y.x; x.y += g * y.y; x.z += g * y.z; x.w += g * y.w }) }
        }
        men.push({ gait: s.style.gait, move: R.core.read(m.rig).move, q, f })
      }
      for (let a = 0; a < men.length; a++) for (let d = a + 1; d < men.length; d++) {
        const A = men[a], B = men[d]; if (A.move !== B.move) continue
        const o = (by[A.move] ??= { deg: [], ft: [] })
        if (A.move === 'stride') (by[A.gait === B.gait ? 'stride=' : 'stride/'] ??= { deg: [], ft: [] }).deg.push(A.q.reduce((x, q, j) => x + q.angleTo(B.q[j]), 0) / N.length * 57.3), by[A.gait === B.gait ? 'stride=' : 'stride/'].ft.push(0)
        o.deg.push(A.q.reduce((x, q, j) => x + q.angleTo(B.q[j]), 0) / N.length * 57.3); o.ft.push(Math.max(...[0, 1].map((h) => Math.hypot(A.f[h][0] - B.f[h][0], A.f[h][1] - B.f[h][1]))))
      }
    }
  }
  const same = {}
  for (const [key, all] of beat) {
    const men = [...all.values()].filter((a) => a.n >= 3).map((a) => a.q.map((x) => x.normalize())), o = (same[key.split(' ')[0]] ??= [])
    for (let a = 0; a < men.length; a++) for (let d = a + 1; d < men.length; d++) o.push(men[a].reduce((x, q, j) => x + q.angleTo(men[d][j]), 0) / N.length * 57.3)
  }
  const alike = 'two men at the same beat of the same push (each man averaged): ' + Object.entries(same).map(([k, v]) => { v.sort((a, x) => a - x); return `${k} ${v.length} pairs p5 ${(v[Math.floor(v.length * 0.05)] ?? 0).toFixed(1)} p50 ${(v[Math.floor(v.length * 0.5)] ?? 0).toFixed(1)} deg` }).join(', ')
  const own = {}; for (const [id, g] of gaps) (own[id] ??= []).push(g)
  const cv = Object.values(own).filter((g) => g.length > 5).map((g) => { const m = g.reduce((a, x) => a + x, 0) / g.length; return Math.sqrt(g.reduce((a, x) => a + (x - m) ** 2, 0) / g.length) / m }).sort((a, x) => a - x)
  const q = (v, k) => v[Math.floor(v.length * k)]
  const all = Object.values(share).reduce((a, x) => a + x, 0); needs.sort((a, x) => a - x)
  return { alike, share: `moving over 6 ft/s, on two skates and not pushing: ${(100 * moving[1] / moving[0]).toFixed(0)}% (real men by eye 54%); strides ${Object.entries(gaits).map(([k, g]) => k + ' ' + g.size).join(', ')}\n` + 'share of the time: ' + Object.entries(share).sort((a, x) => x[1] - a[1]).map(([k, n]) => `${k} ${(100 * n / all).toFixed(0)}%`).join(', ') + `; work while moving p10 ${q(needs, 0.1).toFixed(2)} p25 ${q(needs, 0.25).toFixed(2)} p50 ${q(needs, 0.5).toFixed(2)} p75 ${q(needs, 0.75).toFixed(2)}`, moves: Object.entries(by).sort((a, x) => x[1].deg.length - a[1].deg.length).map(([k, o]) => { o.deg.sort((a, x) => a - x); o.ft.sort((a, x) => a - x); return `${k.padEnd(7)} ${String(o.deg.length).padStart(5)} pairs  joints p5 ${q(o.deg, 0.05).toFixed(1)} p50 ${q(o.deg, 0.5).toFixed(1)} deg  skates p5 ${q(o.ft, 0.05).toFixed(2)} p50 ${q(o.ft, 0.5).toFixed(2)} ft` }), beat: `own beat varies by ${(100 * (q(cv, 0.5) ?? 0)).toFixed(0)}% (median of ${cv.length} men)` }
}, { at: opt('at', '60,404,1386,2036').split(',').map(Number), secs: Number(opt('secs', 15)) })
console.log(r.share + '\n' + r.moves.join('\n') + '\n' + r.alike + '\n' + r.beat)
await b.close()
