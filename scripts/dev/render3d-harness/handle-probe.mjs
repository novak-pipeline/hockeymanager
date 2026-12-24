// Stickhandling (src/render3d/stickhandle.ts): the drawn puck and blade in the carrier's own forehand frame, frame by frame,
// against the sim's puck. Prints how wide the sweep is, which side of the puck the blade is on and how far they part.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/handle-probe.mjs [--t=60] [--secs=60] [--seed=3] [--q=habits=0] [--trace=1]
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5183}/?hud=0&arena=0&w=640&h=360&seed=${f('seed', 3)}&engine=agent&model=owner&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
const rows = await page.evaluate(({ t, secs }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  let clock = 1000
  R.seekFraction(t / window.__duration); R.setSpeed(1); R.play()
  const out = []
  for (let i = 0; i < secs * 60; i++) {
    clock += 1000 / 60; R.animLoop(clock)
    const id = R.lastSnap?.carrier; if (!id) { out.push(null); continue }
    const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id && q.rig.visible); if (!p) { out.push(null); continue }
    const s = p.rig.rightHanded ? -1 : 1, a = p.angle, w = p.rig.bladeWorld()
    const fr = (x, z) => { const dx = x - p.worldX.pos, dz = z - p.worldZ.pos; return [s * (dx * Math.cos(a) - dz * Math.sin(a)), dx * Math.sin(a) + dz * Math.cos(a)] }
    const bl = R.bladePoint(p), B = bl ? fr(bl.x, bl.z) : [0, 0], P = fr(R.puck.x, R.puck.z), S = fr(R.lastSnap.puck.x * 100, R.lastSnap.puck.y * 42.5)
    out.push({ id, ac: p.handle?.id === id ? p.handle.across : 0, at: [p.worldX.pos, p.worldZ.pos], t: R.clockPos, amt: p.handle?.id === id ? p.handle.amt[0] : 0, P, B, S, by: w?.y ?? 0, clips: p.layer?.playing.join('+'), v: Math.hypot(p.vx, p.vz) })
  }
  return out
}, { t: Number(f('t', 60)), secs: Number(f('secs', 60)) })
await b.close()
const held = rows.filter(Boolean), on = held.filter((r) => r.amt > 0.4)
const q = (v, k) => v.length ? +[...v].sort((x, y) => x - y)[Math.min(v.length - 1, Math.floor(v.length * k))].toFixed(2) : null
// sweep: the widest the puck goes side to side in any one second he keeps it
const sweeps = []
for (let i = 0; i + 60 < rows.length; i += 15) { const w = rows.slice(i, i + 60); if (w.every((r) => r && r.id === w[0].id && r.amt > 0.4)) { const x = w.map((r) => r.P[0]); sweeps.push(Math.max(...x) - Math.min(...x)) } }
let behind = 0, moving = 0
for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], c = rows[i]; if (!a || !c || a.id !== c.id || c.amt < 0.4) continue; const v = (c.P[0] - a.P[0]) * 60; if (Math.abs(v) > 2) { moving++; if ((c.B[0] - c.P[0]) * v < 0) behind++ } }
console.log(JSON.stringify({ heldS: +(held.length / 60).toFixed(1), handlingShare: +(on.length / held.length).toFixed(2), sweepFt: { p50: q(sweeps, 0.5), p90: q(sweeps, 0.9), n: sweeps.length }, bladeBehindPuck: +(behind / moving).toFixed(2), bladeToPuck: { p50: q(held.map((r) => Math.hypot(r.B[0] - r.P[0], r.B[1] - r.P[1])), 0.5), p95: q(held.map((r) => Math.hypot(r.B[0] - r.P[0], r.B[1] - r.P[1])), 0.95) }, puckToSim: { p50: q(held.map((r) => Math.hypot(r.S[0] - r.P[0], r.S[1] - r.P[1])), 0.5), p95: q(held.map((r) => Math.hypot(r.S[0] - r.P[0], r.S[1] - r.P[1])), 0.95) }, bladeX: [0.1, 0.5, 0.9].map((k) => q(on.map((r) => r.B[0]), k)), bladeZ: [0.1, 0.5, 0.9].map((k) => q(on.map((r) => r.B[1]), k)), simX: [0.1, 0.5, 0.9].map((k) => q(held.map((r) => r.S[0]), k)), simZ: [0.1, 0.5, 0.9].map((k) => q(held.map((r) => r.S[1]), k)) }))
// how late the drawn blade is on its own rhythm: the shift (frames) at which blade and rhythm agree best
{ let best = [0, -2]
  for (let L = 0; L <= 24; L++) { let n = 0, a = 0, c = 0, aa = 0, cc = 0, ac = 0
    for (let i = L; i < rows.length; i++) { const r = rows[i], o = rows[i - L]; if (!r || !o || r.id !== o.id || r.amt < 0.6 || o.amt < 0.6) continue; n++; a += r.B[0]; c += o.ac; aa += r.B[0] ** 2; cc += o.ac ** 2; ac += r.B[0] * o.ac }
    const k = (n * ac - a * c) / Math.sqrt((n * aa - a * a) * (n * cc - c * c)); if (k > best[1]) best = [L, k] }
  console.log('blade late by', (best[0] / 60).toFixed(3), 's, agreement', best[1].toFixed(2)) }
// the longest spells of handling away from the boards, for filming: start s x length
const spells = []
for (let i = 0; i < rows.length; i++) { const r = rows[i]; const good = r && r.amt > 0.6 && Math.abs(r.at[0]) < 80 && Math.abs(r.at[1]) < 30; const l = spells.at(-1); if (good && l && l.id === r.id && i - l.i1 < 12) l.i1 = i; else if (good) spells.push({ id: r.id, t: r.t, i0: i, i1: i }) }
console.log('spells', spells.sort((x, y) => (y.i1 - y.i0) - (x.i1 - x.i0)).slice(0, 4).map((l) => `${l.id} ${l.t.toFixed(1)}s x ${((l.i1 - l.i0) / 60).toFixed(1)}`).join(', '))
if (f('trace', '0') === '1') for (const r of held.filter((_, i) => i % 4 === 0).slice(0, 90)) console.log(r.t.toFixed(2), 'ac', r.ac.toFixed(2), r.id, 'amt', r.amt.toFixed(2), 'puck', r.P.map((x) => x.toFixed(2)).join(','), 'blade', r.B.map((x) => x.toFixed(2)).join(','), 'sim', r.S.map((x) => x.toFixed(2)).join(','), 'h', r.by.toFixed(2), 'v', r.v.toFixed(0), r.clips)
