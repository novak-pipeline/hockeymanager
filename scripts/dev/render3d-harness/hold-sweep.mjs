// Hold sweep: every visible skater across a stretch of real play, measured
// against the DRAWN glove mesh (not the stored grip line): is the shaft inside
// the closed glove, or lying beside it? Groups the result by what the skater is
// doing (clips playing, grip state) and saves a close-up of the worst frames.
// Server must be running (see vite.config.mjs).
//
//   node scripts/dev/render3d-harness/hold-sweep.mjs <outDir> [--seed=3] [--from=0.1] [--secs=60]
//        [--every=0.1] [--model=owner] [--shots=14] [--bad=0.5] [--axbad=45] [--only=<text in the group>] [--rows=22]
//
// Per hand: `wrap` = share of the 12 directions round the shaft that have glove
// within 0.2 ft of it (1 = the glove is all the way round, 0.5 = the shaft lies
// against one side); `ctr` = how far the middle of the glove's fingers sits from
// the shaft (ft). Writes <outDir>/sweep.json and <outDir>/bad-NN.png.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [outDir = 'hold-sweep', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = Number(flag('seed', 3)), from = Number(flag('from', 0.1)), secs = Number(flag('secs', 60)), every = Number(flag('every', 0.1))
const model = String(flag('model', 'owner')), maxShots = Number(flag('shots', 14)), badAt = Number(flag('bad', 0.5))
const engine = String(flag('engine', 'agent'))
const only = flag('only', null)
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1000,800', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=900&h=700&seed=${seed}&engine=${engine}&model=${model}&${flag("q", "")}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)

