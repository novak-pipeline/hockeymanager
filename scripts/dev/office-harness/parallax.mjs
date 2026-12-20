// Parallax check for the window (docs/OFFICE-10X-PLAN.md P3 done-bar), headless, measured on pixels.
//   node scripts/dev/office-harness/parallax.mjs --out=<dir> [--port=5197] [--shift=0.5]
// For the arena window and the Phase 1 matte: render the hero shot, slide the eye sideways by --shift
// metres (same heading), render again, and measure how far image patches around four arena landmarks
// actually moved (block matching on the two frames, python + numpy in parallax_measure.py). A view with
// depth moves near things more than far things; a painted backdrop moves everything alike.
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const out = args.out
const port = Number(args.port || 5197), shift = Number(args.shift || 0.5), W = 1280, H = 720
if (!out) { console.error('need --out=<dir>'); process.exit(2) }
await mkdir(out, { recursive: true })
// arena landmarks (feet) down the rink's long axis, far to near: the far end's ribbon board, the far goal,
// centre ice, the near blue line (the crowd is camera-facing impostors: no good for block matching)
const MARKS = { farRibbon: [170.8, 35.7, 0], farGoal: [89, 3, 0], centreIce: [0, 0, 0], nearBlue: [-25, 0, 0] }
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
})
const result = {}
let pts = null
for (const mode of ['arena', 'matte']) {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()) })
  await page.goto(`http://localhost:${port}/?clean=1&manual=1&w=${W}&h=${H}&view=${mode}`)
  await page.waitForFunction(() => window.__office?.ready, null, { timeout: 180000 })
  const frames = []
  for (const k of [0, 1]) {
    const r = await page.evaluate(({ k, shift, marks }) => {
      const o = window.__office, v = o.viewer
      // a test eye standing at the glass between two mullions, looking straight down the ice (the hero
      // shot's eye height and lens): nothing of the room in front of the landmarks
      const s = { pos: [-0.8, 1.62, -2.4], target: [-0.8, 1.2, -8], fov: v.shots.hero.fov }
      const d = k * shift
      const pos = [s.pos[0] + d, s.pos[1], s.pos[2]]
      const target = [s.target[0] + d, s.target[1], s.target[2]]
      v.setCamera({ pos, target, fov: s.fov })
      v.frame(0); v.frame(0)
      const proj = {}
      for (const [name, p] of Object.entries(marks)) proj[name] = v.arenaPointOnScreen(p)
      return { proj }
    }, { k, shift, marks: MARKS })
    // read the canvas in its own task, as shoot.mjs does (same-task reads can come back empty)
    r.png = await page.evaluate(() => window.__office.grab().split(',')[1])
    const file = join(out, `${mode}_${k}.png`)
    await writeFile(file, Buffer.from(r.png, 'base64'))
    frames.push({ file, proj: r.proj })
  }
  if (mode === 'arena') pts = frames.map((f) => f.proj)
  result[mode] = frames.map((f) => f.file)
  await page.close()
}
await browser.close()
const spec = { shift, marks: Object.keys(MARKS), predicted: Object.fromEntries(Object.keys(MARKS).map((m) => [m, pts ? [pts[0][m], pts[1][m]] : null])), frames: result }
await writeFile(join(out, 'parallax.json'), JSON.stringify(spec, null, 1))
const py = spawnSync(process.env.PYTHON || 'python', ['-I', join(here, 'parallax_measure.py'), join(out, 'parallax.json')], { encoding: 'utf8' })
process.stdout.write(py.stdout || '')
process.stderr.write(py.stderr || '')
