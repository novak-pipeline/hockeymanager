// The wide picture twice, side by side and silent: the old skating and the core, the same seconds of the same game (needs ffmpeg).
//   R3D_PORT=5202 node scripts/dev/render3d-harness/ten-men.mjs <out.mp4> [--seed=3] [--at=78] [--secs=15] [--q=<extra>] [--w=1280] [--a=core=0 --b=core=1] [--black=1 (the men as black shapes on white)] [--cam=]
// Also prints how alike the ten men are: for every pair of skaters on the move, how far apart their joints are (deg), and the share of
// the time two men within 40 ft have the same leg going out on the same beat, beside what pure chance would give.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const W = Number(opt('w', 1280)), H = Math.round(W * 9 / 16), fps = 30, secs = Number(opt('secs', 15)), at = Number(opt('at', 78)), out = args[0]
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ff = (a) => spawn('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['pipe', 'inherit', 'inherit'] })
const files = []
for (const [name, q] of [['old', opt('a', 'core=0')], ['new', opt('b', 'core=1')]]) {
  const p = await b.newPage({ viewport: { width: W, height: H } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&w=${W}&h=${H}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=${opt('cam', 'broadcast')}&blur=0&${q}&${opt('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 })
  await p.waitForTimeout(3000)
  await p.evaluate(({ at, W, H, black }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let now = performance.now(); performance.now = () => now
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')
    let real = R.composer.render.bind(R.composer)
    if (black) {
      let Col; R.scene.traverse((o) => { if (o.isLight) Col = o.color.constructor })
      const men = [...R.homePoses, ...R.awayPoses], T = R.renderer, keep = new Set()
      real = () => {
        keep.clear(); for (const m of men) if (m.rig.visible) { m.rig.root.traverse((o) => keep.add(o)); for (let q = m.rig.root.parent; q; q = q.parent) keep.add(q) }
        const back = [], S = R.scene, bg = S.background, fog = S.fog
        S.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && !keep.has(o) && o.layers.mask) { back.push([o, o.layers.mask]); o.layers.mask = 0 } })
        S.background = new Col(0xff00ff); S.fog = null; const tm = T.toneMapping; T.toneMapping = 0
        T.setRenderTarget(null); T.render(S, R.camera)
        T.toneMapping = tm; S.background = bg; S.fog = fog; for (const [o, k] of back) o.layers.mask = k
      }
    }
    R.composer.render = () => {}; R.seekFraction(Math.max(0, at - 3) / window.__duration); R.setSpeed(1); R.play()
    while (R.clockPos < at) R.animLoop((now += 1000 / 60))
    R.ownerAtlasUp?.flush(); R.composer.render = real
    const N = ['spine', 'chest', 'thigh_L', 'shin_L', 'thigh_R', 'shin_R', 'upperarm_L', 'forearm_L', 'upperarm_R', 'forearm_R']
    const st = window.__st = { diff: [], step: 0, near: 0, L: 0, R: 0, last: new Map() }
    window.__next = (n) => {
      const pics = []
      for (let i = 0; i < n; i++) {
        R.composer.render = () => {}; R.animLoop((now += 1000 / 60)); R.composer.render = real; R.animLoop((now += 1000 / 60))
        g.drawImage(R.renderer.domElement, 0, 0, W, H)
        if (black) { const I = g.getImageData(0, 0, W, H), D = I.data; for (let q = 0; q < D.length; q += 4) D[q] = D[q + 1] = D[q + 2] = Math.max(0, Math.min(255, (Math.min(D[q], D[q + 2]) - D[q + 1] - 90) * 2.2)); g.putImageData(I, 0, 0) }
        pics.push(c.toDataURL('image/jpeg', 0.94).slice(23))
        const men = [...R.homePoses, ...R.awayPoses].filter((m) => m.playerId && m.rig.visible && !m.rig.goalie && m.mode === 'play').map((m) => {
          const knee = (h) => 2 * Math.acos(Math.min(1, Math.abs(m.rig.bones[`shin_${h}`].quaternion.w))), k = knee('L') - knee('R'), was = st.last.get(m.playerId) ?? k
          st.last.set(m.playerId, k)
          return { m, v: Math.hypot(m.vx, m.vz), out: k - was < -0.05 ? 'L' : k - was > 0.05 ? 'R' : '', x: m.rig.root.position.x, z: m.rig.root.position.z }
        }).filter((o) => o.v > 8)
        for (let a = 0; a < men.length; a++) for (let b = a + 1; b < men.length; b++) {
          const A = men[a], B = men[b]
          let d = 0; for (const n of N) d += A.m.rig.bones[n].quaternion.angleTo(B.m.rig.bones[n].quaternion)
          st.diff.push(d / N.length * 57.3)
          if (Math.hypot(A.x - B.x, A.z - B.z) < 40) { st.near++; if (A.out && A.out === B.out) st.step++; for (const o of [A, B]) if (o.out) st[o.out]++ }
        }
      }
      return pics
    }
  }, { at, W, H, black: opt('black', '') === '1' })
  const file = `${out}.${name}.mp4`; files.push(file)
  const v = ff(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'fast', file])
  for (let i = 0, n = Math.round(secs * fps); i < n; i += 10) for (const x of await p.evaluate((k) => window.__next(k), Math.min(10, n - i))) if (!v.stdin.write(Buffer.from(x, 'base64'))) await new Promise((s) => v.stdin.once('drain', s))
  v.stdin.end(); await new Promise((s) => v.on('close', s))
  console.log(name, await p.evaluate(() => { const s = window.__st, d = s.diff.sort((x, y) => x - y), q = (k) => d[Math.floor(d.length * k)]?.toFixed(1); return `pairs ${d.length}, joints apart (deg) p5 ${q(0.05)} p50 ${q(0.5)}, same leg same beat ${(100 * s.step / Math.max(1, s.near)).toFixed(1)}% (men who take no notice of each other: ${(100 * ((s.L / 2 / s.near) ** 2 + (s.R / 2 / s.near) ** 2)).toFixed(1)}%)` }))
  await p.close()
}
await b.close()
const j = ff(['-i', files[0], '-i', files[1], '-filter_complex', "[0]drawtext=text=OLD:x=20:y=20:fontsize=34:fontcolor=white:fontfile='C\\:/Windows/Fonts/arial.ttf'[a];[1]drawtext=text=NEW:x=20:y=20:fontsize=34:fontcolor=white:fontfile='C\\:/Windows/Fonts/arial.ttf'[b];[a][b]hstack=inputs=2", '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'medium', out])
j.stdin.end(); await new Promise((s) => j.on('close', s)); console.log('wrote', out)
