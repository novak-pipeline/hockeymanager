// At every shot: how is the shooter DRAWN at the release? His body's angle off the line to the net, and how far
// the puck is from his body and his blade. (The owner: "the puck being shot at the net by a player that's not
// facing it or near it".) Steps the renderer on a fixed clock from 1.2 s before each release.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/shot-facing.mjs [--seed=3] [--n=60]
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 900, height: 600 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${flag('seed', 3)}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
const res = await page.evaluate((n) => {
  const R = window.__r3d; const tl = R.timeline; R.renderer.setAnimationLoop(null)
  const shots = window.__stream.filter((e) => (e.type === 'shot' || e.type === 'missedShot') && e.playT !== undefined).slice(0, n)
  const rows = []
  let c = performance.now() + 1000
  for (const ev of shots) {
    const id = ev.by ?? ev.shooter; if (!id) continue
    R.seekFraction(Math.max(0, ev.playT - 1.2) / tl.duration); R.setSpeed(1); R.play()
    let guard = 0
    while (R.clockPos < ev.playT - 0.02 && guard++ < 240) { c += 1000 / 60; R.animLoop(c) }
    const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === id && q.rig.visible)
    if (!p) continue
    const netX = (ev.target.x > 0 ? 1 : -1) * 89 // the net he shoots at
    const toNet = Math.atan2(netX - p.worldX.pos, -p.worldZ.pos)
    const face = Math.abs(((((p.angle - toNet) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 57.3
    const bw = p.rig.bladeWorld ? p.rig.bladeWorld() : null
    const pk = R.puck
    // the sim's own facing, a quarter second apart up to the release (rad -> renderer yaw)
    rows.push({ t: +ev.playT.toFixed(2), bh: ev.shotType === 'backhand', side: Math.round((((p.angle - toNet) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) * 57.3 - 180), rh: p.rig.rightHanded, type: ev.type, kind: ev.shotType, clips: p.layer ? p.layer.playing.join('+') : '', face: Math.round(face), body: +Math.hypot(pk.x - p.worldX.pos, pk.z - p.worldZ.pos).toFixed(1), blade: bw ? +Math.hypot(pk.x - bw.x, pk.z - bw.z).toFixed(1) : null })
  }
  return rows
}, Number(flag('n', 60)))
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1]
console.log(`shots ${res.length} | body off the net line: median ${med(res.map((r) => r.face))} deg, over 100 deg: ${res.filter((r) => r.face > 100 && r.kind !== 'tip').length} (tips apart) | puck from body: median ${med(res.map((r) => r.body))} ft, over 6 ft: ${res.filter((r) => r.body > 6).length} | puck from blade: median ${med(res.map((r) => r.blade ?? 0))} ft, over 2 ft: ${res.filter((r) => (r.blade ?? 0) > 2).length}`)
// (a tip is timed at the point man's release: the man who tips it is nowhere near the puck yet, and stands with his back to the net)
for (const r of res.filter((r) => r.kind !== 'tip' && (r.face > 100 || r.body > 6 || (r.blade ?? 0) > 2)).sort((a, b) => b.face - a.face).slice(0, Number(flag('list', 10)))) console.log(JSON.stringify(r))
await b.close()
