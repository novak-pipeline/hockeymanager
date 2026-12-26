// The moment a hit lands, picture by picture: does the man hit flash into another pose for a picture and back, and how fast do the two come in?
//   R3D_PORT=5209 node scripts/dev/render3d-harness/hit-hand.mjs --seed=117 [--from=3040 --to=3100] [--max=30] [--choppy=1] [--fouls=1: the stick fouls instead]
//        [--trace=-0.02,0.02: hands, heel and knob, and what each step of the drawing does to the stick between these seconds]
//        [--film=<prefix> --at=3095.6 [--span=0.4] [--gap=0.1: seconds between stills] [--views=game,close]]   (draws: only with a render slot)
//   flash    the most a joint of his jumps away and comes back within 4 pictures (ft, against his hips); jump: the most one moves in a picture
//   by / on  the fastest each of the two skates, -1.4..+1.4 s; add: with how much of it over the play's own speed for him
//   near     the nearest the hitter comes to a third man, -1.3..-0.1 s (ft, roots); deep: the two trunks into each other (ft)
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const film = f('film', ''), views = f('views', 'game,close').split(','), span = Number(f('span', 0.4)), choppy = f('choppy', '') === '1'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1280&h=720&seed=${f('seed', 117)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3000)
const todo = await p.evaluate(({ from, to, max, at, fouls }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  window.__now = performance.now(); performance.now = () => window.__now
  window.__real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  // (--fouls: the stick fouls instead, which nobody 'hit')
  window.__list = !fouls ? R.hits : [...new Set(R.choreo.plans.map((q) => q.cue))].filter((c) => c.kind === 'hit' && c.foul).map((c) => ({ t: c.absT, on: c.targetId, by: c.actorId || R.choreo.plans.find((q) => q.cue.kind === 'poke' && Math.abs(q.cue.absT - c.absT) < 0.7)?.cue.actorId || c.targetId, foul: c.foul }))
  const ks = window.__list.map((h, k) => [k, h]).filter(([, h]) => (at ? Math.abs(h.t - at) < 0.4 : h.t >= from && h.t <= to) && !h.battle && (h.by || h.on)).map(([k]) => k)
  return ks.slice(0, max)
}, { from: Number(f('from', 0)), to: Number(f('to', 1e9)), max: Number(f('max', 30)), at: Number(f('at', 0)), fouls: f('fouls', '') === '1' })
const rows = []
for (const k of todo) {
  const got = await p.evaluate(({ k, film, views, span, choppy, tr, gap }) => {
    const R = window.__r3d, h = window.__list[k], cam = R.camera, V = cam.position.constructor, pics = []
    const J = ['head', 'chest', 'hand_L', 'hand_R', 'forearm_L', 'forearm_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R']
    const find = (id) => [...R.homePoses, ...R.awayPoses].find((m) => m.playerId === id && m.rig.visible)
    const P = (o) => { const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const own = (id) => { const s = R.timeline.sampleAt(R.clockPos); for (const [i, a] of [[s.homeIds, s.home], [s.awayIds, s.away]]) { const j = i.indexOf(id); if (j >= 0) return [a[j].x * 100, a[j].y * 42.5] } return null }
    R.seekFraction((h.t - 3.4) / window.__duration); R.setSpeed(1); R.play()
    const fr = []
    // (--trace: where the heel of the stick is after each step of the drawing, in the pictures round the hit)
    const steps = []
    if (tr) for (const [o, m] of [[R.hitPhys, 'begin'], [R.hitPhys, 'afterApply'], [R, 'inertialize'], [R, 'wallContact'], [R, 'groundStick'], [R, 'stickOffBoards'], [R, 'skatesDown'], [R.lastWord, 'step']]) {
      const f = o[m].bind(o)
      o[m] = (a, ...rest) => {
        const on = find(h.on), mine = on && (a === on || a === on.rig || m === 'wallContact') && R.clockPos - h.t > tr[0] - 1e-3 && R.clockPos - h.t < tr[1]
        const at = () => { on.rig.root.updateMatrixWorld(true); const e = on.rig.bones.stick.matrixWorld.elements; return [e[12] - on.rig.root.position.x, e[13], e[14] - on.rig.root.position.z].map((x) => x.toFixed(2)).join(' ') }
        const was = mine && at(), out = f(a, ...rest)
        if (mine) steps.push(`${(R.clockPos - h.t).toFixed(3)} ${m} ${was} > ${at()} turn ${(on.wallTurn ?? 0).toFixed(2)}`)
        return out
      }
    }
    let n = 0, shot = -9
    while (R.clockPos < h.t + 1.4 && n < 900) {
      const was = R.clockPos
      window.__now += choppy ? [17, 50, 33, 67, 17, 33][n++ % 6] : 1000 / 60; if (!choppy) n++
      R.animLoop(window.__now)
      const u = R.clockPos - h.t
      if (u < -1.45) continue
      R.scene.updateMatrixWorld(true)
      const on = find(h.on), by = find(h.by)
      if (!on || !by) { fr.push(null); continue }
      const hip = P(on.rig.bones.hips), th = -on.rig.root.rotation.y
      const loc = (q) => { const x = q[0] - hip[0], z = q[2] - hip[2]; return [x * Math.cos(-th) - z * Math.sin(-th), q[1], x * Math.sin(-th) + z * Math.cos(-th)] }
      const st = on.rig.bones.stick.matrixWorld.elements, L = on.rig.dims.stickLen
      const others = [...R.homePoses, ...R.awayPoses].filter((m) => m !== on && m !== by && m.rig.visible && m.playerId)
      const r = (m) => [m.rig.root.position.x, m.rig.root.position.z]
      let deep = 0
      for (const [a, ra] of [['hips', 0.42], ['spine', 0.42], ['chest', 0.48], ['head', 0.34]]) for (const [q, rq] of [['hips', 0.42], ['spine', 0.42], ['chest', 0.48], ['head', 0.34]]) { const x = P(on.rig.bones[a]), y = P(by.rig.bones[q]); deep = Math.max(deep, ra + rq - Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])) }
      fr.push({ u, dt: R.clockPos - was, j: [...J.map((q) => loc(P(on.rig.bones[q]))), loc([st[12], st[13], st[14]]), loc([st[12] + st[4] * L, st[13] + st[5] * L, st[14] + st[6] * L]), [0, hip[1], 0]], by: r(by), on: r(on), oby: own(h.by), oon: own(h.on), near: Math.min(...others.map((m) => Math.hypot(r(m)[0] - r(by)[0], r(m)[1] - r(by)[1]))), deep })
      if (film && Math.abs(u) <= span && u - shot > gap) {
        R.ownerAtlasUp?.flush()
        const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, near: cam.near }
        for (const v of views) {
          if (v !== 'game') {
            const x = on.rig.root.position.x, z = on.rig.root.position.z
            window.__yaw ??= Math.atan2(-x * 0.3, -Math.sign(z) * 30)
            cam.position.set(x + Math.sin(window.__yaw) * 11, 5.2, z + Math.cos(window.__yaw) * 11); cam.fov = 40; cam.lookAt(new V(x, 2.7, z)); cam.near = 0.3; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
            R.parked.sort(cam, R.menOnIce())
            for (const m of [...R.homePoses, ...R.awayPoses]) { m.rig.root.visible = m.rig.visible; m.rig.mesh.frustumCulled = false }
            for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
          }
          R.scene.updateMatrixWorld(true); window.__real(1 / 60); window.__real(1 / 60)
          const c = document.createElement('canvas'); c.width = 640; c.height = 360
          const g = c.getContext('2d'); g.drawImage(R.renderer.domElement, 0, 0, 640, 360); g.fillStyle = '#f00'; g.font = '14px sans-serif'; g.fillText(`${R.clockPos.toFixed(2)}  ${u >= 0 ? '+' : ''}${u.toFixed(3)}`, 4, 16)
          pics.push([v, c.toDataURL('image/jpeg', 0.9)])
          cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.fov = keep.fov; cam.near = keep.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); R.parked.sort(cam, R.menOnIce())
        }
        shot = u
      }
    }
    const trace = tr ? fr.filter((a) => a && a.u > tr[0] - 0.05 && a.u < tr[1] + 0.05).map((a) => [a.u, ...a.j[2], ...a.j[3], ...a.j[10], ...a.j[11]].map((x) => +x.toFixed(2)).join(' ')).concat(steps) : null
    delete window.__yaw
    const D = (a, q) => Math.hypot(...a.map((x, i) => x - q[i]))
    let flash = 0, fAt = 0, jump = 0, jAt = '', by = 0, on = 0, add = 0, near = 99, deep = 0
    fr.forEach((a, i) => {
      if (!a) return
      if (a.u > -1.3 && a.u < -0.1) near = Math.min(near, a.near)
      deep = Math.max(deep, a.deep)
      const w = fr[i - 1]
      if (!w) return
      const v = (key) => D(a[key], w[key]) / a.dt
      by = Math.max(by, v('by')); on = Math.max(on, v('on'))
      if (a.oby && w.oby) add = Math.max(add, v('by') - v('oby'))
      if (a.u < -0.1 || a.u > 0.4) return
      a.j.forEach((q, m) => {
        if (D(q, w.j[m]) > jump) { jump = D(q, w.j[m]); jAt = `${[...J, 'heel', 'knob', 'hips'][m]}@${a.u.toFixed(3)}` }
        for (let e = 1; e <= 3; e++) { const z = fr[i + e]; if (!z) break; const away = Math.min(D(q, w.j[m]), D(q, z.j[m])) - D(w.j[m], z.j[m]); if (away > flash) { flash = away; fAt = `${[...J, 'heel', 'knob', 'hips'][m]}@${a.u.toFixed(3)}` } }
      })
    })
    const r = (x) => +x.toFixed(2)
    return { row: { t: r(h.t), foul: h.foul, kd: h.knockdown, pin: h.pinned, flash: r(flash), fAt, jump: r(jump), jAt, by: r(by), on: r(on), add: r(add), near: r(near), deep: r(deep) }, pics, trace }
  }, { k, film: !!film, views, span, choppy, tr: f('trace', '') ? f('trace', '').split(',').map(Number) : null, gap: Number(f('gap', 0)) })
  if (got.trace) console.log(got.trace.join('\n'))
  rows.push(got.row); console.log(JSON.stringify(got.row))
  views.forEach((v) => got.pics.filter((x) => x[0] === v).forEach(([, d], j) => writeFileSync(`${film}${todo.length > 1 ? '-' + Math.round(got.row.t) : ''}-${v}-${String(j + 1).padStart(3, '0')}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'))))
}
const q = (k, s) => { const v = rows.map((r) => r[k]).sort((a, c) => a - c); return v[Math.min(v.length - 1, Math.floor(v.length * s))] }
console.log('one-picture poses (a joint 0.5 ft away and back within 4 pictures):', rows.filter((r) => r.flash >= 0.5).length, 'of', rows.length, 'hits:', rows.filter((r) => r.flash >= 0.5).map((r) => r.t).join(' '))
if (rows.length > 2) for (const k of ['flash', 'jump', 'by', 'on', 'add', 'near', 'deep']) console.log(k, 'p50', q(k, 0.5), 'p90', q(k, 0.9), 'max', q(k, 0.999), 'min', q(k, 0))
await b.close()
