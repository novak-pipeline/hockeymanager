// Shot height (WORK-QUEUE W): film strips of real shots on goal by spot, on the real renderer, stepped on a
// fixed 60 Hz clock: from just before the release to just after it reaches the net, the drawn puck's height
// (ft) and the goalie's clips each frame, against the spot and height the engine gave the shot.
// Server must be running (see vite.config.mjs) on R3D_PORT.
//
//   R3D_PORT=5181 node scripts/dev/render3d-harness/shot-height.mjs <outDir> [--seed=3] [--spots=topGlove,topBlocker]
//        [--ev=goal|save] [--n=3] [--every=0.05] [--pre=0.15] [--post=0.25] [--cam=endzone] [--crop=0.7] [--q=extra]
//
// Writes <outDir>/<ev>-<k>-f<NN>.png, <outDir>/strip.png (one row per shot) and <outDir>/shot-height.json.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const [outDir = 'shot-height', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = Number(flag('seed', 3)), n = Number(flag('n', 3)), every = Number(flag('every', 0.05))
const pre = Number(flag('pre', 0.15)), post = Number(flag('post', 0.25)), crop = Number(flag('crop', 0.7))
const spots = String(flag('spots', 'topGlove,topBlocker')).split(',')
const evType = String(flag('ev', 'goal'))
const cam = String(flag('cam', ''))
mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1320,820', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?seed=${seed}&engine=agent&model=owner&hud=0${cam ? `&cam=${cam}` : ''}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { const R = window.__r3d; R.renderer.setAnimationLoop(null); window.__c = 1000; window.__step = () => { window.__c += 1000 / 60; R.animLoop(window.__c) } })
// the shots: each on-goal shot whose outcome event (goal / save) carries one of the spots
const shots = await page.evaluate(({ spots, evType }) => {
  const s = window.__stream
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t)
  const out = []
  for (let i = 0; i < s.length; i++) {
    const e = s[i]
    if (e.type !== 'shot' || !spots.includes(e.spot)) continue
    for (let j = i + 1; j < s.length && j < i + 400; j++) {
      const f = s[j]
      if (f.type === 'goal' || f.type === 'save' || f.type === 'shot') {
        if (f.type === evType) out.push({ release: abs(e), arrive: abs(f), spot: e.spot, spotZ: e.spotZ, shotType: e.shotType, saveWith: f.saveWith ?? null, goalie: f.goalie ?? null })
        break
      }
    }
  }
  return out
}, { spots, evType })
console.log(`${shots.length} ${evType}s at ${spots.join('/')}; filming ${Math.min(n, shots.length)}`)
const rows = []
const log = []
for (let k = 0; k < Math.min(n, shots.length); k++) {
  const sh = shots[k]
  await page.evaluate((t0) => { const R = window.__r3d; R.seekFraction(Math.max(0, t0 - 2) / R.timeline.duration); R.setSpeed(1); R.play(); let g = 0; while (R.clockPos < t0 && g++ < 400) window.__step() }, sh.release - pre)
  const row = []
  const frames = []
  for (let t = sh.release - pre, i = 0; t <= sh.arrive + post + 1e-6; t += every, i++) {
    const m = await page.evaluate((t1) => {
      const R = window.__r3d
      let g = 0
      while (R.clockPos < t1 && g++ < 200) window.__step()
      const gl = [R.homeGoaliePose, R.awayGoaliePose].filter(Boolean)
      return { t: +R.clockPos.toFixed(3), puckY: +R.puckMesh.position.y.toFixed(2), snapZ: R.lastSnap?.puckZ ?? 0, goalieClips: gl.map((p) => [...(p.layer?.playing ?? [])]).flat() }
    }, t)
    frames.push({ u: +(t - sh.release).toFixed(2), ...m })
    const w = 1280 * crop, h = 720 * crop
    const p = join(outDir, `${evType}-${k}-f${String(i).padStart(2, '0')}.png`)
    await page.screenshot({ path: p, clip: { x: (1280 - w) / 2, y: (720 - h) / 2, width: w, height: h } })
    row.push(p)
  }
  rows.push(row)
  log.push({ ...sh, flightS: +(sh.arrive - sh.release).toFixed(3), maxPuckY: Math.max(...frames.map((f) => f.puckY)), frames })
  console.log(`#${k} ${sh.spot} z=${sh.spotZ} ${sh.shotType} flight ${(sh.arrive - sh.release).toFixed(2)} s; drawn puck max ${Math.max(...frames.map((f) => f.puckY)).toFixed(2)} ft; ${sh.saveWith ?? ''}`)
}
await b.close()
writeFileSync(join(outDir, 'shot-height.json'), JSON.stringify({ seed, spots, evType, errs, shots: log }, null, 1))
writeFileSync(join(outDir, 'rows.json'), JSON.stringify(rows))
const py = `import json,sys\nfrom PIL import Image\nrows=json.load(open(sys.argv[1]))\nims=[[Image.open(p) for p in r] for r in rows]\nw,h=ims[0][0].size\ns=0.4\nW=int(w*s);H=int(h*s)\nout=Image.new('RGB',(W*max(len(r) for r in ims),H*len(ims)))\nfor y,r in enumerate(ims):\n  for x,im in enumerate(r): out.paste(im.resize((W,H)),(x*W,y*H))\nout.save(sys.argv[2])`
writeFileSync(join(outDir, 'tile.py'), py)
if (rows.length) execFileSync('python', [join(outDir, 'tile.py'), join(outDir, 'rows.json'), join(outDir, 'strip.png')])
if (errs.length) console.log('page errors:', errs.slice(0, 3))
console.log('out', outDir)
