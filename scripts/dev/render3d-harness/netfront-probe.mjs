// Net-front probe: does play in front of the net read as men fighting for ice, or as bodies floating
// about? Runs the real renderer on a fixed 60 Hz clock over every net-front tie-up of a game (the agent
// engine's `battle` kind 'netFront': defender + forward planted for holdS) and every rebound save, and
// reports:
//   tie       per tie-up frame: the chests' gap (ft); each man's drawn root speed (drift) and speed ACROSS
//             his facing (slide); "engaged" = at least one of the two has a glove or his stick's shaft on
//             the other man's body (within 0.45 ft of his trunk); "braced" = both skates of a man planted
//             (sliding under 1 ft/s); pen = trunk in trunk (chests under 1.15 ft apart) or a forearm through
//             the other man's trunk
//   box       every skater within 20 ft of a net while a tie-up or rebound is on: share of frames sliding
//             sideways over 4 ft/s, and pairs of trunks inside each other
//   rebound   for 1.4 s after a save with a rebound: skaters within 10 ft of the puck, share of them with the blade at
//             the puck (within 1.2 ft) or in a shot / poke clip - a man next to a loose puck in the crease whacks at it
// With an outDir: broadcast-camera stills at the middle of the first --shots tie-ups (bc-NN.png) and a close
// still of the pair (cl-NN.png).
//   R3D_PORT=5193 node scripts/dev/render3d-harness/netfront-probe.mjs [outDir] [--seed=3] [--n=14] [--shots=6] [--q=extra]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? null
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
if (outDir) mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&seed=${flag('seed', 3)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const plan = await page.evaluate(({ n }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  const abs = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
  const ties = window.__stream.filter((e) => e.type === 'battle' && e.kind === 'netFront').map((e) => ({ t: abs(e), dur: e.holdS ?? e.durationS ?? 1.3, d: e.players[0], f: e.players[1] }))
  const rebs = window.__stream.filter((e) => e.type === 'save' && e.rebound).map((e) => ({ t: abs(e) }))
  return { ties: ties.slice(0, n), nTies: ties.length, rebs: rebs.slice(0, n), nRebs: rebs.length }
}, { n: Number(flag('n', 14)) })
console.log(`tie-ups ${plan.nTies} in the game (probing ${plan.ties.length}); rebound saves ${plan.nRebs} (probing ${plan.rebs.length})`)

const measure = async (win) => page.evaluate(({ win }) => {
  const R = window.__r3d
  const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
  const lerp = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]
  const men = () => [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.mode !== 'idle' && p.rig.bones.hips)
  const byId = (id) => men().find((p) => p.playerId === id) ?? null
  // signed distance of point q outside p's trunk (an oval 0.6 x 0.4 ft in his chest's frame, hips to neck); < 0 inside
  const trunkGap = (p, q) => {
    const B = p.rig.bones
    B.chest.updateWorldMatrix(true, false); const ce = B.chest.matrixWorld.elements
    const toC = (v) => { const d = [v[0] - ce[12], v[1] - ce[13], v[2] - ce[14]]; return [d[0] * ce[0] + d[1] * ce[1] + d[2] * ce[2], d[0] * ce[4] + d[1] * ce[5] + d[2] * ce[6], d[0] * ce[8] + d[1] * ce[9] + d[2] * ce[10]] }
    const lo = toC(V(B.hips))[1] - 0.1, hi = toC(V(B.neck))[1]
    const c = toC(q)
    const r = Math.sqrt((c[0] / 0.6) ** 2 + (c[2] / 0.4) ** 2)
    const radial = (r - 1) * 0.5
    const vert = c[1] < lo ? lo - c[1] : c[1] > hi ? c[1] - hi : 0
    return Math.max(radial, vert > 0 ? Math.max(vert, radial) : radial)
  }
  const shaft = (p) => {
    const B = p.rig.bones
    if (!B.stick || !p.rig.dims || B.stick.scale.x < 0.5) return null
    const e = B.stick.matrixWorld.elements, heel = V(B.stick), up = [e[4], e[5], e[6]], l = Math.hypot(...up) || 1, len = p.rig.dims.stickLen
    return [heel, [heel[0] + up[0] / l * len, heel[1] + up[1] / l * len, heel[2] + up[2] / l * len]]
  }
  const mem = new Map()
  const out = { foreBy: {}, ownBy: {}, ownIn: 0, lie: [], frames: 0, gap: [], drift: [], slide: [], engaged: 0, braced: 0, bracedOf: 0, pen: 0, foreIn: 0, box: { n: 0, slide: 0, overlap: 0, pairs: 0 }, reb: { n: 0, stick: 0 }, clips: {}, acc: [], simAcc: [], lag: [] }
  let c = performance.now()
  const step = () => { c += 1000 / 60; R.animLoop(c) }
  R.seekFraction(Math.max(0, win.from) / window.__duration); R.setSpeed(1); R.play()
  for (let i = 0; i < 6; i++) step()
  const total = Math.round((win.to - win.from) * 60)
  for (let i = 0; i < total; i++) {
    step()
    const t = R.clockPos
    const all = men()
    // per-man motion (root and skates) every frame
    for (const p of all) {
      const B = p.rig.bones
      const m = mem.get(p) ?? { root: null, foot: {} }
      mem.set(p, m)
      const rp = [p.rig.root.position.x, p.rig.root.position.z]
      m.pv = m.v
      m.v = m.root ? [(rp[0] - m.root[0]) * 60, (rp[1] - m.root[1]) * 60] : [0, 0]
      // the drawn root's acceleration (ft/s^2): a snap reads as a spike here
      m.acc = m.pv && m.root ? Math.hypot(m.v[0] - m.pv[0], m.v[1] - m.pv[1]) * 60 : 0
      // and the sim's own position, velocity and acceleration for him (is the jitter the engine's?)
      const sn = R.timeline.sampleAt(R.clockPos)
      let sp = null
      if (sn) for (const side of ['home', 'away']) { const k = (sn[side + 'Ids'] ?? []).indexOf(p.playerId); if (k >= 0) { const q = sn[side][k]; sp = [q.x * 100, q.y * 42.5] } }
      m.psv = m.sv
      m.sv = sp && m.sp ? [(sp[0] - m.sp[0]) * 60, (sp[1] - m.sp[1]) * 60] : null
      m.sacc = m.sv && m.psv ? Math.hypot(m.sv[0] - m.psv[0], m.sv[1] - m.psv[1]) * 60 : 0
      m.lag = sp ? Math.hypot(rp[0] - sp[0], rp[1] - sp[1]) : 0
      m.sp = sp
      m.root = rp
      const fx = Math.sin(p.angle), fz = Math.cos(p.angle)
      m.lat = Math.abs(m.v[0] * fz - m.v[1] * fx)
      m.spd = Math.hypot(m.v[0], m.v[1])
      let planted = 0
      for (const h of ['L', 'R']) {
        const fp = V(B['foot_' + h]), was = m.foot[h]
        m.foot[h] = fp
        if (was && Math.hypot(fp[0] - was[0], fp[2] - was[2]) * 60 < 1) planted++
      }
      m.planted = planted
    }
    // the tie-ups on this frame
    for (const tie of win.ties) {
      if (t < tie.t || t > tie.t + tie.dur) continue
      const d = byId(tie.d), f = byId(tie.f)
      if (!d || !f) continue
      out.frames++
      const cd = V(d.rig.bones.chest), cf = V(f.rig.bones.chest)
      const gap = Math.hypot(cd[0] - cf[0], cd[2] - cf[2])
      out.gap.push(gap)
      let eng = false, fore = false, own = false
      for (const [me, him] of [[d, f], [f, d]]) {
        const mm = mem.get(me)
        out.drift.push(mm.spd); out.slide.push(mm.lat); out.acc.push(mm.acc); out.simAcc.push(mm.sacc); out.lag.push(mm.lag)
        out.bracedOf++
        if (me.netReach > 0) out.foreBy[(me === d ? 'D' : 'F') + ' glove on him'] = (out.foreBy[(me === d ? 'D' : 'F') + ' glove on him'] || 0) + 1
        if (mm.planted === 2) out.braced++
        const k = me.layer && me.layer.playing.length ? me.layer.playing.join('+') : '(none)'
        out.clips[k] = (out.clips[k] || 0) + 1
        for (const h of ['L', 'R']) {
          const hp = V(me.rig.bones['hand_' + h])
          if (trunkGap(him, hp) < 0.45) eng = true
          const fa = V(me.rig.bones['forearm_' + h])
          for (let s = 0; s <= 6; s++) if (trunkGap(him, lerp(fa, hp, s / 6)) < -0.12) { fore = true; const k = (me === d ? 'D ' : 'F ') + ((h === 'L') === !me.rig.rightHanded ? 'bottom' : 'top') + ' hand' + (me.netReach > 0 ? ' (reaching)' : ''); out.foreBy[k] = (out.foreBy[k] || 0) + 1; break }
          for (let s = 2; s <= 6; s++) if (trunkGap(me, lerp(fa, hp, s / 6)) < -0.12) { own = true; const k = (me === d ? 'D ' : 'F ') + ((h === 'L') === !me.rig.rightHanded ? 'bottom' : 'top') + ' hand'; out.ownBy[k] = (out.ownBy[k] || 0) + 1; break }
        }
        const sh = shaft(me)
        if (sh) { const dv = sub(sh[1], sh[0]); out.lie.push(Math.atan2(dv[1], Math.hypot(dv[0], dv[2])) * 180 / Math.PI) }
        if (sh) for (let s = 2; s <= 8; s++) if (trunkGap(him, lerp(sh[0], sh[1], s / 10)) < 0.35) { eng = true; break }
      }
      if (eng) out.engaged++
      if (gap < 1.15) out.pen++
      if (fore) out.foreIn++
      if (own) out.ownIn++
    }
    // the box: whenever a tie-up or a rebound is on
    const on = win.ties.some((x) => t >= x.t && t <= x.t + x.dur) || win.rebs.some((x) => t >= x.t && t <= x.t + 1.4)
    if (on) {
      const near = all.filter((p) => Math.abs(Math.abs(p.worldX.pos) - 89) < 20 && Math.abs(p.worldZ.pos) < 20 && !p.official)
      for (const p of near) { out.box.n++; if (mem.get(p).lat > 4) out.box.slide++ }
      for (let a = 0; a < near.length; a++) for (let q = a + 1; q < near.length; q++) {
        out.box.pairs++
        const ca = V(near[a].rig.bones.chest), cb = V(near[q].rig.bones.chest)
        if (Math.hypot(ca[0] - cb[0], ca[2] - cb[2]) < 1.15) out.box.overlap++
      }
    }
    for (const rb of win.rebs) {
      if (t < rb.t || t > rb.t + 1.4) continue
      for (const p of all) {
        if (Math.hypot(p.worldX.pos - R.puck.x, p.worldZ.pos - R.puck.z) > 10) continue
        out.reb.n++
        const bw = p.rig.bladeWorld && p.rig.bladeWorld()
        if ((bw && Math.hypot(bw.x - R.puck.x, bw.z - R.puck.z) < 1.2) || (p.layer && p.layer.playing.some((nm) => /^(shot_|poke)/.test(nm)))) out.reb.stick++
      }
    }
  }
  return out
}, { win })

