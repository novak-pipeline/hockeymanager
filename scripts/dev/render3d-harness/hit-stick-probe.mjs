// Sticks in a hit: how far above level each man's blade is from his top hand (deg), by the clip playing, over every hit of
// a game (-0.4..+1.2 s, fixed 60 Hz clock), and the two men's own speeds along the push just before contact.
//   R3D_PORT=5191 node scripts/dev/render3d-harness/hit-stick-probe.mjs [--seed=3] [--max=60] [--q=extra]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 960, height: 540 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5191}/?hud=0&arena=0&w=960&h=540&seed=${f('seed', 3)}&engine=agent&model=owner&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await page.waitForTimeout(1500)
const out = await page.evaluate((max) => {
  const R = window.__r3d, rows = {}, hits = []
  R.renderer.setAnimationLoop(null); R.renderer.render = () => {}
  let c = 1000
  for (const h of R.hits.slice(0, max)) {
    R.seekFraction((h.t - 0.8) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 120; i++) {
      c += 1000 / 60; R.animLoop(c)
      const u = R.clockPos - h.t
      if (u < -0.4) continue
      for (const id of [h.by, h.on]) {
        const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id && q.rig.visible)
        if (!p || p.rig.bones.stick.scale.x < 0.5) continue
        const w = p.rig.bladeWorld(), e = p.rig.topHand.matrixWorld.elements
        const deg = Math.atan2(w.y - e[13], Math.hypot(w.x - e[12], w.z - e[14])) * 57.3
        const k = (id === h.by ? 'hitter ' : 'hit man ') + ((p.layer?.playing ?? []).filter((n) => !/^hold/.test(n)).join('+') || 'none')
        const r = (rows[k] ??= { n: 0, up: 0, over45: 0, max: -90 }); r.n++; if (deg > 10) r.up++; if (deg > 45) r.over45++; r.max = Math.max(r.max, deg)
      }
    }
    hits.push({ force: h.force, vBy: h.vBy, vOn: h.vOn })
  }
  return { rows, hits: hits.slice(0, 12) }
}, Number(f('max', 60)))
await b.close()
const tot = Object.values(out.rows).reduce((a, r) => [a[0] + r.n, a[1] + r.up, a[2] + r.over45], [0, 0, 0])
console.log(`man-frames ${tot[0]}, blade above the hand ${(100 * tot[1] / tot[0]).toFixed(1)}%, over 45 deg ${(100 * tot[2] / tot[0]).toFixed(1)}%`)
for (const [k, r] of Object.entries(out.rows).sort((x, y) => y[1].up - x[1].up).slice(0, 14)) console.log(`${String(r.up).padStart(5)} of ${String(r.n).padEnd(5)} max ${r.max.toFixed(0)} deg  over45 ${r.over45}  ${k}`)
console.log(JSON.stringify(out.hits))
