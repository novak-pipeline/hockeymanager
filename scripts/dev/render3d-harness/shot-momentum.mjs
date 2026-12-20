// Shot momentum probe (owner, 2026-12-14: "still seeing them rubber band when they shoot ... it looks like their
// skates are rising off the ground"; "sometimes I still can't see a shot animation"). For every shot of a game, on
// the real renderer with a fixed 60 Hz clock, from 1.0 s before the release to 1.2 s after, on the shooter:
//   lag      drawn root vs the sim's position (ft): how far it STRETCHES during the shot over what it was before
//   speed    the drawn root's speed: the largest frame-to-frame change (ft/s per frame, a yank) and the dip
//            (lowest speed in the window over the speed before it)
//   lift     the lowest skate's height over its rest (ft) and the hips' rise over before (ft)
//   visible  a shot clip at weight >= 0.5 somewhere within 0.4 s of the release (else: what was playing)
//   R3D_PORT=5203 node scripts/dev/render3d-harness/shot-momentum.mjs [--seed=5] [--n=40] [--q=...] [--out=file.json]
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5203}/?hud=0&arena=0&w=640&h=360&seed=${flag('seed', 5)}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const res = await page.evaluate((n) => {
  const R = window.__r3d; const tl = R.timeline; R.renderer.setAnimationLoop(null)
  const S = window.__stream
  const who = (e) => e.shooter ?? e.scorer ?? e.by
  // a goal counts only when no shot by the scorer leads up to it (else it is that shot's)
  const shots = S.filter((e) => ['shot', 'missedShot', 'blockedShot', 'goal'].includes(e.type) && e.playT !== undefined && who(e))
    .filter((e) => e.type !== 'goal' || !S.some((f) => f.type === 'shot' && f.shooter === e.scorer && f.playT <= e.playT && e.playT - f.playT < 3))
    .slice(0, n)
  const rows = []
  let c = 1000
  const simAt = (id) => {
    const s = tl.sampleAt(R.clockPos); if (!s) return null
    for (const side of ['home', 'away']) { const k = (s[side + 'Ids'] ?? []).indexOf(id); if (k >= 0) { const q = s[side][k]; return { x: q.x * 100, z: q.y * 42.5 } } }
    return null
  }
  for (const ev of shots) {
    const id = who(ev)
    R.seekFraction(Math.max(0, ev.playT - 1.2) / tl.duration); R.setSpeed(1); R.play()
    let guard = 0
    while (R.clockPos < ev.playT - 1.0 && guard++ < 120) { c += 1000 / 60; R.animLoop(c) }
    const fr = []
    guard = 0
    while (R.clockPos < ev.playT + 1.2 && guard++ < 220) {
      c += 1000 / 60; R.animLoop(c)
      const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id && q.rig.visible)
      const sim = simAt(id)
      if (!p || !sim) { fr.push(null); continue }
      const B = p.rig.bones
      const rest = p.rig.dims?.skate ?? 0.38
      const fy = Math.min(B.foot_L.matrixWorld.elements[13], B.foot_R.matrixWorld.elements[13]) - rest
      const shotA = p.layer ? p.layer.active.find((a) => a.name.startsWith('shot_')) : null
      fr.push({ u: R.clockPos - ev.playT, sx: sim.x, sz: sim.z, x: p.worldX.pos, z: p.worldZ.pos, lag: Math.hypot(p.worldX.pos - sim.x, p.worldZ.pos - sim.z), fy, hy: B.hips.matrixWorld.elements[13], shot: shotA ? p.layer.weight(shotA) : 0, clips: (p.layer?.playing ?? []).join('+') })
    }
    const ok = fr.filter(Boolean)
    if (ok.length < 60) continue
    const pre = ok.filter((f) => f.u < -0.5), win = ok.filter((f) => f.u >= -0.5)
    const sp = []
    for (let i = 1; i < ok.length; i++) sp.push({ u: ok[i].u, v: Math.hypot(ok[i].x - ok[i - 1].x, ok[i].z - ok[i - 1].z) * 60, s: Math.hypot(ok[i].sx - ok[i - 1].sx, ok[i].sz - ok[i - 1].sz) * 60 })
    const spPre = sp.filter((s) => s.u < -0.5).map((s) => s.v), spWin = sp.filter((s) => s.u >= -0.5)
    let yank = 0
    for (let i = 1; i < sp.length; i++) if (sp[i].u >= -0.5) yank = Math.max(yank, Math.abs(sp[i].v - sp[i - 1].v))
    const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)
    const vPre = mean(spPre)
    const near = ok.filter((f) => Math.abs(f.u) <= 0.4)
    const vis = Math.max(0, ...near.map((f) => f.shot))
    rows.push({
      t: +ev.playT.toFixed(1), type: ev.type, kind: ev.shotType ?? '', vPre: +vPre.toFixed(1),
      lagPre: +mean(pre.map((f) => f.lag)).toFixed(2), stretch: +(Math.max(...win.map((f) => f.lag)) - mean(pre.map((f) => f.lag))).toFixed(2),
      yank: +yank.toFixed(1), dip: +(vPre - Math.min(...spWin.map((s) => s.v))).toFixed(1),
      // the same dip on the sim's own path (a shooter the SIM slows is not the renderer's doing)
      simDip: +(mean(sp.filter((s) => s.u < -0.5).map((s) => s.s)) - Math.min(...spWin.map((s) => s.s))).toFixed(1),
      lift: +Math.max(...win.map((f) => f.fy)).toFixed(2), liftPre: +Math.max(...pre.map((f) => f.fy)).toFixed(2),
      hipsRise: +(Math.max(...win.map((f) => f.hy)) - mean(pre.map((f) => f.hy))).toFixed(2),
      visible: vis >= 0.5, wMax: +vis.toFixed(2), clips: [...new Set(near.map((f) => f.clips))].slice(0, 4).join(' | '),
    })
  }
  return rows
}, Number(flag('n', 40)))
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0 }
const p90 = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length * 0.9)] : 0 }
const k = (f) => res.map(f)
console.log(`seed ${flag('seed', 5)}: shots ${res.length} | visible clip ${res.filter((r) => r.visible).length}/${res.length} (${(100 * res.filter((r) => r.visible).length / Math.max(1, res.length)).toFixed(0)}%)`)
console.log(`stretch (lag over before, ft) p50 ${med(k((r) => r.stretch))} p90 ${p90(k((r) => r.stretch))} | yank (ft/s a frame) p50 ${med(k((r) => r.yank))} p90 ${p90(k((r) => r.yank))} | speed dip ft/s p50 ${med(k((r) => r.dip))} p90 ${p90(k((r) => r.dip))} (sim's own dip p50 ${med(k((r) => r.simDip))} p90 ${p90(k((r) => r.simDip))})`)
console.log(`by type, visible: ${['shot', 'missedShot', 'blockedShot', 'goal'].map((t) => `${t} ${res.filter((r) => r.type === t && r.visible).length}/${res.filter((r) => r.type === t).length}`).join(', ')}`)
console.log(`lowest skate over the ice ft: p50 ${med(k((r) => r.lift))} p90 ${p90(k((r) => r.lift))} (before ${med(k((r) => r.liftPre))}) | hips rise ft p50 ${med(k((r) => r.hipsRise))} p90 ${p90(k((r) => r.hipsRise))}`)
for (const r of res.filter((r) => !r.visible || r.stretch > 0.5 || r.lift > 0.15 || r.yank > 3).slice(0, 14)) console.log(JSON.stringify(r))
if (flag('out', null)) writeFileSync(flag('out', null), JSON.stringify(res, null, 1))
await b.close()
