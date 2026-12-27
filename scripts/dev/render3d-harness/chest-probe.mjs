// Why a forearm is inside his own chest (the oval clip-through.mjs counts with), on a fixed clock so two runs compare. Silent, nothing drawn.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/chest-probe.mjs [--seed=3] [--at=230,2175,4107] [--secs=20] [--q=core=1] [--deep=0.12]
// Prints the share of man-frames, split by hand (top / low), by grip and by what the skating core was doing, and the deepest cases.
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&arena=0&w=640&h=360&seed=${f('seed', 3)}&engine=agent&model=owner&${f('q', 'core=1')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await p.waitForTimeout(1500)
const r = await p.evaluate(({ ats, secs, deep }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const V = R.camera.position.constructor; let now = 1000, men = 0, carry = 0, bad = 0, badCarry = 0
  const by = {}, of = {}, worst = []
  for (const at of ats) {
    R.seekFraction((at - 2) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 120; i++) R.animLoop((now += 1000 / 60))
    for (let k = 0; k < secs * 60; k++) {
      R.animLoop((now += 1000 / 60)); if (k % 2) continue
      for (const m of [...R.homePoses, ...R.awayPoses]) {
        if (!m.playerId || !m.rig.visible || m.rig.goalie || m.mode === 'idle') continue
        const B = m.rig.bones; m.rig.root.updateMatrixWorld(true)
        const at3 = (n) => new V().setFromMatrixPosition(B[n].matrixWorld), inv = B.chest.matrixWorld.clone().invert()
        const lo = at3('hips').applyMatrix4(inv).y - 0.1, hi = at3('neck').applyMatrix4(inv).y, mir = m.rig.mirrorW > 0.5
        const s = R.core?.men.get(m.rig), rd = s && R.coreShare(m) > 0.5 ? R.core.read(m.rig).move : 'old'
        const clips = (m.layer?.playing ?? []).filter((c) => !/^hold_/.test(c)).join('+') || '-', g = m.rig.gripState ?? '-'
        men++; if (g === 'carry') carry++
        const keys = [`grip ${g}`, `move ${rd}`, `clip ${clips}`]; for (const x of keys) of[x] = (of[x] ?? 0) + 1
        let any = false
        for (const h of ['L', 'R']) {
          const A = at3(`forearm_${h}`).applyMatrix4(inv), C = at3(`hand_${h}`).applyMatrix4(inv); let d = 0, w = 0
          for (let j = 0; j <= 8; j++) { const q = A.clone().lerp(C, j / 8); if (q.y < lo || q.y > hi) continue; const e = 1 - Math.sqrt((q.x / (0.76 - deep)) ** 2 + (q.z / (0.56 - deep)) ** 2); if (e > d) { d = e; w = j } }
          if (d > 0) { any = true; const n = (h === 'L') === mir ? 'top' : 'low', key = `hand ${n}`; by[key] = (by[key] ?? 0) + 1; of[key] = -1
            worst.push({ d: +d.toFixed(2), w, n, id: m.playerId, t: +R.clockPos.toFixed(2), g, rd, clips, v: +Math.hypot(m.vx, m.vz).toFixed(0), ln: s && +s.lean[0].toFixed(2), tw: s && +s.twist[0].toFixed(2), cnt: s && +(s.counter?.[0] ?? 0).toFixed(2), tilt: s && +s.tilt[0].toFixed(2), look: s && +s.look[0].toFixed(2), back: s?.back, el: A.toArray().map((x) => +x.toFixed(2)), hd: C.toArray().map((x) => +x.toFixed(2)), mir }) }
        }
        if (any) { bad++; if (g === 'carry') badCarry++; for (const x of keys) by[x] = (by[x] ?? 0) + 1 }
      }
    }
  }
  worst.sort((a, c) => c.d - a.d)
  return { men, bad, carry, badCarry, by, of, worst }
}, { ats: f('at', '230,2175,4107').split(',').map(Number), secs: Number(f('secs', 20)), deep: Number(f('deep', 0.12)) })
await b.close()
console.log(`man-frames ${r.men}: forearm in chest ${(100 * r.bad / r.men).toFixed(2)}%, on the puck ${(100 * r.badCarry / Math.max(1, r.carry)).toFixed(2)}%`)
for (const [k, v] of Object.entries(r.by).sort((a, c) => c[1] - a[1]).slice(0, 18)) console.log(String(v).padStart(6), r.of[k] > 0 ? `${(100 * v / r.of[k]).toFixed(1)}% of ${r.of[k]}`.padEnd(18) : ''.padEnd(18), k)
const seen = new Set(); let n = 0
for (const w of r.worst) { const k = w.id + Math.round(w.t / 2); if (seen.has(k)) continue; seen.add(k); if (n++ >= Number(f('top', 14))) break; console.log(JSON.stringify(w)) }
