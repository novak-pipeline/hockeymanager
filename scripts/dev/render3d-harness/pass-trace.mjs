// A pass's stick and hands, frame by frame: what the pose asks for, and what is drawn after the last word (motion/lastWord.ts).
//   R3D_PORT=5202 node scripts/dev/render3d-harness/pass-trace.mjs [--seed=3] [--n=24: passes] [--show=2: print that many in full] [--from=0]
// Per pass: hardest throw of blade and top hand (m/s2, in his own frame), asked and drawn; blade to where the sim's puck leaves from, and to the drawn puck, at the release (ft); furthest behind.
import { chromium } from 'playwright-core'
const f = process.argv.slice(2), opt = (k, d) => f.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5195}/?hud=0&arena=0&w=640&h=360&seed=${opt('seed', 3)}&engine=agent&model=owner&core=1${opt('q', '') && '&' + opt('q', '')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await p.waitForTimeout(1500)
console.log(await p.evaluate(({ n, show, from }) => {
  const R = window.__r3d, V3 = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const mode = R.lastWord.step.bind(R.lastWord), pre = new Map(), fast = new Map()
  const read = (rig) => {
    const inv = rig.root.matrixWorld.clone().invert(), w = rig.bladeWorld(), h = rig.rightHanded ? 'L' : 'R'
    return { blade: new V3(w.x, w.y, w.z).applyMatrix4(inv), hand: new V3().setFromMatrixPosition(rig.bones[`hand_${h}`].matrixWorld).applyMatrix4(inv), world: w }
  }
  R.lastWord.step = (rig, who, dt, k, watch, ...o) => { rig.root.updateMatrixWorld(true); pre.set(rig, read(rig)); fast.set(rig, k); mode(rig, who, dt, k, watch, ...o); rig.root.updateMatrixWorld(true) }
  let now = 1e6
  const all = []
  R.seekFraction(0.02); R.setSpeed(1); R.play(); R.animLoop((now += 16.7))
  for (const [id, l] of R.passes) for (const q of l) all.push({ id, q })
  all.sort((a, b) => a.q.t - b.q.t)
  const out = [], sum = { ask: [], drawn: [], hand: [], off: [], behind: [] }
  let shown = 0, done = 0
  const step = Math.max(1, Math.floor(all.length / n))
  for (let i = from; i < all.length && done < n; i += step) {
    const { id, q } = all[i]
    R.seekFraction((q.t - 1.2) / window.__duration)
    const rows = []
    for (let k = 0; k < 130; k++) {
      R.animLoop((now += 1000 / 60))
      const u = R.clockPos - q.t
      if (u < -0.6 || u > 0.8) continue
      const m = [...R.homePoses, ...R.awayPoses].find((o) => o.playerId === id)
      if (!m || !pre.has(m.rig)) continue
      const a = pre.get(m.rig), d = read(m.rig), P = R.puck?.position ?? R.puckMesh.position
      rows.push({ u, w: R.passHit.get(m)?.t === q.t ? 1 : 0, move: R.passHit.get(m)?.move, fast: fast.get(m.rig), a, d, puck: Math.hypot(d.world.x - P.x, d.world.z - P.z), spot: Math.hypot(d.world.x - q.x, d.world.z - q.z) })
    }
    if (rows.length < 40) continue
    done++
    const acc = (g, j) => j < 2 ? 0 : g(rows[j]).clone().sub(g(rows[j - 1])).multiplyScalar(60).sub(g(rows[j - 1]).clone().sub(g(rows[j - 2])).multiplyScalar(60)).length() * 60 * 0.3048
    const top = (g) => { let m = 0, at = 0; rows.forEach((r, j) => { const x = acc(g, j); if (r.u > -0.45 && r.u < 0.6 && x > m) { m = x; at = r.u } }); return [m, at] }
    const A = top((r) => r.a.blade), D = top((r) => r.d.blade), H = top((r) => r.d.hand)
    const rel = rows.reduce((x, r) => (Math.abs(r.u) < Math.abs(x.u) ? r : x))
    const behind = Math.max(...rows.filter((r) => r.u > -0.45 && r.u < 0.6).map((r) => r.a.blade.distanceTo(r.d.blade)))
    sum.ask.push(A[0]); sum.drawn.push(D[0]); sum.hand.push(H[0]); sum.off.push(rel.spot); sum.behind.push(behind)
    out.push(`${id.padEnd(4)} ${q.t.toFixed(2).padStart(8)} ${String(rel.move).padEnd(9)} blade asked ${A[0].toFixed(0).padStart(5)} at ${A[1].toFixed(2)} | drawn ${D[0].toFixed(0).padStart(5)} at ${D[1].toFixed(2)} | hand ${H[0].toFixed(0).padStart(4)} at ${H[1].toFixed(2)} | release spot ${rel.spot.toFixed(2)} drawn puck ${rel.puck.toFixed(2)} | behind ${behind.toFixed(2)}`)
    if (shown++ < show) rows.forEach((r, j) => out.push(`   u ${r.u.toFixed(3)} fast ${(r.fast ?? 0).toFixed(2)} asked ${r.a.blade.toArray().map((x) => x.toFixed(2)).join(',')} (${acc((q) => q.a.blade, j).toFixed(0)}) drawn ${r.d.blade.toArray().map((x) => x.toFixed(2)).join(',')} (${acc((q) => q.d.blade, j).toFixed(0)}) hand asked ${r.a.hand.toArray().map((x) => x.toFixed(2)).join(',')} (${acc((q) => q.a.hand, j).toFixed(0)}) puck ${r.puck.toFixed(2)}`))
  }
  const q = (a, x) => [...a].sort((c, d) => c - d)[Math.floor((a.length - 1) * x)].toFixed(2)
  out.push(...Object.entries(sum).map(([k, a]) => `${k.padEnd(7)} p50 ${q(a, 0.5)}  p90 ${q(a, 0.9)}  worst ${q(a, 1)}`))
  return out.join('\n')
}, { n: Number(opt('n', 24)), show: Number(opt('show', 0)), from: Number(opt('from', 0)) }))
await b.close()
