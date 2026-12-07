// Fight strip: a fight frozen at chosen moments on the real renderer (fixed 60 Hz clock), from a
// camera square to the pair: the pose-and-check loop for src/render3d/fightPose.ts.
// Server must be running on R3D_PORT.
//   R3D_PORT=5191 node scripts/dev/render3d-harness/fight-strip.mjs <outDir> [--seed=4] [--fight=0]
//        [--from=4.5 --to=8 --every=0.25 | --taus=5.2,5.27,5.4] [--view=side|front|top|high] [--dist=13] [--h=4.6]
//        [--fov=28] [--ly=3.7] [--solo=1] [--model=owner] [--q=fightpose=0] [--w=640 --h2=480] [--cols=6]
// Writes f-NN.png per moment and prints the ffmpeg line that tiles them. `--view=side` looks along
// the rink-side normal of the pair's line (both men in profile), `front` down the line from behind
// the away man, `top` straight down, `high` the side view from 12 ft up.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? 'fight-strip'
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = Number(flag('seed', 4)), fi = Number(flag('fight', 0))
const taus = flag('taus', null)
  ? String(flag('taus')).split(',').map(Number)
  : (() => { const o = []; const a = Number(flag('from', 4.5)), b = Number(flag('to', 8)), e = Number(flag('every', 0.25)); for (let t = a; t <= b + 1e-9; t += e) o.push(+t.toFixed(3)); return o })()
const view = String(flag('view', 'side')), dist = Number(flag('dist', 13)), camH = Number(flag('h', 4.6)), fov = Number(flag('fov', 28))
const solo = flag('solo', '1') !== '0'
const lookY = Number(flag('ly', 3.7))
const W = Number(flag('w', 640)), H = Number(flag('h2', 480)), cols = Number(flag('cols', 6))
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', `--window-size=${W + 40},${H + 120}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  await page.addInitScript(() => { let r; Object.defineProperty(window, '__r3d', { configurable: true, get: () => r, set: (v) => { r = v; queueMicrotask(() => v?.renderer?.setAnimationLoop(null)) } }) })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=${W}&h=${H}&seed=${seed}&engine=agent&model=${flag('model', 'owner')}${flag('q', '') ? '&' + flag('q', '') : ''}`)
  await page.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
  await page.waitForTimeout(500)
  const info = await page.evaluate(({ fi, t0 }) => {
    const R = window.__r3d
    const f = R.fights[fi]
    if (!f) return null
    R.renderer.setAnimationLoop(null)
    window.__clock = 1000
    window.__step = () => { window.__clock += 1000 / 60; R.animLoop(window.__clock) }
    R.seekFraction(Math.max(0, f.absT + t0 - 2.5) / window.__duration)
    R.setSpeed(1)
    R.play()
    return { absT: f.absT, beats: f.beats }
  }, { fi, t0: taus[0] })
  if (!info) throw new Error(`seed ${seed} has no fight #${fi}`)
  const log = []
  for (let k = 0; k < taus.length; k++) {
    const m = await page.evaluate(({ fi, tau, view, dist, camH, fov, solo, lookY }) => {
      const R = window.__r3d
      const f = R.fights[fi]
      for (let i = 0; i < 6000 && R.clockPos < f.absT + tau - 1e-6; i++) window.__step()
      const all = [...R.homePoses, ...R.awayPoses]
      const h = all.find((p) => p.playerId === f.home && p.rig.visible), a = all.find((p) => p.playerId === f.away && p.rig.visible)
      if (!h || !a) return null
      if (solo) {
        for (const p of [...all, R.homeGoaliePose, R.awayGoaliePose, R.linesman, R.linesman2]) if (p && p !== h && p !== a) p.rig.mesh.visible = false
      }
      const hx = h.rig.root.position.x, hz = h.rig.root.position.z, ax = a.rig.root.position.x, az = a.rig.root.position.z
      const mx = (hx + ax) / 2, mz = (hz + az) / 2
      let ux = hx - ax, uz = hz - az
      const d = Math.hypot(ux, uz) || 1
      ux /= d; uz /= d
      // the normal on the camera side of the ice (-z)
      let nx = -uz, nz = ux
      if (nz > 0) { nx = -nx; nz = -nz }
      const cam = view === 'front' ? { px: mx - ux * dist, py: camH, pz: mz - uz * dist }
        : view === 'top' ? { px: mx + nx * 0.01, py: dist + 6, pz: mz + nz * 0.01 }
        : view === 'high' ? { px: mx + nx * dist * 0.7, py: 12, pz: mz + nz * dist * 0.7 }
        : { px: mx + nx * dist, py: camH, pz: mz + nz * dist }
      R.setDebugCamera({ ...cam, lx: mx, ly: view === 'top' ? 0 : lookY, lz: mz, fov })
      // one more frame at the same game time so the camera is the one asked for
      const sp = R.speed
      R.pause(); window.__step(); R.play(); R.setSpeed(sp)
      return { tau: +(R.clockPos - f.absT).toFixed(3), gap: +d.toFixed(2), dbg: R.fightSolver ? JSON.parse(JSON.stringify(R.fightSolver.debug)) : null }
    }, { fi, tau: taus[k], view, dist, camH, fov, solo, lookY })
    if (!m) { console.log(`tau ${taus[k]}: fighters not on the ice`); continue }
    await page.waitForTimeout(40)
    await page.screenshot({ path: join(outDir, `f-${String(k).padStart(2, '0')}.png`) })
    log.push(m)
  }
  writeFileSync(join(outDir, 'strip.json'), JSON.stringify({ seed, fight: fi, view, beats: info.beats, frames: log }, null, 1))
  if (errs.length) console.log('page errors:', errs.slice(0, 5))
  const rows = Math.ceil(log.length / cols)
  const sheet = join(outDir, `sheet-${view}.png`)
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-start_number', '0', '-i', join(outDir, 'f-%02d.png'), '-vf', `tile=${cols}x${rows}`, '-frames:v', '1', sheet])
    console.log(`sheet: ${sheet}  (${log.length} frames, tau ${log[0]?.tau}..${log[log.length - 1]?.tau})`)
  } catch (e) {
    console.log('ffmpeg tile failed:', String(e).slice(0, 200))
  }
} finally {
  await browser.close()
}
