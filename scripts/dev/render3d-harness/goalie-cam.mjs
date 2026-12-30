// The goalie, watched: one stretch of play from behind his net, from in front of him, from the side or from the wide camera,
// as a sheet of frames and / or a silent video. Drawn on a fixed clock, one browser. Tiles left to right, top to bottom.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/goalie-cam.mjs <out-without-extension> --at=82 [--from=-2] [--secs=4] [--cams=behind,wide]
//     [--every=0.2] [--cols=5] [--tile=480] [--video=1] [--fps=30] [--seed=3] [--end=auto|1|-1] [--q=<harness query>] [--style=tvBroadcast]
//   --list=1: every save and goal with its time, what he stopped it with, how far he came across, and what led to it.
//   Videos are heavy: only with K:/Hockey Game/build/render-lock taken (stop if mkdir fails).
//   --acts=1: everything the planner has either goalie do (pokes, stops, life between whistles too).
//   --clip=three:494.4:2.5,wide:494.4:1.8: camera, from, seconds; the parts cut together into one silent video.
//   --cut=0: nobody is cut away (for a clip somebody else will watch).
//   --at=a,b,c with several times: <out>-<time>.jpg each.  --js=<code run on the renderer R once loaded>
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const out = args[0], W = 1920, H = 1080, fps = Number(opt('fps', 30)), secs = Number(opt('secs', 4)), every = Number(opt('every', 0.2)), cols = Number(opt('cols', 5)), tile = Number(opt('tile', 480))
if (out && !out.startsWith('--')) mkdirSync(dirname(out), { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 600)))
p.on('console', (m) => /not loaded|Shader|goalie/i.test(m.text()) && console.log(m.text().slice(0, 400)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=${opt('style', 'tvBroadcast')}&cam=broadcast&blur=0&${opt('q', '')}`)
await p.waitForFunction(() => '__r3d' in window && '__stream' in window && window.__duration > 0, null, { timeout: 180000 })
if (opt('acts', '')) {
  // what the planner has him do besides saves (goalie/night.ts): pokes, pucks stopped behind the net, life between whistles
  const rows = await p.evaluate(() => { const R = window.__r3d; return ['home', 'away'].flatMap((q) => (R.nightOf(q)?.acts ?? []).map((a) => [a.t, `${a.t.toFixed(1)} ${q} ${a.what} ${a.how}`])).sort((a, b) => a[0] - b[0]).map((r) => r[1]) })
  console.log(rows.join('\n'))
  await b.close(); process.exit(0)
}
if (opt('list', '')) {
  const rows = await p.evaluate(() => {
    const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t), s = window.__stream
    return s.filter((e) => e.type === 'save' || e.type === 'goal').map((g) => {
      const t = abs(g), pre = s.filter((e) => ['pass', 'shot', 'deke', 'save'].includes(e.type) && abs(e) > t - 4 && e !== g && abs(e) <= t)
      const sh = [...pre].reverse().find((e) => e.type === 'shot')
      return `${t.toFixed(1)} ${g.type} end ${Math.sign((g.at ?? g.pos).x)} ${g.saveWith ?? g.beat?.how ?? ''} ${g.spot ?? ''} z${sh?.spotZ ?? ''} across ${g.across ?? 0} reb ${g.rebound ?? ''} ${sh?.origin ?? ''} ${sh?.shotType ?? ''} from ${sh ? `${(89 - Math.abs(sh.from.x * 100)).toFixed(0)},${(sh.from.y * 42.5).toFixed(0)}` : ''} | ${pre.map((e) => `${e.type}${(abs(e) - t).toFixed(1)}${e.type === 'pass' ? `(${(e.a.y * 42.5).toFixed(0)}>${(e.b.y * 42.5).toFixed(0)})` : ''}`).join(' ')}`
    })
  })
  console.log(rows.join('\n')); await b.close(); process.exit()
}
await p.waitForTimeout(3500)
await p.evaluate(({ fps, W, H, js }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  // (a man out of the game camera's picture is parked: these cameras look elsewhere)
  if (R.parked) R.parked.frustum.intersectsSphere = () => true
  if (js) new Function('R', js)(R)
  let now = performance.now(); performance.now = () => now
  const cam = R.camera, V = cam.position.constructor, real = R.composer.render.bind(R.composer)
  const c = document.createElement('canvas'), g = c.getContext('2d')
  window.__seek = (from) => { window.__at = null; R.seekFraction(Math.max(0, from - 2) / window.__duration); R.setSpeed(1); R.pace = 1; R.play(); R.composer.render = () => {}; while (R.clockPos < from) R.animLoop((now += 1000 / fps)); R.ownerAtlasUp?.flush() }
  // one frame of play, then a picture from each camera
  window.__frame = (cams, end, w, q) => {
    let shots = []
    c.width = w; c.height = Math.round((w * H) / W)
    R.composer.render = (dt) => {
      const keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov], lens = R.lensPass?.enabled
      for (const k of cams) {
        const e = end || (R.puckMesh.position.x >= 0 ? 1 : -1), G = [R.homeGoaliePose, R.awayGoaliePose].find((x) => x && Math.sign(x.worldX.pos) === e)
        const gx = G ? G.worldX.pos : e * 85, gz = G ? G.worldZ.pos : 0
        cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.near = 0.5
        if (k !== 'wide') {
          if (R.lensPass) R.lensPass.enabled = false
          const at = { behind: [e * 100.5, 8.5, 0, e * 84, 2.0, 0, 48], front: [e * 66, 4.2, 5, gx, 2.6, gz, 26], side: [gx - e * 1, 3.6, gz + 17, gx, 2.5, gz, 30], three: [gx - e * 11, 4.4, gz + 9, gx, 2.4, gz, 34], other: [gx - e * 11, 4.4, gz - 9, gx, 2.4, gz, 34], top: [gx - e * 2, 26, 0.01, gx - e * 2, 0, 0, 30] }[k]
          cam.position.set(at[0], at[1], at[2]); cam.fov = at[6]; cam.lookAt(new V(at[3], at[4], at[5]))
          // (whoever stands between the camera and him is cut away, so he can be judged)
          if (k !== 'behind' && window.__cut !== 0) cam.near = Math.max(0.5, Math.hypot(gx - at[0], 2.5 - at[1], gz - at[2]) - 4.2)
        }
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
        const ppf = H / 2 / Math.tan((cam.fov * Math.PI) / 360); for (const m of [...R.homePoses, ...R.awayPoses]) if (m.rig.visible) m.rig.syncStick(cam, ppf)
        // (his net and glass in the way are part of the view from behind: only the glass goes)
        R.scene.updateMatrixWorld(true); real(dt)
        if (R.lensPass) R.lensPass.enabled = lens
        g.drawImage(R.renderer.domElement, 0, 0, c.width, c.height)
        g.fillStyle = '#ff0'; g.font = `${Math.round(w / 26)}px sans-serif`; if (q < 1) g.fillText(`${R.clockPos.toFixed(2)} ${k}`, 8, w / 22)
        shots.push(c.toDataURL('image/jpeg', 0.9).slice(23))
      }
      cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
    }
    R.animLoop((now += 1000 / fps))
    return shots
  }
  window.__skip = (n) => { R.composer.render = () => {}; for (let i = 0; i < n; i++) R.animLoop((now += 1000 / fps)) }
}, { fps, W, H, js: opt('js', '') })
await p.evaluate((c) => { window.__cut = c }, Number(opt('cut', 1)))
const cams = opt('cams', 'behind,wide').split(','), end = opt('end', 'auto') === 'auto' ? 0 : Number(opt('end'))
const ats = opt('at', '82').split(',').map(Number)
if (opt('clip', '')) {
  // --clip=three:494.4:2.5,wide:494.4:1.8,...: camera, from, seconds, cut together into one silent video
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', `${out}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (const part of opt('clip', '').split(',')) {
    const [c, from, len] = part.split(':')
    await p.evaluate((f) => window.__seek(f), Number(from))
    for (let i = 0; i < Math.round(Number(len) * fps); i++) { const [x] = await p.evaluate(([c, e, w]) => window.__frame([c], e, w, 1), [c, end, W]); if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s)) }
  }
  ff.stdin.end(); await new Promise((s) => ff.on('close', s)); console.log('wrote', `${out}.mp4`)
  await b.close(); process.exit(0)
}
for (const at of ats) {
  const from = at + Number(opt('from', -2)), name = ats.length > 1 ? `${out}-${at}` : out
  if (opt('video', '') !== 'only') {
    await p.evaluate((f) => window.__seek(f), from)
    const step = Math.max(1, Math.round(every * fps)), n = Math.round((secs * fps) / step), files = []
    for (let i = 0; i < n; i++) { files.push(...(await p.evaluate(([c, e, w]) => window.__frame(c, e, w, 0), [cams, end, tile]))); if (step > 1) await p.evaluate((k) => window.__skip(k), step - 1) }
    // cameras in rows: each camera's frames run across, `cols` to a row
    const order = []
    for (let r = 0; r < Math.ceil(n / cols); r++) for (let k = 0; k < cams.length; k++) for (let i = 0; i < cols; i++) { const j = r * cols + i; order.push(j < n ? files[j * cams.length + k] : null) }
    const h = Math.round((tile * H) / W), rows = order.length / cols
    const jpg = await p.evaluate(async ({ order, cols, tile, h, rows }) => {
      const c = document.createElement('canvas'); c.width = cols * tile; c.height = rows * h
      const g = c.getContext('2d')
      for (const [i, s] of order.entries()) { if (!s) continue; const im = new Image(); im.src = 'data:image/jpeg;base64,' + s; await im.decode(); g.drawImage(im, (i % cols) * tile, Math.floor(i / cols) * h) }
      return c.toDataURL('image/jpeg', 0.9).slice(23)
    }, { order, cols, tile, h, rows })
    writeFileSync(`${name}.jpg`, Buffer.from(jpg, 'base64')); console.log('wrote', `${name}.jpg`)
  }
  if (opt('video', '')) {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'fast', `${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    for (const c of cams) {
      await p.evaluate((f) => window.__seek(f), from)
      for (let i = 0; i < Math.round(secs * fps); i++) { const [x] = await p.evaluate(([c, e, w]) => window.__frame([c], e, w, 1), [c, end, 1280]); if (!ff.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => ff.stdin.once('drain', s)) }
    }
    ff.stdin.end(); await new Promise((s) => ff.on('close', s)); console.log('wrote', `${name}.mp4`)
  }
}
await b.close()
