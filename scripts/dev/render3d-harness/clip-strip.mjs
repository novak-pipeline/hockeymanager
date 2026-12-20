// Clip strip (the animator's pose-and-check loop on the REAL renderer): one
// authored clip frozen at each of a list of frames on one skater, drawn alone
// from the side and from the front, so a key can be compared with its reference
// frame. Server must be running (see vite.config.mjs), e.g. on R3D_PORT=5183.
//
//   node scripts/dev/render3d-harness/clip-strip.mjs <outDir> --clip=shot_wrist [--frames=0,3,6,9]
//        [--views=90,20] [--model=owner] [--seed=3] [--t=0.3] [--who=home:0] [--dist=13] [--h=3.5]
//
// Writes <outDir>/<clip>-az<A>-f<NN>.png (frames are clip frames at 30 fps).
// Tile with: python scripts/dev/render3d-harness/clip-strip-tile.py <outDir> <clip>
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [outDir = 'clip-strip', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const clip = String(flag('clip', 'shot_wrist'))
const frames = String(flag('frames', '0,3,6,9,12,15,18,21')).split(',').map(Number)
const views = String(flag('views', '90,20')).split(',').map(Number)
const model = String(flag('model', 'owner')), seed = Number(flag('seed', 3)), t = Number(flag('t', 0.3))
const [team, idx] = String(flag('who', 'home:0')).split(':')
const dist = Number(flag('dist', 13)), camH = Number(flag('h', 3.5))
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1000,800', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=900&h=700&seed=${seed}&engine=agent&model=${model}&t=${t}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)

for (const f of frames) {
  for (const az of views) {
    const ok = await page.evaluate(async ({ team, idx, clip, at, az, dist, camH }) => {
      const R = window.__r3d
      const list = team === 'home' ? R.homePoses : R.awayPoses
      const p = list.filter((x) => x.rig.visible && x.mode !== 'idle')[Number(idx)]
      if (!p) return false
      for (const o of [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose]) {
        o.rig.mesh.visible = o === p
        if (o.labelSprite) o.labelSprite.visible = false
      }
      const a = p.angle + (az * Math.PI) / 180
      R.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * dist, py: camH, pz: p.worldZ.pos + Math.cos(a) * dist, lx: p.worldX.pos, ly: 3, lz: p.worldZ.pos, fov: 30 })
      const played = R.debugClip(team, list.indexOf(p), clip, at, true)
      // let the smoothed hold settle on the frozen pose
      for (let i = 0; i < 40; i++) await new Promise((r) => requestAnimationFrame(r))
      return played
    }, { team, idx, clip, at: f / 30, az, dist, camH })
    if (!ok) { console.log('could not play', clip); await browser.close(); process.exit(1) }
    await page.screenshot({ path: join(outDir, `${clip}-az${az}-f${String(f).padStart(2, '0')}.png`) })
  }
}
if (errs.length) console.log('errors', errs.slice(0, 3).join('\n'))
await browser.close()
console.log('frames', frames.length * views.length, outDir)
