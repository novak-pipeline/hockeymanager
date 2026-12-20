// Deke probe (owner, 2026-12-14: "all the dekes look bad or you can't even tell something is happening"). Every
// deke event of a game (the agent engine's `deke`: kind, success, by, on), on the real renderer with a fixed 60 Hz
// clock, from 0.4 s before to 0.8 s after: did a deke clip play, how far the DRAWN puck moves across the carrier
// while it is on his blade during the move (its side-to-side range in his own frame, ft) and how far it moves overall relative to him, and how big the
// carrier is on screen at the broadcast camera (px).
//   R3D_PORT=5203 node scripts/dev/render3d-harness/deke-probe.mjs [--seed=5] [--n=20] [--q=...]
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
  const dk = window.__stream.filter((e) => e.type === 'deke' && e.playT !== undefined).slice(0, n)
  const out = []
  let c = 1000
  for (const ev of dk) {
    R.seekFraction(Math.max(0, ev.playT - 1.2) / tl.duration); R.setSpeed(1); R.play()
    let g = 0
    while (R.clockPos < ev.playT - 0.4 && g++ < 200) { c += 1000 / 60; R.animLoop(c) }
    let clip = false, on = 0, inClip = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, px = 0, fr = 0
    g = 0
    while (R.clockPos < ev.playT + 0.8 && g++ < 200) {
      c += 1000 / 60; R.animLoop(c)
      const p = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === ev.by && q.rig.visible)
      if (!p) continue
      const dekeOn = (p.layer?.playing ?? []).some((x) => x.startsWith('deke_'))
      if (dekeOn) clip = true
      const pk = R.puckMesh.position
      // only the frames of his move with the puck on his drawn blade count: the move, not the puck arriving or leaving
      const bw = p.rig.bladeWorld ? p.rig.bladeWorld() : null
      const onBlade = !!bw && Math.hypot(bw.x - pk.x, bw.z - pk.z) < 1.5
      if (dekeOn) { inClip++; if (onBlade) on++ }
      const dx = pk.x - p.worldX.pos, dz = pk.z - p.worldZ.pos, a = p.angle
      const x = dx * Math.cos(a) - dz * Math.sin(a), z = dx * Math.sin(a) + dz * Math.cos(a)
      if (dekeOn && onBlade) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z) }
      const V = R.puckMesh.position.constructor
      const h = new V(p.worldX.pos, 6, p.worldZ.pos).project(R.camera), f = new V(p.worldX.pos, 0, p.worldZ.pos).project(R.camera)
      px += Math.abs(h.y - f.y) * 360; fr++
    }
    out.push({ t: +ev.playT.toFixed(1), kind: ev.kind, success: ev.success, clip, acrossFt: isFinite(minX) ? +(maxX - minX).toFixed(2) : null, alongFt: isFinite(minZ) ? +(maxZ - minZ).toFixed(2) : null, px: +(px / Math.max(1, fr)).toFixed(0), onBlade: +(on / Math.max(1, inClip)).toFixed(2) })
  }
  return out
}, Number(flag('n', 20)))
for (const r of rows) console.log(JSON.stringify(r))
const ok = rows.filter((r) => r.acrossFt !== null)
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0 }
console.log(`dekes ${rows.length}: clip played ${rows.filter((r) => r.clip).length}; puck across the carrier p50 ${med(ok.map((r) => r.acrossFt))} ft, moved over 1 ft ${ok.filter((r) => Math.max(r.acrossFt, r.alongFt) > 1).length}/${ok.length}; carrier ${med(rows.map((r) => r.px))} px tall; puck on his blade through the move ${med(rows.map((r) => r.onBlade))} (median share of the clip)`)
await b.close()
