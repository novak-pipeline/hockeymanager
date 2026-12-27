// Who hangs in the air in a match: every man on the ice whose whole body (skates, knees, hips, hands, elbows, head) is off it.
// Nothing is drawn. Listed by what was going on (hop over the boards left out), with how high and how long.
//   node scripts/dev/render3d-harness/in-the-air.mjs [--port=5208] [--seed=12] [--from=20] [--secs=240] [--over=0.25 (ft)] [--fps=60 (pictures a second)] [--trace=<from>:<to>:<id>] [--json=file]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.slice(2).find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const from = Number(opt('from', 20)), to = from + Number(opt('secs', 240)), over = Number(opt('over', 0.25)), trace = opt('trace', ''), fps = Number(opt('fps', 60))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 320, height: 200 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${opt('port', 5208)}/?hud=0&arena=0&w=320&h=200&seed=${opt('seed', 12)}&engine=agent&model=owner&${opt('q', '')}`, { timeout: 180000 })
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(1500)
await p.evaluate(({ from, over, trace, fps }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  let now = 1e6; const S = (window.__air = { open: {}, done: [], frames: 0, rows: [] }), [ta, tb, who] = trace.split(':')
  const steel = (rig, h) => { const e = rig.bones[`foot_${h}`].matrixWorld.elements, s = rig.dims.skate; let y = 9; for (const z of [-0.3, 0, 0.3, 0.55]) y = Math.min(y, e[13] - e[5] * s + e[9] * z); return y }
  const at = (rig, n, r) => rig.bones[n] ? rig.bones[n].matrixWorld.elements[13] - r : 9
  R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 60; i++) R.animLoop((now += 1000 / 60))
  window.__go = (to) => {
    let stuck = 0
    while (R.clockPos < to && stuck < 200) {
      const c0 = R.clockPos; R.animLoop((now += 1000 / fps)); if (R.clockPos === c0) { R.play(); stuck++; continue }
      const t = R.clockPos
      for (const q of [...R.homePoses, ...R.awayPoses, ...R.officials(), ...R.allPoses().filter((o) => o.rig.goalie)]) {
        if (!q.rig.visible || q.mode === 'idle' || Math.abs(q.worldZ.pos) > 41) continue
        S.frames++
        q.rig.root.updateMatrixWorld(true)
        const L = steel(q.rig, 'L'), Q = steel(q.rig, 'R'), hips = at(q.rig, 'hips', 0.4)
        const low = Math.min(L, Q, hips, at(q.rig, 'shin_L', 0.25), at(q.rig, 'shin_R', 0.25), at(q.rig, 'hand_L', 0.2), at(q.rig, 'hand_R', 0.2), at(q.rig, 'forearm_L', 0.2), at(q.rig, 'forearm_R', 0.2), at(q.rig, 'head', 0.4))
        const id = q.playerId ?? 'official', g = R.getups?.get(q)
        const doing = `${(q.layer?.playing ?? []).join('+')}${R.hitPhys?.isActive(q.rig) ? ' RAGDOLL' : ''}${R.hitPhys?.isDown?.(q.rig) ? ' DOWN' : ''}${g ? ' getup' + (t - g.free).toFixed(2) : ''} ${q.official ? 'official' : q.mode}${R.goalSeq ? ' goalSeq' : ''}${R.deadAt(t) !== null ? ' dead' : ''}`
        if (trace && id === who && t >= +ta && t <= +tb) S.rows.push(`${t.toFixed(2)} L ${L.toFixed(2)} R ${Q.toFixed(2)} hips ${(hips + 0.4).toFixed(2)} low ${low.toFixed(2)} root ${q.rig.root.position.y.toFixed(2)} at ${q.worldX.pos.toFixed(1)},${q.worldZ.pos.toFixed(1)} v ${Math.hypot(q.vx, q.vz).toFixed(0)}  ${doing}`)
        const k = id === 'official' ? 'official' + R.officials().indexOf(q) : id
        if (low > over) { const o = (S.open[k] ??= { k, from: t, worst: 0, doing }); o.to = t; if (low > o.worst) Object.assign(o, { worst: low, at: t, L, R: Q, hips: hips + 0.4, doing }) }
        else if (S.open[k]) { S.done.push(S.open[k]); delete S.open[k] }
      }
    }
    return R.clockPos
  }
}, { from, over, trace, fps })
for (let t = from; t < to;) { t = Math.min(to, t + 20); await p.evaluate((t) => window.__go(t), t) }
const S = await p.evaluate(() => { const s = window.__air; s.done.push(...Object.values(s.open)); return s }); await b.close()
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify(S.done))
console.log(`seed ${opt('seed', 12)} ${from}-${to} s: ${S.done.length} times somebody is wholly off the ice by more than ${over} ft, ${S.done.reduce((a, e) => a + e.to - e.from, 0).toFixed(2)} s in all`)
S.done.sort((a, c) => c.worst * (c.to - c.from + 0.05) - a.worst * (a.to - a.from + 0.05))
for (const e of S.done.slice(0, Number(opt('list', 40)))) console.log(`  ${e.k} ${e.from.toFixed(2)}-${e.to.toFixed(2)} worst ${e.worst.toFixed(2)} ft at ${e.at.toFixed(2)}: skates ${e.L.toFixed(2)} ${e.R.toFixed(2)}, hips ${e.hips.toFixed(2)}  ${e.doing}`)
for (const r of S.rows) console.log(r)
