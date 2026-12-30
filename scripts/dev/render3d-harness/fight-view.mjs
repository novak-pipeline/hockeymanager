// Can the two men of a fight be seen in the game's own close picture? Over whole fights: the share of its frames in which somebody else's body
// (as drawn: head, trunk, arms, legs) is between the lens and either man's head or upper body, or fills a corner of the picture. Draws nothing.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/fight-view.mjs [--seeds=15,42,7] [--q=<extra query>]
// Also: when each cut was seen by the lens (his cheek turned to it, nobody in front), the marked man's close picture, and how large the heads are.
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let all = 0, hid = 0, front = 0
for (const seed of f('seeds', '15,42,7').split(',')) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1280&h=720&seed=${seed}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002&${f('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(1500)
  p.setDefaultTimeout(0)
  const got = await p.evaluate(() => {
    const R = window.__r3d, V = R.camera.position.constructor, out = []
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
    let now = performance.now(); performance.now = () => now
    const P = (rig, n) => rig.bones[n].getWorldPosition(new V())
    const CAPS = [['hips', 'chest', 0.62], ['chest', 'head', 0.42], ['head', 'head', 0.45], ['upperarm_L', 'forearm_L', 0.24], ['forearm_L', 'hand_L', 0.2], ['upperarm_R', 'forearm_R', 0.24], ['forearm_R', 'hand_R', 0.2]]
    // how near the line from the lens to a point comes to a limb
    const near = (o, t, a, b) => { let m = 9; for (let i = 0; i <= 4; i++) { const q = a.clone().lerp(b, i / 4), d = t.clone().sub(o), L = d.length(); d.divideScalar(L); const s = q.clone().sub(o).dot(d); if (s < 0.5 || s > L - 0.3) continue; m = Math.min(m, q.distanceTo(o.clone().addScaledVector(d, s))) } return m }
    for (const F of R.fights) {
      const row = { at: Math.round(F.absT), sep: F.separateAt, frames: 0, hidden: 0, front: 0, wide: 0, by: {}, runs: [], head: 0, marked: null, why: [], down: F.down, clear: +(F.clearAt - F.absT).toFixed(1), blows: null }
      R.seekFraction((F.absT - 1.5) / window.__duration); R.setSpeed(1); R.play()
      let prev = 0
      while (R.clockPos < F.absT + F.boxAt + 9 && R.clockPos < F.clearAt - 0.5) {
        now += 1000 / 30; R.animLoop(now)
        const tau = R.clockPos - F.absT, kind = R.shot?.cut?.kind
        if (kind === 'marked') { row.marked ??= +tau.toFixed(1); row.markedTo = +tau.toFixed(1) }
        if (tau > F.separateAt + 1 && tau < F.boxAt + 1.5 && row.marked === null && R.worstMarked) { const w = R.worstMarked(F), m = w && [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === w.id && q.rig.visible); row.why.push(!w ? 'none' : !m ? 'gone' : `${P(m.rig, 'head').y.toFixed(1)}${R.shot ? 's' : ''}${R.cutTarget({ kind: 'marked', players: [w.id], holdMs: 1 }) ? 'ok' : 'x'}`); if (!R.shot) R.markedCam = null }
        const men = [...R.homePoses, ...R.awayPoses], two = men.filter((m) => m.rig.visible && (m.playerId === F.home || m.playerId === F.away))
        if (tau < 0.6 || tau > F.separateAt || two.length < 2) continue
        if (kind !== 'fight') { row.wide++; continue }
        R.scene.updateMatrixWorld(true)
        const o = R.camera.position.clone(), others = [...men, ...R.officials()].filter((m) => !two.includes(m) && m.rig.visible && m.mode !== 'idle' && Math.hypot(m.worldX.pos - o.x, m.worldZ.pos - o.z) < 60)
        const limbs = others.flatMap((m) => CAPS.map(([a, b, r]) => ({ m, a: P(m.rig, a), b: P(m.rig, b), r })))
        const by = new Set()
        for (const m of two) for (const t of [P(m.rig, 'head').add(new V(0, 0.3, 0)), P(m.rig, 'chest'), P(m.rig, 'upperarm_L'), P(m.rig, 'upperarm_R'), P(m.rig, 'spine')]) for (const l of limbs) if (near(o, t, l.a, l.b) < l.r) by.add(l.m.official ? 'official' : 'player')
        row.frames++; if (by.size) { row.hidden++; if (tau - prev > 0.05) row.runs.push(+tau.toFixed(1)); prev = tau }
        // (a body nearer than the two and in the picture, though it hides neither: a back in the corner)
        const mid = Math.min(...two.map((m) => o.distanceTo(P(m.rig, 'chest'))))
        if (limbs.some((l) => { const c = l.a.clone().lerp(l.b, 0.5), e = c.clone().project(R.camera); return o.distanceTo(c) < mid - 1 && e.z < 1 && Math.abs(e.x) < 1 && Math.abs(e.y) < 1 })) row.front++
        for (const w of by) row.by[w] = (row.by[w] ?? 0) + 1
        const d = o.distanceTo(P(two[0].rig, 'head')); row.head = Math.max(row.head, Math.round(0.85 / (2 * d * Math.tan(R.camera.fov * Math.PI / 360)) * 1080))
      }
      row.why = [...new Set(row.why)].slice(0, 8); row.blows = F.blows && Object.fromEntries(Object.entries(F.blows).map(([k, v]) => [k, v.map((q) => `${q.at} ${q.place}${q.side} ${q.force}${q.cut ? ' CUT' : ''}`)]))
      out.push(row)
    }
    return out
  })
  for (const r of got) { all += r.frames; hid += r.hidden; front += r.front; console.log(seed, JSON.stringify(r)) }
  await p.close()
}
console.log(`hidden ${hid} of ${all} frames = ${(100 * hid / Math.max(1, all)).toFixed(1)} %, somebody in front of them in the picture ${(100 * front / Math.max(1, all)).toFixed(1)} %`)
await b.close()
