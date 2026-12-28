// Key-art stills from the game's own 3D, for the store capsules (docs/STEAM-PAGE.md). Local only: nothing leaves this PC. Silent.
//   vite --config scripts/dev/render3d-harness/vite.config.mjs --port 5292
//   R3D_PORT=5292 node scripts/release/store/ice-stills.mjs <outDir> <shots.json>
// shots: { "q": "after=won&homeClub=MIN&awayClub=VEG", "w": 2464, "h": 1412, "js": "<run on the renderer R once>", "shots": [
//   { "name": "lift", "t": 45, "of": "cup" | "home:3" | [x, y, z], "d": 14, "az": 20, "h": 4, "ly": 6, "lx": 0, "fov": 30, "cut": true } ] }
// Without "of" the show's own lens is kept. t: seconds into the show, in rising order. d, az, h: the lens d ft off, az degrees round from his front, h ft up; ly: the height it looks at, lx: ft
// to the side of him it looks (he stands off centre, room for the title). cut: also <name>-cut.png, the outline of him and the Cup ("cup": of the Cup alone).
// solo: the other men out of the picture.
// clock: instead of a show, game seconds (q without after/pregame).
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [dir, file] = process.argv.slice(2)
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const job of [JSON.parse(readFileSync(file, 'utf8'))].flat()) {
  const W = job.w ?? 1920, H = job.h ?? 1080, show = /after=|pregame=/.test(job.q)
  const p = await b.newPage({ viewport: { width: W, height: H } })
  p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() })
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5292}/?hud=0&w=${W}&h=${H}&seed=${job.seed ?? 3}&engine=agent&model=owner&kits=1&style=tvBroadcast&quality=high&cam=broadcast&${job.q}`, { timeout: 180000 })
  await p.waitForFunction((show) => '__r3d' in window && (!show || '__pregame' in window) && window.__duration > 0, show, { timeout: 240000 })
  await p.waitForTimeout(2500)
  await p.evaluate(({ W, H, js, show }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let now = performance.now(); performance.now = () => now
    if (js) new Function('R', js)(R)
    const men = () => [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose].filter((m) => m?.rig.visible)
    const world = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const cup = () => { let c = null; R.scene.traverseVisible((o) => { if (o.name === 'cup') c = o }); return c }
    const holder = (at) => men().map((m) => ({ m, q: Math.hypot(m.rig.root.position.x - at[0], m.rig.root.position.z - at[2]) })).sort((a, b) => a.q - b.q)[0]?.m
    const who = (s) => {
      if (Array.isArray(s.of)) return { at: s.of, a: 0, m: null }
      const m = s.of === 'cup' ? holder(world(cup())) : (/^home/.test(s.of) ? R.homePoses : R.awayPoses).filter((q) => q.rig.visible)[Number(s.of.split(':')[1])]
      if (!m) return null
      const f = m.rig.root.matrixWorld.elements
      return { at: [m.rig.root.position.x, 0, m.rig.root.position.z], a: Math.atan2(f[8], f[10]), m }
    }
    const aim = (s) => {
      if (!s.of) return null // (the show's own lens)
      const w = who(s); if (!w) return null
      const a = w.a + ((s.az ?? 0) * Math.PI) / 180, px = w.at[0] + Math.sin(a) * s.d, pz = w.at[2] + Math.cos(a) * s.d
      // (to the lens's right is the cross of the way it looks and up)
      const sx = Math.cos(a), sz = -Math.sin(a), lx = s.lx ?? 0
      R.setDebugCamera({ px, py: s.h ?? 4.5, pz, lx: w.at[0] + sx * lx, ly: (w.at[1] ?? 0) + (s.ly ?? 3.5), lz: w.at[2] + sz * lx, fov: s.fov ?? 32 })
      return w
    }
    const png = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(R.renderer.domElement, 0, 0, W, H); return c }
    if (show) window.__pregame(); else { R.setSpeed(1) }
    R.ownerAtlasUp?.flush()
    let T = 0
    window.__shoot = (s) => {
      const draw = R.composer.render
      if (s.clock !== undefined) { R.seekFraction(Math.max(0, s.clock - 6) / window.__duration); R.play() }
      R.composer.render = () => {}
      if (s.clock !== undefined) { for (let i = 0; i < 2000 && R.clockPos < s.clock; i++) { if (i > 2) aim(s); R.animLoop((now += 1000 / 60)) } }
      else for (; T < s.t; T += 1 / 30) { if (s.t - T < 1) aim(s); R.animLoop((now += 1000 / 30)) }
      R.composer.render = draw
      const w = aim(s)
      const gone = []
      const dress = () => {
        if (s.solo && w?.m) for (const m of men()) if (m !== w.m) { m.rig.root.visible = false; gone.push(m) }
      }
      const real = R.composer.render
      R.composer.render = function (...a) { dress(); return real.apply(this, a) }
      R.animLoop((now += 1)); R.animLoop((now += 1))
      R.composer.render = real
      const bones = []
      if (s.of === 'cup' && w?.m) w.m.rig.root.traverse((o) => { if (o.isBone && /hand/i.test(o.name) && !/index|middle|ring|pinky|thumb/i.test(o.name)) bones.push([o.name, ...world(o).map((v) => +v.toFixed(2))].join(' ')) })
      if (s.of === 'cup') window.__note = { cup: world(cup()).map((v) => +v.toFixed(2)), bones, scale: w?.m?.rig.root.scale.y }
      const out = { full: png().toDataURL('image/png') }
      if (s.cut && w?.m) {
        // him alone: the same lens, everything else out of sight, on black and on white; the difference is his outline
        const keep = new Set(); const add = (o) => o?.traverse((q) => keep.add(q)); if (s.cut !== 'cup') add(w.m.rig.root); if (s.of === 'cup') add(cup())
        for (const o of [...keep]) for (let q = o.parent; q; q = q.parent) keep.add(q)
        const hid = []; R.scene.traverse((o) => { if (!keep.has(o) && o.visible && !o.isLight) { o.visible = false; hid.push(o) } })
        const bg = R.scene.background, fog = R.scene.fog; R.scene.fog = null
        const shots = []
        for (const v of [0, 1]) { R.scene.background = null; R.renderer.setRenderTarget(null); R.renderer.setClearColor(v ? 0xffffff : 0, 1); R.renderer.clear(); R.renderer.render(R.scene, R.camera); shots.push(png()) }
        const A = shots[0].getContext('2d').getImageData(0, 0, W, H), B = shots[1].getContext('2d').getImageData(0, 0, W, H)
        for (let i = 0; i < A.data.length; i += 4) { const d = Math.max(0, B.data[i] - A.data[i], B.data[i + 1] - A.data[i + 1]); A.data[i] = A.data[i + 1] = A.data[i + 2] = 255 - d; A.data[i + 3] = 255 }
        shots[0].getContext('2d').putImageData(A, 0, 0)
        out.cut = shots[0].toDataURL('image/png')
        for (const o of hid) o.visible = true
        R.scene.background = bg; R.scene.fog = fog
      }
      for (const m of gone) m.rig.root.visible = true
      return out
    }
  }, { W, H, js: job.js ?? '', show })
  for (const s of job.shots) {
    const x = await p.evaluate((s) => window.__shoot(s), s)
    for (const [k, v] of Object.entries(x)) writeFileSync(join(dir, `${s.name}${k === 'full' ? '' : `-${k}`}.png`), Buffer.from(v.split(',')[1], 'base64'))
    console.log(s.name, JSON.stringify(await p.evaluate(() => window.__note ?? '')))
  }
  await p.close()
}
await b.close()