await page.evaluate(({ from }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  window.__clock = 1000
  window.__step = (frames = 1) => { for (let i = 0; i < frames; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
  R.seekFraction(from)
  R.setSpeed(1)
  R.play()
  window.__step(90)
  const handVerts = new WeakMap()
  const vertsOf = (rig) => {
    let hv = handVerts.get(rig)
    if (hv) return hv
    const mesh = rig.mesh, g = mesh.geometry
    const J = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight')
    const bones = mesh.skeleton.bones
    hv = { L: [], R: [] }
    for (let i = 0; i < J.count; i++) {
      let bj = 0, bw = -1
      for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c); if (w > bw) { bw = w; bj = J.getComponent(i, c) } }
      const n = bones[bj]?.name
      if (bw > 0.6 && n === 'hand_L') hv.L.push(i)
      else if (bw > 0.6 && n === 'hand_R') hv.R.push(i)
    }
    for (const h of ['L', 'R']) { const a = hv[h], st = Math.max(1, Math.floor(a.length / 400)); hv[h] = a.filter((_, k) => k % st === 0) }
    handVerts.set(rig, hv)
    return hv
  }
  const V = new (Object.getPrototypeOf(R.puckMesh.position).constructor)()
  window.__sweep = () => {
    const out = []
    for (const p of [...R.homePoses, ...R.awayPoses]) {
      if (!p.rig.visible || !p.rig.stick) continue
      const B = p.rig.bones
      const e = B.stick.matrixWorld.elements
      const heel = [e[12], e[13], e[14]]
      let dir = [e[4], e[5], e[6]]
      const dl = Math.hypot(...dir) || 1
      dir = dir.map((c) => c / dl)
      // a frame square to the shaft
      const ref = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
      let ux = [ref[1] * dir[2] - ref[2] * dir[1], ref[2] * dir[0] - ref[0] * dir[2], ref[0] * dir[1] - ref[1] * dir[0]]
      const ul = Math.hypot(...ux); ux = ux.map((c) => c / ul)
      const uy = [dir[1] * ux[2] - dir[2] * ux[1], dir[2] * ux[0] - dir[0] * ux[2], dir[0] * ux[1] - dir[1] * ux[0]]
      const hv = vertsOf(p.rig)
      const m = { id: p.playerId, clips: p.layer?.playing ?? [], grip: p.rig.gripState ?? null, mode: p.mode ?? null }
      for (const h of ['L', 'R']) {
        const bins = new Array(12).fill(0)
        let cx = 0, cy = 0, n = 0, near = 0
        for (const i of hv[h]) {
          p.rig.mesh.getVertexPosition(i, V)
          V.applyMatrix4(p.rig.mesh.matrixWorld)
          const d = [V.x - heel[0], V.y - heel[1], V.z - heel[2]]
          const x = d[0] * ux[0] + d[1] * ux[1] + d[2] * ux[2], y = d[0] * uy[0] + d[1] * uy[1] + d[2] * uy[2]
          cx += x; cy += y; n++
          const r = Math.hypot(x, y)
          if (r < 0.2) { near++; bins[Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 12) % 12]++ }
        }
        m['wrap' + h] = +(bins.filter((b) => b > 0).length / 12).toFixed(2)
        m['near' + h] = n ? +(near / n).toFixed(2) : 0
        m['ctr' + h] = n ? +Math.hypot(cx / n, cy / n).toFixed(2) : 9
        m['over' + h] = +(p.rig.holdOver?.[h] ?? 0).toFixed(2)
        const ga = p.rig.gripAxis?.[h]
        if (ga) {
          const hb = B['hand_' + h]
          const o = hb.localToWorld(ga.clone().set(0, 0, 0)), q = hb.localToWorld(ga.clone())
          const v = [q.x - o.x, q.y - o.y, q.z - o.z], vl = Math.hypot(...v) || 1
          const deg = (Math.acos(Math.max(-1, Math.min(1, (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / vl))) * 180) / Math.PI
          m['ax' + h] = Math.round(Math.min(deg, 180 - deg))
        }
      }
      const wp = (b) => { const q = b.matrixWorld.elements; return [q[12], q[13], q[14]] }
      const hl = wp(B.hand_L), hr = wp(B.hand_R), sl = wp(B.upperarm_L), sr = wp(B.upperarm_R)
      const pal = (h) => { const gp = p.rig.gripPalm?.[h]; const w = gp ? B['hand_' + h].localToWorld(gp.clone()) : null; return w ? (w.x - heel[0]) * dir[0] + (w.y - heel[1]) * dir[1] + (w.z - heel[2]) * dir[2] : 0 }
      const tL = pal('L'), tR = pal('R')
      m.topUp = +((tR > tL ? hr[1] : hl[1]) - (sl[1] + sr[1]) / 2).toFixed(2) // top (R on a left shot) hand above the shoulder line
      {
        m.gap = +Math.abs(tR - tL).toFixed(2)
        m.knob = +((p.rig.dims?.stickLen ?? 0) - Math.max(tL, tR)).toFixed(2)
        m.lie = Math.round((Math.asin(Math.max(-1, Math.min(1, dir[1]))) * 180) / Math.PI)
        // shoulder line against the way he faces (rad; 0 = square)
        const fx = Math.sin(p.angle), fz = Math.cos(p.angle)
        const dx = sl[0] - sr[0], dz = sl[2] - sr[2], dn = Math.hypot(dx, dz) || 1
        m.yaw = +Math.asin(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / dn))).toFixed(2)
        const hp = wp(B.hips)
        m.crouch = +((sl[1] + sr[1]) / 2 - hp[1]).toFixed(2)
      }
      m.axTop = tR > tL ? m.axR : m.axL; m.axLow = tR > tL ? m.axL : m.axR; m.overTop = tR > tL ? m.overR : m.overL; m.overLow = tR > tL ? m.overL : m.overR; m.wrapLow = tR > tL ? m.wrapL : m.wrapR; m.wrapTop = tR > tL ? m.wrapR : m.wrapL
      m.hands = [(hl[0] + hr[0]) / 2, (hl[1] + hr[1]) / 2, (hl[2] + hr[2]) / 2]
      m.angle = p.angle
      out.push(m)
    }
    return { clock: R.clockPos, out }
  }
  window.__look = (id, az) => {
    const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id)
    if (!p) return
    const B = p.rig.bones
    const a = B.hand_L.matrixWorld.elements, b = B.hand_R.matrixWorld.elements
    const c = [(a[12] + b[12]) / 2, (a[13] + b[13]) / 2, (a[14] + b[14]) / 2]
    const ang = p.angle + az
    R.setDebugCamera({ px: c[0] + Math.sin(ang) * 6.5, py: c[1] + 1.6, pz: c[2] + Math.cos(ang) * 6.5, lx: c[0], ly: c[1] - 0.3, lz: c[2], fov: 32 })
  }
}, { from })

