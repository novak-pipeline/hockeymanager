// share of men with the stick straight out in front (gripTruth's lance), no action clips: node x <port> <q> <name> [seed]
import { chromium } from 'playwright-core'
const [port, q, name, seed = '3', patch = ''] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&${q}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await page.waitForTimeout(1500)
const o = await page.evaluate((patch) => { const R = window.__r3d; R.renderer.setAnimationLoop(null); R.renderer.render = () => {}; if (R.composer) R.composer.render = () => {}; if (patch === 'nolw') R.lastWord.step = () => {}
  let ck = 1000; const c = {}, ex = []
  for (const t of [60, 404, 1386, 2036]) { R.seekFraction(t / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 9 * 30; i++) { ck += 1000 / 30; R.animLoop(ck); if (i < 15 || i % 3) continue
      for (const g of R.gripProbe()) { if (g.swing) continue; const st = g.carrying ? 'CARRIER' : g.state + (g.oneHand ? ' 1h' : ' 2h'); for (const k of ['ALL', st]) { (c[k] ??= [0, 0, []]); c[k][0]++; c[k][1] += g.lance; if (k === st) c[k][2].push(g.sample.bladeFore ?? 0) } if (g.lance && Math.random() < .01) ex.push([+R.clockPos.toFixed(1), g.id, st, +(g.sample.bladeFore ?? 0).toFixed(2), +g.sample.bladeAhead.toFixed(2)]) } } }
  return { c, ex: ex.slice(0, 6) } }, patch)
await b.close()
console.log(name.padEnd(9), Object.entries(o.c).filter(([, v]) => v[0] > 60).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => { const m = v[2].sort((a, b) => a - b); return `${k} ${(100 * v[1] / v[0]).toFixed(0)}% of ${v[0]}${m.length ? ' fore p50 ' + m[m.length >> 1].toFixed(1) : ''}` }).join(' | ')); if (process.env.EX) console.log(JSON.stringify(o.ex))
