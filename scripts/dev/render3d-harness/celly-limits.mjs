// Every arm and thigh of the scoring side through whole goals, as they fall: from the shot to the bench (src/render3d/armTruth.ts).
// Faults: a forearm that bends to his back, an upper arm folded back behind the trunk with the elbow bent, a wrist or an elbow past its range, a thigh out to the side.
// Nothing is rendered: no render slot needed.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/celly-limits.mjs <out.json> [--seeds=3,5,7] [--goals=20] [--reactions=swipe,...] [--to=11.5] [--rows=30] [--q=<extra query>]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const seeds = opt('seeds', '3,5,7').split(',').map(Number), forced = opt('reactions', '').split(',').filter(Boolean)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const all = []
let left = Number(opt('goals', 20))
for (const seed of seeds) {
  if (left <= 0) break
  const p = await b.newPage({ viewport: { width: 480, height: 270 } })
  p.setDefaultTimeout(0); p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 600)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=480&h=270&seed=${seed}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002&${opt('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window && window.__duration > 0); await p.waitForTimeout(3500)
  await p.evaluate(async ({ src }) => {
    const T = await import(/* @vite-ignore */ src), R = window.__r3d
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
    let now = performance.now(); performance.now = () => now
    const M = R.camera.matrixWorld.constructor, V = R.camera.position.constructor, Q = R.camera.quaternion.constructor
    const arms = (rig) => {
      const sk = rig.mesh.skeleton, out = {}
      rig.root.updateMatrixWorld(true)
      if (sk.armBones) { sk.update(); for (const h of ['L', 'R']) out[h] = { our: T.armTruth(sk.armBones(h, false), h === 'L' ? 1 : -1), his: T.armTruth(sk.armBones(h, true), h === 'L' ? 1 : -1) }; return out }
      const inv = new M().copy(rig.mesh.matrixWorld).invert(), m = new M(), s = new V(), at = (n) => { const o = { p: new V(), q: new Q() }; m.multiplyMatrices(inv, rig.bones[n].matrixWorld).decompose(o.p, o.q, s); return o }
      for (const h of ['L', 'R']) { const a = at(`upperarm_${h}`), e = at(`forearm_${h}`), w = at(`hand_${h}`), c = at('chest'), t = T.armTruth({ S: a.p, E: e.p, W: w.p, upper: a.q, fore: e.q, hand: w.q, chest: new M().makeRotationFromQuaternion(c.q).setPosition(c.p) }, h === 'L' ? 1 : -1); out[h] = { our: t, his: t } }
      return out
    }
    const thigh = (rig, h) => { const B = rig.bones, d = new V().setFromMatrixPosition(B[`shin_${h}`].matrixWorld).sub(new V().setFromMatrixPosition(B[`thigh_${h}`].matrixWorld)).normalize().applyQuaternion(B.hips.getWorldQuaternion(new Q()).invert()); return Math.asin(Math.max(-1, Math.min(1, d.x * (h === 'L' ? 1 : -1)))) * 180 / Math.PI }
    // (both skates off the ice: how high the lower one is over where it stands)
    const air = (rig) => Math.min(...['L', 'R'].map((h) => rig.bones[`foot_${h}`].matrixWorld.elements[13])) - rig.dims.skate
    const held = (rig, h) => { const B = rig.bones; if (B.stick.scale.x < 0.5) return false
      const heel = new V().setFromMatrixPosition(B.stick.matrixWorld), d = new V().setFromMatrixColumn(B.stick.matrixWorld, 1).normalize(), p = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).sub(heel)
      return p.addScaledVector(d, -Math.max(0, Math.min(rig.dims.stickLen, p.dot(d)))).length() < 0.4 }
    const f = (x) => +x.toFixed(2)
    window.__goal = (from, to, reaction) => {
      const rows = []; R.setCamera('broadcast'); R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); R.gather = null
      let set = false, name = ''
      for (let i = 0; i < (to + 4) * 60; i++) {
        now += 1000 / 60; R.animLoop(now)
        if (reaction && R.gather && !set) { R.gather.reaction = reaction; set = true }
        const g = R.gather, t = R.goalSeq?.t
        if (g) name = g.reaction + ' ' + g.ending
        if (i % 2 || !name) continue
        if (t === undefined || t > to) { if (rows.length) break; continue }
        const men = [...R.homePoses, ...R.awayPoses], who = R.goalSeq.scorer, s = men.find((q) => q.playerId === who); if (!s) continue
        for (const q of men) {
          if (!q.rig.visible || q.rig.goalie || !q.playerId || q.official || q.team !== s.team || q.mode !== 'play') continue
          const a = arms(q.rig), low = q.rig.mirrorW > 0.5 ? 'R' : 'L', role = q === s ? 'scorer' : g?.slots.has(q.playerId) ? 'mate in' : 'mate off'
          for (const h of ['L', 'R']) rows.push([name, role, f(t), q.playerId, h === low ? 'low' : 'top', held(q.rig, h) ? 'on' : 'free', ...['our', 'his'].map((k) => { const x = a[h][k]; return [f(x.behind), f(x.elbow), f(x.flex), f(x.side), x.back ? 1 : 0, f(x.inside), f(x.twist), f(x.crease)] }), f(thigh(q.rig, h)), f(R.clockPos), (q.layer?.playing ?? []).filter((n) => !/^(stride|glide|cross|idle|hold)/.test(n)).join('+'), f(Math.hypot(q.vx, q.vz)), f(air(q.rig))])
        }
      }
      return rows
    }
  }, { src: `/@fs/${encodeURI(process.cwd().replace(/\\/g, '/'))}/src/render3d/armTruth.ts` })
  const goals = await p.evaluate(() => window.__r3d.benchGoals.map((g) => g.t))
  for (const [i, t] of goals.entries()) { if (left-- <= 0) break; const r = await p.evaluate(([t, to, r]) => window.__goal(t, to, r), [t - 2, Number(opt('to', 11.5)), forced.length ? forced[i % forced.length] : null]); for (const x of r) all.push([seed, i, ...x]) }
  await p.close()
}
await b.close()
writeFileSync(args[0], JSON.stringify(all))
// fault kinds, on the drawn man (his) and on our bones (our)
const kinds = { backwards: (a) => a[7] > 115 && a[1] > 35, folded: (a) => a[0] > 30 && a[1] > 35, wrist: (a) => Math.abs(a[2]) > 60 || Math.abs(a[3]) > 35, elbow: (a) => a[4] || a[1] > 145, 'in trunk': (a) => a[5] > 0.05 }
const pc = (n, d) => (100 * n / Math.max(1, d)).toFixed(1).padStart(5)
const table = (title, key) => { const G = new Map(); for (const r of all) { const k = key(r); (G.get(k) ?? G.set(k, []).get(k)).push(r) }
  console.log(`\n${title.padEnd(34)}     n  ${Object.keys(kinds).map((k) => k.padStart(8)).join(' ')}    thigh   | ours backw.  folded`)
  for (const [k, r] of [...G].sort()) console.log(String(k).padEnd(34) + String(r.length).padStart(6) + '  ' + Object.values(kinds).map((f) => pc(r.filter((x) => f(x[9])).length, r.length).padStart(8)).join(' ') + pc(r.filter((x) => x[10] > 45).length, r.length).padStart(9) + '   | ' + pc(r.filter((x) => kinds.backwards(x[8])).length, r.length).padStart(8) + pc(r.filter((x) => kinds.folded(x[8])).length, r.length).padStart(8)) }
{ const feet = all.filter((r) => r[6] === 'low'), up = feet.filter((r) => r.at(-1) > 0.15); console.log(`in the air: ${up.length} of ${feet.length} (${pc(up.length, feet.length)}%); men: ${[...new Set(up.map((r) => `${r[0]}/${r[1]} ${r[5]}`))].map((k) => { const l = up.filter((r) => `${r[0]}/${r[1]} ${r[5]}` === k); return `${k} t ${l[0][4]}-${l.at(-1)[4]} max ${Math.max(...l.map((r) => r.at(-1)))}` }).join(' | ')}`) }
console.log(`${new Set(all.map((r) => `${r[0]}/${r[1]}`)).size} goals; share of readings (%)`)
table('who, hand, on the stick', (r) => `${r[3]} ${r[6]} ${r[7]}`)
table('who, second', (r) => `${r[3]} ${String(Math.floor(r[4])).padStart(2)}`)
table('celebration, who', (r) => `${r[2]} ${r[3]}`)
// runs: one man, one hand, one fault, without a gap over 0.2 s
const runs = []
for (const [kind, f] of [...Object.entries(kinds).map(([k, f]) => [k, (r) => f(r[9])]), ['thigh', (r) => r[10] > 45]]) { const open = new Map()
  for (const r of all) { if (!f(r)) continue; const k = `${r[0]}/${r[1]}/${r[5]}/${r[6]}`, o = open.get(k); if (o && r[4] - o.to < 0.2) { o.to = r[4]; o.n++; if (r[9][0] > o.worst[9][0]) o.worst = r } else { const x = { kind, from: r[4], to: r[4], n: 1, worst: r }; open.set(k, x); runs.push(x) } } }
runs.sort((a, b) => b.n - a.n)
for (const kind of [...Object.keys(kinds), 'thigh']) { const l = runs.filter((x) => x.kind === kind); console.log(`\n${kind}: ${l.length} runs`); for (const x of l.slice(0, Number(opt('rows', 30)) / 3)) { const r = x.worst; console.log(`  ${r[0]}/${r[1]} ${r[2]} ${r[3]} ${r[5]} ${r[6]} ${r[7]} t ${x.from}-${x.to} (${((x.n * 2) / 60).toFixed(2)} s) clock ${r[11]} behind ${r[9][0]} elbow ${r[9][1]} flex ${r[9][2]} side ${r[9][3]} crease ${r[9][7]} ours crease ${r[8][7]} behind ${r[8][0]} elbow ${r[8][1]} thigh ${r[10]} v ${r[13]} ${r[12]}`) } }
