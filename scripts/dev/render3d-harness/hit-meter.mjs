// Hit meter (docs/PHYSICS-HITS.md "Reading from the broadcast camera"): does a body check read? Every hit of a few
// seeds on the real renderer, default broadcast camera, fixed 60 Hz clock. Per hit:
//   loadFt / loadDeg    the hitter before contact: how far his hips come down and his trunk leans, against 0.8 s earlier
//   gapFt               the two chests' smallest distance at contact (+-0.12 s)
//  didFt / didDir      what the hit did: his head (over the sim's man) against the same seconds played with no reaction, and
//                       how far off the push's line that is
//   tiltDeg / headFt    the man hit: the most his trunk turns from the line it had at contact, and how far his head is
//                       carried along the push against his own skates, within 0.6 s
//   headPx              the same in pixels of a 1280x720 broadcast picture
//   dirErr              angle between the push and the way his head really goes (deg)
//   through             frames with the two trunks more than 0.15 ft inside each other, -0.5..+0.8 s, and the deepest (ft)
//   rootJerk            largest frame-to-frame change of either drawn root's speed (ft/s), -0.5..+0.8 s (momentum)
//   pop                 fastest core bone of the man hit (rad/s; the probe's pop line is 12)
//   R3D_PORT=5207 node scripts/dev/render3d-harness/hit-meter.mjs [--seeds=3,5] [--max=40] [--modes=old,new] [--q=hits=old (strips)] [--out=file.json]
//        [--ev=scrum] [--strip=<dir> --pick=<k,k,..> [--cam=broadcast]]   also writes 12 broadcast frames a picked hit (hit-strip.py tiles them)
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seeds = String(flag('seeds', '3,5')).split(',').map(Number)
const max = Number(flag('max', 40))
const modes = String(flag('modes', 'old,new')).split(',')
const strip = flag('strip', null)
const scrum = flag('ev', 'hit') === 'scrum'
const pick = flag('pick', null)?.split(',').map(Number) ?? null
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const rows = []
const errs = []
try {
for (const seed of seeds) {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5207}/?hud=0&seed=${seed}&engine=agent&model=owner&cam=broadcast${strip ? '' : '&arena=0'}&${flag('q', '')}`)
  await page.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  const n = await page.evaluate(([numbers, scrum]) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null)
    // (numbers only: the picture is not drawn, the matrices are)
    if (numbers) R.composer.render = () => { R.scene.updateMatrixWorld(true); R.camera.updateMatrixWorld(true) }
    // (--ev=scrum, strips only: the post-whistle scrums, drawn from 0.3 s in)
    const hits = scrum
      ? window.__stream.filter((e) => e.type === 'whistle' && e.scrum).map((e) => ({ playT: e.playT, on: e.scrum.players[0], by: e.scrum.players.at(-1), kind: 'scrum', men: e.scrum.players }))
      : window.__stream.filter((e) => e.type === 'hit' && e.playT !== undefined)
    let c = 1000
    const V3 = R.puckMesh.position.constructor
    const step = () => { c += 1000 / 60; R.animLoop(c) }
    const P = (b) => { const e = b.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const sub = (a, q) => [a[0] - q[0], a[1] - q[1], a[2] - q[2]]
    const dot = (a, q) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2]
    const len = (a) => Math.hypot(a[0], a[1], a[2])
    const find = (id) => [...R.homePoses, ...R.awayPoses].find((p) => p.playerId === id && p.rig.visible) ?? null
    const trunk = (p) => { const B = p.rig.bones; return [[P(B.hips), 0.42], [P(B.spine), 0.42], [P(B.chest), 0.48], [P(B.head), 0.34]] }
    const read = (p) => {
      const B = p.rig.bones
      const h = P(B.hips), n = P(B.neck), fl = P(B.foot_L), fr = P(B.foot_R)
      return { h, n, head: P(B.head), chest: P(B.chest), feet: [(fl[0] + fr[0]) / 2, 0, (fl[2] + fr[2]) / 2], root: [p.rig.root.position.x, p.rig.root.position.z], up: (() => { const u = sub(n, h); const l = len(u); return [u[0] / l, u[1] / l, u[2] / l] })(), q: ['hips', 'spine', 'chest', 'head'].map((k) => B[k].quaternion.clone()), trunk: trunk(p), clips: [...(p.layer?.playing ?? [])] }
    }
    window.__hits = hits
    window.__seekHit = (k, pre) => {
      const t0 = hits[k].playT
      R.seekFraction(Math.max(0, t0 - pre - 1.2) / window.__duration); R.setSpeed(1); R.play()
      let g = 0
      while (R.clockPos < t0 - pre && g++ < 400) step()
    }
    window.__stepHit = (k) => { step(); return { u: R.clockPos - hits[k].playT } }
    window.__proj = (k) => {
      const ev = hits[k]; const w = innerWidth, hh = innerHeight
      const ps = (ev.men ?? [ev.on, ev.by]).map(find).filter(Boolean)
      let x = 0, y = 0
      for (const p of ps) { const q = P(p.rig.bones.hips); const v = new V3(q[0], q[1], q[2]).project(R.camera); x += v.x / ps.length; y += v.y / ps.length }
      return [(x + 1) / 2 * w, (1 - y) / 2 * hh]
    }
    const phys = R.hitPhys, land = R.choreo.resolveHit
    // none: the same seconds with no reaction at all (the control); old: hitBody off; new: as shipped
    const mode = (m) => { R.hitBody = m === 'new'; R.hitPhys = m === 'none' ? null : phys; R.choreo.resolveHit = m === 'none' ? () => {} : land }
    window.__measureHit = (k, modes) => {
      const out = {}
      let ctl = null
      for (const m of ['none', ...modes]) { mode(m); const r = one(k, ctl); if (!r) return null; if (m === 'none') ctl = r.fr; else out[m] = r.row }
      mode('new')
      return out
    }
    const one = (k, ctl) => {
      const ev = hits[k]
      window.__seekHit(k, 0.85)
      const fr = []
      let g = 0
      while (R.clockPos < ev.playT + 1.0 && g++ < 400) {
        step()
        const v = find(ev.on), h = find(ev.by)
        if (!v || !h) return null
        fr.push({ u: R.clockPos - ev.playT, v: read(v), h: read(h), px: (() => { const q = P(v.rig.bones.head); const a = new V3(q[0], q[1], q[2]).project(R.camera); const f = new V3(q[0] + 1, q[1], q[2]).project(R.camera); return Math.hypot((a.x - f.x) * 640, (a.y - f.y) * 360) })(), rag: !!R.hitPhys?.isActive(v.rig) })
      }
      const i0 = fr.findIndex((f) => f.u >= 0)
      if (i0 < 10) return null
      const f0 = fr[i0 - 1], base = fr[0]
      let load = 0, lean = 0
      for (const f of fr) if (f.u < 0 && f.u > -0.45) {
        load = Math.max(load, base.h.h[1] - f.h.h[1])
        lean = Math.max(lean, (Math.acos(Math.min(1, f.h.up[1])) - Math.acos(Math.min(1, base.h.up[1]))) * 57.3)
      }
      let gap = Infinity
      for (const f of fr) if (Math.abs(f.u) < 0.12) gap = Math.min(gap, Math.hypot(f.v.chest[0] - f.h.chest[0], f.v.chest[2] - f.h.chest[2]))
      const pd = ev.push ? [ev.push.x, ev.push.y] : [f0.v.root[0] - f0.h.root[0], f0.v.root[1] - f0.h.root[1]]; const pl = Math.hypot(...pd) || 1
      const dir = [pd[0] / pl, pd[1] / pl]
      // his head against his own skates, less where it was at contact
      const rel = (f) => [f.v.head[0] - f.v.feet[0], f.v.head[2] - f.v.feet[2]]
      const r0 = rel(f0)
      let tilt = 0, head = 0, headPx = 0, dirErr = null, best = 0, pop = 0, tiltAt = 0, hMove = 0
      fr.forEach((f, i) => {
        if (f.u < 0 || f.u > 0.6) return
        const t = Math.acos(Math.min(1, Math.max(-1, dot(f.v.up, f0.v.up)))) * 57.3
        if (t > tilt) { tilt = t; tiltAt = f.u }
        const r = rel(f), d = [r[0] - r0[0], r[1] - r0[1]], m = Math.hypot(...d)
        head = Math.max(head, d[0] * dir[0] + d[1] * dir[1]); headPx = Math.max(headPx, m * f.px)
        if (m > best) { best = m; dirErr = Math.acos(Math.min(1, Math.max(-1, (d[0] * dir[0] + d[1] * dir[1]) / m))) * 57.3 }
        hMove = Math.max(hMove, Math.acos(Math.min(1, Math.max(-1, dot(f.h.up, f0.h.up)))) * 57.3)
        f.v.q.forEach((q, j) => { pop = Math.max(pop, q.angleTo(fr[i - 1].v.q[j]) * 60) })
      })
      let through = 0, deep = 0, jerk = 0
      fr.forEach((f, i) => {
        if (f.u < -0.5 || f.u > 0.8) return
        let w = 0
        for (const [a, ra] of f.v.trunk) for (const [q, rq] of f.h.trunk) w = Math.max(w, ra + rq - len(sub(a, q)))
        if (w > 0.15) through++
        deep = Math.max(deep, w)
        if (i > 1) for (const who of ['v', 'h']) {
          const s = (a, q) => [(a[who].root[0] - q[who].root[0]) * 60, (a[who].root[1] - q[who].root[1]) * 60]
          const s1 = s(f, fr[i - 1]), s2 = s(fr[i - 1], fr[i - 2]); jerk = Math.max(jerk, Math.hypot(s1[0] - s2[0], s1[1] - s2[1]))
        }
      })
      // what the hit did to him: his head against the control's, the same moment (the first 0.45 s)
      let did = 0, didAlong = 0, didDir = null
      if (ctl) for (const f of fr) {
        if (f.u < 0 || f.u > 0.45) continue
        const q = ctl.reduce((a, x) => (Math.abs(x.u - f.u) < Math.abs(a.u - f.u) ? x : a))
        const at = (y) => [y.v.head[0] - y.v.root[0], y.v.head[2] - y.v.root[1]]
        const a = at(f), z = at(q), d = [a[0] - z[0], a[1] - z[1]], m = Math.hypot(...d)
        if (m > did) { did = m; didAlong = d[0] * dir[0] + d[1] * dir[1]; didDir = Math.acos(Math.min(1, Math.max(-1, didAlong / m))) * 57.3 }
      }
      const kind = ev.knockdown ? 'knockdown' : ev.pinned ? 'pinned' : ev.kind ?? '?'
      const r = (x, d = 2) => (x === null ? null : +x.toFixed(d))
      return { fr, row: { t: r(ev.playT, 1), kind, didFt: r(did), didAlong: r(didAlong), didPx: r(did * f0.px, 0), didDir: r(didDir, 0), force: r(ev.force ?? 0), loadFt: r(load), loadDeg: r(lean, 0), gapFt: r(gap), tiltDeg: r(tilt, 0), tiltAt: r(tiltAt), headFt: r(head), headPx: r(headPx, 0), dirErr: r(dirErr, 0), hitterDeg: r(hMove, 0), through, deep: r(deep), rootJerk: r(jerk, 1), pop: r(pop, 1), clips: [...new Set(fr.filter((f) => f.u > 0 && f.u < 0.5).flatMap((f) => f.v.clips))].join('+'), hclips: [...new Set(fr.filter((f) => Math.abs(f.u) < 0.2).flatMap((f) => f.h.clips))].join('+') } }
    }
    return hits.length
  }, [!strip, scrum])
  const todo = pick ?? Array.from({ length: Math.min(n, max) }, (_, k) => k)
  for (const k of todo) {
    if (k >= n) continue
    if (!strip) {
      const r = await page.evaluate(([k, m]) => window.__measureHit(k, m), [k, modes])
      if (r) for (const m of modes) rows.push({ mode: m, seed, k, ...r[m] })
      continue
    }
    const dir = join(strip, `s${seed}-${String(k).padStart(2, '0')}`)
    mkdirSync(dir, { recursive: true })
    await page.evaluate(([k, pre]) => window.__seekHit(k, pre), [k, scrum ? -0.3 : 0.5])
    const info = []
    for (let i = 0; i < 12; i++) {
      const { u, at } = await page.evaluate(([k, every]) => { let r; for (let j = 0; j < every; j++) r = window.__stepHit(k); return { u: r.u, at: window.__proj(k) } }, [k, scrum ? 12 : 7])
      await page.waitForTimeout(30)
      await page.screenshot({ path: join(dir, `f-${String(i).padStart(2, '0')}.png`) })
      info.push({ u: +u.toFixed(2), x: Math.round(at[0]), y: Math.round(at[1]) })
    }
    const ev = await page.evaluate((k) => { const e = window.__hits[k]; return { kind: e.knockdown ? 'knockdown' : e.pinned ? 'pinned' : e.kind, force: e.force } }, k)
    writeFileSync(join(dir, 'info.json'), JSON.stringify({ seed, k, ...ev, frames: info }))
  }
  await page.close()
}
} finally { await b.close() }
if (errs.length) console.log('page errors:', errs.slice(0, 5))
if (rows.length) {
  if (flag('rows', '0') === '1') for (const r of rows) console.log(JSON.stringify(r))
  const p = (a, q) => { const s = a.filter((x) => x !== null).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0 }
  const line = (name, rs) => rs.length && console.log(`${name.padEnd(26)} n ${String(rs.length).padStart(3)} | load ${p(rs.map((r) => r.loadFt), 0.5)} ft | chests ${p(rs.map((r) => r.gapFt), 0.5)} ft | the hit moved his head ${p(rs.map((r) => r.didFt), 0.5)} ft (${p(rs.map((r) => r.didAlong), 0.5)} along the push), ${p(rs.map((r) => r.didPx), 0.5)} px, ${p(rs.map((r) => r.didDir), 0.5)} deg off it | through ${(rs.reduce((a, r) => a + r.through, 0) / rs.length).toFixed(1)} fr, deepest p50 ${p(rs.map((r) => r.deep), 0.5)} p90 ${p(rs.map((r) => r.deep), 0.9)} | root jerk p50 ${p(rs.map((r) => r.rootJerk), 0.5)} p90 ${p(rs.map((r) => r.rootJerk), 0.9)} | pop p50 ${p(rs.map((r) => r.pop), 0.5)} p90 ${p(rs.map((r) => r.pop), 0.9)}`)
  const corr = (xs, ys) => { const mx = xs.reduce((a, x) => a + x, 0) / xs.length, my = ys.reduce((a, x) => a + x, 0) / ys.length; let a = 0, q = 0, c = 0; xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); q += (x - mx) ** 2; c += (ys[i] - my) ** 2 }); return a / Math.sqrt(q * c || 1) }
  const groups = { all: () => true, knockdown: (r) => r.kind === 'knockdown', pinned: (r) => r.kind === 'pinned', 'on his feet': (r) => r.kind !== 'knockdown' && r.kind !== 'pinned' }
  for (const [lo, hi] of [[0, 0.15], [0.15, 0.3], [0.3, 1.01]]) groups[`  force ${lo}-${hi}`] = (r) => groups['on his feet'](r) && r.force >= lo && r.force < hi
  for (const [g, f] of Object.entries(groups)) for (const m of modes) line(`${g} ${m}`, rows.filter((r) => r.mode === m && f(r)))
  for (const m of modes) { const up = rows.filter((r) => r.mode === m && groups['on his feet'](r)); console.log(`on his feet, ${m}: force against the head's travel along the push r ${corr(up.map((r) => r.force), up.map((r) => r.didAlong)).toFixed(2)}`) }
  const out = flag('out', null)
  if (out) writeFileSync(out, JSON.stringify(rows))
}
