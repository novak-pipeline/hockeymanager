// Where the skating core (motion/core.ts) jerks a man in real play: the worst accelerations of his hips, head and skates in his own
// frame, each with what the core was doing two frames either side. Silent, nothing is drawn.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/core-trace.mjs [--seed=3] [--at=230] [--secs=20] [--top=12] [--over=60 (m/s2)] [--q=]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&arena=0&w=640&h=360&seed=${f('seed', 3)}&engine=agent&model=owner&core=1&${f('q', '')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await p.waitForTimeout(1500)
const res = await p.evaluate(({ at, secs, over, joints }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  let now = 1000; R.seekFraction((at - 2) / window.__duration); R.setSpeed(1); R.play()
  for (let i = 0; i < 120; i++) R.animLoop((now += 1000 / 60))
  const V = R.camera.position.constructor, J = joints, hist = new Map(), hits = []
  let men = 0; const n = {}
  for (let k = 0; k < secs * 60; k++) {
    R.animLoop((now += 1000 / 60))
    for (const m of [...R.homePoses, ...R.awayPoses]) {
      if (!m.playerId || m.rig.goalie || !m.rig.visible || m.mode !== 'play' || !(R.coreShare(m) > 0.99)) { hist.delete(m); continue }
      const s = R.core.men.get(m.rig); if (!s) continue
      const inv = m.rig.root.matrixWorld.clone().invert(), o = {}
      for (const j of [...new Set([...J, 'hips', 'foot_L', 'foot_R', 'head', 'hand_L', 'hand_R'])]) o[j] = new V().setFromMatrixPosition(m.rig.bones[j].matrixWorld).applyMatrix4(inv)
      const l = (h) => { const x = s.legs[h]; return `${h}[${x.kind} u${x.u.toFixed(2)} y${x.yaw[0].toFixed(2)}${x.back ? ' bk' : ''}${x.round >= 0 ? ` rnd${x.round.toFixed(2)}` : ''}${x.pin ? ` pin${x.hold.toFixed(2)}/${x.step.toFixed(2)}` : ''} x${o[`foot_${h}`].x.toFixed(2)} z${o[`foot_${h}`].z.toFixed(2)} y${o[`foot_${h}`].y.toFixed(2)} off${x.ease.map((e) => e.off.toFixed(2))} at${x.ease.map((e) => e.at.toFixed(2))} cr${x.cross[0].toFixed(2)}]` }
      const c = `t${R.clockPos.toFixed(2)} v${Math.hypot(m.vx, m.vz).toFixed(1)} a${s.ax[0].toFixed(0)},${s.az[0].toFixed(0)} ang${m.angle.toFixed(2)} trav${s.travel.toFixed(2)}${s.back ? ' BACK' : ''} stop${s.stop[0].toFixed(2)} carve${s.carve[0].toFixed(2)} cr${s.crossDir.toFixed(2)} need${s.need[0].toFixed(2)} look${s.look[0].toFixed(2)} tw${s.twist[0].toFixed(2)} ln${s.lean[0].toFixed(2)} pv${s.pelvis[0].toFixed(2)} grip:${m.hold?.state ?? ""} clips:${(m.layer?.acting?.() ?? []).map((a) => a.name + a.w.toFixed(2)).join("+")} head ${o.head.x.toFixed(2)},${o.head.y.toFixed(2)},${o.head.z.toFixed(2)} hR ${o.hand_R.x.toFixed(2)},${o.hand_R.y.toFixed(2)},${o.hand_R.z.toFixed(2)} hip ${o.hips.x.toFixed(2)},${o.hips.y.toFixed(2)},${o.hips.z.toFixed(2)} ${l('L')} ${l('R')}`
      const h = hist.get(m) ?? []; hist.set(m, h); h.push({ o, c }); men++
      if (h.length > 6) h.shift()
      if (h.length === 6) {
        const [, , A, B, C] = h; let worst = null
        for (const j of J) { const a = Math.hypot(...['x', 'y', 'z'].map((q) => A.o[j][q] - 2 * B.o[j][q] + C.o[j][q])) * 3600 * 0.3048; if (a > over) { n[j] = (n[j] ?? 0) + 1; if (!worst || a > worst.a) worst = { a, j } } }
        if (worst) hits.push({ a: worst.a, j: worst.j, id: m.playerId, rows: h.slice(1).map((x) => x.c) })
      }
    }
  }
  return { men, n, hits: hits.sort((x, y) => y.a - x.a) }
}, { at: Number(f('at', 230)), secs: Number(f('secs', 20)), over: Number(f('over', 60)), joints: f('joints', 'hips,head,foot_L,foot_R,hand_L,hand_R').split(',') })
await b.close()
console.log(`man-frames ${res.men}, over the line ${JSON.stringify(res.n)}, events ${res.hits.length}`)
const seen = new Set(); let k = 0
for (const h of res.hits) { const key = h.id + h.rows[2].slice(0, 6); if (seen.has(key)) continue; seen.add(key); if (k++ >= Number(f('top', 12))) break; console.log(`\n${h.a.toFixed(0)} m/s2 ${h.j} ${h.id}\n  ` + h.rows.join('\n  ')) }
