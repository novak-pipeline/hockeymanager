// How much of a game is a "lull": the puck carrier nearly still with a checker standing on him.
// Reads the sim's own positions off the timeline (10 Hz), so it measures the ENGINE, not the drawing.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/lull-meter.mjs [--seed=3] [--slow=5] [--near=8] [--min=1.5]
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000'] })
const page = await b.newPage({ viewport: { width: 600, height: 400 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${flag('seed', 3)}&engine=agent&model=owner`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
const res = await page.evaluate(({ slow, near, min }) => {
  const tl = window.__r3d.timeline; const H = 0.1
  let prev = null, run = 0, runStart = 0, lullS = 0, carriedS = 0, liveS = 0; const lulls = []; const where = { corner: 0, boards: 0, open: 0 }
  const close = () => { if (run >= min) { lulls.push({ at: Math.round(runStart), s: +run.toFixed(1) }); lullS += run } run = 0 }
  for (let t = 0; t < tl.duration; t += H) {
    const s = tl.sampleAt(t); if (!s) { close(); prev = null; continue }
    const c = s.carrier
    let me = null, opp = null
    if (c) { for (const side of ['home', 'away']) { const i = (s[side + 'Ids'] || []).indexOf(c); if (i >= 0) { me = { x: s[side][i].x * 100, z: s[side][i].y * 42.5 }; opp = s[side === 'home' ? 'away' : 'home'] } } }
    if (!me) { close(); prev = null; continue }
    liveS += H; carriedS += H
    const d = Math.min(...opp.map((o) => Math.hypot(o.x * 100 - me.x, o.y * 42.5 - me.z)))
    const v = prev && prev.c === c ? Math.hypot(me.x - prev.x, me.z - prev.z) / H : 99
    if (v < slow && d < near) { if (run === 0) runStart = t; run += H; const k = Math.abs(me.x) > 70 && Math.abs(me.z) > 25 ? 'corner' : Math.abs(me.z) > 34 || Math.abs(me.x) > 88 ? 'boards' : 'open'; where[k] += H } else close()
    prev = { c, x: me.x, z: me.z }
  }
  close()
  lulls.sort((a, c) => c.s - a.s)
  return { gameS: Math.round(tl.duration), carriedS: Math.round(carriedS), lulls: lulls.length, lullS: Math.round(lullS), pctOfCarried: +(100 * lullS / carriedS).toFixed(1), longest: lulls.slice(0, 8), whereS: Object.fromEntries(Object.entries(where).map(([k, v]) => [k, Math.round(v)])) }
}, { slow: Number(flag('slow', 5)), near: Number(flag('near', 8)), min: Number(flag('min', 1.5)) })
console.log(JSON.stringify(res))
await b.close()
