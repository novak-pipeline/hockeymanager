// Action lab (WORK-QUEUE 1d): slap shots, one-knee one-timers, falls and trips, off a real game on a fixed 60 Hz clock.
// Per event: numbers (arm or stick through his own body, palms off the shaft, blade to puck at contact, skates skidding
// across themselves, lowest skate, how deep another man stands in him (after the contact: inHim), biggest one-frame change of the drawn root's speed, core bone pops) and frames to look at.
//   R3D_PORT=5194 node scripts/dev/render3d-harness/action-lab.mjs <outDir> --act=slap|knee|onetimer|wrist|snap|pass|fall|trip [--seed=3] [--n=6]
//     [--pick=0,2] [--pre=0.9 --post=0.9] [--every=0.1 (picture step, 0 = numbers only)] [--cam=close|broadcast] [--az=50 --dist=13 --h=4.5]
//     (near the boards the close camera stands on the ice side of him)
//     [--at=<seconds>:<player id>,... (any man at any moment, --act only names it; the clip and hands numbers still count)]
//     [--w=900 --hgt=700] [--style=arenaLights] [--arena=1] [--q=<extra harness query>] [--list=1]
// Tile with action-tile.py.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [outDir, ...flags] = process.argv.slice(2)
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const n = (k, d) => Number(f(k, d))
const act = f('act', 'slap'), down = act === 'fall' || act === 'trip'
const pre = n('pre', 0.9), post = n('post', down ? 3.6 : 0.9), every = n('every', down ? 0.2 : 0.1)
const w = n('w', 900), h = n('hgt', 700)
mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', `--window-size=${w + 20},${h + 100}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const errs = []
try {
  const page = await b.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5194}/?hud=0&w=${w}&h=${h}&seed=${n('seed', 3)}&engine=agent&model=${f('model', 'owner')}&kits=1&style=${f('style', 'arenaLights')}${n('arena', every ? 1 : 0) ? '' : '&arena=0'}&${f('q', '')}`)
  await page.waitForFunction(() => !!window.__r3d && window.__duration > 0, null, { timeout: 180000 })
  await page.evaluate(() => { window.__r3d.adaptQuality = () => {} }) // (a busy PC must not drop the lens blur or the shadows of one take)
  await page.waitForTimeout(1500)
  const evs = await page.evaluate((act) => {
    const R = window.__r3d, s = window.__stream
    const T = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
    // which clip each shot plays, as the choreographer planned it
    const plan = (e, t) => R.choreo.plans.find((p) => Math.abs(p.cue.absT - t) < 1e-3 && p.cue.actorId === e.shooter)?.clip ?? null
    const shot = (e) => e.type === 'shot' || e.type === 'missedShot'
    const out = []
    for (const e of s) {
      const t = T(e)
      if (act === 'fall' && e.type === 'hit' && e.knockdown) out.push({ t, id: e.on, by: e.by, force: e.force, kind: e.kind })
      else if (act === 'trip' && e.type === 'penalty' && e.infraction === 'tripping' && e.drawnBy) out.push({ t: e.fell?.playT ?? t, id: e.drawnBy, by: e.player, fell: e.fell ?? null })
      else if (act === 'poke' && e.type === 'pokeCheck') out.push({ t, id: e.by ?? e.player })
      else if (act === 'pass' && e.type === 'pass' && e.completed) out.push({ t, id: e.from })
      else if (shot(e)) {
        const clip = plan(e, t)
        if (act === 'slap' ? e.shotType === 'slap' : act === 'knee' ? clip === 'shot_onetimer_knee' : act === 'onetimer' ? clip === 'shot_onetimer' : e.shotType === act) out.push({ t, id: e.shooter, clip, windupS: e.windupS })
      }
    }
    return out
  }, act)
  if (f('at')) evs.splice(0, evs.length, ...f('at').split(',').map((x) => ({ t: Number(x.split(':')[0]), id: x.split(':')[1] })))
  console.log(`${act}: ${evs.length} events`)
  if (f('list')) { evs.forEach((e, i) => console.log(i, JSON.stringify(e))) }
  else {
    await page.evaluate((numbers) => {
      const R = window.__r3d
      R.renderer.setAnimationLoop(null)
      window.__c = 1000
      window.__step = () => { window.__c += 1000 / 60; R.animLoop(window.__c) }
      if (numbers) R.composer.render = () => { R.scene.updateMatrixWorld(true); R.camera.updateMatrixWorld(true) }
      const V = (o) => { const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
      const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
      const lerp = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]
      const seg = (p1, q1, p2, q2) => {
        const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), ff = dot(d2, r)
        const bb = dot(d1, d2), c = dot(d1, r), den = a * e - bb * bb
        let s = den > 1e-9 ? Math.min(1, Math.max(0, (bb * ff - c * e) / den)) : 0, t = (bb * s + ff) / (e || 1)
        if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / (a || 1))) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (bb - c) / (a || 1))) }
        const x = sub(lerp(p1, q1, s), lerp(p2, q2, t)); return Math.sqrt(dot(x, x))
      }
      window.__man = (id) => [...R.homePoses, ...R.awayPoses].find((p) => p.playerId === id && p.rig.visible) ?? null
      // (the way his head points: a man on the ice has it lying down)
      const skull = (B, l) => { const e = B.head.matrixWorld.elements, n = Math.hypot(e[4], e[5], e[6]) || 1, c = V(B.head); return [c, [c[0] + e[4] / n * l, c[1] + e[5] / n * l, c[2] + e[6] / n * l]] }
      const limbs = (p) => {
        const B = p.rig.bones, out = [[V(B.hips), V(B.neck), 0.5], [...skull(B, 0.4), 0.36]]
        for (const L of ['L', 'R']) out.push([V(B['thigh_' + L]), V(B['shin_' + L]), 0.28], [V(B['shin_' + L]), V(B['foot_' + L]), 0.22])
        return out
      }
      // how deep another man is inside him (ft, bodies as capsules), and who
      const inside = (p) => {
        let d = 0, who = null
        const mine = limbs(p)
        for (const o of [...R.homePoses, ...R.awayPoses]) {
          if (o === p || !o.rig.visible || Math.hypot(o.rig.root.position.x - p.rig.root.position.x, o.rig.root.position.z - p.rig.root.position.z) > 9) continue
          o.rig.root.updateMatrixWorld(true)
          for (const [a1, a2, ar] of limbs(o)) for (const [c1, c2, cr] of mine) { const x = ar + cr - seg(a1, a2, c1, c2); if (x > d) { d = x; who = o.playerId } }
        }
        return [d, who]
      }
      window.__read = (id) => {
        const p = window.__man(id); if (!p) return null
        const B = p.rig.bones, deep = 0.12
        p.rig.root.updateMatrixWorld(true)
        const hips = V(B.hips), neck = V(B.neck), head = V(B.head)
        // same body as clip-through.mjs
        const body = [['head', ...skull(B, 0.45), 0.36]]
        for (const L of ['L', 'R']) { const th = V(B['thigh_' + L]), sh = V(B['shin_' + L]), ft = V(B['foot_' + L]); body.push(['thigh', th, sh, 0.3], ['shin', sh, ft, 0.24]) }
        const parts = [], se = B.stick.matrixWorld.elements, heel = V(B.stick), ul = Math.hypot(se[4], se[5], se[6]) || 1, up = [se[4] / ul, se[5] / ul, se[6] / ul], len = p.rig.dims.stickLen
        parts.push(['stick', heel, [heel[0] + up[0] * len, heel[1] + up[1] * len, heel[2] + up[2] * len], 0.05])
        for (const L of ['L', 'R']) parts.push(['forearm', V(B['forearm_' + L]), V(B['hand_' + L]), 0.16])
        const hit = {}
        const ce = B.chest.matrixWorld.elements
        const toChest = (q) => { const d = [q[0] - ce[12], q[1] - ce[13], q[2] - ce[14]]; return [d[0] * ce[0] + d[1] * ce[1] + d[2] * ce[2], d[0] * ce[4] + d[1] * ce[5] + d[2] * ce[6], d[0] * ce[8] + d[1] * ce[9] + d[2] * ce[10]] }
        const yLo = toChest(hips)[1] - 0.1, yHi = toChest(neck)[1]
        for (const [pn, a1, a2, pr] of parts) { const ax = 0.6 + pr - deep, az = 0.4 + pr - deep; for (let k = 0; k <= 8; k++) { const q = toChest(lerp(a1, a2, k / 8)); if (q[1] > yLo && q[1] < yHi && (q[0] / ax) ** 2 + (q[2] / az) ** 2 < 1) { hit[pn + '>torso'] = 1; break } } }
        for (const [pn, a1, a2, pr] of parts) for (const [bn, c1, c2, br] of body) if (seg(a1, a2, c1, c2) < pr + br - deep) hit[pn + '>' + bn] = 1
        const off = {}
        for (const L of ['L', 'R']) { const gp = p.rig.gripPalm?.[L]; const q = gp ? B['hand_' + L].localToWorld(gp.clone()).toArray() : V(B['hand_' + L]); const d = sub(q, heel), t = dot(d, up); off[L] = Math.sqrt(Math.max(0, dot(d, d) - t * t)) }
        const bw = p.rig.bladeWorld?.(), pk = R.puckMesh.position
        const feet = ['L', 'R'].map((L) => { const e = B['foot_' + L].matrixWorld.elements; return { p: [e[12], e[13], e[14]], f: [e[8], e[9], e[10]], y: e[13] } })
        const [ov, ovBy] = inside(p)
        return { ov, ovBy, hit: Object.keys(hit), off: [off.L, off.R], gap: bw ? Math.hypot(bw.x - pk.x, bw.z - pk.z) : null, blade: bw ? bw.y : null, heel: heel[1], root: [p.rig.root.position.x, p.rig.root.position.z], sim: [p.worldX.pos, p.worldZ.pos], feet, hipY: hips[1], headY: head[1], knee: [V(B.shin_L)[1], V(B.shin_R)[1]], hands: [V(B.hand_L), V(B.hand_R)], hips, chest: V(B.chest), up: [B.chest.matrixWorld.elements[4], B.chest.matrixWorld.elements[5], B.chest.matrixWorld.elements[6]], q: ['hips', 'spine', 'chest', 'head'].map((k) => B[k].quaternion.toArray()), clips: [...(p.layer?.playing ?? [])], rh: p.rig.rightHanded, held: !p.rig.stickLoose, ang: p.angle, rel: bw ? (() => { const x = bw.x - p.rig.root.position.x, z = bw.z - p.rig.root.position.z, a = p.angle; return [(p.rig.rightHanded ? -1 : 1) * (x * Math.cos(a) - z * Math.sin(a)), x * Math.sin(a) + z * Math.cos(a)] })() : null, sk: p.rig.dims.skate }
      }
    }, !every)
    const pick = f('pick') ? f('pick').split(',').map(Number) : evs.map((_, i) => i).slice(0, n('n', 6))
    const rep = []
    for (const k of pick) {
      const e = evs[k]; if (!e) continue
      const dir = join(outDir, `${act}-${String(k).padStart(2, '0')}`)
      if (every) mkdirSync(dir, { recursive: true })
      await page.evaluate(({ t, pre }) => { const R = window.__r3d; R.pace = 1; R.setDebugCamera(null); R.seekFraction(Math.max(0, t - pre - 2.5) / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 30; i++) window.__step(); for (let i = 0; i < 1800 && R.clockPos < t - pre; i++) window.__step() }, { t: e.t, pre })
      const total = Math.round((pre + post) * 60), step = every ? Math.max(1, Math.round(every * 60)) : total
      const fr = []; let j = 0
      for (let i = 0; i < total; i += step) {
        const r = await page.evaluate(({ id, step, close, az, dist, ch, fov, shot, t0 }) => {
          const R = window.__r3d, out = []
          for (let q = 0; q < step; q++) {
            if (close) { const p = window.__man(id); if (p) { const hx = p.rig.root.position.x, hz = p.rig.root.position.z, wall = Math.abs(hz) > 27 || Math.abs(hx) > 84; const a = (window.__az ??= wall ? Math.atan2(-hx * 0.4, -hz) : p.angle) + ((wall ? Math.sign(az) * 25 : az) * Math.PI) / 180; R.setDebugCamera({ px: p.rig.bones.hips.matrixWorld.elements[12] + Math.sin(a) * dist, py: ch, pz: p.rig.bones.hips.matrixWorld.elements[14] + Math.cos(a) * dist, lx: p.rig.bones.hips.matrixWorld.elements[12], ly: 2.5, lz: p.rig.bones.hips.matrixWorld.elements[14], fov }) } }
            window.__step(); const m = window.__read(id); if (m) { const v = R.camera.position.clone().set(...m.hips).project(R.camera); m.scr = [(v.x + 1) / 2, (1 - v.y) / 2] } out.push({ u: R.clockPos - t0, ...(m ?? { gone: true }) })
          }
          return { out, img: shot ? R.renderer.domElement.toDataURL('image/jpeg', 0.92).split(',')[1] : null }
        }, { id: e.id, step, close: f('cam', 'close') === 'close', az: n('az', 50), dist: n('dist', 13), ch: n('h', 4.5), fov: n('fov', 32), shot: !!every, t0: e.t })
        fr.push(...r.out)
        if (r.img) { writeFileSync(join(dir, `f-${String(j).padStart(4, '0')}.jpg`), Buffer.from(r.img, 'base64')); r.out.at(-1).img = j++ }
      }
      await page.evaluate(() => { delete window.__az })
      const ok = fr.filter((x) => !x.gone), D = 1 / 60, S = {}
      const pct = (fn) => +(100 * ok.filter(fn).length / Math.max(1, ok.length)).toFixed(1)
      for (const key of [...new Set(ok.flatMap((x) => x.hit))]) S[key] = pct((x) => x.hit.includes(key))
      const qtl = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : null }
      const at = ok.reduce((m, x) => (Math.abs(x.u) < Math.abs(m.u) ? x : m), ok[0] ?? { u: 9 })
      const skid = [], jerk = [], pop = []; let lv = null
      for (let i = 1; i < ok.length; i++) {
        const a = ok[i - 1], c = ok[i]
        const v = [(c.root[0] - a.root[0]) / D, (c.root[1] - a.root[1]) / D]
        if (lv) jerk.push(Math.hypot(v[0] - lv[0], v[1] - lv[1])); lv = v
        for (const g of [0, 1]) if (c.feet[g].y < c.sk + 0.08 && a.feet[g].y < c.sk + 0.08) { const fx = c.feet[g].f, l = Math.hypot(fx[0], fx[2]) || 1; const dx = (c.feet[g].p[0] - a.feet[g].p[0]) / D, dz = (c.feet[g].p[2] - a.feet[g].p[2]) / D; skid.push(Math.abs(dx * fx[2] - dz * fx[0]) / l) }
        pop.push(...c.q.map((q, m) => 2 * Math.acos(Math.min(1, Math.abs(q.reduce((s, z, y) => s + z * a.q[m][y], 0)))) / D))
      }
      const sum = { ...e, k, frames: ok.length, clip: S, offTop: qtl(ok.map((x) => Math.max(...x.off)), 0.5), off90: qtl(ok.map((x) => Math.max(...x.off)), 0.9), gap: at.gap == null ? null : +at.gap.toFixed(2), bladeY: at.blade == null ? null : +at.blade.toFixed(2), skid50: qtl(skid, 0.5), skid90: qtl(skid, 0.9), footLow: +Math.min(...ok.map((x) => Math.min(x.feet[0].y, x.feet[1].y))).toFixed(2), jerk: +Math.max(0, ...jerk).toFixed(1), pops: pop.filter((x) => x > 12).length, hipLow: +Math.min(...ok.map((x) => x.hipY)).toFixed(2), kneeLow: +Math.min(...ok.map((x) => Math.min(...x.knee))).toFixed(2), inHim: pct((x) => x.u > 0.3 && x.ov > 0.15), inHimMax: +Math.max(0, ...ok.filter((x) => x.u > 0.3).map((x) => x.ov)).toFixed(2) }
      rep.push({ ...sum, fr })
      console.log(JSON.stringify(sum))
    }
    writeFileSync(join(outDir, `${act}.json`), JSON.stringify(rep))
  }
} finally { await b.close() }
if (errs.length) console.log('page errors', errs.slice(0, 4))
