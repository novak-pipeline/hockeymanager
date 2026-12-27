// The jank meter's two skate numbers split by cause, over its own windows and by its own rules (the ANKLE, on the ice by its height):
// "skid" (ankle across the blade over 3 ft/s) and "still-skate slide" (body under 1.5 ft/s, ankle over 0.5 any way). For each faulty
// frame it looks at the blade itself, under the boot: a real stop, a skate in the air, the boot rolling over a blade that holds, a blade
// running along its own length, or a blade that really goes sideways.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/skate-split.mjs [--seed=5] [--core=0,1] [--windows=3] [--secs=20] [--who=0] [--q=]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.slice(2).find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const core of opt('core', '0,1').split(',')) {
  const page = await b.newPage({ viewport: { width: 640, height: 360 } })
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&w=640&h=360&seed=${opt('seed', 5)}&engine=agent&model=owner&core=${core}&${opt('q', '')}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  console.log(await page.evaluate(({ windows, secs, who }) => {
    const R = window.__r3d, dt = 1 / 60, was = new Map(), hist = new Map(), T = { skid: {}, slide: {} }, N = { skid: 0, slide: 0 }, S = { skid: {}, slide: {} }, W = {}, D = {}
    let det = [0, 0, 0]
    R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
    let now = 1000
    const put = (k, why, state, tag) => { T[k][why] = (T[k][why] ?? 0) + 1; const s = `${why} | ${state}`; if (/^blade side/.test(why)) { const e = det; const k2 = `${k} ${state}`; const d = (D[k2] ??= [0, 0, 0, 0]); d[0]++; for (let i = 0; i < 3; i++) d[i + 1] += e[i] }; S[k][s] = (S[k][s] ?? 0) + 1; if (/^blade/.test(why)) W[`${k} ${why} ${tag}`] = (W[`${k} ${why} ${tag}`] ?? 0) + 1 }
    for (let w = 0; w < windows; w++) {
      R.seekFraction(windows === 1 ? 0.5 : 0.05 + (0.9 * w) / (windows - 1)); R.setSpeed(1); R.play(); was.clear()
      for (let i = 0; i < 20; i++) R.animLoop((now += 1000 / 60))
      for (let k = 0; k < secs * 60; k++) {
        R.animLoop((now += 1000 / 60))
        for (const m of [...R.homePoses, ...R.awayPoses]) {
          if (!m.playerId || !m.rig.visible || m.rig.goalie) { was.delete(m); continue }
          m.rig.root.updateWorldMatrix(true, true)
          const own = R.coreShare(m) > 0.5, man = own ? R.core.men.get(m.rig) : null, r = m.rig.root.position, sk = m.rig.dims.skate
          const n = { id: m.playerId, x: r.x, z: r.z, v: Math.hypot(m.vx, m.vz) }, q = (hist.get(m) ?? []).concat(n.v).slice(-13); hist.set(m, q)
          for (const h of ['L', 'R']) {
            const e = m.rig.bones[`foot_${h}`].matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, z = 0.15
            n[h] = { a: [e[12], e[13], e[14]], hx: e[8] / l, hz: e[10] / l, b: [e[12] - e[4] * sk + e[8] * z, e[13] - e[5] * sk + e[9] * z, e[14] - e[6] * sk + e[10] * z] }
          }
          const o = was.get(m); was.set(m, n)
          if (!o || o.id !== n.id || Math.hypot(n.x - o.x, n.z - o.z) > 1.5) continue
          const body = Math.hypot(n.x - o.x, n.z - o.z) / dt
          for (const h of ['L', 'R']) {
            const c = n[h], p = o[h]
            if (c.a[1] > sk + 0.12 || p.a[1] > sk + 0.12) continue
            const v = (q) => { const x = (c[q][0] - p[q][0]) / dt, y = (c[q][2] - p[q][2]) / dt; return { side: Math.abs(x * -c.hz + y * c.hx), all: Math.hypot(x, y) } }
            const A = v('a'), B = v('b'), leg = man?.legs[m.rig.rightHanded ? (h === 'L' ? 'R' : 'L') : h]

            const stop = man ? man.stop[0] > 0.3 : (m.layer?.playing ?? []).some((x) => /stop/.test(x))
            const state = [m.netTie ? 'tie' : '', own ? '' : 'old layers', leg ? (leg.pin ? (leg.hold < 1 ? 'pin~' : 'pin') : 'free') : '', leg ? (leg.u >= 0 ? `push ${leg.kind} ${leg.u < 0.62 ? 'out' : 'back'}` : leg.round >= 0 ? 'set again' : leg.step >= 0 ? 'step' : 'stay') : '', (m.layer?.playing ?? []).filter((x) => !/^hold/.test(x)).join('+')].filter(Boolean).join(' ')
            
            const down = m.rig.bones.hips.matrixWorld.elements[13] < 1.7 || !!R.hitPhys?.isActive(m.rig)
            const air = Math.min(c.b[1], p.b[1]) > 0.06, tag = `${n.id} ${h} ${R.clockPos.toFixed(0)}`
            N.skid++; det = [B.side, body, leg ? Math.hypot(leg.held.x, leg.held.z) : 0]
            if (A.side > 3) put('skid', down ? 'knocked down' : stop && (q[0] - q[q.length - 1]) / (dt * Math.max(1, q.length - 1)) > 5 ? 'real stop' : stop ? 'skates across, not braking' : air ? 'in the air' : B.side <= 3 ? 'boot rolls, blade holds' : 'blade sideways', state, tag)
            if (body < 1.5) { N.slide++; if (A.all > 0.5) put('slide', down ? 'knocked down' : air ? 'in the air' : B.all <= 0.5 ? 'boot rolls, blade holds' : B.side > 0.5 ? 'blade sideways' : B.all <= body + 0.5 ? 'blade runs along with him' : 'blade runs along, faster than him', state, tag) }
          }
        }
      }
    }
    const row = (k) => `${k} ${((100 * Object.values(T[k]).reduce((a, x) => a + x, 0)) / N[k]).toFixed(1)}% of ${N[k]}: ` + Object.entries(T[k]).sort((a, x) => x[1] - a[1]).map(([w, c]) => `${w} ${((100 * c) / N[k]).toFixed(1)}`).join(' | ') + '\n' + Object.entries(S[k]).sort((a, x) => x[1] - a[1]).slice(0, 12).map(([w, c]) => `     ${String(c).padStart(4)} ${w}`).join('\n')
    return (who ? 'blade sideways, by state: frames, mean blade ft/s across, body ft/s, held ft\n' + Object.entries(D).sort((a, x) => x[1][0] - a[1][0]).slice(0, 14).map(([k, d]) => `     ${k}: ${d[0]}  ${(d[1] / d[0]).toFixed(1)}  ${(d[2] / d[0]).toFixed(1)}  ${(d[3] / d[0]).toFixed(2)}`).join('\n') + '\n' : '') + row('skid') + '\n' + row('slide') + (who ? '\n' + Object.entries(W).sort((a, x) => x[1] - a[1]).slice(0, who).map(([w, c]) => `     ${c} ${w}`).join('\n') : '')
  }, { windows: Number(opt('windows', 3)), secs: Number(opt('secs', 20)), who: Number(opt('who', 0)) }).then((s) => `seed ${opt('seed', 5)} core ${core}\n${s}`))
  await page.close()
}
await b.close()
