// Faceoff probe: is every draw set up, dropped and drawn as a faceoff? Steps the real renderer on a fixed 60 Hz clock
// from 6 s before every drop to 1.6 s after it, over every dot of a game, and measures (the bodies are capsules on
// each rig's own bones, the sticks their drawn shafts):
//   centres   chests / heads / nearest skates apart (ft), each man's root and chest off square (deg from the line down
//             the rink to the other end), sideways offset from the dot's line, skates ahead of the L-marks' front
//             (ft past it, + = over), blade to the dot (ft) and off the ice, trunk lean
//   others    off square to the dot's play line, inside the circle, from his opposite winger
//   overlap   frames with a body part of one man inside another's (> --deep ft), or a shaft through a body, by pair kind
//   settle    how long before the drop the last man stopped (root speed < 1 ft/s, turning < 40 deg/s)
//   pops      the worst single-frame jump (ft) of a hand, the head or the hips of the ten men (root travel taken out)
//   puck      its height and place through the drop, and the worst single-frame jump in the 1.2 s after it
//   official  the dropping linesman's distance from the dot and from the nearest skater, the drop and 1 s after it
// With --sheet=dir: one jpg per faceoff (rows = close, low end, the hash marks, overhead, linesman's helmet, broadcast; columns =
// moments round the drop), the first --shots of them (or --only=3,7).
//   R3D_PORT=5301 node scripts/dev/render3d-harness/faceoff-probe.mjs [--seed=3] [--n=12] [--from=0] [--sheet=dir] [--shots=4] [--only=i,j] [--json=file] [--q=extra]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const sheet = flag('sheet', null)
if (sheet) mkdirSync(sheet, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const all = []
for (const seed of flag('seed', '3').split(',')) {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.log('PAGE ERROR', String(e).slice(0, 300)))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5301}/?hud=0&w=1280&h=720&pace=1&style=arenaLights&seed=${seed}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 240000 })
  await page.waitForTimeout(1500)
  const fos = await page.evaluate(({ n, from }) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null)
    const ev = window.__stream.filter((e) => e.type === 'faceoff')
    const f = R.faceoffs.map((x, i) => ({ i, t: x.t, set: x.set, x: x.x, z: x.z, dead: x.deadFrom, w: ev[i].winner, l: ev[i].loser, tie: !!ev[i].tieUp }))
    // every dot first (in game order within a dot), then the rest
    const seen = {}
    const rank = f.map((x) => { const k = Math.round(x.x) + '/' + Math.round(x.z); seen[k] = (seen[k] ?? 0) + 1; return { x, k: seen[k] } })
    return rank.sort((a, c) => a.k - c.k || a.x.i - c.x.i).map((r) => r.x).slice(from, from + n)
  }, { n: Number(flag('n', 12)), from: Number(flag('from', 0)) })
  const only = flag('only', null)?.split(',').map(Number) ?? null
  let shot = 0
  for (const f of fos) {
    if (only && !only.includes(f.i)) continue
    const res = await page.evaluate(async ({ f, deep, sheet }) => {
      const R = window.__r3d
      const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
      const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]], dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2]
      const lerp = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]
      const len = (a) => Math.sqrt(dot(a, a))
      const segDist = (p1, q1, p2, q2) => {
        const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), ff = dot(d2, r)
        let s = 0, t = 0
        if (a > 1e-9 && e > 1e-9) { const bb = dot(d1, d2), c = dot(d1, r), den = a * e - bb * bb; s = den > 1e-9 ? Math.min(1, Math.max(0, (bb * ff - c * e) / den)) : 0; t = (bb * s + ff) / e; if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (bb - c) / a)) } }
        return len(sub(lerp(p1, q1, s), lerp(p2, q2, t)))
      }
      const deg = (a) => { let d = (a * 180) / Math.PI; while (d > 180) d -= 360; while (d < -180) d += 360; return d }
      const men = () => [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.mode !== 'idle' && p.mode !== 'departing' && p.rig.bones.hips)
      const body = (p) => {
        const B = p.rig.bones
        const hips = V(B.hips), neck = V(B.neck), head = V(B.head)
        const he = B.head.matrixWorld.elements
        const hc = [head[0] + he[4] * 0.3, head[1] + he[5] * 0.3, head[2] + he[6] * 0.3]
        const out = [['trunk', lerp(hips, neck, 0.12), lerp(hips, neck, 0.88), 0.5], ['head', hc, hc, 0.42]]
        for (const h of ['L', 'R']) {
          const th = V(B['thigh_' + h]), sh = V(B['shin_' + h]), ft = V(B['foot_' + h]), ua = V(B['upperarm_' + h]), fa = V(B['forearm_' + h]), ha = V(B['hand_' + h])
          const fe = B['foot_' + h].matrixWorld.elements
          const hl = Math.hypot(fe[8], fe[10]) || 1
          out.push(['thigh', th, sh, 0.28], ['shin', sh, ft, 0.2], ['skate', ft, [ft[0] + (fe[8] / hl) * 0.6, 0.25, ft[2] + (fe[10] / hl) * 0.6], 0.15], ['arm', ua, fa, 0.17], ['arm', fa, ha, 0.15])
        }
        return out
      }
      const shaft = (p) => {
        const B = p.rig.bones
        if (!B.stick || !p.rig.dims || B.stick.scale.x < 0.5) return null
        B.stick.updateWorldMatrix(true, false)
        const e = B.stick.matrixWorld.elements, heel = V(B.stick), up = [e[4], e[5], e[6]], l = len(up) || 1, L = p.rig.dims.stickLen
        return [heel, [heel[0] + up[0] / l * L, heel[1] + up[1] / l * L, heel[2] + up[2] / l * L]]
      }
      let c = performance.now()
      const step = () => { c += 1000 / 60; R.animLoop(c) }
      const draw = R.composer.render
      R.composer.render = () => {}
      const startT = Math.max(f.dead > 0 ? f.dead - 1 : 0, f.t - 6)
      R.setDebugCamera(null)
      R.seekFraction(startT / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < 4; i++) step()
      const out = { i: f.i, dotX: f.x, dotZ: f.z, t: f.t, hold: +(f.t - f.set).toFixed(2), tie: f.tie, ovl: {}, frames: { set: 0, draw: 0 }, bodyF: { set: 0, draw: 0 }, stickF: { set: 0, draw: 0 }, pop: { set: 0, what: '' }, popDraw: { d: 0, what: '' }, puckJump: 0, others: [] }
      const mem = new Map(), last = new Map()
      let hTeam = null, aTeam = null, prevPuck = null
      const moments = sheet ? [-1.6, -0.5, -0.1, 0.02, 0.2, 0.45, 0.9] : []
      let grid = null, g2 = null, col = 0
      const TW = 400, TH = 225, rows = ['close', 'low', 'wing', 'over', 'eyes', 'bc']
      if (sheet) { grid = document.createElement('canvas'); grid.width = TW * moments.length; grid.height = TH * rows.length; g2 = grid.getContext('2d') }
      while (R.clockPos < f.t + 1.6) {
        step()
        const t = R.clockPos - f.t
        const ms = men()
        const W = ms.find((p) => p.playerId === f.w), Lo = ms.find((p) => p.playerId === f.l)
        const lm = R.dropperFor.get(f.t) ?? null
        const phase = t < 0 ? (t > -f.hold0 ? 'set' : null) : t < 1.2 ? 'draw' : null
        for (const p of ms) {
          const rx = p.rig.root.position.x, rz = p.rig.root.position.z
          const m = last.get(p)
          const pts = { hips: V(p.rig.bones.hips), head: V(p.rig.bones.head), handL: V(p.rig.bones.hand_L), handR: V(p.rig.bones.hand_R) }
          if (m && m.id === p.playerId) {
            const sp = Math.hypot(rx - m.rx, rz - m.rz) * 60, tr = Math.abs(deg(p.angle - m.a)) * 60
            if (t < -0.02 && (sp > 1 || tr > 40)) mem.set(p.playerId, t)
            const near = Math.hypot(rx - f.x, rz - f.z) < 34
            if (near && t > -3) for (const k of Object.keys(pts)) {
              const d = len(sub(sub(pts[k], m.pts[k]), [rx - m.rx, 0, rz - m.rz]))
              const bag = t < 0 ? out.pop : out.popDraw
              const cur = t < 0 ? bag.set : bag.d
              if (d > cur) { if (t < 0) bag.set = d; else bag.d = d; bag.what = `${p === W ? 'W' : p === Lo ? 'L' : 'other'} ${k} t=${t.toFixed(2)} [${(p.layer?.playing ?? []).join('+')}]` }
            }
          }
          last.set(p, { rx, rz, a: p.angle, pts, id: p.playerId })
        }
        // overlaps among everybody within 24 ft of the dot (and the linesman)
        if (phase) {
          out.frames[phase]++
          const near = ms.filter((p) => Math.hypot(p.rig.root.position.x - f.x, p.rig.root.position.z - f.z) < 26)
          const list = near.map((p) => ({ p, k: p === W || p === Lo ? 'C' : 'W', b: body(p), s: shaft(p) }))
          if (lm) list.push({ p: lm, k: 'linesman', b: body(lm), s: null })
          let bf = false, sf = false
          for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
            const A = list[i], Bb = list[j]
            if (Math.hypot(A.p.rig.root.position.x - Bb.p.rig.root.position.x, A.p.rig.root.position.z - Bb.p.rig.root.position.z) > 9) continue
            for (const [n1, a1, a2, r1] of A.b) for (const [n2, b1, b2, r2] of Bb.b) if (segDist(a1, a2, b1, b2) < r1 + r2 - deep) { bf = true; const k = `${phase} ${A.k}-${Bb.k} ${[n1, n2].sort().join('/')}`; out.ovl[k] = (out.ovl[k] ?? 0) + 1 }
            for (const [X, Y] of [[A, Bb], [Bb, A]]) if (X.s) for (const [n2, b1, b2, r2] of Y.b) if (segDist(X.s[0], X.s[1], b1, b2) < r2 + 0.05 - deep) { sf = true; const k = `${phase} ${X.k}'s stick in ${Y.k} ${n2}`; out.ovl[k] = (out.ovl[k] ?? 0) + 1 }
          }
          if (bf) out.bodyF[phase]++
          if (sf) out.stickF[phase]++
        }
        const pk = [R.puckMesh.position.x, R.puckMesh.position.y, R.puckMesh.position.z]
        if (prevPuck && t > 0.02 && t < 1.2) { const d = len(sub(pk, prevPuck)); if (d > out.puckJump) { out.puckJump = d; out.puckJumpT = +t.toFixed(2) } }
        prevPuck = pk
        if (out.handToPuck === undefined && lm && t >= -0.3) out.handToPuck = +Math.min(...['L', 'R'].map((h) => len(sub(V(lm.rig.bones['hand_' + h]), pk)))).toFixed(2)
        if (!out.at && t >= -0.06) {
          // the picture as it goes down
          out.at = true
          const cen = [W, Lo].map((p) => {
            if (!p) return null
            const B = p.rig.bones
            const side = Math.sign(p.rig.root.position.x - f.x) || 1
            const face = Math.atan2(-side, 0) // looking at the dot down the rink
            const ch = B.chest.matrixWorld.elements
            const toe = ['L', 'R'].map((h) => { const ft = V(B['foot_' + h]); const e = B['foot_' + h].matrixWorld.elements; const l = Math.hypot(e[8], e[10]) || 1; return { x: (ft[0] + e[8] / l * 0.65 - f.x) * side, z: ft[2] - f.z } })
            const bl = p.rig.bladeWorld()
            const bx = bl.x, by = bl.y, bz = bl.z
            const hip = V(B.hips), nk = V(B.neck), hd = V(B.head)
            return { team: p.team, hand: p.rig.rightHanded ? 'R' : 'L', off: +((p.rig.root.position.x - f.x) * side).toFixed(2), lat: +(p.rig.root.position.z - f.z).toFixed(2), sq: Math.round(deg(p.angle - face)), chestSq: Math.round(deg(Math.atan2(ch[8], ch[10]) - face)), toes: toe.map((q) => [+q.x.toFixed(2), +q.z.toFixed(2)]), blade: [+((bx - f.x) * side).toFixed(2), +(bz - f.z).toFixed(2), +by.toFixed(2)], lean: Math.round(deg(Math.atan2(Math.hypot(nk[0] - hip[0], nk[2] - hip[2]), nk[1] - hip[1]))), hipY: +hip[1].toFixed(2), head: hd, chest: V(B.chest), feet: [V(B.foot_L), V(B.foot_R)], sh: shaft(p), clips: p.layer?.playing }
          })
          out.centres = cen
          if (cen[0] && cen[1]) {
            out.gap = { chest: +len(sub(cen[0].chest, cen[1].chest)).toFixed(2), head: +len(sub(cen[0].head, cen[1].head)).toFixed(2), skates: +Math.min(...cen[0].feet.flatMap((a) => cen[1].feet.map((q) => len(sub(a, q))))).toFixed(2), stick: +segDist(cen[0].sh[0], cen[0].sh[1], cen[1].sh[0], cen[1].sh[1]).toFixed(2) }
            for (const q of cen) { delete q.head; delete q.chest; delete q.feet; delete q.sh }
          }
          const rest = ms.filter((p) => p !== W && p !== Lo)
          for (const p of rest) {
            const rx = p.rig.root.position.x - f.x, rz = p.rig.root.position.z - f.z
            const opp = rest.filter((q) => q.team !== p.team).map((q) => Math.hypot(q.rig.root.position.x - p.rig.root.position.x, q.rig.root.position.z - p.rig.root.position.z)).sort((a, q) => a - q)[0]
            const cs = (p.team === W?.team ? W : Lo)
            const own = Math.sign(cs.rig.root.position.x - f.x) || 1
            const toDot = Math.atan2(-rx, -rz), up = Math.atan2(-own, 0)
            const fe = ['L', 'R'].map((h) => Math.hypot(V(p.rig.bones['foot_' + h])[0] - f.x, V(p.rig.bones['foot_' + h])[2] - f.z))
            const bl = p.rig.bladeWorld()
            out.others.push({ team: p.team, x: +(rx * own).toFixed(1), z: +rz.toFixed(1), r: +Math.hypot(rx, rz).toFixed(1), foot: +Math.min(...fe).toFixed(1), opp: +(opp ?? 99).toFixed(1), toDot: Math.round(deg(p.angle - toDot)), upIce: Math.round(deg(p.angle - up)), speed: +Math.hypot(p.vx, p.vz).toFixed(1), blade: +bl.y.toFixed(2), clips: p.layer?.playing.join('+') })
          }
          // the wings: turned to the dot, side by side, sticks clear of each other, skates on their own side
          const wings = rest.filter((p) => { const x = p.rig.root.position.x - f.x, z = p.rig.root.position.z - f.z; return Math.abs(x) < 6 && Math.abs(z) > 14 && Math.abs(z) < 20 })
          const xz = (s) => s.map((q) => [q[0], 0, q[2]])
          // (the shaft, then the blade out to its toe: bladeWorld is its middle)
          const parts = (p) => { const s = shaft(p); if (!s) return null; const h = s[0], m = p.rig.bladeWorld(); return [xz(s), xz([h, [2 * m.x - h[0], 0, 2 * m.z - h[2]]])] }
          out.wings = [-1, 1].flatMap((sd) => {
            const pr = wings.filter((p) => Math.sign(p.rig.root.position.z - f.z) === sd)
            return pr.map((p) => {
              const x = p.rig.root.position.x - f.x, z = p.rig.root.position.z - f.z
              const own = Math.sign((p.team === W?.team ? W : Lo).rig.root.position.x - f.x) || 1
              const him = pr.find((q) => q.team !== p.team)
              const a = parts(p), b2 = him ? parts(him) : null
              return { off: Math.round(Math.abs(deg(p.angle - Math.atan2(-x, -z)))), hip: +(x * own).toFixed(2), skate: +Math.min(...['L', 'R'].map((h) => (V(p.rig.bones['foot_' + h])[0] - f.x) * own)).toFixed(2), sticks: a && b2 ? +Math.min(...a.flatMap((u) => b2.map((v) => segDist(...u, ...v)))).toFixed(2) : null, blade: +((p.rig.bladeWorld().x - f.x) * own).toFixed(2) }
            })
          })
          if (lm) {
            const lx = lm.rig.root.position.x, lz = lm.rig.root.position.z
            out.linesman = { dx: +(lx - f.x).toFixed(1), dz: +(lz - f.z).toFixed(1), near: +Math.min(...ms.map((p) => Math.hypot(p.rig.root.position.x - lx, p.rig.root.position.z - lz))).toFixed(1) }
          }
          out.settle = { last: +(-Math.max(-9, ...mem.values())).toFixed(2), centre: +(-Math.max(-9, ...[f.w, f.l].map((id) => mem.get(id) ?? -9))).toFixed(2) }
        }
        if (sheet && col < moments.length && t >= moments[col]) {
          R.composer.render = draw
          const cam = R.camera
          const save = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov }
          const sg = f.x === 0 && f.z === 0 ? 1 : (f.z >= 0 ? 1 : -1)
          const put = (x, y, z, lx, ly, lz, fov) => { cam.up.set(0, 1, 0); cam.position.set(x, y, z); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(lx, ly, lz); cam.updateMatrixWorld(true) }
          rows.forEach((r, ri) => {
            if (r === 'close') put(f.x + 1.5, 4.6, f.z - sg * 11, f.x, 2.3, f.z, 38)
            if (r === 'low') put(f.x + (f.x >= 0 ? 1 : -1) * 15, 2.6, f.z - sg * 3, f.x, 2.4, f.z, 55)
            if (r === 'wing') put(f.x + 1, 5, f.z - sg * 5.5, f.x, 2.2, f.z - sg * 16.5, 45)
            if (r === 'over') put(f.x, 36, f.z + 0.01, f.x, 0, f.z, 62)
            if (r === 'eyes') { const h = lm ? V(lm.rig.bones.head) : [f.x, 6, f.z + 4]; const d = [f.x - h[0], f.z - h[2]], dl = Math.hypot(d[0], d[1]) || 1; put(h[0] + d[0] / dl * 0.6, h[1] + 0.35, h[2] + d[1] / dl * 0.6, f.x, 1.2, f.z, 80) }
            if (r === 'bc') { cam.position.copy(save.p); cam.quaternion.copy(save.q); cam.fov = save.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true) }
            if (r === 'over') R.scene.traverse((o) => { if (o.position && o.isGroup && o.position.y > 28) { o.userData.__v = o.visible; o.visible = false } })
            draw.call(R.composer, 0)
            if (r === 'over') R.scene.traverse((o) => { if (o.userData.__v !== undefined) { o.visible = o.userData.__v; delete o.userData.__v } })
            g2.drawImage(R.renderer.domElement, col * TW, ri * TH, TW, TH)
          })
          cam.position.copy(save.p); cam.quaternion.copy(save.q); cam.fov = save.fov; cam.updateProjectionMatrix()
          g2.fillStyle = '#fff'; g2.font = '700 18px sans-serif'; g2.fillText(`#${f.i} (${f.x},${f.z}) ${t >= 0 ? '+' : ''}${t.toFixed(2)}s`, col * TW + 8, 20)
          R.composer.render = () => {}
          col++
        }
      }
      R.composer.render = draw
      if (grid) out.jpg = grid.toDataURL('image/jpeg', 0.86)
      return out
    }, { f: { ...f, hold0: Math.max(0.6, Math.min(2.5, f.t - f.set)) }, deep: Number(flag('deep', 0.12)), sheet: !!sheet && shot < Number(flag('shots', 4)) })
    if (res.jpg) { writeFileSync(join(sheet, `s${seed}-f${String(res.i).padStart(2, '0')}.jpg`), Buffer.from(res.jpg.split(',')[1], 'base64')); delete res.jpg; shot++ }
    res.seed = Number(seed)
    all.push(res)
    const c = res.centres ?? []
    if (!flag('quiet', null)) console.log(`s${seed} #${res.i} (${res.dotX},${res.dotZ}) hold ${res.hold} ${res.tie ? 'TIE' : ''} gap ${JSON.stringify(res.gap)} sq ${c.map((x) => x && `${x.sq}/${x.chestSq}`).join(' ')} off ${c.map((x) => x?.off).join('/')} lat ${c.map((x) => x?.lat).join('/')} toes ${c.map((x) => JSON.stringify(x?.toes)).join(' ')} blade ${c.map((x) => JSON.stringify(x?.blade)).join(' ')} lean ${c.map((x) => x?.lean).join('/')} | settle ${JSON.stringify(res.settle)} pop ${res.pop.set.toFixed(2)} ${res.pop.what} / ${res.popDraw.d.toFixed(2)} ${res.popDraw.what} | puck jump ${res.puckJump.toFixed(2)}@${res.puckJumpT} hand-puck ${res.handToPuck} | L ${JSON.stringify(res.linesman)} | body ${res.bodyF.set}/${res.frames.set} ${res.bodyF.draw}/${res.frames.draw} stick ${res.stickF.set} ${res.stickF.draw}`)
  }
  await page.close()
}
await b.close()
const med = (a) => { const s = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y); return s.length ? `${(+s[Math.floor(s.length / 2)]).toFixed(2)} [${(+s[0]).toFixed(2)}..${(+s[s.length - 1]).toFixed(2)}]` : '-' }
const cs = all.flatMap((r) => r.centres ?? []).filter(Boolean)
const sum = (f) => all.reduce((n, r) => n + f(r), 0)
const o = all.flatMap((r) => r.others)
console.log(`\n=== ${all.length} faceoffs, seeds ${flag('seed', '3')} (median [min..max]) ===`)
console.log(`overlap frames: set body ${sum((r) => r.bodyF.set)} stick ${sum((r) => r.stickF.set)} of ${sum((r) => r.frames.set)}; draw body ${sum((r) => r.bodyF.draw)} stick ${sum((r) => r.stickF.draw)} of ${sum((r) => r.frames.draw)}`)
const ov = {}; for (const r of all) for (const [k, v] of Object.entries(r.ovl)) ov[k] = (ov[k] ?? 0) + v
console.log('  by pair:', Object.entries(ov).sort((a, c) => c[1] - a[1]).slice(0, 24).map(([k, v]) => `${k} ${v}`).join('; '))
console.log(`centres: chests ${med(all.map((r) => r.gap?.chest))} heads ${med(all.map((r) => r.gap?.head))} skates ${med(all.map((r) => r.gap?.skates))} | off square root ${med(cs.map((x) => Math.abs(x.sq)))} chest ${med(cs.map((x) => Math.abs(x.chestSq)))} deg | lateral ${med(cs.map((x) => Math.abs(x.lat)))} | off the dot ${med(cs.map((x) => x.off))} | toes past the mark (2 ft) ${med(cs.map((x) => 2 - Math.min(x.toes[0][0], x.toes[1][0])))} | blade to dot ${med(cs.map((x) => Math.hypot(x.blade[0], x.blade[1])))} off the ice ${med(cs.map((x) => x.blade[2]))} | lean ${med(cs.map((x) => x.lean))} hip ${med(cs.map((x) => x.hipY))}`)
console.log(`others: to dot ${med(o.filter((x) => x.r < 22).map((x) => Math.abs(x.toDot)))} deg, up ice ${med(o.filter((x) => x.r < 22).map((x) => Math.abs(x.upIce)))} deg (within 22 ft); skate in the circle ${o.filter((x) => x.foot < 15).length} of ${o.length}; nearest opponent ${med(o.filter((x) => x.r < 22).map((x) => x.opp))}; moving > 1 ft/s ${o.filter((x) => x.speed > 1).length}; blade up ${med(o.map((x) => x.blade))}`)
const wg = all.flatMap((r) => (r.wings ?? []).map((w) => ({ ...w, end: Math.abs(r.dotX) > 30, mid: r.dotX === 0 })))
for (const [n, g] of [['centre', wg.filter((w) => w.mid)], ['neutral', wg.filter((w) => !w.mid && !w.end)], ['end', wg.filter((w) => w.end)]])
  console.log(`wings, ${n} dots (${g.length}): off the dot ${med(g.map((w) => w.off))} deg, over 35: ${g.filter((w) => w.off > 35).length}; sticks apart ${med(g.map((w) => w.sticks))} ft, crossed: ${g.filter((w) => w.sticks !== null && w.sticks < 0.05).length}; inner skate past his own ${n === 'end' ? 'hash mark (2.96 ft)' : 'side of the line'}: ${g.filter((w) => w.skate < (n === 'end' ? 2.96 : 0)).length} [${med(g.map((w) => w.skate))}]; hips off the line ${med(g.map((w) => w.hip))}`)
console.log(`settle: last man ${med(all.map((r) => r.settle?.last))} s before the drop, centres ${med(all.map((r) => r.settle?.centre))}; pops set ${med(all.map((r) => r.pop.set))} draw ${med(all.map((r) => r.popDraw.d))}; puck jump ${med(all.map((r) => r.puckJump))}; hand to puck at the drop ${med(all.map((r) => r.handToPuck))}; linesman to dot ${med(all.map((r) => r.linesman && Math.hypot(r.linesman.dx, r.linesman.dz)))} nearest man ${med(all.map((r) => r.linesman?.near))}`)
if (flag('json', null)) writeFileSync(flag('json', null), JSON.stringify(all, null, 1))
