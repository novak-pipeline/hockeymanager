// Float meter: how often a skater has BOTH skates off the ice (or one in it), by the clips he is playing and by speed.
// The lowest point of each skate is its ankle height less the rig's standing height (feet). 60 Hz clock, 30 Hz samples.
//   R3D_PORT=5191 node scripts/dev/render3d-harness/float-meter.mjs [--seed=5] [--secs=120] [--from=60] [--up=0.08] [--q=stroke=0]
import { chromium } from 'playwright-core'
const flag = (k, d) => { const f = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5191}/?hud=0&w=640&h=360&seed=${flag('seed', 5)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 240000 })
await page.waitForTimeout(1500)
const res = await page.evaluate(({ secs, from, up }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  R.composer.render = () => {}
  R.seekFraction(from / window.__duration); R.setSpeed(1); R.play()
  let c = performance.now() + 1000
  const by = {}, load = {}, worst = []
  let n = 0, bad = 0, under = 0
  for (let i = 0; i < secs * 60; i++) {
    c += 1000 / 60; R.animLoop(c)
    if (i % 2 || i < 60) continue
    for (const p of [...R.homePoses, ...R.awayPoses]) {
      if (!p.rig.visible || p.mode !== 'play' || !p.playerId || p.rig.goalie || R.hitPhys?.isDown(p.rig)) continue
      const y = (h) => p.rig.bones[h].matrixWorld.elements[13] - p.rig.dims.skate
      const low = Math.min(y('foot_L'), y('foot_R'))
      const clips = (p.layer?.playing ?? []).filter((k) => k !== 'hold_two').join('+') || '(skating)'
      const e = (by[clips] ??= { n: 0, up: 0, sum: 0, max: 0 })
      n++; e.n++
      if (low < -0.12) under++
      if (low > up) { bad++; e.up++; e.sum += low; if (low > e.max) e.max = low
        const l = p.rig.skatingLoad.toFixed(1); load[l] = (load[l] ?? 0) + 1
        if (low > 0.2 && (!worst.length || R.clockPos - worst[worst.length - 1].t > 0.5)) worst.push({ t: +R.clockPos.toFixed(2), id: p.playerId, low: +low.toFixed(2), clips, v: +Math.hypot(p.vx, p.vz).toFixed(1) }) }
    }
  }
  return { n, bad, under, by, load, worst: worst.sort((a, b) => b.low - a.low).slice(0, 12) }
}, { secs: Number(flag('secs', 120)), from: Number(flag('from', 60)), up: Number(flag('up', 0.08)) })
await b.close()
const pc = (a, n) => (100 * a / Math.max(1, n)).toFixed(1) + '%'
console.log(`skater-frames ${res.n}; both skates up ${pc(res.bad, res.n)}; a skate in the ice ${pc(res.under, res.n)}; by skatingLoad ${JSON.stringify(res.load)}`)
for (const [k, e] of Object.entries(res.by).sort((a, b) => b[1].up - a[1].up).slice(0, 16)) if (e.up) console.log(`  ${String(e.up).padStart(5)} of ${String(e.n).padEnd(6)} ${pc(e.up, e.n).padStart(6)}  mean ${(e.sum / e.up).toFixed(2)} max ${e.max.toFixed(2)} ft  ${k}`)
for (const w of res.worst) console.log('  worst', JSON.stringify(w))
