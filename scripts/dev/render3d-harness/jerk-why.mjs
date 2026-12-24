// Which few things in the skating core cause most of the jerks the jank meter counts: every spike in live play is matched with what
// had just happened to that man (a push began, a skate was set down, he turned to go backward, a stop, a grip change ...).
//   R3D_PORT=5202 node scripts/dev/render3d-harness/jerk-why.mjs [--seed=3] [--at=237,2181,4125] [--secs=20] [--q=] [--list=12] [--joint=head]
// `x` = how much likelier a spike is in the 0.12 s after that thing than on an average frame. Silent, nothing drawn.
import { chromium } from 'playwright-core'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&arena=0&w=640&h=360&seed=${f('seed', 3)}&engine=agent&model=owner&core=1&${f('q', '')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await p.waitForTimeout(1500)
const r = await p.evaluate(({ ats, secs, only }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const J = { head: 25, hand_L: 130, hand_R: 130, foot_L: 250, foot_R: 250, stick_blade: 180 }
  const V = R.camera.position.constructor, tags = {}, base = {}, by = {}, list = []; let now = 1000, frames = 0, spikes = 0
  for (const at of ats) {
    R.seekFraction((at - 2) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 120; i++) R.animLoop((now += 1000 / 60))
    const men = new Map()
    for (let k = 0; k < secs * 60; k++) {
      R.animLoop((now += 1000 / 60))
      for (const m of [...R.homePoses, ...R.awayPoses]) {
        if (!m.playerId || m.rig.goalie || !m.rig.visible || m.mode === 'idle') { men.delete(m); continue }
        const s = R.core.men.get(m.rig), share = R.coreShare(m), h = men.get(m) ?? { p: [], since: {}, was: {}, hot: {} }; men.set(m, h)
        m.rig.root.updateMatrixWorld(true)
        const inv = m.rig.root.matrixWorld.clone().invert(), o = {}; for (const j in J) o[j] = new V().setFromMatrixPosition(m.rig.bones[j].matrixWorld).applyMatrix4(inv)
        const vx = m.vx, vz = m.vz, w = h.was, T = {}
        const mark = (n, on) => { if (on) h.since[n] = 0 }
        for (const n in h.since) h.since[n]++
        const st = { grip: m.rig.gripState, mode: m.mode, clips: (m.layer?.playing ?? []).join('+'), own: share > 0.99 ? 'all' : share < 0.01 ? 'none' : 'part', back: s?.back, stopping: s?.stopping, last: s?.last }
        for (const n of ['grip', 'mode', 'clips', 'back', 'stopping']) mark(n === 'clips' ? 'clip starts or ends' : n === 'back' ? 'turns to or from backward' : n === 'stopping' ? 'stop begins or ends' : `${n} change`, w.st && w.st[n] !== st[n])
        if (st.own === 'part') h.since['core coming or going'] = 0
        if (st.own === 'none') h.since['not the core (a clip or another layer has him)'] = 0
        if (w.v) { const a = Math.hypot(vx - w.v[0], vz - w.v[1]) * 60; mark('sim pull over 45 ft/s2', a > 45); const d = Math.abs(Math.atan2(Math.sin(m.angle - w.ang), Math.cos(m.angle - w.ang))) * 60; mark('body turning over 4 rad/s', d > 4) }
        if (s && share > 0.01) for (const q of ['L', 'R']) { const l = s.legs[q], c = w[q]; if (c) { mark(`push begins (${l.kind})`, l.u >= 0 && (c.u < 0 || l.u < c.u)); mark('skate set down', c.u >= 0 && l.u < 0); mark('toe off', c.u < 0.5 && c.u >= 0 && l.u >= 0.5); mark('skate turned round (pivot)', l.round >= 0); mark('pin let go or taken', !!l.pin !== c.pin); mark('standing step', l.step >= 0) } w[q] = { u: l.u, pin: !!l.pin } }
        if (s && share > 0.01) mark('hips held down by a short leg', s.hy[0] > s.top + 0.02)
        w.st = st; w.v = [vx, vz]; w.ang = m.angle
        frames++; const live = Object.keys(h.since).filter((n) => h.since[n] <= 7); for (const n of live) base[n] = (base[n] ?? 0) + 1
        h.p.push(o); if (h.p.length > 3) h.p.shift()
        if (h.p.length === 3) for (const j in J) {
          if (only && j !== only) continue
          const a = Math.hypot(...['x', 'y', 'z'].map((q) => h.p[0][j][q] - 2 * h.p[1][j][q] + h.p[2][j][q])) * 3600 * 0.3048
          if (a > J[j]) { if (!h.hot[j]) { spikes++; by[j] = (by[j] ?? 0) + 1; for (const n of live.length ? live : ['(nothing)']) tags[n] = (tags[n] ?? 0) + 1; list.push({ a: Math.round(a), j, id: m.playerId, t: +R.clockPos.toFixed(2), v: +Math.hypot(vx, vz).toFixed(0), live: live.join('; ') }) } h.hot[j] = 1 } else h.hot[j] = 0
        }
      }
    }
  }
  return { frames, spikes, by, tags, base, list }
}, { ats: f('at', '237,2181,4125').split(',').map(Number), secs: Number(f('secs', 20)), only: f('joint', '') })
await b.close()
console.log(`man-frames ${r.frames}, spikes ${r.spikes} = ${(r.spikes / (r.frames / 3600)).toFixed(1)} a skater-minute`, JSON.stringify(r.by))
for (const [n, c] of Object.entries(r.tags).sort((a, c) => c[1] - a[1])) console.log(String(c).padStart(5), `${(100 * c / r.spikes).toFixed(0)}% of spikes`.padEnd(15), `${(100 * (r.base[n] ?? r.frames) / r.frames).toFixed(1)}% of frames`.padEnd(17), `x${((c / r.spikes) / ((r.base[n] ?? r.frames) / r.frames)).toFixed(1)}`.padEnd(7), n)
for (const x of r.list.sort((a, c) => c.a - a.a).slice(0, Number(f('list', 12)))) console.log(x.a, x.j, x.id, x.t, 'v' + x.v, '|', x.live)