const tot = { foreBy: {}, ownBy: {}, ownIn: 0, lie: [], frames: 0, gap: [], drift: [], slide: [], engaged: 0, braced: 0, bracedOf: 0, pen: 0, foreIn: 0, box: { n: 0, slide: 0, overlap: 0, pairs: 0 }, reb: { n: 0, stick: 0 }, clips: {}, acc: [], simAcc: [], lag: [] }
const add = (o) => {
  for (const [k, v] of Object.entries(o.ownBy)) tot.ownBy[k] = (tot.ownBy[k] || 0) + v
  for (const [k, v] of Object.entries(o.foreBy)) tot.foreBy[k] = (tot.foreBy[k] || 0) + v
  tot.lie.push(...o.lie); tot.frames += o.frames; tot.gap.push(...o.gap); tot.drift.push(...o.drift); tot.slide.push(...o.slide); tot.acc.push(...o.acc); tot.simAcc.push(...o.simAcc); tot.lag.push(...o.lag)
  for (const k of ['engaged', 'braced', 'bracedOf', 'pen', 'foreIn', 'ownIn']) tot[k] += o[k]
  for (const k of ['n', 'slide', 'overlap', 'pairs']) tot.box[k] += o.box[k]
  tot.reb.n += o.reb.n; tot.reb.stick += o.reb.stick
  for (const [k, v] of Object.entries(o.clips)) tot.clips[k] = (tot.clips[k] || 0) + v
}
// windows: each tie-up and each rebound on its own (a seek per window)
const wins = [...plan.ties.map((x) => ({ from: x.t - 0.6, to: x.t + x.dur + 0.2, ties: [x], rebs: plan.rebs.filter((r) => r.t > x.t - 0.6 && r.t < x.t + x.dur) })),
  ...plan.rebs.filter((r) => !plan.ties.some((x) => r.t > x.t - 0.6 && r.t < x.t + x.dur)).map((r) => ({ from: r.t - 0.4, to: r.t + 1.5, ties: [], rebs: [r] }))]
