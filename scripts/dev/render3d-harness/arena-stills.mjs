// The building from fixed cameras (EA's framings and our own), at one frozen moment, for before / after sheets. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/arena-stills.mjs <outDir> [--at=400] [--views=wide,net,glass] [--w=1920]
//     [--ab=<js on R and `on`: a part switched off and on every 12 frames, its cost in the same minute>]
//     [--js=<name:js on R;;name:js>: every view once more after each, as <view>-<name>.png, at the same moment]
//     --perf=1: wall time and the graphics card's own time (gpu) and the processor's (cpu: our code and the draw calls, not the wait), ms: median, and the quietest tenth; on a busy PC only gpu is worth reading
//     [--q=<extra harness query>] [--perf=1] [--gl=<js run on the renderer R>] [--seed=3] [--goal=<s since a home goal, crowd only>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [outDir, ...flags] = process.argv.slice(2)
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
// position, look-at (ft), vertical field of view; null = the game's own broadcast camera
const VIEWS = {
  wide: null,
  net: [[95, 5.2, 6], [60, 3.6, -14], 38], // over the goalie's shoulder, up ice to the far boards
  netfar: [[95, 5.2, -5], [55, 4.2, 22], 38],
  glass: [[34, 5.4, 26], [52, 5.2, 43], 40], // a man celebrating in front of the far glass
  corner: [[62, 6, 14], [92, 5.4, 34], 42],
  end: [[70, 5, -4], [101, 5.6, 6], 42],
  bench: [[-14, 6.5, 24], [-30, 4.4, 46], 44],
  box: [[4, 6, -22], [-9, 4.6, -46], 44],
  rail: [[20, 4.6, 38.5], [70, 4.4, 41], 40], // along the boards
  bowl: [[-30, 9, -30], [40, 30, 60], 60],
  up: [[-70, 7, -14], [18, 48, 16], 62], // the scoreboard and the roof
  board: [[20, 24, -40], [0, 61, 0], 40],
  men: [[-8, 9, -22], [14, 3, 6], 24], // a few skaters close
  crowd: [[60, 8, 0], [60, 14, 60], 26],
  boxes: [[0, 40, -97], [0, 3, -47], 26], // the wide camera's look down on the backs of the penalty boxes
  lowwide: [[0, 31, -97], [0, 1, -8], 24], // the wide camera as low as it may go: over the near glass
  closeglass: 'man', // close on the man nearest the boards, the glass behind him
  feet: [[-14, 5, -16], [2, 1.2, 2], 26], // skates on the ice
  visitors: [[-20, 12, -8], [-72, 14, 50], 34], // the travelling fans' corner
  faces: [[52, 6.2, 34], [58, 5.6, 47], 26], // the first rows
  nearrows: [[28, 5.4, -16], [50, 4.8, -43], 42], // from the ice at the camera's own side: the rows behind the near boards
  ice: [[0, 4.5, -20], [18, 0, 20], 45],
}
const w = Number(f('w', 1920)), h = Math.round((w * 9) / 16)
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', `--window-size=${w + 20},${h + 100}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
})
const page = await browser.newPage({ viewport: { width: w, height: h } })
page.on('pageerror', (e) => console.log('page error', String(e)))
page.on('console', (m) => { if (m.type() === 'error' || /shader|WebGL/i.test(m.text())) console.log('console', m.text().slice(0, 2500)) })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=${w}&h=${h}&seed=${f('seed', 3)}&engine=agent&model=owner&${/(^|&)home=/.test(f('q', '')) ? '' : 'kits=1'}&cam=broadcast&style=tvBroadcast&blur=0&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
await page.evaluate(({ at, gl }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  R.adaptQuality = () => {}
  window.__clock = 1000
  window.__step = (k = 1) => { for (let i = 0; i < k; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
  if (gl) new Function('R', gl)(R)
  R.seekFraction(Math.max(0, at - 2.5) / window.__duration); R.setSpeed(1); R.play(); window.__step(60)
  for (let i = 0; i < 1800 && R.clockPos < at - 1 / 60; i++) window.__step(1)
  R.pause()
  window.__step(150) // (everybody settles, so looks taken one after the other show the same picture)
}, { at: Number(f('at', 400)), gl: f('gl', '') })
const looks = f('js', '') ? f('js').split(';;').map((s) => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)]) : [['', '']]
for (const [look, js] of looks) for (const v of f('views', Object.keys(VIEWS).join()).split(',')) {
  const r = await page.evaluate(async ({ cam, perf, goal, ab, js }) => {
    const R = window.__r3d, C = R.camera
    if (js) new Function('R', js)(R)
    if (goal !== null) R.sinceGoal = goal
    if (cam === 'man') {
      const out = (p) => Math.max(Math.abs(p.worldX.pos) - 100, Math.abs(p.worldZ.pos) - 42.5)
      const p = R.allPoses().filter((q) => q.rig.visible && q.mode === 'play' && !q.rig.goalie).sort((a, b) => out(b) - out(a))[0], x = p.worldX.pos, z = p.worldZ.pos
      const side = Math.abs(x) - 100 > Math.abs(z) - 42.5, s = Math.sign(side ? x : z)
      cam = [side ? [x - s * 9, 5.4, z + 2] : [x + 2, 5.4, z - s * 9], [x, 4.6, z], 34]
    }
    R.updateCamera = cam ? () => { C.position.set(...cam[0]); C.up.set(0, 1, 0); C.fov = cam[2]; C.lookAt(...cam[1]); C.updateProjectionMatrix(); C.updateMatrixWorld() } : Object.getPrototypeOf(R).updateCamera
    if (R.lensPass) { R.lensPass.enabled = false; R.focusLens = () => {} }
    window.__step(8)
    const b64 = R.renderer.domElement.toDataURL('image/png').split(',')[1]
    let ms = null
    if (perf) {
      const gl = R.renderer.getContext(), px = new Uint8Array(4), a = [], c = []
      for (let i = 0; i < 160; i++) { const t0 = performance.now(); window.__step(1); c.push(performance.now() - t0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t0) }
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), side = ab ? new Function('R', 'on', ab) : null, q = []
      for (let i = 0; ext && i < 288; i++) {
        const on = Math.floor(i / 12) % 2 === 0
        if (side && i % 12 === 0) side(R, on)
        const t = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, t); window.__step(1); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        if (i % 12 > 2) q.push([on, t])
        if (i % 24 === 23) await new Promise((r) => setTimeout(r, 5))
      }
      if (side) side(R, true)
      await new Promise((r) => setTimeout(r, 200))
      const gpu = (on) => { const v = q.filter((x) => x[0] === on && gl.getQueryParameter(x[1], gl.QUERY_RESULT_AVAILABLE)).map((x) => gl.getQueryParameter(x[1], gl.QUERY_RESULT) / 1e6).sort((x, y) => x - y); return v.length ? [+v[v.length >> 1].toFixed(2), +v[Math.floor(v.length / 10)].toFixed(2)] : null }
      a.sort((x, y) => x - y); c.sort((x, y) => x - y); ms = { cpu: [+c[80].toFixed(2), +c[16].toFixed(2)], gpu: gpu(true), ...(side ? { gpuOff: gpu(false) } : {}), p50: +a[80].toFixed(2), p90: +a[144].toFixed(2), calls: R.renderer.info.render.calls, tris: R.renderer.info.render.triangles }
    }
    return { b64, ms }
  }, { js, cam: VIEWS[v], perf: f('perf', '0') === '1', ab: f('ab', ''), goal: f('goal', '') === '' ? null : Number(f('goal')) })
  writeFileSync(join(outDir, `${v}${look ? '-' + look : ''}.png`), Buffer.from(r.b64, 'base64'))
  console.log(v, r.ms ? JSON.stringify(r.ms) : '')
}
await browser.close()
