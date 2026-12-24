// One shot, traced: the sim's facing beside the drawn body's angle through the last 1.2 s (what shot-facing.mjs flags, explained).
//   R3D_PORT=5207 node scripts/dev/render3d-harness/shot-trace.mjs <seed> <play clock, s> [query...]
import { chromium } from 'playwright-core'
const [seed, t, ...q] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 900, height: 600 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${seed}&engine=agent&model=owner&style=tvBroadcast&${q.join('&')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
console.log((await page.evaluate((t) => {
  const R = window.__r3d, tl = R.timeline; R.renderer.setAnimationLoop(null)
  const ev = window.__stream.filter((e) => (e.type === 'shot' || e.type === 'missedShot') && Math.abs(e.playT - t) < 0.2)[0]
  const id = ev.shooter, out = [JSON.stringify(ev)]
  const fr = window.__stream.filter((e) => e.type === 'frame' && e.playT !== undefined && Math.abs(e.playT - ev.playT) < 1.3)
  const w = (a) => Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 57.3)
  for (const f of fr) { const m = [...f.home, ...f.away].find((x) => x.player === id); if (m) out.push(`sim ${(f.playT - ev.playT).toFixed(2)} yaw ${w(Math.atan2(Math.cos(m.facing), Math.sin(m.facing)))} at ${(m.pos.x * 100).toFixed(1)},${(m.pos.y * 42.5).toFixed(1)} act ${m.act ?? ''} carrier ${f.puckCarrier === id}`) }
  let c = performance.now() + 1000
  R.seekFraction((ev.playT - 1.2) / tl.duration); R.setSpeed(1); R.play()
  for (let i = 0; R.clockPos < ev.playT - 0.02 && i < 240; i++) {
    c += 1000 / 60; R.animLoop(c)
    const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id && q.rig.visible)
    if (p && i % 5 === 0) out.push(`drawn ${(R.clockPos - ev.playT).toFixed(2)} yaw ${w(p.angle)} net ${w(Math.atan2(Math.sign(ev.target.x) * 89 - p.worldX.pos, -p.worldZ.pos))} ${p.layer ? p.layer.playing.join('+') : ''}`)
  }
  return out
}, Number(t))).join('\n'))
await b.close()
