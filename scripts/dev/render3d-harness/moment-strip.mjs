// Moment strip: what the viewer sees (default broadcast camera, arena, owner model) around given game moments,
// stepped on a fixed 60 Hz clock: for each time in --t, frames from --pre s before to --post s after, every
// --every s, saved as <outDir>/m<k>-f<NN>.png and tiled one row per moment into <outDir>/strip.png (system Python +
// Pillow). For before / after judging of a fix (pass the old behaviour with --q).
//   R3D_PORT=5203 node scripts/dev/render3d-harness/moment-strip.mjs <outDir> --seed=5 --t=559.5,1140 [--pre=0.6]
//        [--post=0.8] [--every=0.2] [--crop=0.6] [--ties=N] [--q=extra&query]
// --crop keeps the middle fraction of each frame (the broadcast camera frames the play in the middle).
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const [outDir = 'moment-strip', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = Number(flag('seed', 5)), pre = Number(flag('pre', 0.6)), post = Number(flag('post', 0.8)), every = Number(flag('every', 0.2)), crop = Number(flag('crop', 0.6))
let ts = String(flag('t', '')).split(',').filter(Boolean).map(Number)
mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1320,820', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5203}/?seed=${seed}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(2500)
await page.evaluate(() => { const R = window.__r3d; R.renderer.setAnimationLoop(null); window.__c = 1000; window.__step = () => { window.__c += 1000 / 60; R.animLoop(window.__c) } })
// --ties=N: the first N net-front tie-ups of the game (the engine's battle kind netFront), from 0.4 s into each
if (Number(flag('ties', 0)) > 0) ts = await page.evaluate((n) => window.__stream.filter((e) => e.type === 'battle' && e.kind === 'netFront').slice(0, n).map((e) => (e.playT ?? 0) + 0.4), Number(flag('ties', 0)))
const rows = []
for (let k = 0; k < ts.length; k++) {
  const t = ts[k]
  await page.evaluate((t0) => { const R = window.__r3d; R.seekFraction(Math.max(0, t0 - 2) / R.timeline.duration); R.setSpeed(1); R.play(); let g = 0; while (R.clockPos < t0 && g++ < 400) window.__step() }, t - pre)
  const row = []
  for (let u = -pre, i = 0; u <= post + 1e-6; u += every, i++) {
    await page.evaluate((t1) => { const R = window.__r3d; let g = 0; while (R.clockPos < t1 && g++ < 200) window.__step() }, t + u)
    const w = 1280 * crop, h = 720 * crop
    const p = join(outDir, `m${k}-f${String(i).padStart(2, '0')}.png`)
    await page.screenshot({ path: p, clip: { x: (1280 - w) / 2, y: (720 - h) / 2, width: w, height: h } })
    row.push(p)
  }
  rows.push(row)
}
await b.close()
writeFileSync(join(outDir, 'rows.json'), JSON.stringify(rows))
const py = `import json,sys\nfrom PIL import Image\nrows=json.load(open(sys.argv[1]))\nims=[[Image.open(p) for p in r] for r in rows]\nw,h=ims[0][0].size\ns=0.5\nW=int(w*s);H=int(h*s)\nout=Image.new('RGB',(W*max(len(r) for r in ims),H*len(ims)))\nfor y,r in enumerate(ims):\n  for x,im in enumerate(r): out.paste(im.resize((W,H)),(x*W,y*H))\nout.save(sys.argv[2])`
writeFileSync(join(outDir, 'tile.py'), py)
execFileSync('python', [join(outDir, 'tile.py'), join(outDir, 'rows.json'), join(outDir, 'strip.png')])
console.log('strip', join(outDir, 'strip.png'))
