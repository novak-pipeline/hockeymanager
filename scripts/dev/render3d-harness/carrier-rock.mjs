// The puck carrier as drawn, rocking: how often his chest turns, or he and the puck go across his line, one way and back and one way
// again with each turn within a second of the last (a rock), with a man inside 12 ft and without. Off the drawn bones. Silent.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/carrier-rock.mjs [--seed=3] [--spots=300,900,1500] [--secs=90] [--chop=1 (uneven pictures, 15 to 50 a second)] [--q=press=0 (more for the page)]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 320, height: 180 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&w=320&h=180&seed=${opt('seed', 3)}&engine=agent&model=owner&arena=0&core=1&${opt('q', '')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 }); await p.waitForTimeout(2000)
const spells = []
for (const t of opt('spots', '300,900,1500').split(',').map(Number)) spells.push(...await p.evaluate(({ t, secs, chop }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.composer.render = () => {}
  let now = performance.now(), cur = null; performance.now = () => now
  R.seekFraction(t / window.__duration); R.setSpeed(1); R.play()
  const out = [], gaps = [20, 33, 67, 25, 50, 17, 42]
  for (let i = 0, s = 0; s < secs; i++) {
    const dt = chop ? gaps[i % gaps.length] : 1000 / 60; s += dt / 1000; R.animLoop((now += dt))
    const id = R.lastSnap?.carrier, all = [...R.homePoses, ...R.awayPoses], m = id && all.find((q) => q.playerId === id && q.rig.visible)
    if (!m || cur?.id !== id) { if (cur?.r.length) out.push(cur); cur = m ? { id, r: [] } : null }
    if (!m) continue
    const h = R.homePoses.includes(m), x = m.worldX.pos, z = m.worldZ.pos, a = m.angle, c = Math.cos(a), k = Math.sin(a)
    const turn = (o) => { const e = o.matrixWorld.elements; return Math.atan2(e[8] * c - e[10] * k, e[8] * k + e[10] * c) }, across = (X, Z) => (X - x) * c - (Z - z) * k
    const e = m.rig.bones.chest.matrixWorld.elements
    cur.r.push([s, Math.min(99, ...(h ? R.awayPoses : R.homePoses).filter((q) => q.rig.visible).map((q) => Math.hypot(q.worldX.pos - x, q.worldZ.pos - z))), turn(m.rig.bones.chest), turn(m.rig.bones.hips), across(e[12], e[14]), across(R.puck.x, R.puck.z)])
  }
  if (cur?.r.length) out.push(cur)
  return out
}, { t, secs: Number(opt('secs', 90)), chop: opt('chop', '') === '1' }))
await b.close()
const near = (r) => (r[1] < 12 ? 0 : 1), secs = [0, 0]
for (const { r } of spells) for (let i = 1; i < r.length; i++) secs[near(r[i])] += r[i][0] - r[i - 1][0]
console.log(`carry seconds: near ${secs[0].toFixed(0)}, open ${secs[1].toFixed(0)}`)
for (const [name, col, amp] of [['chest turn', 2, 0.14], ['hips turn', 3, 0.14], ['chest across', 4, 0.2], ['puck across', 5, 0.8]]) {
  const rocks = [0, 0], turnsN = [0, 0]
  for (const { r } of spells) {
    let off = 0; const v = r.map((q, i) => { if (col < 4 && i) { const d = q[col] - r[i - 1][col]; off -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI } return q[col] + off }), at = []
    for (let i = 1, hi = 0, lo = 0, dir = 0; i < v.length; i++) {
      if (v[i] > v[hi]) hi = i
      if (v[i] < v[lo]) lo = i
      if (dir >= 0 && v[hi] - v[i] >= amp) { if (dir > 0) at.push(hi); dir = -1; lo = hi = i } else if (dir <= 0 && v[i] - v[lo] >= amp) { if (dir < 0) at.push(lo); dir = 1; lo = hi = i }
    }
    for (const i of at) turnsN[near(r[i])]++
    for (let i = 0; i < at.length;) { let j = i; while (j + 1 < at.length && r[at[j + 1]][0] - r[at[j]][0] <= 1) j++; if (j - i >= 2) rocks[near(r[at[i]])]++; i = j + 1 }
  }
  console.log(name.padEnd(13), 'rocks a minute near/open', rocks.map((n, i) => ((n / secs[i]) * 60).toFixed(1)).join(' / ').padEnd(12), 'turns back a minute', turnsN.map((n, i) => ((n / secs[i]) * 60).toFixed(1)).join(' / '))
}
