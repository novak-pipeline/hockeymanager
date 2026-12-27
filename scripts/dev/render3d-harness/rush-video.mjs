// One rush twice in a silent video: from the broadcast camera, then followed close beside the puck, for judging player models in motion.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/rush-video.mjs <out.mp4> [--seed=3] [--goal=0] [--from=-6.5] [--secs=6.5] [--q=skater=new&teams=both] [--list=1]
// Drawn frame by frame on a fixed clock at 30 fps. --list=1 prints the passes and shots before each goal, to pick one.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const W = 1920, H = 1080, fps = 30, secs = Number(opt('secs', 6.5))
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
p.on('console', (m) => /not loaded|Shader/.test(m.text()) && console.log(m.text().slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=${opt('style', 'arenaLights')}&cam=broadcast&blur=0&${opt('q', 'skater=new&teams=both')}`)
await p.waitForFunction(() => '__r3d' in window && '__stream' in window && window.__duration > 0, null, { timeout: 120000 })
await p.waitForTimeout(3000)
const goals = await p.evaluate(() => {
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t), s = window.__stream
  return s.filter((e) => e.type === 'goal').map((g) => ({ t: abs(g), before: s.filter((e) => ['pass', 'shot', 'deke', 'save'].includes(e.type) && abs(e) > abs(g) - 9 && abs(e) <= abs(g)).map((e) => `${e.type}${(abs(e) - abs(g)).toFixed(1)}`) }))
})
if (opt('list', '')) { goals.forEach((g, i) => console.log(i, g.t.toFixed(1), g.before.join(' '))); await b.close(); process.exit() }
const from = goals[Number(opt('goal', 0))].t + Number(opt('from', -6.5))
await p.evaluate(({ from, fps, W, H }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), real = R.composer.render.bind(R.composer), cam = R.camera, V = cam.position.constructor, look = new V(), at = new V()
  window.__start = () => { R.seekFraction((from - 2) / window.__duration); R.play(); R.composer.render = () => {}; while (R.clockPos < from) R.animLoop((now += 1000 / fps)); R.ownerAtlasUp?.flush(); window.__set = false }
  window.__next = (n, close) => {
    const out = []
    for (let i = 0; i < n; i++) {
      R.composer.render = (dt) => {
        if (!close) return real(dt)
        const lens = R.lensPass?.enabled, keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov], q = R.puckMesh.position
        if (R.lensPass) R.lensPass.enabled = false
        // beside the puck, on the camera side of the ice, a stride ahead of the play
        const k = window.__set ? 0.09 : 1; window.__set = true
        look.lerp(new V(q.x, 3.1, q.z), k); at.lerp(new V(q.x + Math.sign(q.x || 1) * 5, 5.4, q.z + (q.z > 18 ? -15 : 15)), k * 0.8 + (k === 1 ? 0.2 : 0))
        cam.position.copy(at); cam.fov = 40; cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
        const ppf = H / 2 / Math.tan((cam.fov * Math.PI) / 360); for (const m of [...R.homePoses, ...R.awayPoses]) if (m.rig.visible) m.rig.syncStick(cam, ppf)
        R.scene.updateMatrixWorld(true); real(dt)
        cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.updateProjectionMatrix(); if (R.lensPass) R.lensPass.enabled = lens
      }
      R.animLoop((now += 1000 / fps)); g.drawImage(R.renderer.domElement, 0, 0, W, H); out.push(c.toDataURL('image/jpeg', 0.93).slice(23))
    }
    return out
  }
}, { from, fps, W, H })
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'fast', args[0]], { stdio: ['pipe', 'inherit', 'inherit'] })
for (const close of [false, true]) {
  await p.evaluate(() => window.__start())
  for (let i = 0, N = Math.round(secs * fps); i < N; i += 10) for (const x of await p.evaluate(([n, c]) => window.__next(n, c), [Math.min(10, N - i), close])) if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s))
}
ff.stdin.end(); await new Promise((s) => ff.on('close', s)); await b.close(); console.log('wrote', args[0])
