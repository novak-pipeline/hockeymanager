// Clip lint on the runtime clips (src/render3d/clipLint.ts; docs/3D-ANIM-HANDOFF.md "Animation smoothness"):
// every clip the harness's skater and goalie rigs carry (owner model by default), as the renderer samples it:
// entry / exit vs neutral, peak joint acceleration, foot skid, hand-path kinks, elbow range, hands vs shaft.
// Ranked worst first.
//   R3D_PORT=5203 node scripts/dev/render3d-harness/clip-lint.mjs [--model=owner] [--out=<dir>] [--only=<text>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const model = flag('model', 'owner'), out = flag('out', null), only = flag('only', null)
const port = process.env.R3D_PORT ?? 5203
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..').replace(/\\/g, '/')
const fs = (p) => `/@fs/${encodeURI(repo)}/src/render3d/${p}`

const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=640&h=360&seed=3&engine=agent&model=${model}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1000)
const res = await page.evaluate(async ({ lintUrl, catUrl, only }) => {
  const L = await import(lintUrl)
  const { CLIPS } = await import(catUrl)
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  const rows = []
  const sets = [['skater', R.homePoses.find((p) => p.layer)], ['goalie', R.homeGoaliePose]]
  for (const [who, p] of sets) {
    if (!p?.layer) continue
    const clips = p.layer.clips
    const off = p.rig.restOff
    const palm = { L: [p.rig.gripPalm.L.x, p.rig.gripPalm.L.y, p.rig.gripPalm.L.z], R: [p.rig.gripPalm.R.x, p.rig.gripPalm.R.y, p.rig.gripPalm.R.z] }
    const hold = clips.get('hold_two') ?? clips.get('hold_carry') ?? null
    const glide = clips.get('skate_glide') ?? clips.get('skate_stride') ?? null
    const neutral = L.neutralOf(who === 'skater' ? hold : null, who === 'skater' ? glide : null, off)
    for (const [name, clip] of clips) {
      const meta = CLIPS[name]
      if (!meta || (only && !name.includes(only))) continue
      if (!!meta.goalie !== (who === 'goalie')) continue
      rows.push({ who, ...L.lintClip({ clip, meta, restOff: off, palm, neutral }) })
    }
  }
  rows.sort((a, c) => c.badness - a.badness)
  return { rows, text: L.formatLint(rows) }
}, { lintUrl: fs('clipLint.ts'), catUrl: fs('animCatalog.ts'), only })
console.log(`clip lint, model ${model}: ${res.rows.length} clips, ${res.rows.filter((r) => r.flags.length === 0).length} clean`)
console.log(res.text)
if (errs.length) console.log('page errors:', errs.slice(0, 5))
if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, `clip-lint-${model}.json`), JSON.stringify(res.rows, null, 1)) }
await b.close()