for (const w of wins) add(await measure(w))

const shots = Number(flag('shots', 6))
if (outDir) {
  for (let k = 0; k < Math.min(shots, plan.ties.length); k++) {
    const tie = plan.ties[k]
    await page.evaluate(({ tie }) => {
      const R = window.__r3d
      let c = performance.now()
      R.seekFraction(Math.max(0, tie.t - 2.5) / window.__duration); R.setSpeed(1); R.play()
      const n = Math.round((2.5 + tie.dur * 0.5) * 60)
      for (let i = 0; i < n; i++) { c += 1000 / 60; R.animLoop(c) }
    }, { tie })
    await page.screenshot({ path: join(outDir, `bc-${String(k).padStart(2, '0')}.png`) })
    await page.evaluate(({ tie }) => {
      const R = window.__r3d
      const ps = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && (p.playerId === tie.d || p.playerId === tie.f))
      if (ps.length < 2) return
      const x = (ps[0].worldX.pos + ps[1].worldX.pos) / 2, z = (ps[0].worldZ.pos + ps[1].worldZ.pos) / 2
      const ax = ps[1].worldX.pos - ps[0].worldX.pos, az = ps[1].worldZ.pos - ps[0].worldZ.pos, l = Math.hypot(ax, az) || 1
      const sx = -az / l, sz = ax / l
      const s = z * sz + x * sx > 0 ? -1 : 1 // from the ice side of the pair
      R.camera.position.set(x + sx * s * 11, 4.6, z + sz * s * 11); R.camera.fov = 34; R.camera.updateProjectionMatrix(); R.camera.lookAt(x, 2.8, z); R.renderer.render(R.scene, R.camera)
    }, { tie })
    await page.screenshot({ path: join(outDir, `cl-${String(k).padStart(2, '0')}.png`) })
  }
}
const pct = (a, n) => (n ? (100 * a / n).toFixed(1) + '%' : '-')
const q = (arr, p) => { if (!arr.length) return '-'; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) }
console.log(`tie      frames ${tot.frames}; chest gap p10/p50/p90 ${q(tot.gap, 0.1)}/${q(tot.gap, 0.5)}/${q(tot.gap, 0.9)} ft; drift p50/p90 ${q(tot.drift, 0.5)}/${q(tot.drift, 0.9)} ft/s; slide p50/p90 ${q(tot.slide, 0.5)}/${q(tot.slide, 0.9)} ft/s`)
console.log(`         snap: drawn root accel p50/p90/p99 ${q(tot.acc, 0.5)}/${q(tot.acc, 0.9)}/${q(tot.acc, 0.99)} ft/s2, over 80: ${pct(tot.acc.filter((x) => x > 80).length, tot.acc.length)} | the sim's own p50/p90/p99 ${q(tot.simAcc, 0.5)}/${q(tot.simAcc, 0.9)}/${q(tot.simAcc, 0.99)}, over 80: ${pct(tot.simAcc.filter((x) => x > 80).length, tot.simAcc.length)} | drawn off the sim p50/p90 ${q(tot.lag, 0.5)}/${q(tot.lag, 0.9)} ft`)
console.log(`         engaged ${pct(tot.engaged, tot.frames)}; braced (both skates planted) ${pct(tot.braced, tot.bracedOf)}; trunk in trunk ${pct(tot.pen, tot.frames)}; forearm through the other ${pct(tot.foreIn, tot.frames)}; a forearm through his own trunk ${pct(tot.ownIn, tot.frames)}`)
console.log('         forearm through his own trunk, by arm (frames):', JSON.stringify(tot.ownBy))
console.log('         forearm through the other man, by arm (frames):', JSON.stringify(tot.foreBy))
console.log(`         shaft off the ice p10/p50/p90 ${q(tot.lie, 0.1)}/${q(tot.lie, 0.5)}/${q(tot.lie, 0.9)} deg (a cane is > 65)`)
console.log(`box      man-frames ${tot.box.n}; sliding sideways > 4 ft/s ${pct(tot.box.slide, tot.box.n)}; trunks inside each other ${pct(tot.box.overlap, tot.box.pairs)} of pairs`)
console.log(`rebound  man-frames near the puck ${tot.reb.n}; blade at the puck (within 1.2 ft) or in a shot / poke ${pct(tot.reb.stick, tot.reb.n)}`)
console.log('tie clips:', JSON.stringify(Object.entries(tot.clips).sort((a, c) => c[1] - a[1]).slice(0, 8)))
await b.close()
