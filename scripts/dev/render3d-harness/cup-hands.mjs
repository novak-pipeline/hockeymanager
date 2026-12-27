// The scenes after a game, measured (nothing is rendered): how far every palm is from the hand, handle or shoulder it was told to be on,
// how fast anybody's body moves between two frames of one stretch, how near two men stand, and his skates over the ice.
//   R3D_PORT=5291 node scripts/dev/render3d-harness/cup-hands.mjs [--q=after=won|after=lost|after=series] [--fps=30]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const q of opt('q', 'after=series|after=won|after=lost').split('|')) {
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() })
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5208}/?hud=0&w=640&h=360&seed=${opt('seed', '3')}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&${q}`)
  await p.waitForFunction(() => '__pregame' in window && window.__duration > 0, null, { timeout: 240000 })
  const out = await p.evaluate(({ fps, trace }) => {
    const jumps = []
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
    let now = performance.now(); performance.now = () => now
    window.__pregame()
    const S = window.__show, rows = {}, was = new Map(), bones = ['hips', 'head', 'hand_L', 'hand_R', 'foot_L', 'foot_R']
    let part = '', frames = 0
    const row = (n) => (rows[n] ??= { palm: 0, palmAt: '', over: 0, n: 0, step: 0, stepAt: '', near: 99, nearAt: '', ice: 0 })
    while (R.clockPos < -0.2 && frames++ < fps * 200) {
      now += 1000 / fps; R.animLoop(now)
      const s = R.clockPos + S.secs, pt = S.parts.find((x) => s < x.to) ?? S.parts.at(-1), r = row(pt.name), t = (s - pt.from).toFixed(2)
      if (pt.name !== part) { part = pt.name; was.clear() }
      const men = [...R.homePoses, ...R.awayPoses].filter((m) => m.rig.visible && m.playerId)
      const here = new Set(men.map((m) => m.playerId))
      for (const k of [...was.keys()]) if (!bones.some((b) => k.endsWith(b) && here.has(k.slice(0, -b.length)))) was.delete(k) // (out of the picture he is not drawn at all)
      for (const m of men) {
        m.rig.root.updateMatrixWorld(true)
        for (const [h, d] of Object.entries(m.rig.root.userData.palmMiss ?? {})) { r.n++; if (d > 0.12) r.over++; if (d > r.palm) { r.palm = d; r.palmAt = `${m.playerId} ${h} ${t}` } }
        for (const k of bones) {
          const e = m.rig.bones[k].matrixWorld.elements, id = m.playerId + k, o = was.get(id), at = [e[12], e[13], e[14]]
          if (o && trace && Math.hypot(at[0] - o[0], at[1] - o[1], at[2] - o[2]) * fps > 25) jumps.push(`${pt.name} ${t} ${m.playerId} ${k} ${o.map((x) => x.toFixed(1))} > ${at.map((x) => x.toFixed(1))} mode ${m.mode}`)
          if (o) { const v = Math.hypot(at[0] - o[0], at[1] - o[1], at[2] - o[2]) * fps; if (v > r.step) { r.step = v; r.stepAt = `${m.playerId} ${k} ${t}` } }
          was.set(id, at)
          if (k.startsWith('foot')) r.ice = Math.max(r.ice, 0.5 - at[1])
        }
        for (const o of men) if (o !== m) { const d = Math.hypot(o.rig.root.position.x - m.rig.root.position.x, o.rig.root.position.z - m.rig.root.position.z); if (d < r.near) { r.near = d; r.nearAt = `${m.playerId} ${o.playerId} ${t}` } }
      }
    }
    return { frames, rows, jumps }
  }, { fps: Number(opt('fps', 30)), trace: opt('trace', '') })
  if (out.jumps.length) console.log(out.jumps.slice(0, 60).join('\n'))
  console.log(q, out.frames, 'frames')
  console.table(Object.fromEntries(Object.entries(out.rows).map(([k, r]) => [k, { 'palm off ft': +r.palm.toFixed(2), at: r.palmAt, 'over 0.12': `${r.over}/${r.n}`, 'fastest ft/s': +r.step.toFixed(1), 'at ': r.stepAt, 'nearest ft': +r.near.toFixed(2), 'at  ': r.nearAt }])))
  await p.close()
}
await b.close()
