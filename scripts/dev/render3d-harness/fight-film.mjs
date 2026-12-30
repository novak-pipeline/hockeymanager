// A fight picture by picture: the game's own camera, close on the two men, and the gloves on the ice.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/fight-film.mjs <out-prefix> [--seed=42] [--fight=0] [--from=-1] [--to=10] [--fps=15] [--views=game,side,ice,box] [--w=640] [--choppy=1]
//   --px=1920 = the size it is drawn at (640 wide pictures out of 1280 unless --w too), --text=0 = no caption, --heads=<home's>,<away's> = made-up men's heads for the two (files as man-faces.mjs has them).
//   --pen=t: an ordinary penalty instead, the one called nearest t s of play (R.benchPens; views game and box, which follows him); seconds from the call.
//   --pen=t --man=id: any man, from t s of play (views bench: from the ice toward the benches; ahead: from in front of him going up the rink).
//   --marks='[{"place":"eye","side":"L","force":0.8,"days":2}]' = what an older fight left on --man; --simseed=n = another game of the same two clubs.
//   Seconds are from the drop (--from=x jumps straight to 1.5 s before it); --choppy: 17 to 67 ms a picture, not an even 60. Writes <prefix>-<view>-0001.jpg. Draws: only with a render slot.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const out = process.argv[2], fps = Number(f('fps', 15)), from = Number(f('from', -1)), to = Number(f('to', 10)), views = f('views', 'game,side,ice').split(',')
const at = Array.from({ length: Math.round((to - from) * fps) }, (_, i) => from + i / fps)
const PX = Number(f('px', 1280)), heads = f('heads', '').split(',').filter(Boolean).map((h) => '/@fs/' + h)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: PX, height: PX * 9 / 16 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => { if (m.type() === 'error' && !/X4122|X4000|Failed to load/.test(m.text())) console.log('PAGE', m.text().slice(0, 600)) })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=${PX}&h=${PX * 9 / 16}&seed=${f('seed', 42)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002${f('simseed', '') && `&simseed=${f('simseed', '')}`}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3500)
const F = await p.evaluate(({ i, from, pen, man, heads, marks }) => {
  const R = window.__r3d
  if (man) window.__F = { absT: pen, home: man, away: man }
  else if (pen >= 0) {
    const q = [...R.benchPens].sort((a, b) => Math.abs(a.t - pen) - Math.abs(b.t - pen))[0]
    window.__F = q && { absT: q.t, home: q.id, away: q.id, dead: R.deadTimes.filter((d) => d.to > q.t - 1 && d.from < q.t + 30) }
  } else window.__F = R.fights[i]
  const F = window.__F
  if (!F) return null
  if (marks) R.labels[man] = { ...R.labels[man], marks }
  if (heads.length) R.setHeads((id) => (id === F.home ? heads[0] : id === F.away ? heads[1] : null) ?? null)
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  window.__now = performance.now(); performance.now = () => window.__now
  window.__real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  R.seekFraction((F.absT + from - 1.5) / window.__duration); R.setSpeed(1); R.play()
  return { home: F.home, away: F.away, absT: F.absT, beats: F.beats, separateAt: F.separateAt, clearAt: F.clearAt, dead: F.dead }
}, { i: Number(f('fight', 0)), from, pen: Number(f('pen', -1)), man: f('man', ''), heads, marks: JSON.parse(f('marks', 'null')) })
if (heads.length) await p.waitForTimeout(4000)
console.log(JSON.stringify(F)); if (!F) process.exit(1)
let n = 0
for (let k = 0; k < at.length; k += 10) {
  const got = await p.evaluate(({ at, views, w, choppy, text }) => {
    const R = window.__r3d, F = window.__F, cam = R.camera, V = cam.position.constructor, res = []
    for (const s of at) {
      for (let q = 0; q < 3000 && R.clockPos < F.absT + s; q++) { window.__now += choppy ? [17, 50, 33, 67, 17, 33][(window.__n = (window.__n ?? 0) + 1) % 6] : 1000 / 60; R.animLoop(window.__now) }
      R.ownerAtlasUp?.flush()
      const all = [...R.homePoses, ...R.awayPoses], h = all.find((m) => m.playerId === F.home), a = all.find((m) => m.playerId === F.away)
      const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, near: cam.near }
      for (const v of views) {
        if (v !== 'game' && h && a) {
          const hx = h.worldX.pos, hz = h.worldZ.pos, dx = hx - a.worldX.pos, dz = hz - a.worldZ.pos, d = Math.hypot(dx, dz) || 1
          let nx = -dz / d, nz = dx / d; if (nz > 0) { nx = -nx; nz = -nz }
          const mx = hx - dx / 2, mz = hz - dz / 2, g = R.fightGear.find((q) => q.prop.side === 'home' && q.prop.hand && q.prop.until === F.clearAt)?.prop ?? F.dropAt?.home
          if (v === 'side') { cam.position.set(mx + nx * 11, 5.4, mz + nz * 11); cam.fov = 32; cam.lookAt(new V(mx, 4.1, mz)) }
          // (from the bench side, back far enough to have both men and the box behind them)
          // (one man's face, from in front of him)
          else if (v === 'faceHome' || v === 'faceAway') { const m = v === 'faceHome' ? h : a, H = m.rig.bones.head.getWorldPosition(new V()), q = new V(0, 0, 1).applyQuaternion(m.rig.bones.head.getWorldQuaternion(cam.quaternion.clone())); q.y = 0.05; q.normalize(); H.y += 0.12; cam.position.copy(H).addScaledVector(q, 3.4); cam.fov = 22; cam.lookAt(H) }
          else if (v === 'box') { const w = Math.max(24, d * 1.6); cam.position.set(mx, 9, mz + w); cam.fov = 34; cam.lookAt(new V(mx, 2.5, mz)) }
          else if (v === 'bench') { cam.position.set(mx - 4, 6.5, mz - 13); cam.fov = 38; cam.lookAt(new V(mx, 3, mz)) }
          // (ahead of a man on his way along the boards)
          else if (v === 'ahead') { cam.position.set(mx + 11, 4.5, mz + 4); cam.fov = 36; cam.lookAt(new V(mx, 3, mz)) }
          else { cam.position.set(g.x + 0.5, 3.6, g.z - 6); cam.fov = 34; cam.lookAt(new V(g.x, 0.3, g.z)) }
          cam.near = 0.3; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
          // (the game does not draw the bodies of men its own camera does not see: sorted again for this one, lessWork.ts Parked)
          R.parked.sort(cam, R.menOnIce())
          for (const m of all) { m.rig.root.visible = m.rig.visible; m.rig.mesh.frustumCulled = false }
          for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
        }
        R.scene.updateMatrixWorld(true)
        window.__real(1 / 60); if (v === 'game' || views.length > 1) window.__real(1 / 60)
        const c = document.createElement('canvas'), src = R.renderer.domElement; c.width = w; c.height = Math.round(w * 9 / 16)
        const x = c.getContext('2d'); x.drawImage(src, 0, 0, c.width, c.height); x.fillStyle = '#ff0'; x.font = '12px sans-serif'; if (text) x.fillText(`${s >= 0 ? '+' : ''}${s.toFixed(2)}  ${v === 'game' ? R.camPreset : v}`, 4, 14)
        res.push([v, c.toDataURL('image/jpeg', 0.9)])
        cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.fov = keep.fov; cam.near = keep.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); R.parked.sort(cam, R.menOnIce())
      }
    }
    return res
  }, { at: at.slice(k, k + 10), views, w: Number(f('w', 640)), choppy: f('choppy', '') === '1', text: f('text', '1') !== '0' })
  got.forEach(([v, d], j) => writeFileSync(`${out}-${v}-${String(n + Math.floor(j / views.length) + 1).padStart(4, '0')}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')))
  n += got.length / views.length
}
console.log(`${n} pictures`)
await b.close()