const groups = new Map()
const shots = []
const perGroupShots = new Map()
const samples = Math.round(secs / every)
for (let i = 0; i < samples; i++) {
  const s = await page.evaluate((n) => { window.__step(n); return window.__sweep() }, Math.round(every * 60))
  for (const m of s.out) {
    const key = `${(m.clips ?? []).slice().sort().join(',') || '(none)'} | ${m.grip ?? '-'}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(m)
    const axBad = Number(flag('axbad', 45))
    const isBad = m.grip !== 'oneHand' && (Math.min(m.wrapL, m.wrapR) <= badAt || Math.max(m.axL ?? 0, m.axR ?? 0) >= axBad)
    if (isBad && (!only || key.includes(only)) && shots.length < maxShots && (perGroupShots.get(key) ?? 0) < 2) {
      perGroupShots.set(key, (perGroupShots.get(key) ?? 0) + 1)
      const file = `bad-${String(shots.length).padStart(2, '0')}.png`
      // two views of the same frozen frame: re-render without stepping the clock
      await page.evaluate(({ id }) => { window.__look(id, Number(new URLSearchParams(location.search).get('az') ?? 0.9)); window.__step(1) }, { id: m.id })
      await page.waitForTimeout(40)
      await page.screenshot({ path: join(outDir, file) })
      await page.evaluate(() => window.__r3d.setDebugCamera(null))
      shots.push({ file, clock: +s.clock.toFixed(2), key, ...m, hands: undefined })
    }
  }
}
await browser.close()

const q = (v, p) => { v = v.slice().sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.round(p * (v.length - 1)))] : NaN }
const col = (ms, f, ps) => ps.map((p) => +q(ms.map((m) => m[f] ?? 0), p).toFixed(2)).join('/')
const rows = [...groups.entries()].map(([key, ms]) => ({
  key, n: ms.length,
  axTop: col(ms, 'axTop', [0.5, 0.9]), axLow: col(ms, 'axLow', [0.5, 0.9]),
  overTop: col(ms, 'overTop', [0.5, 0.9]), overLow: col(ms, 'overLow', [0.5, 0.9]),
  wrapTop: col(ms, 'wrapTop', [0.1, 0.5]), wrapLow: col(ms, 'wrapLow', [0.1, 0.5]),
  gap: col(ms, 'gap', [0.1, 0.5]), knob: col(ms, 'knob', [0.5, 0.9]), lie: col(ms, 'lie', [0.1, 0.5, 0.9]),
  topUp: col(ms, 'topUp', [0.5, 0.9]), yaw: col(ms, 'yaw', [0.1, 0.9]),
})).sort((a, b) => b.n - a.n)
const all = [...groups.values()].flat()
const share = (f) => +(all.filter(f).length / (all.length || 1)).toFixed(3)
const summary = {
  frames: all.length,
  badL: share((m) => m.wrapL <= badAt), badR: share((m) => m.wrapR <= badAt),
  offL: share((m) => m.ctrL > 0.25), offR: share((m) => m.ctrR > 0.25),
}
writeFileSync(join(outDir, 'sweep.json'), JSON.stringify({ summary, rows, shots }, null, 1))
console.log(JSON.stringify(summary))
const two = all.filter((m) => m.grip !== 'oneHand')
const pct = (f) => +((100 * two.filter(f).length) / (two.length || 1)).toFixed(1)
console.log(`two-handed frames ${two.length}: top glove >30deg off ${pct((m) => m.axTop > 30)}%  low glove >30deg off ${pct((m) => m.axLow > 30)}%  top wrist past limit >0.5 ${pct((m) => m.overTop > 0.5)}%  hands <0.9ft apart ${pct((m) => m.gap < 0.9)}%  knob >0.6ft past hand ${pct((m) => m.knob > 0.6)}%  top hand above shoulders ${pct((m) => m.topUp > 0)}%  low glove not round shaft ${pct((m) => m.wrapLow <= 0.5)}%`)
const F = ['axTop', 'axLow', 'overTop', 'overLow', 'wrapTop', 'wrapLow', 'gap', 'knob', 'lie', 'topUp', 'yaw']
console.log('    n ' + F.map((f) => f.padEnd(11)).join(' ') + ' what')
for (const r of rows.slice(0, Number(flag('rows', 22)))) console.log(String(r.n).padStart(5) + ' ' + F.map((f) => String(r[f]).padEnd(11)).join(' ') + ' ' + r.key)
if (errs.length) console.log('page errors:', errs.slice(0, 5))
