// How often an arm or the stick passes THROUGH the skater's own body, in live play, by cause.
// The body is a set of capsules on the rig's own bones (torso, head, thighs, shins); the stick
// shaft and each forearm are segments. A frame counts when a segment is more than --deep ft
// inside a capsule. Grouped by what he is doing (clips playing) and which part hits which.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/clip-through.mjs [--secs=30] [--deep=0.12] [--from=0.3] [--seed=3] [--model=owner]
import { setNumbers } from './set-numbers.mjs'
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
// --at=60,404,1386 : --secs of play from each of these game times on a fixed 60 Hz clock, nothing drawn, so two builds compare
const ats = flag('at', '').split(',').filter(Boolean).map(Number)
const secs = Number(flag('secs', 30)), deep = Number(flag('deep', 0.12))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 900, height: 600 } })
await page.addInitScript(() => performance.setResourceTimingBufferSize(5000))
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${flag('seed', 3)}&engine=agent&model=${flag("model", "owner")}&t=${flag("from", 0.3)}&play=1&${flag("q", "")}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await setNumbers(page)
await page.waitForTimeout(2000)
const res = await page.evaluate(async ({ secs, deep, ats }) => {
  const R = window.__r3d
  const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
  const lerp = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]
  // closest distance between segments p1-q1 and p2-q2
  const segDist = (p1, q1, p2, q2) => {
    const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r)
    let s = 0, t = 0
    if (a > 1e-9 && e > 1e-9) { const bb = dot(d1, d2), c = dot(d1, r), den = a * e - bb * bb; s = den > 1e-9 ? Math.min(1, Math.max(0, (bb * f - c * e) / den)) : 0; t = (bb * s + f) / e; if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (bb - c) / a)) } }
    else if (e > 1e-9) t = Math.min(1, Math.max(0, f / e))
    const x = sub(lerp(p1, q1, s), lerp(p2, q2, t)); return Math.sqrt(dot(x, x))
  }
  const tally = {}, frames = {}, strides = {}
  let n = 0
  const t0 = performance.now()
  await new Promise((done) => {
    const step = () => {
      // (a goalie's mode is always 'idle': he has a row of his own, by the same capsules, and is in no other count)
      for (const p of [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose]) {
        const goalie = !!p?.rig?.goalie
        if (!p?.rig || !p.rig.visible || (p.mode === 'idle' && !goalie)) continue
        const B = p.rig.bones; if (!B.hips) continue
        const what = (p.layer && p.layer.playing.length ? p.layer.playing.join('+') : '(skating)') + ' / ' + (p.rig.gripState ?? '-')
        if (!goalie) { frames[what] = (frames[what] || 0) + 1; n++ }
        const hips = V(B.hips), chest = V(B.chest), neck = V(B.neck), head = V(B.head)
        const body = [['head', head, [head[0], head[1] + 0.45, head[2]], 0.36]]
        for (const L of ['L', 'R']) { const th = V(B['thigh_' + L]), sh = V(B['shin_' + L]), ft = V(B['foot_' + L]); body.push(['thigh', th, sh, 0.3], ['shin', sh, ft, 0.24]) }
        const parts = []
        // the stick's shaft, a hand's width clear of each end of the hold
        if (B.stick && p.rig.dims) { const e = B.stick.matrixWorld.elements; const heel = V(B.stick); const up = [e[4], e[5], e[6]]; const l = Math.hypot(...up) || 1; const len = p.rig.dims.stickLen; parts.push(['stick', heel, [heel[0] + up[0] / l * len, heel[1] + up[1] / l * len, heel[2] + up[2] / l * len], 0.05]) }
        for (const L of ['L', 'R']) parts.push(['forearm', V(B['forearm_' + L]), V(B['hand_' + L]), 0.16])
        const hit = new Set()
        // the trunk is an oval (0.6 ft half-width, 0.4 half-depth) in the chest's own frame, hips to neck: a round
        // tube was too deep front to back and counted a forearm resting in front of the belly
        B.chest.updateWorldMatrix(true, false); const ce = B.chest.matrixWorld.elements
        const toChest = (q) => { const d = [q[0] - ce[12], q[1] - ce[13], q[2] - ce[14]]; return [d[0] * ce[0] + d[1] * ce[1] + d[2] * ce[2], d[0] * ce[4] + d[1] * ce[5] + d[2] * ce[6], d[0] * ce[8] + d[1] * ce[9] + d[2] * ce[10]] }
        const yLo = toChest(hips)[1] - 0.1, yHi = toChest(neck)[1]
        for (const [pn, a1, a2, pr] of parts) {
          const ax = 0.6 + pr - deep, az = 0.4 + pr - deep
          for (let k = 0; k <= 8; k++) { const q = toChest(lerp(a1, a2, k / 8)); if (q[1] > yLo && q[1] < yHi && (q[0] / ax) ** 2 + (q[2] / az) ** 2 < 1) { hit.add(pn + ' through torso'); break } }
        }
        for (const [pn, a1, a2, pr] of parts) for (const [bn, c1, c2, br] of body) {
          if (pn === 'forearm' && bn === 'torso' && false) continue
          const d = segDist(a1, a2, c1, c2)
          if (d < pr + br - deep) hit.add(pn + ' through ' + bn)
        }
        const sk = R.core?.men?.get(p.rig), by = sk ? `${sk.style.gait ?? sk.style.name} ${R.core.read(p.rig).move}`  : goalie ? 'GOALIE' : p.mode === 'arriving' || p.mode === 'departing' ? `climbing the boards, ${p.mode}` : `not in the stride engine, ${p.mode}`; const o = (strides[by] ??= [0, 0]); o[0]++; if (hit.size) o[1]++
        if (!goalie) for (const h of hit) { const k = what + ' | ' + h; tally[k] = (tally[k] || 0) + 1 }
      }
      if (ats.length) return
      if (performance.now() - t0 < secs * 1000) requestAnimationFrame(step); else done()
    }
    if (!ats.length) { requestAnimationFrame(step); return }
    R.renderer.setAnimationLoop(null); R.renderer.render = () => {}; if (R.composer) R.composer.render = () => {}
    let ck = performance.now() + 1e6
    for (const at of ats) { R.seekFraction(at / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < secs * 60; i++) { R.animLoop((ck += 1000 / 60)); if (i >= 30 && i % 2 === 0) step() } }
    done()
  })
  const rows = Object.entries(tally).map(([k, v]) => { const what = k.split(' | ')[0]; return { k, v, of: frames[what], pct: +(100 * v / frames[what]).toFixed(1) } }).sort((a, c) => c.v - a.v)
  const total = {}; for (const [k, v] of Object.entries(tally)) { const h = k.split(' | ')[1]; total[h] = (total[h] || 0) + v }
  return { strides: Object.entries(strides).sort((a, c) => +(c[0] === 'GOALIE') - +(a[0] === 'GOALIE') || c[1][1] - a[1][1]).slice(0, 40).map(([k, [f, h]]) => `${k} ${h} of ${f} (${(100 * h / f).toFixed(1)}%)`).join(', '), skaterFrames: n, byPair: Object.fromEntries(Object.entries(total).map(([k, v]) => [k, +(100 * v / n).toFixed(2)])), top: rows.slice(0, 28) }
}, { secs, deep, ats })
console.log('skater-frames', res.skaterFrames)
console.log('frames with anything through him, by his stride and move:', res.strides)
console.log('% of all skater-frames, by pair:', JSON.stringify(res.byPair))
for (const r of res.top) console.log(String(r.pct).padStart(5) + '%  ' + String(r.v).padStart(5) + ' of ' + String(r.of).padEnd(6) + r.k)
await b.close()
