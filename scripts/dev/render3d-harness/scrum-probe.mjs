// Scrum probe (owner, 2026-12-14: "for the scrum I didn't really see anything happen"). Every post-whistle scrum of
// a game (StoppageEvent.scrum), on the real renderer with a fixed 60 Hz clock: the men in it, how close each pair
// is drawn (chest to chest, ft), how far their bodies move during it (root path length, ft, and the largest sway
// from where each started), how far the shoving glove travels (ft), the nearest official's distance, and whether
// the scrum is in the broadcast picture (the pair's middle inside the screen's middle 80%).
//   R3D_PORT=5203 node scripts/dev/render3d-harness/scrum-probe.mjs [--seed=5] [--n=8] [--q=...]
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5203}/?seed=${flag('seed', 5)}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(2000)
const rows = await page.evaluate((n) => {
  const R = window.__r3d; const tl = R.timeline; R.renderer.setAnimationLoop(null)
  const sc = window.__stream.filter((e) => (e.type === 'whistle' || e.type === 'periodEnd') && e.scrum && e.scrum.players.length >= 2).slice(0, n)
  const out = []
  let c = 1000
  for (const ev of sc) {
    const t0 = ev.playT
    R.seekFraction(Math.max(0, t0 - 1) / tl.duration); R.setSpeed(1); R.play()
    let g = 0
    while (R.clockPos < t0 && g++ < 200) { c += 1000 / 60; R.animLoop(c) }
    const ids = ev.scrum.players
    const start = new Map(), last = new Map(), glove = new Map()
    let path = 0, sway = 0, gloveTravel = 0, gaps = [], offi = Infinity, inPic = 0, frames = 0, px = 0, surge = 0
    const lastGap = new Map()
    g = 0
    while (R.clockPos < t0 + ev.scrum.s && g++ < 600) {
      c += 1000 / 60; R.animLoop(c)
      frames++
      const men = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && ids.includes(p.playerId))
      let cx = 0, cz = 0
      for (const p of men) {
        const r = [p.rig.root.position.x, p.rig.root.position.z]
        cx += r[0] / men.length; cz += r[1] / men.length
        if (!start.has(p)) start.set(p, r)
        const l = last.get(p); if (l) path += Math.hypot(r[0] - l[0], r[1] - l[1])
        last.set(p, r)
        const s = start.get(p); sway = Math.max(sway, Math.hypot(r[0] - s[0], r[1] - s[1]))
        for (const h of ['L', 'R']) { const e = p.rig.bones['hand_' + h].matrixWorld.elements; const k = p.playerId + h; const q = glove.get(k); if (q) gloveTravel += Math.hypot(e[12] - q[0], e[13] - q[1], e[14] - q[2]); glove.set(k, [e[12], e[13], e[14]]) }
      }
      for (let a = 0; a < men.length; a++) for (let q = a + 1; q < men.length; q++) if (men[a].team !== men[q].team) { const ea = men[a].rig.bones.chest.matrixWorld.elements, eb = men[q].rig.bones.chest.matrixWorld.elements; gaps.push(Math.hypot(ea[12] - eb[12], ea[14] - eb[14])) }
      for (const o of [R.linesman, R.linesman2, ...(R.referees ?? [])]) if (o?.rig?.visible) offi = Math.min(offi, Math.hypot(o.worldX.pos - cx, o.worldZ.pos - cz))
      const V = R.puckMesh.position.constructor
      if (men[0]) { const a = new V(men[0].worldX.pos, 6, men[0].worldZ.pos).project(R.camera), f = new V(men[0].worldX.pos, 0, men[0].worldZ.pos).project(R.camera); px += Math.abs(a.y - f.y) * 360 }
      // the pair's push: how much their mid point moves frame to frame (ft, summed), net of the pair drifting
      if (men.length >= 2) { const k = 'm'; const mx = (men[0].rig.root.position.x + men[1].rig.root.position.x) / 2, mz = (men[0].rig.root.position.z + men[1].rig.root.position.z) / 2; const l = lastGap.get(k); if (l) surge += Math.hypot(mx - l[0], mz - l[1]); lastGap.set(k, [mx, mz]) }
      const v = new V(cx, 3, cz).project(R.camera)
      if (Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.8) inPic++
    }
    gaps.sort((x, y) => x - y)
    out.push({ t: +t0.toFixed(1), men: ids.length, s: ev.scrum.s, gapP50: gaps.length ? +gaps[gaps.length >> 1].toFixed(2) : null, bodyPathFt: +(path / Math.max(1, ids.length)).toFixed(2), swayFt: +sway.toFixed(2), gloveFt: +(gloveTravel / Math.max(1, ids.length)).toFixed(2), officialFt: +offi.toFixed(1), inPicture: +(inPic / Math.max(1, frames)).toFixed(2), manPx: +(px / Math.max(1, frames)).toFixed(0), pairMoveFt: +surge.toFixed(2) })
  }
  return out
}, Number(flag('n', 8)))
for (const r of rows) console.log(JSON.stringify(r))
const m = (k) => (rows.reduce((a, r) => a + (r[k] ?? 0), 0) / Math.max(1, rows.length)).toFixed(2)
console.log(`scrums ${rows.length}: mean chest gap ${m('gapP50')} ft, body path ${m('bodyPathFt')} ft a man, sway ${m('swayFt')} ft, glove travel ${m('gloveFt')} ft a man, nearest official ${m('officialFt')} ft, in the picture ${m('inPicture')}, a man ${m('manPx')} px tall, the pair's middle moved ${m('pairMoveFt')} ft`)
await b.close()
