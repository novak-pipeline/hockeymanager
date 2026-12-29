// How often a man's whole body lurches: his trunk's pitch and his hips' height (and how far they are ahead of his skates) against his own
// average over the second round it. A skater keeps both nearly still while his legs work. Read from the bones after everything has moved them.
//   R3D_PORT=5202 node scripts/dev/render3d-harness/lurch.mjs --seed=12 --from=20 --secs=90 [--hold=need,posture,trunk,ask,last] [--pace=60|choppy|<a .json with measured picture times, ms>] [--man=p42] [--rows=12] [--q=]
// Counted: trunk more than --deg (7) or hips more than --ft (0.2) off that average, once per swing. With the puck, without it, a minute.
import { realBody, stopOnStandIn } from './real-body.mjs'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const port = process.env.R3D_PORT ?? 5202
const S = { from: +opt('from', 20), secs: +opt('secs', 90), pace: opt('pace', '60'), man: opt('man', ''), deg: +opt('deg', 7), ft: +opt('ft', 0.2), rows: +opt('rows', 12), hold: opt('hold', ''), ms: opt('pace', '').endsWith('.json') ? JSON.parse(readFileSync(opt('pace', ''), 'utf8')).ms.slice(10) : null }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }) // (draws nothing: the graphics card stays free)
try {
  const p = await b.newPage({ viewport: { width: 320, height: 200 } })
  await p.addInitScript(() => performance.setResourceTimingBufferSize(5000))
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)))
  stopOnStandIn(p)
  await p.goto(`http://localhost:${port}/?hud=0&arena=0&w=320&h=200&seed=${opt('seed', '12')}&engine=agent&model=owner&t=0.0002${opt('q', '') ? '&' + opt('q', '') : ''}`, { timeout: 180000 })
  await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 150000 })
  await realBody(p)
  // (--set={"rest":[0.85,0.5]}: the core's numbers tried without a restart)
  if (opt('habits', '')) await p.evaluate(async (x) => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /skaterHabits\.ts/.test(n)); Object.assign((await import(u)).HABITS, x) }, JSON.parse(opt('habits', '')))
  if (opt('set', '')) await p.evaluate(async (x) => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /motion\/core\.ts/.test(n)); Object.assign((await import(u)).CORE, x) }, JSON.parse(opt('set', '')))
  console.log(await p.evaluate((S) => {
    const R = window.__r3d, V = R.camera.position.constructor, at = (o) => new V().setFromMatrixPosition(o.matrixWorld)
    R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.renderer.render = () => {}; R.adaptQuality = () => {}
    let now = 1e6, turn = 0
    performance.now = () => now
    const gap = () => { if (S.ms) return S.ms[turn++ % S.ms.length]; if (S.pace !== 'choppy') return 1000 / Number(S.pace); const h = Math.abs(Math.sin(++turn * 12.9898) * 43758.5453) % 1, g = Math.abs(Math.sin(turn * 78.233) * 12543.123) % 1; return h < 0.08 ? 60 + 30 * g : h < 0.3 ? 16.7 : 25 + 15 * g }
    R.seekFraction((S.from - 2) / window.__duration); R.setSpeed(1); R.play()
    // (--hold=need,posture,trunk,ask,last: that one kept still for the body, the legs go on as they were: which of them does it?)
    const hold = new Set(S.hold.split(',')), core = R.core
    if (S.hold) {
      const adv = core.advance.bind(core), pose = core.pose.bind(core)
      core.advance = (s, ...r) => { if (s.kept) s.need = s.kept; adv(s, ...r); s.kept = s.need; if (hold.has('need')) s.need = [0.5, 0] }
      core.pose = (rig, i, ...r) => pose(rig, { ...i, ...(hold.has('posture') ? { posture: 0.3 } : {}), ...(hold.has('trunk') ? { trunk: 0 } : {}), ...(hold.has('ask') ? { ask: { ...i.ask, drop: 0, lean: 0, ahead: 0 } } : {}) }, ...r)
      if (hold.has('last')) R.lastWord.step = () => {}
    }
    const men = new Map()
    while (R.clockPos < S.from + S.secs) {
      R.animLoop(now += gap())
      if (R.clockPos < S.from) continue
      for (const m of [...R.homePoses, ...R.awayPoses]) {
        const id = m.playerId, s = R.core.men.get(m.rig)
        // (only a man who skates on his own: not hit, not fallen, not in a tie-up, not off the ice, the play alive; and not a goalie)
        if (!id || m.rig.goalie || !m.rig.visible || (S.man && id !== S.man) || !s || m.mode !== 'play' || (R.coreShare?.(m) ?? 1) < 0.5 || R.deadAt(R.clockPos) !== null || Math.hypot(m.vx, m.vz) < 4) continue
        m.rig.root.updateMatrixWorld(true)
        const B = m.rig.bones, h = at(B.hips), n = at(B.neck), v = Math.hypot(m.vx, m.vz), L = at(B.foot_L), F = at(B.foot_R)
        const ux = m.vx / v, uz = m.vz / v
        let a = men.get(id); if (!a) men.set(id, (a = []))
        a.push({ t: R.clockPos, deg: Math.acos(Math.min(1, (n.y - h.y) / n.distanceTo(h))) * 57.3, y: h.y, fore: (h.x - (L.x + F.x) / 2) * ux + (h.z - (L.z + F.z) / 2) * uz, v, puck: R.lastCarrier === id,
          why: `v ${v.toFixed(0)} along ${s.along[0].toFixed(0)} need ${s.need[0].toFixed(2)} ride ${s.riding[0].toFixed(2)} stop ${s.stop[0].toFixed(2)} carve ${s.carve[0].toFixed(2)} back ${s.backW[0].toFixed(2)} posture ${s.posture[0].toFixed(2)} trunk ${s.trunk[0].toFixed(2)} top ${s.top.toFixed(2)} ${m.layer?.playing?.join('+') ?? ''}` })
      }
    }
    const sum = { puck: { s: 0, deg: 0, ft: 0, any: 0, dd: [], dy: [], df: [] }, free: { s: 0, deg: 0, ft: 0, any: 0, dd: [], dy: [], df: [] } }, rows = []
    for (const [id, a] of men) {
      let on = false, i0 = 0, i1 = 0
      const out = { deg: false, ft: false }
      for (let i = 1; i < a.length; i++) {
        const f = a[i], dt = f.t - a[i - 1].t
        while (a[i0].t < f.t - 0.5) i0++
        while (i1 < a.length - 1 && a[i1 + 1].t <= f.t + 0.5) i1++
        // (a whole second of his own round it, without a hole)
        if (dt > 0.15 || a[i1].t - a[i0].t < 0.85) { on = false; continue }
        let hole = false, w = 0, d = 0, y = 0, x = 0
        for (let k = i0 + 1; k <= i1; k++) { const g = a[k].t - a[k - 1].t; if (g > 0.15) hole = true; w += g; d += a[k].deg * g; y += a[k].y * g; x += a[k].fore * g }
        if (hole) { on = false; continue }
        const c = sum[f.puck ? 'puck' : 'free'], dd = f.deg - d / w, dy = f.y - y / w
        c.s += dt; c.dd.push(Math.abs(dd)); c.dy.push(Math.abs(dy)); c.df.push(Math.abs(f.fore - x / w))
        const D = Math.abs(dd) > S.deg, Y = Math.abs(dy) > S.ft
        if (D && !out.deg) c.deg++
        if (Y && !out.ft) c.ft++
        out.deg = D || (out.deg && Math.abs(dd) > S.deg * 0.5); out.ft = Y || (out.ft && Math.abs(dy) > S.ft * 0.5)
        if ((D || Y) && !on) { c.any++; rows.push({ id, big: 0 }); on = true }
        if (on) { const r = rows[rows.length - 1], big = Math.max(Math.abs(dd) / S.deg, Math.abs(dy) / S.ft); if (big > r.big) Object.assign(r, { big, t: f.t, dd, dy, puck: f.puck, why: f.why }) }
        if (on && !out.deg && !out.ft) on = false
      }
    }
    const q = (x, k) => { if (!x.length) return 0; const s = [...x].sort((m, n) => m - n); return s[Math.floor((s.length - 1) * k)] }
    const line = (n, c) => `${n}: ${(c.s / 60).toFixed(1)} man-minutes, lurches a minute ${(c.any / Math.max(1e-6, c.s / 60)).toFixed(1)} (trunk ${(c.deg / Math.max(1e-6, c.s / 60)).toFixed(1)}, hips ${(c.ft / Math.max(1e-6, c.s / 60)).toFixed(1)}) | off his own average, median/90%/99%: trunk ${[0.5, 0.9, 0.99].map((k) => q(c.dd, k).toFixed(1)).join('/')} deg, hips ${[0.5, 0.9, 0.99].map((k) => q(c.dy, k).toFixed(2)).join('/')} ft, hips ahead of skates ${[0.5, 0.9, 0.99].map((k) => q(c.df, k).toFixed(2)).join('/')} ft`
    rows.sort((m, n) => n.big - m.big)
    return [line('with the puck', sum.puck), line('without it', sum.free), ...rows.slice(0, S.rows).map((r) => `  ${r.id} ${r.t.toFixed(2)} ${r.puck ? 'PUCK' : ''} trunk ${r.dd > 0 ? '+' : ''}${r.dd.toFixed(0)} deg hips ${r.dy > 0 ? '+' : ''}${r.dy.toFixed(2)} ft | ${r.why}`)].join('\n')
  }, S))
} finally { await b.close() }
