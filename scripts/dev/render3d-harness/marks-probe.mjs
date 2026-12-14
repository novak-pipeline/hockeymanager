// Marks probe: does the 3D view draw what the agent engine now marks in the stream (2026-12-13: src/domain/events.ts
// iron / across / dive / fromBehind / scrum / jaw / surge; src/render3d/matchMarks.ts)? Real renderer, fixed 60 Hz
// clock, default broadcast camera. Per kind, over the first --n of each in the game:
//   iron      the net's ring (rad) at its peak after the puck gets there; the frames the broadcast holds the net
//   across    the goalie's clip at the save (a sliding save must be a pad save toward the slide)
//   dive      the blocker's hips at their lowest against his standing hips (ft)
//   behind    the back-checker's lunge: chest pitch at the poke against 0.5 s before (deg)
//   scrum     the linesman's distance to the scrum's middle at its end (ft) and whether he plays official_separate;
//             the share of scrum man-frames with a glove on the other man; forearms inside a trunk (share)
//   jaw       the man's head turned toward the referee (deg off at mid-beat) and the referee facing him (deg)
//   surge     the crowd level (arena excite input) and the broadcast lens width with a surge on the attack vs none
// With an outDir: broadcast stills mid-beat (one per kind, k-NN.png) for the frame strip.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/marks-probe.mjs [outDir] [--seed=5] [--n=6] [--q=extra]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? null
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
if (outDir) mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&seed=${flag('seed', 5)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const N = Number(flag('n', 6))
const plan = await page.evaluate(() => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  const abs = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
  const S = window.__stream
  return {
    iron: R.ironHits.map((h) => ({ t: h.t, sign: h.sign, bar: h.bar })),
    across: S.filter((e) => e.type === 'save' && (e.across ?? 0) >= 3).map((e) => ({ t: abs(e), id: e.goalie, ft: e.across })),
    dive: S.filter((e) => e.type === 'blockedShot' && e.dive).map((e) => ({ t: abs(e), id: e.blocker })),
    behind: S.filter((e) => e.type === 'pokeCheck' && e.fromBehind).map((e) => ({ t: abs(e), id: e.by })),
    scrum: R.scrums.map((s) => ({ t: s.t0, t1: s.t1, ids: s.ids })),
    jaw: R.jaws.map((j) => ({ t: j.t0, t1: j.t1, id: j.id })),
    surge: R.surges.map((s) => ({ t: s.t0, t1: s.t1, side: s.side })),
    misses: S.filter((e) => e.type === 'missedShot').reduce((a, e) => { const k = e.result + (e.iron ? ':' + e.iron : ''); a[k] = (a[k] || 0) + 1; return a }, {}),
  }
})
console.log(Object.entries(plan).filter(([k]) => k !== 'misses').map(([k, v]) => `${k} ${v.length}`).join(', '), 'misses', JSON.stringify(plan.misses))

