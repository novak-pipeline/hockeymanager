/**
 * How the men get over the bench boards: for each man coming on or going off, how long his hips take from a stride inside the boards to the
 * bench's floor, his hardest jolt (change of his hips' speed over 1/20 s, ft/s) in it and in the half second on the ice around it, and how many
 * were drawn on or off without crossing.
 *   node scripts/dev/render3d-harness/climb-time.mjs --port=5208 --seed=12 --from=20 --secs=120 [--fps=60] [--list]
 */
import { createRequire } from 'node:module'
const { chromium } = createRequire('K:/Hockey Game/package.json')('playwright-core')
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${arg.port ?? 5208}/?hud=0&w=640&h=360&seed=${arg.seed ?? 12}&engine=agent&model=owner&style=tvBroadcast&cam=broadcast&blur=0`, { timeout: 180000 })
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 300000 }); await p.waitForTimeout(1500)
const r = await p.evaluate(({ from, secs, fps }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
  let now = 1e6; performance.now = () => now
  R.seekFraction(from / window.__duration); R.setSpeed(1); R.play()
  const IN = 41.3, OUT = 44.5, tracks = new Map(), done = []
  const every = Math.max(1, Math.round(fps / 20)), end = from + secs
  for (let n = 0; R.clockPos < end && n < secs * fps * 3; n++) {
    R.animLoop((now += 1000 / fps)); if (n % 200 === 0) R.play()
    const seen = new Set()
    for (const q of [...R.homePoses, ...R.awayPoses]) {
      if (!q.rig.visible || !q.playerId || q.rig.goalie) continue
      const e = q.rig.bones.hips.matrixWorld.elements, id = q.playerId
      seen.add(id)
      let T = tracks.get(id); if (!T) tracks.set(id, (T = []))
      T.push({ t: R.clockPos, x: e[12], y: e[13], z: e[14] }); if (T.length > fps * 6) T.shift()
    }
    for (const [id, T] of tracks) if (!seen.has(id)) { done.push({ id, T: T.slice(), gone: true }); tracks.delete(id) }
      else if (T.length === Math.round(fps * 2.2) && T[0].t > from + 0.5) done.push({ id, T: T.slice(), gone: false })
  }
  const out = []
  for (const { id, T, gone } of done) {
    if (T.length < 6) continue
    const L = gone ? [...T].reverse() : T // from the bench's end of it
    const jolt = (a) => { let m = 0; for (let i = 2 * every; i < a.length; i++) { const v = (k) => [(a[k].x - a[k - every].x), (a[k].y - a[k - every].y), (a[k].z - a[k - every].z)].map((d) => d / Math.max(1e-6, Math.abs(a[k].t - a[k - every].t))); const p = v(i), q = v(i - every); m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])) } return m }
    const box = Math.min(...L.slice(0, 5).map((q) => q.z)) < -38
    const i0 = L.findLastIndex((q, i) => i < fps * 2 && q.z >= OUT), i1 = L.findIndex((q, i) => i > i0 && q.z <= IN)
    const crossed = i0 >= 0 && i1 > i0
    out.push({ id, way: gone ? 'off' : 'on', t: L[0].t, z: L[0].z, box, crossed, s: crossed ? Math.abs(L[i1].t - L[i0].t) : null, top: Math.max(...L.slice(0, Math.max(6, i1 + 1)).map((q) => q.y)), jolt: crossed ? jolt(L.slice(0, i1 + Math.round(fps * 0.5))) : null })
  }
  return out
}, { from: Number(arg.from ?? 20), secs: Number(arg.secs ?? 120), fps: Number(arg.fps ?? 60) })
const mean = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0
for (const way of ['on', 'off']) {
  const w = r.filter((q) => q.way === way && !q.box), c = w.filter((q) => q.crossed)
  console.log(`seed ${arg.seed} ${way}: ${c.length} over the boards, ${mean(c.map((q) => q.s)).toFixed(2)} s (${Math.min(...c.map((q) => q.s)).toFixed(2)}-${Math.max(...c.map((q) => q.s)).toFixed(2)}), hips up to ${mean(c.map((q) => q.top)).toFixed(2)} ft, jolt ${mean(c.map((q) => q.jolt)).toFixed(1)} worst ${Math.max(0, ...c.map((q) => q.jolt)).toFixed(1)}; ${w.length - c.length} without`)
}
if (arg.list) for (const q of r) console.log(q.way, q.id, q.t.toFixed(2), 'z', q.z.toFixed(1), q.box ? 'box' : q.crossed ? `${q.s.toFixed(2)} s top ${q.top.toFixed(2)} jolt ${q.jolt.toFixed(1)}` : 'without')
await b.close()
