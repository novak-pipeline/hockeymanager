// Clips of our match for docs/3D-EA-STUDY.md, drawn frame by frame on a fixed clock at real speed. Silent.
//   R3D_PORT=5196 node scripts/dev/render3d-harness/ea-study-record.mjs outdir jobs.json
// jobs: [{"name","seed","from","secs","style","cam","replay":{"at","mode","speed"},"rig":{...},"tripod":[0,40,-97]}]; <name>.cam.json holds the camera per frame.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
const [dir, file] = process.argv.slice(2)
const jobs = JSON.parse(await readFile(file, 'utf8'))
const W = 1920, H = 1080, fps = 30
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
for (const j of jobs) {
  const page = await b.newPage({ viewport: { width: W, height: H } })
  await page.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  // "tripod": [x, y, z] tries the wide camera from one fixed stand that only pans, tilts and zooms. The page gets a changed copy; the game's file is not touched.
  if (j.tripod) await page.route(/camera\/broadcast\.ts/, async (route) => {
    const res = await route.fetch(), T = JSON.stringify(j.tripod)
    let body = await res.text()
    const swap = (from, to) => { if (!from.test(body)) throw new Error('tripod: broadcast.ts has changed'); body = body.replace(from, to) }
    swap(/(function broadcastPose\([^{]*\{)/, `$1 { const [X, Y, Z] = ${T}, D = Math.hypot(lx - X, Y, lz - Z), h = Math.atan(width / 2 / D); return { px: X, py: Y, pz: Z, lx, ly: 0, lz, fov: Math.max(minVfov, (2 * Math.atan(Math.tan(h) / Math.max(0.5, aspect)) * 180) / Math.PI) } }`)
    swap(/(function lzFloor\([^{]*\{)/, `$1 { const [, Y, Z] = ${T}, half = (broadcastPose(0, 0, width, boom, aspect, minVfov).fov * Math.PI) / 360; return Z + Y / Math.tan(Math.max(0.12, Math.atan(Y / (edgeZ - Z)) - half)) }`)
    await route.fulfill({ response: res, body })
  })
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5196}/?hud=0&w=${W}&h=${H}&seed=${j.seed}&engine=agent&model=owner&kits=1&style=${j.style ?? 'arenaLights'}&cam=${j.cam ?? 'director'}&cuts=normal${j.q ?? ''}`)
  await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  // "rig" tries other wide-camera settings in this page only (the game's file is not touched)
  await page.evaluate(async ({ j, W, H, fps }) => {
    if (j.rig) Object.assign((await import(performance.getEntriesByType('resource').find((e) => /camera\/broadcast\.ts/.test(e.name)).name)).BROADCAST_RIG, j.rig)
    const r = window.__r3d, dur = window.__duration
    r.renderer.setAnimationLoop(null); r.adaptQuality = () => {}
    let now = performance.now(); performance.now = () => now
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d'), real = r.composer.render.bind(r.composer)
    if (j.replay) { r.setReplay(j.replay.at, { mode: j.replay.mode, net: j.replay.net, side: j.replay.side }); r.setSpeed(j.replay.speed ?? 0.6) }
    r.seekFraction(Math.max(0, j.from - (j.replay ? 0.5 : 3)) / dur); r.play()
    const step = (draw) => {
      const seg = window.__fullPlan.find((s) => r.clockPos >= s.fromAbsT && r.clockPos < s.toAbsT)
      if (!j.replay && seg && seg.speed > 5) { r.seekFraction((seg.toAbsT + 0.001) / dur); r.play() }
      r.composer.render = draw ? real : () => {}
      r.animLoop((now += 1000 / fps))
    }
    while (r.clockPos < j.from) step(false)
    window.__cam = []
    window.__next = (n) => {
      const out = []
      for (let i = 0; i < n; i++) {
        step(true)
        g.drawImage(r.renderer.domElement, 0, 0, W, H)
        const L = document.querySelectorAll('canvas')[1]
        if (L && !j.replay) g.drawImage(L, 0, 0, W, H)
        out.push(c.toDataURL('image/jpeg', 0.93).slice(23))
        const p = r.camera.position, q = r.puckMesh.position, V = p.constructor, f = r.camera.getWorldDirection(new V())
        const v = new V(q.x, q.y, q.z).project(r.camera)
        let men = 0
        for (const m of [...r.homePoses, ...r.awayPoses]) if (m.rig.visible && m.mode !== 'idle') { const n = new V(m.worldX.pos, 3, m.worldZ.pos).project(r.camera); if (n.z < 1 && Math.abs(n.x) < 0.98 && Math.abs(n.y) < 0.98) men++ }
        window.__cam.push([+r.clockPos.toFixed(2), +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +((Math.asin(-f.y) * 180) / Math.PI).toFixed(1), +((Math.atan2(f.x, Math.abs(f.z)) * 180) / Math.PI).toFixed(1), +r.camera.fov.toFixed(1), +v.x.toFixed(2), +v.y.toFixed(2), men, r.directorNow()?.cam ?? 'home', r.deadAt(r.clockPos) !== null ? 1 : 0])
      }
      return out
    }
  }, { j, W, H, fps })
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'fast', `${dir}/${j.name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  const N = Math.round(j.secs * fps)
  for (let i = 0; i < N; i += 15) for (const x of await page.evaluate((n) => window.__next(n), Math.min(15, N - i))) if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s))
  ff.stdin.end()
  await new Promise((s) => ff.on('close', s))
  await writeFile(`${dir}/${j.name}.cam.json`, JSON.stringify(await page.evaluate(() => window.__cam)))
  await page.close()
  console.log('wrote', j.name)
}
await b.close()