const run = (win) => page.evaluate(({ win }) => {
  const R = window.__r3d
  const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
  const men = () => [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.rig.bones.hips)
  const byId = (id) => [...men(), R.homeGoaliePose, R.awayGoaliePose].find((p) => p && p.playerId === id) ?? null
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
  const lerp = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]
  const pitch = (p) => { p.rig.bones.chest.updateWorldMatrix(true, false); const e = p.rig.bones.chest.matrixWorld.elements; const l = Math.hypot(e[4], e[5], e[6]); return Math.acos(Math.max(-1, Math.min(1, e[5] / l))) * 180 / Math.PI }
  let c = performance.now()
  const step = () => { c += 1000 / 60; R.animLoop(c) }
  R.seekFraction(Math.max(0, win.from) / window.__duration); R.setSpeed(1); R.play()
  for (let i = 0; i < 4; i++) step()
  const o = { ring: 0, keep: 0, frames: 0, clip: null, hipMin: 9, hip0: null, pitch0: null, pitchAt: null, wedge: null, sep: false, glove: 0, gloveOf: 0, clip2: 0, look: null, refFace: null, crowd: [], width: [] }
  const total = Math.round((win.to - win.from) * 60)
  for (let i = 0; i < total; i++) {
    step()
    const t = R.clockPos
    o.frames++
    if (win.kind === 'iron') {
      o.ring = Math.max(o.ring, Math.abs(R.arena.netRing(win.sign)))
      if (R.ironBeat) o.keep++
    } else if (win.kind === 'across') {
      if (!o.clip && t >= win.t) { const g = byId(win.id); o.clip = g?.layer?.playing.filter((n) => n.startsWith('g_') && n !== 'g_stance').join('+') || '(none)'; o.slide = R.choreo?.lastSlide }
    } else if (win.kind === 'dive') {
      const p = byId(win.id)
      if (p) { const y = V(p.rig.bones.hips)[1]; if (o.hip0 === null) o.hip0 = y; o.hipMin = Math.min(o.hipMin, y) }
    } else if (win.kind === 'behind') {
      const p = byId(win.id)
      if (p) { if (o.pitch0 === null) o.pitch0 = pitch(p); if (o.pitchAt === null && t >= win.t) o.pitchAt = pitch(p) }
    } else if (win.kind === 'scrum') {
      const ps = win.ids.map(byId).filter(Boolean)
      if (t >= win.t + 0.4 && t <= win.t1) {
        for (const me of ps) {
          o.gloveOf++
          let on = false, clip = false
          for (const him of ps) {
            if (him === me || him.team === me.team) continue
            for (const h of ['L', 'R']) {
              const hp = V(me.rig.bones['hand_' + h]); if (trunkGap(him, hp) < 0.45) on = true
              const fa = V(me.rig.bones['forearm_' + h]); for (let s = 0; s <= 6; s++) if (trunkGap(him, lerp(fa, hp, s / 6)) < -0.12) { clip = true; break }
            }
          }
          for (const h of ['L', 'R']) { const hp = V(me.rig.bones['hand_' + h]), fa = V(me.rig.bones['forearm_' + h]); for (let s = 2; s <= 6; s++) if (trunkGap(me, lerp(fa, hp, s / 6)) < -0.12) { clip = true; break } }
          for (const him of ps) if (him.team !== me.team) { const a = V(me.rig.bones.chest), c2 = V(him.rig.bones.chest); o.gaps = o.gaps || []; o.gaps.push(Math.hypot(a[0] - c2[0], a[2] - c2[2])) }
          if (on) o.glove++
          if (clip) o.clip2++
        }
      }
      if (Math.abs(t - win.t1) < 1 / 60 && ps.length) {
        const cx = ps.reduce((a, p) => a + p.worldX.pos, 0) / ps.length, cz = ps.reduce((a, p) => a + p.worldZ.pos, 0) / ps.length
        const ls = [R.linesman, R.linesman2].filter((l) => l && l.rig.visible)
        o.wedge = Math.min(...ls.map((l) => Math.hypot(l.worldX.pos - cx, l.worldZ.pos - cz)))
        o.sep = ls.some((l) => l.layer?.playing.includes('official_separate'))
      }
    } else if (win.kind === 'jaw') {
      if (o.look === null && t >= (win.t + win.t1) / 2) {
        const p = byId(win.id)
        const ref = p && R.jawReferee(p)
        if (p && ref) {
          p.rig.bones.head.updateWorldMatrix(true, false); const e = p.rig.bones.head.matrixWorld.elements
          const hy = Math.atan2(e[8], e[10])
          const want = Math.atan2(ref.worldX.pos - p.worldX.pos, ref.worldZ.pos - p.worldZ.pos)
          const w0 = Math.atan2(Math.sin(want - p.angle), Math.cos(want - p.angle)) * 180 / Math.PI
          o.look = { off0: Math.abs(w0), offHead: Math.abs(Math.atan2(Math.sin(want - hy), Math.cos(want - hy))) * 180 / Math.PI }
          const back = Math.atan2(p.worldX.pos - ref.worldX.pos, p.worldZ.pos - ref.worldZ.pos)
          o.refFace = Math.abs(Math.atan2(Math.sin(back - ref.angle), Math.cos(back - ref.angle))) * 180 / Math.PI
        }
      }
    } else if (win.kind === 'surge') {
      o.crowd.push([R.surgeCrowd, R.surgeTighten, R.bcam?.s?.width?.pos ?? null, R.surgeSide])
    }
  }
  return o
}, { win })

