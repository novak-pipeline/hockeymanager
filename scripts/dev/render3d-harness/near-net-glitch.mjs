// Near-net glitch probe: single-frame jumps of body and stick for EVERY skater and goalie, near a net vs elsewhere.
// Fixed 60 Hz clock over windows around shots, saves, net-front tie-ups and goals. A "snap" is a point that leaves the
// straight line between its neighbours in one frame (second difference / 2), measured against the man's own root, so
// skating never counts. body = hips/chest/head over 0.10 ft; stick = heel or butt over 0.35 ft; root = the root itself 0.15 ft.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/near-net-glitch.mjs [--seed=5] [--n=40] [--q=extra] [--out=file.json]
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const flag = (k, d) => { const f = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5183}/?hud=0&seed=${flag('seed', 5)}&engine=agent&model=owner&cam=broadcast&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const times = await page.evaluate((n) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null)
  const abs = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
  const all = window.__stream.filter((e) => ['save', 'shot', 'goal'].includes(e.type) || (e.type === 'battle' && e.kind === 'netFront')).map(abs).sort((a, c) => a - c)
  const out = []; for (const t of all) if (!out.length || t - out.at(-1) > 4) out.push(t)
  const k = Math.max(1, out.length / n); return Array.from({ length: Math.min(n, out.length) }, (_, i) => out[Math.floor(i * k)])
}, Number(flag('n', 40)))
const rows = [], tot = { near: 0, far: 0 }
for (const t0 of times) {
  const r = await page.evaluate((t0) => {
    const R = window.__r3d
    const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    let c = performance.now(); const step = () => { c += 1000 / 60; R.animLoop(c) }
    R.seekFraction(Math.max(0, t0 - 1.5) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 12; i++) step()
    const hist = new Map(), out = [], tot = { near: 0, far: 0 }
    const LIM = { hips: 0.1, chest: 0.1, head: 0.1, heel: 0.35, butt: 0.35, hand_L: 0.3, hand_R: 0.3, root: 0.15 }
    for (let f = 0; f < 200; f++) {
      step()
      const men = [...R.homePoses.map((p, i) => ['h' + i, p, 0]), ...R.awayPoses.map((p, i) => ['a' + i, p, 0]), ['hg', R.homeGoaliePose, 1], ['ag', R.awayGoaliePose, 1]]
      for (const [k, p, g] of men) {
        if (!p?.rig?.visible || p.mode === 'idle') { hist.delete(k); continue }
        const B = p.rig.bones, root = [p.rig.root.position.x, 0, p.rig.root.position.z]
        const cur = { id: p.playerId, root, pts: {} }
        for (const n of ['hips', 'chest', 'head', 'hand_L', 'hand_R']) { const v = V(B[n]); cur.pts[n] = [v[0] - root[0], v[1], v[2] - root[2]] }
        if (B.stick && p.rig.dims && B.stick.scale.x > 0.5) {
          const v = V(B.stick), e = B.stick.matrixWorld.elements, l = Math.hypot(e[4], e[5], e[6]) || 1, L = p.rig.dims.stickLen
          cur.pts.heel = [v[0] - root[0], v[1], v[2] - root[2]]
          cur.pts.butt = [0, 1, 2].map((i) => cur.pts.heel[i] + e[4 + i] / l * L)
        }
        cur.ctx = [...(p.layer?.playing ?? [])].join('+') || '-'; cur.mode = p.mode; cur.grip = p.rig.gripState ?? ''; cur.t = R.clockPos
        const sl = R.hitPhys?.slots.find((x) => x.rd?.rig === p.rig), rs = p.rig.rideStat
        cur.tag = { phys: sl ? `${sl.rd.imp.knockdown ? 'KD' : 'hit'}${sl.rd.imp.punch ? 'P' : ''} t${sl.rd.t.toFixed(2)}/${sl.rd.imp.holdS.toFixed(2)}` : '', follow: !!R.hitPhys?.follows.some((x) => x.rig === p.rig), tie: p.netTie ? p.netTie.role + p.netTie.w.toFixed(2) : '', reach: +(p.netReach ?? 0).toFixed(2), ride: rs?.on ? +rs.kL.toFixed(3) : -1, car: R.carrierMarkPose === p }
        const h = hist.get(k)
        if (!h || h[0].id !== cur.id) { hist.set(k, [cur]); continue }
        h.push(cur); if (h.length < 3) continue
        const [a, m, z] = h.slice(-3); if (h.length > 3) h.shift()
        const near = Math.hypot(Math.abs(m.root[0]) - 89, m.root[2]) < 15
        tot[near ? 'near' : 'far']++
        const dev = (A, M, Z) => Math.hypot(M[0] - (A[0] + Z[0]) / 2, M[1] - (A[1] + Z[1]) / 2, M[2] - (A[2] + Z[2]) / 2)
        const hit = {}
        const dr = dev(a.root, m.root, z.root); if (dr > LIM.root) hit.root = +dr.toFixed(2)
        for (const n in m.pts) if (a.pts[n] && z.pts[n]) { const d = dev(a.pts[n], m.pts[n], z.pts[n]); if (d > LIM[n]) hit[n] = +d.toFixed(2) }
        if (Object.keys(hit).length) out.push({ t: +m.t.toFixed(2), k, id: m.id, g, near, hit, ctx: m.ctx, prev: a.ctx, mode: m.mode, grip: m.grip, pg: a.grip, tag: m.tag, pt: a.tag, zt: z.tag, ys: m.pts.heel ? +m.pts.heel[1].toFixed(2) : null })
      }
    }
    return { out, tot }
  }, t0)
  rows.push(...r.out); tot.near += r.tot.near; tot.far += r.tot.far
}
await b.close()
if (flag('out')) writeFileSync(flag('out'), JSON.stringify(rows))
const min = { near: tot.near / 3600, far: tot.far / 3600 }
console.log(`seed ${flag('seed', 5)}: ${times.length} windows; man-minutes near ${min.near.toFixed(1)}, elsewhere ${min.far.toFixed(1)}`)
const cause = (r) => { const T = [r.pt, r.tag, r.zt], ph = T.map((x) => x.phys.slice(0, 2)), any = (f) => T.some(f)
  return any((x) => x.phys) ? (ph[0] && ph[1] && ph[2] ? 'hit physics running' : !ph[0] ? 'hit physics START' : 'hit physics END') : any((x) => x.follow) ? 'hit follow-through' : any((x) => x.tie) ? (new Set(T.map((x) => x.ride >= 0.999)).size > 1 ? 'tie: ride switch' : new Set(T.map((x) => x.reach > 0)).size > 1 ? 'tie: reach on/off' : 'tie: other') : /shot|poke|pass/.test(r.ctx) ? 'swing clip' : new Set(T.map((x) => x.car)).size > 1 ? 'carrier change' : r.pg !== r.grip ? 'grip change' : r.tag.car ? 'carrying' : 'other' }
