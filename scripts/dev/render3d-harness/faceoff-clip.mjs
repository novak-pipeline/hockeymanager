// A silent clip of faceoffs at different dots, stepped on a fixed clock (no dropped frames whatever the machine is
// doing): each from the set to a second and a half after the drop, slowed through the drop. Frames go straight to
// ffmpeg. Shots: bc = the broadcast camera, close = ice level beside the dot, low = from the end, over = overhead,
// wing = the hash marks, eyes = the dropping linesman's helmet (the viewer's own helmet camera).
//   R3D_PORT=5301 node scripts/dev/render3d-harness/faceoff-clip.mjs <out.mp4> [--seed=3] [--cuts=0:bc,1:close,4:eyes,5:low] [--slow=0.5] [--q=extra]
// (a cut is <faceoff number in the game>:<shot>; the numbers are faceoff-probe's #)
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
const [out, ...args] = process.argv.slice(2)
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5301}/?hud=0&w=1280&h=720&pace=1&style=arenaLights&seed=${flag('seed', 3)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 240000 })
await page.waitForTimeout(1500)
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'mjpeg', '-framerate', '30', '-i', '-', '-an', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] })
let n = 0
for (const cut of flag('cuts', '0:bc,1:close,4:eyes,5:low').split(',')) {
  const [i, shot] = cut.split(':')
  await page.evaluate(({ i, shot }) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null)
    const f = R.faceoffs[i]
    R.setDebugCamera(null)
    R.setCamera(shot === 'eyes' ? 'helmet' : 'broadcast')
    if (shot === 'eyes') R.setHelmetPlayer('linesman')
    R.seekFraction(Math.max(0, f.t - 6) / window.__duration); R.setSpeed(1); R.play()
    let c = performance.now()
    window.__step = (dt) => { c += dt * 1000; R.animLoop(c) }
    while (R.clockPos < f.t - 2.1) window.__step(1 / 60)
    const sg = f.z < 0 ? -1 : 1
    const cam = { close: [f.x + 1.5, 4.6, f.z - sg * 11, f.x, 2.3, f.z, 38], low: [f.x + (f.x >= 0 ? 15 : -15), 2.6, f.z - sg * 3, f.x, 2.4, f.z, 45], over: [f.x, 34, f.z + 0.01, f.x, 0, f.z, 50], wing: [f.x + 1, 5, f.z - sg * 5.5, f.x, 2.2, f.z - sg * 16.5, 45] }[shot]
    if (cam) { const [px, py, pz, lx, ly, lz, fov] = cam; R.setDebugCamera({ px, py, pz, lx, ly, lz, fov }) }
    window.__fo = f.t
  }, { i: Number(i), shot })
  for (;;) {
    const jpg = await page.evaluate((slow) => {
      const R = window.__r3d
      const u = R.clockPos - window.__fo
      if (u > 1.5) return null
      // two renderer steps a picture: the pose springs see the same clock as the viewer's 60 a second
      const k = u > -0.5 && u < 0.8 ? slow : 1
      R.setSpeed(k)
      window.__step(1 / 60); window.__step(1 / 60)
      return R.renderer.domElement.toDataURL('image/jpeg', 0.92)
    }, Number(flag('slow', 0.5)))
    if (!jpg) break
    if (!ff.stdin.write(Buffer.from(jpg.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r))
    n++
  }
}
ff.stdin.end()
await new Promise((r) => ff.on('close', r))
await b.close()
console.log(`wrote ${out}: ${(n / 30).toFixed(1)} s`)