const out = {}
const take = (k, arr) => arr.slice(0, N)
const wins = [
  ...take('iron', plan.iron).map((x) => ({ kind: 'iron', from: x.t - 0.5, to: x.t + 1.2, ...x })),
  ...take('across', plan.across).map((x) => ({ kind: 'across', from: x.t - 0.6, to: x.t + 0.2, ...x })),
  ...take('dive', plan.dive).map((x) => ({ kind: 'dive', from: x.t - 0.8, to: x.t + 0.8, ...x })),
  ...take('behind', plan.behind).map((x) => ({ kind: 'behind', from: x.t - 0.6, to: x.t + 0.1, ...x })),
  ...take('scrum', plan.scrum).map((x) => ({ kind: 'scrum', from: x.t - 0.3, to: x.t1 + 0.1, ...x })),
  ...take('jaw', plan.jaw).map((x) => ({ kind: 'jaw', from: x.t - 0.3, to: x.t1, ...x })),
  ...take('surge', plan.surge).map((x) => ({ kind: 'surge', from: x.t - 3, to: Math.min(x.t1, x.t + 12), ...x })),
]
const only = flag('only', '') ? flag('only', '').split(',') : null
for (const w of wins) if (!only || only.includes(w.kind)) (out[w.kind] ??= []).push({ w, o: await run(w) })
const f = (v, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : v.toFixed(d))
const med = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN }
for (const r of out.iron ?? []) console.log(`iron    t=${f(r.w.t, 1)} ${r.w.bar ? 'bar ' : 'post'} ring peak ${f(r.o.ring, 3)} rad; net held ${r.o.keep} frames`)
for (const r of out.across ?? []) console.log(`across  t=${f(r.w.t, 1)} slid ${f(r.w.ft, 1)} ft: ${r.o.clip}`)
for (const r of out.dive ?? []) console.log(`dive    t=${f(r.w.t, 1)} hips ${f(r.o.hip0)} -> lowest ${f(r.o.hipMin)} ft`)
for (const r of out.behind ?? []) console.log(`behind  t=${f(r.w.t, 1)} chest pitch ${f(r.o.pitch0, 0)} -> ${f(r.o.pitchAt, 0)} deg`)
for (const r of out.scrum ?? []) console.log(`scrum   t=${f(r.w.t, 1)} ${r.w.ids.length} men; linesman ${f(r.o.wedge, 1)} ft from the middle at the end${r.o.sep ? ' (separating)' : ''}; glove on a man ${r.o.gloveOf ? (100 * r.o.glove / r.o.gloveOf).toFixed(0) : '-'}%; forearm in a trunk ${r.o.gloveOf ? (100 * r.o.clip2 / r.o.gloveOf).toFixed(1) : '-'}%; chests apart p50 ${f(med(r.o.gaps || []))} ft`)
for (const r of out.jaw ?? []) console.log(`jaw     t=${f(r.w.t, 1)} the ref ${f(r.o.look?.off0, 0)} deg off his chest, ${f(r.o.look?.offHead, 0)} off his head; the ref ${f(r.o.refFace, 0)} deg off facing him`)
const sOn = [], sOff = [], wOn = [], wOff = []
for (const r of out.surge ?? []) for (const [cr, tg, wd] of r.o.crowd) { (cr > 0.05 ? sOn : sOff).push(cr); if (wd !== null) (tg > 0.02 ? wOn : wOff).push(wd) }
if (out.surge) console.log(`surge   crowd lift median ${f(med(sOn))} over ${sOn.length} frames on (vs ${f(med(sOff))} over ${sOff.length} off); lens width median ${f(med(wOn), 1)} ft tightened (${wOn.length} fr) vs ${f(med(wOff), 1)} ft (${wOff.length} fr)`)
if (outDir) {
  const shots = [['iron', plan.iron[0], 0.15], ['across', plan.across[0], 0.05], ['dive', plan.dive[0], 0.1], ['behind', plan.behind[0], 0], ['scrum', plan.scrum[0], 1.2], ['jaw', plan.jaw[0], 1.2]]
  for (const [k, x, dt] of shots) {
    if (!x || (only && !only.includes(k))) continue
    await page.evaluate(({ t }) => { const R = window.__r3d; let c = performance.now(); R.seekFraction(Math.max(0, t - 2) / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) } }, { t: x.t + dt })
    await page.screenshot({ path: join(outDir, `${k}.png`) })
  }
}
await b.close()