const isB = (r) => r.hit.hips || r.hit.chest || r.hit.head, isS = (r) => r.hit.heel || r.hit.butt
for (const [n, fn] of [['body', isB], ['stick', isS], ['hands', (r) => r.hit.hand_L || r.hit.hand_R], ['root', (r) => r.hit.root]])
  for (const g of [0, 1]) console.log(n, g ? 'goalie' : 'skater', 'frames per man-minute (all men) near', (rows.filter((r) => r.near && r.g === g && fn(r)).length / min.near).toFixed(1), '| elsewhere', (rows.filter((r) => !r.near && r.g === g && fn(r)).length / min.far).toFixed(1))
for (const [n, fn] of [['BODY', isB], ['STICK', isS]]) {
  const c = {}; for (const r of rows) if (r.near && fn(r)) { const k = `${r.g ? 'G' : 'S'} ${r.prev === r.ctx ? r.ctx : r.prev + ' -> ' + r.ctx} (${r.mode})`; (c[k] ??= []).push(r) }
  console.log(`-- near-net ${n} snaps by what is playing`)
  for (const [k, v] of Object.entries(c).sort((a, d) => d[1].length - a[1].length).slice(0, 12)) { const mx = v.reduce((a, r) => (Math.max(...Object.values(r.hit)) > Math.max(...Object.values(a.hit)) ? r : a)); console.log(String(v.length).padStart(4), k, '| worst', JSON.stringify(mx.hit), 't', mx.t, mx.id) }
}

for (const [n, fn] of [['body', isB], ['stick', isS], ['hands', (r) => r.hit.hand_L || r.hit.hand_R]]) { const c = {}; for (const r of rows) if (fn(r) && !r.g) { const k = cause(r); (c[k] ??= [0, 0, 0])[r.near ? 0 : 1]++; c[k][2] = Math.max(c[k][2], ...Object.values(r.hit)) } console.log(`== ${n} by cause [near, elsewhere, worst ft]`, JSON.stringify(Object.fromEntries(Object.entries(c).sort((a, d) => d[1][0] - a[1][0])))) }
