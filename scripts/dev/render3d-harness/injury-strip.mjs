// Broadcast strip of the in-game injury of a seed, from the fall to the bench door (docs/PHYSICS-HITS.md): the frames
// at the moments that matter (fall, down, whistle, the men over him, getting up, setting off, on the way, the door),
// and per frame: his head height, how far he lies from the sim's man, the nearest other body's drawn distance.
//   R3D_PORT=5207 node scripts/dev/render3d-harness/injury-strip.mjs <outDir> --seed=3 [--k=0] [--q=style=arenaLights]
// --find=3..40 only lists the seeds (of the harness's own games) with an injury. Tile with hit-strip.py.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [out = 'injury', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.log('page error', String(e)))
  const seed = Number(flag('seed', 3)), k = Number(flag('k', 0))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5207}/?hud=0&seed=${seed}&engine=agent&model=owner&cam=broadcast&${flag('q', 'style=arenaLights')}`)
  await page.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  const ev = await page.evaluate((k) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null)
    const e = window.__stream.filter((x) => x.type === 'injury')[k]
    if (!e) return null
    let c = 1000
    window.__to = (t) => { let g = 0; while (R.clockPos < t && g++ < 6000) { c += 1000 / 60; R.animLoop(c) } }
    R.seekFraction(Math.max(0, e.playT - 2.5) / window.__duration); R.setSpeed(1); R.play()
    window.__inj = e
    window.__at = () => {
      const all = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.playerId)
      const p = all.find((q) => q.playerId === e.player)
      const V = R.puckMesh.position.constructor
      if (!p) return null
      const m = (n, q = p) => { const w = q.rig.bones[n].matrixWorld.elements; return [w[12], w[13], w[14]] }
      const h = m('hips'), v = new V(...h).project(R.camera)
      let near = 99, deep = 0
      for (const q of all) if (q !== p) { const a = m('hips', q); near = Math.min(near, Math.hypot(a[0] - h[0], a[2] - h[2])); for (const x of ['hips', 'chest', 'head']) for (const y of ['hips', 'chest', 'head', 'foot_L', 'foot_R']) { const s = m(x), u = m(y, q); deep = Math.max(deep, 0.8 - Math.hypot(s[0] - u[0], s[1] - u[1], s[2] - u[2])) } }
      return { x: (v.x + 1) * 640, y: (1 - v.y) * 360, headY: +m('head')[1].toFixed(2), off: +Math.hypot(h[0] - p.rig.root.position.x, h[2] - p.rig.root.position.z).toFixed(2), near: +near.toFixed(2), deep: +deep.toFixed(2), speed: +Math.hypot(p.vx, p.vz).toFixed(1), clips: p.layer.playing.join('+') }
    }
    return e
  }, k)
  if (!ev) { console.log(`seed ${seed}: no injury`); process.exit(0) }
  console.log(JSON.stringify(ev))
  const R = ev.riseS ?? 8, G = ev.goS ?? 10, O = ev.offS ?? 14, W = ev.whistleS ?? 3
  const times = [-0.1, 0.25, 0.7, Math.max(1.2, W), (W + R) / 2, R - 0.3, R + 0.5, R + 1.3, G + 0.6, G + (O - G) * 0.35, G + (O - G) * 0.7, O - 0.4]
  mkdirSync(join(out, `s${seed}-${k}`), { recursive: true })
  const frames = []
  for (let i = 0; i < times.length; i++) {
    const at = await page.evaluate((t) => { window.__to(window.__inj.playT + t); return window.__at() }, times[i])
    await page.waitForTimeout(40)
    await page.screenshot({ path: join(out, `s${seed}-${k}`, `f-${String(i).padStart(2, '0')}.png`) })
    if (!at) { console.log(times[i].toFixed(1), 'not drawn'); continue }
    console.log(times[i].toFixed(1), JSON.stringify(at))
    frames.push({ u: times[i], x: Math.round(at.x), y: Math.round(at.y) })
  }
  writeFileSync(join(out, `s${seed}-${k}`, 'info.json'), JSON.stringify({ kind: `${ev.cause} ${ev.severity}`, frames }))
} finally { await b.close() }
