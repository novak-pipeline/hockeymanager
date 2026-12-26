// Which way a man's hips and chest face as a shot or a hard pass leaves him, off the line the puck takes (deg; + = to his stick's side, 0 = straight at it).
// Nothing is rendered: no render slot needed. Run it from the tree the server serves.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/face-puck.mjs <out.json> [--seed=7] [--shots=60] [--passes=60] [--hard=30] [--from=0] [--q=<extra query>]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 480, height: 270 } })
p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=480&h=270&seed=${opt('seed', 7)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002&${opt('q', '')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0); await p.waitForTimeout(3000)
if (opt('turn', '1') === '0') await p.evaluate(async (d) => { (await import('/@fs/' + encodeURI(d) + '/src/render3d/rink3dRenderer.ts')).PASS_FACE.on = false }, process.cwd().replace(/\\/g, '/'))
const rows = await p.evaluate(async ({ shots, passes, hard, from }) => {
  const R = window.__r3d, out = [], V = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
  let now = performance.now(); performance.now = () => now
  const S = R.releases.filter((r) => r.t > from && r.tx !== undefined && r.st !== 'tip').slice(0, shots).map((r) => ({ ...r, what: 'shot ' + r.st }))
  const P = [...R.passes].flatMap(([by, l]) => l.filter((q) => q.t > from && q.dist >= hard).map((q) => ({ ...q, by, what: 'pass' }))).sort((a, b) => a.t - b.t).slice(0, passes)
  const deg = (a) => Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI
  for (const e of [...S, ...P].sort((a, b) => a.t - b.t)) {
    R.setCamera('broadcast'); R.seekFraction((e.t - 1.6) / window.__duration); R.setSpeed(1); R.play()
    let m = null, was = 0
    for (let i = 0; i < 200 && R.clockPos < e.t - 0.004; i++) { now += 1000 / 60; R.animLoop(now); if (R.clockPos < e.t - 1) continue }
    m = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === e.by && q.rig.visible); if (!m) continue
    m.rig.root.updateMatrixWorld(true)
    const line = Math.atan2(e.tx - e.x, e.tz - e.z), s = m.rig.rightHanded ? -1 : 1, B = m.rig.bones
    const yaw = (n) => { const v = new V(0, 0, 1).transformDirection(B[n].matrixWorld); return Math.atan2(v.x, v.z) }
    const blade = m.rig.bladeWorld()
    out.push({ t: +e.t.toFixed(2), by: e.by, what: e.what + (e.back ? ' back' : ''), move: (m.layer?.playing ?? []).filter((n) => !/^(stride|glide|cross|idle|hold)/.test(n)).join('+'), dist: Math.round(e.dist ?? Math.hypot(e.tx - e.x, e.tz - e.z)), net: Math.round(Math.hypot(Math.abs(e.x) - 89, e.z)), root: Math.round(s * deg(m.angle - line)), hips: Math.round(s * deg(yaw('hips') - line)), chest: Math.round(s * deg(yaw('chest') - line)), v: +Math.hypot(m.vx, m.vz).toFixed(1) })
  }
  return out
}, { shots: +opt('shots', 60), passes: +opt('passes', 60), hard: +opt('hard', 30), from: +opt('from', 0) })
await b.close()
writeFileSync(args[0], JSON.stringify(rows))
for (const kind of [...new Set(rows.map((r) => r.what))].sort()) { const l = rows.filter((r) => r.what === kind), q = (k, f) => l.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(f * (l.length - 1))]
  console.log(`${kind.padEnd(18)} n ${String(l.length).padStart(3)}  hips ${[0, 0.1, 0.5, 0.9, 1].map((f) => q('hips', f)).join(' ')}   chest ${[0, 0.1, 0.5, 0.9, 1].map((f) => q('chest', f)).join(' ')}`) }
console.log('DONE')
