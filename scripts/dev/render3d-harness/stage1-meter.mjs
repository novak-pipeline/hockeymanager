// The match camera, the Director and the officials over whole stretches of games, on the DRAWN positions (GPU skipped).
//   R3D_PORT=5196 node scripts/dev/render3d-harness/stage1-meter.mjs --seeds=3,5,8 [--from=0 --to=900] [--q=extra]
//   Before stage 1 (docs/3D-EA-STUDY.md): --q="&stand=truck&pathbank=0&livecuts=1"
// Live play only: men in the picture, how often 4 or fewer, live cuts, push-ins that lost the net or went under six men,
// how far the camera itself travels, puck lost; and spells of an official (over 35 deg) or a skater (over 45 sideways) tipped over with
// nobody touching him, and how far the linesman is from the dot at each drop.
import { chromium } from 'playwright-core'
const flag = (k, d) => { const f = process.argv.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
for (const seed of flag('seeds', '3,5,8').split(',')) {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.error('page:', e.message))
  await page.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5196}/?hud=0&arena=0&w=1280&h=720&seed=${seed}&engine=agent&model=owner&style=arenaLights&cam=director&cuts=normal${flag('q', '')}`)
  await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  await page.evaluate((from) => {
    const r = window.__r3d, dur = window.__duration, V = r.camera.position.constructor, v = new V()
    r.renderer.setAnimationLoop(null); r.composer.render = () => {}; r.renderReflection = () => {}; r.adaptQuality = () => {}; r.drawLabels = () => {}
    let now = performance.now(); performance.now = () => now
    const M = (window.__m = { live: 0, men: 0, le4: 0, wide: 0, wmen: 0, wle4: 0, cuts: 0, push: 0, pushLost: 0, pushFew: 0, lost: 0, x: [1e9, -1e9], y: [1e9, -1e9], off: 0, sk: 0, dots: [], pan: [], jolt: [], top: [0, 0], draws: [] })
    let yaw0 = null, pan0 = null, tight = 0
    const ndc = (x, y, z) => { v.set(x, y, z).project(r.camera); return v.z < 1 ? Math.max(Math.abs(v.x), Math.abs(v.y)) : 9 }
    const pos = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const over = new Map(); let drop = 0
    r.seekFraction(from / dur); r.play()
    window.__go = (to, ms) => {
      const t0 = Date.now(), dt = 1 / 30
      while (r.clockPos < Math.min(to, dur - 0.1) && Date.now() - t0 < ms) {
        const seg = window.__fullPlan.find((s) => r.clockPos >= s.fromAbsT && r.clockPos < s.toAbsT)
        if (seg && seg.speed > 5) { r.seekFraction((seg.toAbsT + 0.001) / dur); r.play(); over.clear() }
        const was = r.clockPos
        r.animLoop((now += 1000 / 30)); r.camera.updateMatrixWorld()
        const t = r.clockPos, live = r.deadAt(t) === null
        const shot = r.directorNow()
        if (!live && shot && /^faceoff/.test(shot.why)) tight += 1 / 30
        for (const f of r.faceoffs) if (was < f.t && t >= f.t) { M.draws.push(+tight.toFixed(1)); tight = 0 }
        for (const f of r.faceoffs) if (was < f.t && t >= f.t) M.dots.push(Math.min(...r.officials().filter((o) => o.rig.visible).map((o) => Math.hypot(o.worldX.pos - f.x, o.worldZ.pos - f.z))))
        for (const p of [...r.allPoses(), ...r.officials()]) {
          if (!p.rig.visible || p.mode === 'idle' || p.rig.goalie) continue
          const h = pos(p.rig.bones.hips), d = pos(p.rig.bones.head)
          // (a skater's crouch is a lean forward: only the lean to the side counts for him)
          const side = (d[0] - h[0]) * Math.cos(p.angle) - (d[2] - h[2]) * Math.sin(p.angle)
          const tilt = Math.atan2(p.official ? Math.hypot(d[0] - h[0], d[2] - h[2]) : Math.abs(side), d[1] - h[1]) * 57.3
          const busy = r.hitPhys?.isActive(p.rig) || (p.layer?.playing ?? []).some((n) => /hit|fall|celly|get|kneel|slide|block|draw|faceoff|brace/.test(n)) || p.staggerTimer > 0
          const on = tilt > (p.official ? 35 : 45) && !busy && (live || p.official) && !(p.official && (r.lineBend.get(p) ?? 0) > 0.05)
          if (on && !over.get(p)) M[p.official ? 'off' : 'sk']++
          over.set(p, on)
        }
        const e = r.camera.matrixWorld.elements, yaw = Math.atan2(-e[8], -e[10]) * 57.2958
        if (!live || r.camCutFrame) yaw0 = pan0 = null
        else {
          if (yaw0 !== null) { const v = ((yaw - yaw0 + 540) % 360 - 180) * 30; M.pan.push(Math.abs(v)); if (Math.abs(v) > M.top[0]) M.top = [Math.abs(v), +t.toFixed(1)]; if (pan0 !== null) M.jolt.push(Math.abs(v - pan0) * 30); pan0 = v }
          yaw0 = yaw
        }
        if (!live) continue
        M.live++
        if (r.camCutFrame) M.cuts++
        let men = 0
        for (const p of r.allPoses()) if (p.rig.visible && p.mode !== 'idle' && ndc(p.worldX.pos, 3, p.worldZ.pos) < 0.98) men++
        M.men += men; if (men <= 4) M.le4++
        const q = r.puckMesh.position
        if (ndc(q.x, q.y, q.z) > 1) M.lost++
        if (!r.directorNow() || r.directorNow().cam === 'push') {
          M.wide++; M.wmen += men; if (men <= 4) M.wle4++
          const c = r.camera.position
          M.x = [Math.min(M.x[0], c.x), Math.max(M.x[1], c.x)]; M.y = [Math.min(M.y[0], c.y), Math.max(M.y[1], c.y)]
          if (r.bcam.push > 0.3) { M.push++; if (men < 6) M.pushFew++; if (Math.abs(q.x) > 40 && ndc(Math.sign(q.x) * 89, 2, 0) > 1) M.pushLost++ }
        }
      }
      return r.clockPos >= Math.min(to, dur - 0.1)
    }
  }, +flag('from', 0))
  while (!(await page.evaluate((to) => window.__go(to, 4000), +flag('to', 900)))) { /* on */ }
  const m = await page.evaluate(() => window.__m), pc = (a, n) => ((100 * a) / Math.max(1, n)).toFixed(1) + '%', min = m.live / 1800
  const at = (a, k) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))]?.toFixed(0)
  const d = m.dots.sort((a, c) => a - c)
  console.log(`seed ${seed}: live ${min.toFixed(1)} min | all cameras: men ${(m.men / m.live).toFixed(2)}, 4 or fewer ${pc(m.le4, m.live)} | wide: men ${(m.wmen / m.wide).toFixed(2)}, 4 or fewer ${pc(m.wle4, m.wide)} | live cuts ${m.cuts} (${(m.cuts / min).toFixed(2)}/min) | pushed in ${pc(m.push, m.live)}, of it net lost ${pc(m.pushLost, m.push)}, under six ${pc(m.pushFew, m.push)} | puck lost ${pc(m.lost, m.live)} | camera x ${m.x.map(Math.round)} height ${m.y.map(Math.round)} | tipped: officials ${m.off}, skaters ${m.sk} | nearest official to the dot at the drop p50 ${d[d.length >> 1]?.toFixed(1)} max ${d.at(-1)?.toFixed(1)} ft (${d.length}) | turning, deg/s: p90 ${at(m.pan, 0.9)} p99 ${at(m.pan, 0.99)} max ${at(m.pan, 1)} (at ${m.top[1]}), change of speed p99 ${at(m.jolt, 0.99)} deg/s2 | tight shot before each drop, s: ${m.draws.join(' ')}`)
  await page.close()
}
await b.close()
