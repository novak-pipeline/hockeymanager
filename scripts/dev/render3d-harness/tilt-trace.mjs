// Who tips over, and why: every man's body tilt (hips to head, degrees off upright) over a stretch of play on a fixed
// clock (--hz=60), with what drives it. Prints each spell over --deg with the rows round its start.
//   R3D_PORT=5196 node scripts/dev/render3d-harness/tilt-trace.mjs --seed=3 --from=574 --secs=5 [--deg=50] [--who=official|skater] [--rows=8] [--q=extra]
import { chromium } from 'playwright-core'
const flag = (k, d) => { const f = process.argv.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
page.on('pageerror', (e) => console.error('page:', e.message))
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5196}/?hud=0&w=320&h=180&arena=0&seed=${flag('seed', 3)}&engine=agent&model=owner&kits=1${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const out = await page.evaluate(({ from, secs, deg, who, rows, hz }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
  let now = performance.now(); performance.now = () => now
  R.seekFraction(Math.max(0, from - 3) / window.__duration); R.setSpeed(1); R.play()
  const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
  const hist = new Map(), spells = []
  while (R.clockPos < from + secs) {
    const seg = window.__fullPlan.find((s) => R.clockPos >= s.fromAbsT && R.clockPos < s.toAbsT)
    if (seg && seg.speed > 5 && seg.toAbsT < from + secs) { R.seekFraction((seg.toAbsT + 0.001) / window.__duration); R.play() }
    R.animLoop((now += 1000 / hz))
    if (R.clockPos < from) continue
    for (const p of [...R.allPoses(), ...R.officials()]) {
      if (!p.rig.visible || p.mode === 'idle' || p.rig.goalie || (who === 'official') !== !!p.official && who !== 'all') continue
      const h = V(p.rig.bones.hips), d = V(p.rig.bones.head)
      const tilt = Math.atan2(Math.hypot(d[0] - h[0], d[2] - h[2]), d[1] - h[1]) * 180 / Math.PI
      const dyn = R.bodyDyn.get(p)
      const f = (v) => (typeof v === 'number' ? +v.toFixed(2) : v)
      const row = { t: f(R.clockPos), who: p.playerId ?? 'official', tilt: f(tilt), hipY: f(h[1]), x: f(p.worldX.pos), z: f(p.worldZ.pos), v: f(Math.hypot(p.vx, p.vz)), sp: f(p.speedSm), ang: f(p.angle), turn: f(p.turnSm), path: f(p.pathSm), dynP: f(dyn?.pitch), dynR: f(dyn?.roll), s: [p.rig.bones.spine, p.rig.bones.hips].map((b) => b.rotation.toArray().slice(0, 3).map((v) => +v.toFixed(2)).join('/')).join(' '), clips: (p.layer?.playing ?? []).join(), phys: !!R.hitPhys?.isActive(p.rig), stag: f(p.staggerTimer), bend: f(R.lineBend.get(p)) }
      const L = hist.get(p) ?? { rows: [], on: null }; hist.set(p, L)
      if (tilt > deg) { if (!L.on) { L.on = { peak: 0, rows: L.rows.slice(-rows) }; spells.push(L.on) } L.on.peak = Math.max(L.on.peak, f(tilt)); if (L.on.rows.length < rows * 3) L.on.rows.push(row) }
      else L.on = null
      L.rows.push(row); if (L.rows.length > rows) L.rows.shift()
    }
  }
  return spells
}, { from: +flag('from', 574), secs: +flag('secs', 5), deg: +flag('deg', 50), who: flag('who', 'all'), rows: +flag('rows', 8), hz: +flag('hz', 60) })
for (const s of out) { console.log(`\n${s.rows[0].who} from ${s.rows.find((r) => r.tilt > +flag('deg', 50))?.t} peak ${s.peak}`); if (+flag('rows', 8) > 1) for (const r of s.rows) { const { who, ...o } = r; console.log('  ' + Object.entries(o).map(([k, v]) => `${k} ${v}`).join('  ')) } }
await b.close()
