// Does he lurch? A man's speed along his own line at every step, three times over: the engine's own frames (4 a second), the smoothed line
// between them, and the man as drawn; with how far the renderer has him off the engine's spot. A SURGE is a gain of 3 ft/s or more in which he
// sped up harder than skates push (the engine's own most, less the faster he goes); a LURCH is speed up and down again (2 ft/s each way)
// within a second and a quarter. Nothing drawn, silent, one browser.
//   R3D_PORT=5210 node scripts/dev/render3d-harness/surge.mjs [--seed=3] [--men=p42:2540.9:2543.9,p15:2656.1:2659.1] [--spots=300,1500] [--secs=60] [--off=carryBack,carrySide] [--chop=1] [--q=back=0.5]
import { setNumbers } from './set-numbers.mjs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const men = opt('men', '').split(',').filter(Boolean).map((m) => { const [id, a, z] = m.split(':'); return { id, a: +a, z: +z } })
const spots = opt('spots', '').split(',').filter(Boolean).map(Number), secs = Number(opt('secs', 60)), off = opt('off', '').split(',').filter(Boolean), chop = opt('chop', '') === '1'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
try {
  const p = await b.newPage({ viewport: { width: 320, height: 200 } })
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  await p.addInitScript(() => performance.setResourceTimingBufferSize(5000))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&arena=0&w=320&h=200&seed=${opt('seed', 3)}&engine=agent&model=owner&${opt('q', '')}`, { timeout: 180000 })
  await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 300000 }); await p.waitForTimeout(1500)
await setNumbers(p)
  await p.evaluate(({ off, chop }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
    for (const k of off) { if (typeof R[k] !== 'boolean') throw new Error(`no switch ${k}`); R[k] = false }
    const gaps = [20, 33, 67, 25, 50, 17, 42]; let now = 1e6, n = 0
    // with the puck: blade to puck on the ice (-1: blade in the air), the puck ahead of his skates' middle, and the nearest man drawn
    const hold = (q, s) => {
      const w = q.rig.bladeWorld?.(), P = R.puckMesh.position, dx = P.x - q.worldX.pos, dz = P.z - q.worldZ.pos
      let near = 99; for (const o of [...R.homePoses, ...R.awayPoses]) if (o !== q && o.rig.visible) near = Math.min(near, Math.hypot(o.worldX.pos - q.worldX.pos, o.worldZ.pos - q.worldZ.pos))
      const all = [...s.home.map((g, i) => [s.homeIds[i], g]), ...s.away.map((g, i) => [s.awayIds[i], g])], me = all.find((x) => x[0] === q.playerId)[1]
      let own = 99; for (const [i, g] of all) if (i !== q.playerId) own = Math.min(own, Math.hypot((g.x - me.x) * 100, (g.y - me.y) * 42.5))
      return [w && w.y < 0.6 ? Math.hypot(w.x - P.x, w.z - P.z) : -1, dx * Math.sin(q.angle) + dz * Math.cos(q.angle), near, own]
    }
    window.__run = (a, z, only) => {
      R.seekFraction(Math.max(0, a - 2) / window.__duration); R.setSpeed(1); R.play()
      const out = {}
      for (let k = 0; R.clockPos < z && k < (z - a + 4) * 90; k++) {
        R.animLoop((now += chop ? gaps[n++ % gaps.length] : 1000 / 60))
        const t = R.clockPos, s = t >= a ? R.timeline.sampleAt(t) : null; if (!s) continue
        for (const q of [...R.homePoses, ...R.awayPoses]) {
          const id = q.playerId; if (!id || !q.rig.visible || q.mode !== 'play' || (only && id !== only)) continue
          const i = s.homeIds.indexOf(id), g = i >= 0 ? s.home[i] : s.away[s.awayIds.indexOf(id)]; if (!g) continue
          const B = q.rig.bones, stopped = R.deadAt(t) !== null || R.goalSeq || R.hitPhys?.isActive(q.rig) ? 1 : 0
          ;(out[id] ??= []).push([t, g.x * 100, g.y * 42.5, q.worldX.pos, q.worldZ.pos, q.angle, s.carrier === id ? 1 : 0, stopped, R.standBack?.get(q)?.s ?? R.standBack?.get(q) ?? 0, R.standSide?.get(q)?.s ?? 0, B.hips.matrixWorld.elements[13], B.chest.matrixWorld.elements[12], B.chest.matrixWorld.elements[14], ...(s.carrier === id ? hold(q, s) : [])])
        }
      }
      return out
    }
    // the engine's own frames, a man at a time
    window.__frames = (id, a, z) => R.timeline.frames.map(({ absT, frame: e }) => [absT, [...e.home, ...e.away].find((q) => q.player === id), e.puckCarrier === id]).filter((r) => r[1] && r[0] >= a - 0.3 && r[0] <= z + 0.3).map((r) => [r[0], r[1].pos.x * 100, r[1].pos.y * 42.5, r[2], r[1].act ?? ''])
  }, { off, chop })
  // the most skates give at this speed (ft/s2): physics.ts, a quick man fresh
  const most = (v) => 20 * Math.max(0.12, 1 - (v / 33) ** 2)
  // speed (over 1/10 s) and how fast it changes (over 1/5 s), along the rows; X and Z are the columns
  const speeds = (r, X, Z) => {
    const at = (t, k) => { let j = k; while (j > 0 && r[j][0] > t) j--; while (j < r.length - 1 && r[j + 1][0] <= t) j++; const c = r[j], d = r[Math.min(j + 1, r.length - 1)], f = d[0] > c[0] ? Math.max(0, Math.min(1, (t - c[0]) / (d[0] - c[0]))) : 0; return [c[X] + (d[X] - c[X]) * f, c[Z] + (d[Z] - c[Z]) * f] }
    const v = r.map((q, i) => { const a = at(q[0] - 0.05, i), c = at(q[0] + 0.05, i); return Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.1 })
    const vAt = (t, k) => { let j = k; while (j > 0 && r[j][0] > t) j--; while (j < r.length - 1 && r[j + 1][0] <= t) j++; const d = Math.min(j + 1, r.length - 1), f = r[d][0] > r[j][0] ? Math.max(0, Math.min(1, (t - r[j][0]) / (r[d][0] - r[j][0]))) : 0; return v[j] + (v[d] - v[j]) * f }
    return { v, a: r.map((q, i) => (vAt(q[0] + 0.1, i) - vAt(q[0] - 0.1, i)) / 0.2) }
  }
  const events = (r, { v, a }) => {
    const surges = [], lurches = []
    for (let i = 0; i < r.length;) {
      if (a[i] <= 1) { i++; continue }
      let j = i, hard = 0; while (j + 1 < r.length && a[j + 1] > 1) { if (a[j] > most(v[j]) * 1.1) hard = Math.max(hard, a[j]); j++ }
      if (hard && v[j] - v[i] >= 3) surges.push([r[i][0], r[j][0], v[i], v[j], hard, i])
      i = j + 1
    }
    let hi = 0, lo = 0, dir = 0; const turns = []
    for (let i = 1; i < r.length; i++) { if (v[i] > v[hi]) hi = i; if (v[i] < v[lo]) lo = i; if (dir >= 0 && v[hi] - v[i] >= 2) { if (dir) turns.push([hi, 1]); dir = -1; lo = hi = i } else if (dir <= 0 && v[i] - v[lo] >= 2) { if (dir) turns.push([lo, -1]); dir = 1; lo = hi = i } }
    for (let i = 2; i < turns.length; i++) if (turns[i - 1][1] === 1 && r[turns[i][0]][0] - r[turns[i - 2][0]][0] < 1.25) lurches.push(turns[i - 1][0])
    return { surges, lurches }
  }
  for (const { id, a, z } of men) {
    const [rows, fr] = [await p.evaluate(({ id, a, z }) => window.__run(a - 0.6, z + 0.6, id), { id, a, z }), await p.evaluate(({ id, a, z }) => window.__frames(id, a, z), { id, a, z })]
    const r = rows[id] ?? []; console.log(`\n== ${id} ${a} to ${z}: engine frames (time, speed since the last, change in ft/s2, * = harder than skates push)`)
    let was = 0; fr.forEach((q, i) => { if (!i) return; const p0 = fr[i - 1], dt = q[0] - p0[0], v = Math.hypot(q[1] - p0[1], q[2] - p0[2]) / dt, acc = i > 1 ? (v - was) / dt : 0; console.log(` ${q[0].toFixed(2)} ${v.toFixed(1).padStart(5)} ${acc.toFixed(0).padStart(4)}${acc > most(was) * 1.1 ? '*' : ' '} ${q[3] ? 'puck' : ''} ${q[4]}`); was = v })
    if (!r.length) { console.log(' (not drawn)'); continue }
    const inside = (e) => ({ surges: e.surges.filter((u) => u[1] > a && u[0] < z), lurches: e.lurches.filter((k) => r[k][0] > a && r[k][0] < z) }), L = speeds(r, 1, 2), D = speeds(r, 3, 4), dl = inside(events(r, L)), dd = inside(events(r, D))
    console.log(' every 1/20 s: time | line speed, change | drawn speed, change | ahead of the engine spot ft | stood back, aside | hips | chest ahead of him')
    for (let i = 0; i < r.length; i++) {
      const q = r[i]; if (q[0] < a || q[0] > z || (i && Math.floor(q[0] * 20) === Math.floor(r[i - 1][0] * 20))) continue
      const s = Math.sin(q[5]), c = Math.cos(q[5]), f = (n, k = 1) => n.toFixed(k).padStart(5)
      console.log(` ${q[0].toFixed(2)} |${f(L.v[i])} ${f(L.a[i], 0)}${L.a[i] > most(L.v[i]) * 1.1 ? '*' : ' '}|${f(D.v[i])} ${f(D.a[i], 0)}${D.a[i] > most(D.v[i]) * 1.1 ? '*' : ' '}|${f((q[3] - q[1]) * s + (q[4] - q[2]) * c, 2)} |${f(q[8], 2)} ${f(q[9], 2)} |${f(q[10], 2)} |${f((q[11] - q[3]) * s + (q[12] - q[4]) * c, 2)} ${q[6] ? 'puck' : ''}`)
    }
    for (const [n, e] of [['line', dl], ['drawn', dd]]) console.log(` ${n}: surges ${e.surges.map((s) => `${s[0].toFixed(2)}-${s[1].toFixed(2)} ${s[2].toFixed(0)}>${s[3].toFixed(0)} ft/s at ${s[4].toFixed(0)}`).join(', ') || 'none'}; lurches ${e.lurches.map((k) => r[k][0].toFixed(2)).join(', ') || 'none'}`)
  }
  const sum = {}, held = [], from = {}, gone = { n: 0, off: [], slide: [], drawn: 0, line: 0, s: 0 }
  // where a drawn surge with the puck comes from: the engine's own speed over the same time, the stand off the puck, or the first half second with it
  const why = (r, u, L) => {
    const i = u[5], j = r.findIndex((q) => q[0] >= u[1]), a = r.findIndex((q) => q[0] >= u[0] - 0.15), z = r.findIndex((q) => q[0] >= u[1] + 0.15)
    const part = L.v.slice(a, z < 0 ? r.length : z), lo = Math.min(...part), hi = Math.max(...part.slice(part.indexOf(lo))), gain = u[3] - u[2], own = hi - lo
    const rate = (k) => { const b = Math.max(0, k - 3), c = Math.min(r.length - 1, k + 3); return (r[b][8] - r[c][8]) / (r[c][0] - r[b][0]) }, stand = rate(j) - rate(i), since = r[i][0] - r[0][0], left = r[r.length - 1][0] - r[j][0]
    const k = own >= gain * 0.7 ? 'the engine speeds him up' : since < 0.5 ? 'just got the puck' : left < 0.4 ? 'about to let it go' : stand >= gain * 0.3 ? 'the stand off the puck' : 'other'
    from[k] = (from[k] ?? 0) + 1
    if (opt('list', '')) console.log(`  ${r.id} ${u[0].toFixed(2)}-${u[1].toFixed(2)} ${u[2].toFixed(0)}>${u[3].toFixed(0)} ft/s at ${u[4].toFixed(0)}, engine ${lo.toFixed(0)}>${hi.toFixed(0)}, stood back ${r[i][8].toFixed(2)}>${r[j][8].toFixed(2)}, aside ${r[i][9].toFixed(2)}>${r[j][9].toFixed(2)}, had it ${since.toFixed(2)} s, loses it in ${left.toFixed(2)} s: ${k}`)
  }
  // a second and a half after he lets the puck go: how far he is drawn off the engine's spot, and how fast that changes
  const after = (all, L, D) => {
    for (let i = 1; i < all.length; i++) {
      if (!all[i - 1][6] || all[i][6] || i > all.length - 42 || all[i][0] - all[i - 1][0] > 0.12) continue
      const r = []; for (let k = i; k < all.length && all[k][0] < all[i][0] + 1.5 && !all[k][7] && !all[k][6] && (k === i || all[k][0] - all[k - 1][0] < 0.12); k++) r.push(all[k])
      if (r.length < 30) continue
      const o = r.map((q) => [q[3] - q[1], q[4] - q[2]])
      gone.n++; gone.s += r[r.length - 1][0] - r[0][0]; gone.off.push(Math.max(...o.map((v) => Math.hypot(...v))))
      let most = 0; for (let k = 6; k < r.length; k++) most = Math.max(most, Math.hypot(o[k][0] - o[k - 6][0], o[k][1] - o[k - 6][1]) / (r[k][0] - r[k - 6][0]))
      gone.slide.push(most); for (const [k, S] of [['drawn', D], ['line', L]]) gone[k] += events(r, { v: S.v.slice(i, i + r.length), a: S.a.slice(i, i + r.length) }).surges.length
    }
  }
  for (const t of spots) {
    const rows = await p.evaluate(({ t, secs }) => window.__run(t, t + secs, null), { t, secs })
    for (const [id, all] of Object.entries(rows)) {
      // stretches of live play in one piece; his speed is taken over the whole stretch, and only then is it cut into with the puck and without
      // (cut first, the first step of every spell counted half: 11 to 22 ft/s the moment he got the puck)
      const whole = []; let cur = []
      for (const q of all) { if (q[7] || (cur.length && q[0] - cur[cur.length - 1][0] > 0.12)) { whole.push(cur); cur = [] } if (!q[7]) cur.push(q) }
      whole.push(cur)
      for (const w of whole) {
        if (w.length < 60) continue
        const L = speeds(w, 1, 2), D = speeds(w, 3, 4), cut = (S, a, z) => ({ v: S.v.slice(a, z), a: S.a.slice(a, z) }), m = 12 // (and the stretch's own ends left out)
        after(w, L, D)
        for (let a = m; a < w.length - m;) {
          let z = a; while (z < w.length - m && w[z][6] === w[a][6]) z++
          if (z - a > 40) {
            const r = w.slice(a, z), l = cut(L, a, z), d = cut(D, a, z); r.id = id
            if (r[0][6]) held.push(...r)
            for (const [n, S] of [['line', l], ['drawn', d]]) {
              const e = events(r, S), k = `${n}, ${r[0][6] ? 'with the puck' : 'without it'}`, o = (sum[k] ??= [0, 0, 0])
              if (n === 'drawn' && r[0][6]) for (const u of e.surges) why(r, u, l)
              o[0] += r[r.length - 1][0] - r[0][0]; o[1] += e.surges.length; o[2] += e.lurches.length
            }
          }
          a = z
        }
      }
    }
  }
  for (const [k, [s, n, l]] of Object.entries(sum)) console.log(k.padEnd(24), `${s.toFixed(0)} man-seconds, surges ${((60 * n) / s).toFixed(2)} a minute, lurches ${((60 * l) / s).toFixed(2)} a minute`)
  const n = Object.values(from).reduce((x, y) => x + y, 0)
  if (n) console.log(`drawn surges with the puck come from: ${Object.entries(from).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  if (gone.n) { const q = (l, u) => [...l].sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * u))].toFixed(1); console.log(`1.5 s after he lets it go (${gone.n} times): most he is off the engine's spot ${q(gone.off, 0.5)} ft, worst tenth ${q(gone.off, 0.9)}; fastest slide against it ${q(gone.slide, 0.5)} ft/s, worst tenth ${q(gone.slide, 0.9)}; surges a minute ${((60 * gone.drawn) / gone.s).toFixed(0)}, the engine's own ${((60 * gone.line) / gone.s).toFixed(0)}`) }
  if (held.length) {
    const of = (k, f = () => true) => held.map((q) => q[k]).filter(f).sort((x, y) => x - y), at = (l, u) => l[Math.min(l.length - 1, Math.floor(l.length * u))]?.toFixed(2)
    const blade = of(13, (x) => x >= 0), ahead = of(14), near = of(15), own = of(16), back = of(8)
    console.log(`with the puck: blade to puck ${at(blade, 0.5)} ft, 90% under ${at(blade, 0.9)}, over 0.6 ft ${((100 * blade.filter((x) => x > 0.6).length) / held.length).toFixed(0)}%, blade up ${((100 * (held.length - blade.length)) / held.length).toFixed(0)}% | puck ahead of him ${at(ahead, 0.05)} / ${at(ahead, 0.5)} / ${at(ahead, 0.95)} ft | stood back ${at(back, 0.5)}, 90% under ${at(back, 0.9)} | nearest man under 2 ft ${((100 * near.filter((x) => x < 2).length) / held.length).toFixed(1)}%, under 2.5 ft ${((100 * near.filter((x) => x < 2.5).length) / held.length).toFixed(1)}% (the engine's own ${((100 * own.filter((x) => x < 2.5).length) / held.length).toFixed(1)}%)`)
  }
} finally { await b.close() }
