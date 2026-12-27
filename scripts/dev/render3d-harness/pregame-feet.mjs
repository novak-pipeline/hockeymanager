// Who floats in the pregame show: the lowest steel of EVERY person drawn against what he stands on, each frame of the show and
// the first seconds of play after it. Nothing is rendered. Exit code 1 when anybody is more than half an inch off.
//   R3D_PORT=5208 node scripts/dev/render3d-harness/pregame-feet.mjs [--seeds=3,5,8] [--q=pregame=all] [--after=8] [--fps=30]
//     [--viewer=1 (the game's own match screen instead: scripts/dev/vite.renderer-dev.config.mjs on that port; seeds are its fixtures)]
//     [--trace=<seconds>:<player id, or * for everybody off the ice>[,...] (his lowest steel and hips after each step that poses him, in that frame)] [--out=report.json]
//     [--shots=20.5,21.2 --dir=<folder> (a picture of those moments, with the men who are off the ice in it)] [--upto=<s>] [--w=640]
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const viewer = opt('viewer', '')
const fps = Number(opt('fps', 30)), after = Number(opt('after', 8)), trace = opt('trace', ''), upto = Number(opt('upto', 999)), W = Number(opt('w', 640))
const shots = opt('shots', '').split(',').filter(Boolean).map(Number)
/** Half an inch, ft. */
const OFF = 0.042
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
const all = []
for (const seed of opt('seeds', '3').split(',')) for (const q of opt('q', 'pregame=all').split('|')) {
  const p = await b.newPage({ viewport: { width: W, height: W * 9 / 16 } })
  p.on('pageerror', (e) => { console.log('ERR', String(e.stack ?? e).slice(0, 900)); process.exitCode = 1; void b.close() })
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  const port = process.env.R3D_PORT ?? 5208
  if (viewer) {
    await p.addInitScript(() => { const set = (k, v) => localStorage.setItem(k, v); set('hockeyMatchArtStyle', 'tvBroadcast'); set('hockeyMatchQuality', 'high'); set('hockeyMatchRenderer', '3d'); set('hockeyMatchPanel', 'closed') })
    await p.goto(`http://localhost:${port}/dev/broadcast-harness.html?r=3d&seed=3&days=60&fixture=${seed}&at=0${/debut/.test(q) ? '&story=demo' : ''}`, { timeout: 180000 })
    await p.waitForFunction(() => window.__r3dViewer && document.querySelector('.match-canvas canvas'), null, { timeout: 180000 })
    await p.waitForTimeout(2500)
    await p.evaluate(() => { window.__r3dViewer.renderer.setAnimationLoop(null) })
    await p.getByText('Full Game', { exact: true }).first().click()
    await p.waitForFunction(() => window.__r3dViewer.pre, null, { timeout: 60000 })
    await p.evaluate(() => { window.__r3d = window.__r3dViewer; window.__show = window.__r3d.pre.show; window.__pregame = () => {} })
  } else {
    await p.goto(`http://localhost:${port}/?hud=0&w=640&h=360&seed=${seed}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&${q}`)
    await p.waitForFunction(() => '__pregame' in window && window.__duration > 0, null, { timeout: 240000 })
  }
  const rows = await p.evaluate(({ fps, after, trace, OFF, shots, upto }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let now = performance.now(); performance.now = () => now
    const draw = R.composer.render.bind(R.composer), pics = []
    R.composer.render = () => {}
    const steel = (rig, h) => { // lowest point of one runner, world ft
      const e = rig.bones[`foot_${h}`].matrixWorld.elements, s = rig.dims.skate; let y = 9
      for (const z of [-0.3, 0, 0.3, 0.55]) y = Math.min(y, e[13] - e[5] * s + e[9] * z)
      return { y, x: e[12] - e[4] * s, z: e[14] - e[6] * s }
    }
    /** A goalie rests on his pads as often as on his steel, and a pad's edge is no bone: the lowest point of his legs as drawn. */
    const legsOf = new WeakMap(), legsLow = (rig) => {
      const o = rig.mesh, P = o.geometry.attributes.position, J = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, leg = ['shin_L', 'shin_R', 'foot_L', 'foot_R']
      let on = legsOf.get(o.geometry)
      if (!on) { on = []; for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (leg.includes(o.skeleton.bones[J.getComponent(i, k)]?.name)) w += W.getComponent(i, k); if (w > 0.5) on.push(i) } legsOf.set(o.geometry, on) }
      o.updateMatrixWorld(true); o.skeleton.update()
      const S = o.skeleton.boneMatrices, v = rig.root.position.clone(), a = v.clone(); let y = 9
      for (const i of on) { v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix); a.set(0, 0, 0)
        for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k), m = J.getComponent(i, k) * 16; if (w) { a.x += w * (S[m] * v.x + S[m + 4] * v.y + S[m + 8] * v.z + S[m + 12]); a.y += w * (S[m + 1] * v.x + S[m + 5] * v.y + S[m + 9] * v.z + S[m + 13]); a.z += w * (S[m + 2] * v.x + S[m + 6] * v.y + S[m + 10] * v.z + S[m + 14]) } }
        y = Math.min(y, a.applyMatrix4(o.bindMatrixInverse).applyMatrix4(o.matrixWorld).y) }
      return on.length ? y : null
    }
    const low = (rig) => { const g = rig.goalie ? legsLow(rig) : null; if (g !== null) return g; rig.root.updateMatrixWorld(true); let y = Math.min(steel(rig, 'L').y, steel(rig, 'R').y); return y }
    // the boots as DRAWN: the bought body hangs on our bones by its own rules (follow.ts)
    const drawnLow = (rig) => {
      const k = rig.mesh.skeleton; if (!k.now || !k.id?.get('LeftFoot')) return null
      rig.mesh.updateMatrixWorld(true); k.update()
      const W = rig.mesh.matrixWorld.elements; let y = 9
      for (const n of ['LeftFoot', 'RightFoot']) { const i = k.id.get(n), m = k.now[i].elements, a = k.at[i]
        for (const dz of [-0.2, 0.1, 0.4]) { const v = [a.x, 0, a.z + dz], u = [0, 1, 2].map((j) => m[j] * v[0] + m[4 + j] * v[1] + m[8 + j] * v[2] + m[12 + j]); y = Math.min(y, W[1] * u[0] + W[5] * u[1] + W[9] * u[2] + W[13]) } }
      return y
    }
    /** How far the higher end of the runner is over the lower one, ft (+ = up on the toe, - = on the heel). */
    const tip = (rig, h) => { const e = rig.bones[`foot_${h}`].matrixWorld.elements; return -e[9] * 0.7 }
    const stood = new Map()
    const gap = new Map()
    const out = new Map(), was = new Map(), T = trace ? { all: trace.split(',').map((x) => ({ t: Number(x.split(':')[0]), id: x.split(':')[1] })), on: false, id: '', s: 0 } : null, steps = []
    const show = window.__show, part = (s) => (s >= show.secs ? 'play' : show.parts.find((p) => s >= p.from && s < p.to)?.name ?? '?')
    const pose = () => [...R.allPoses().map((o) => [o, o.rig.goalie ? 'goalie' : 'skater']), ...R.officials().map((o) => [o, 'official'])]
    const note = (key, who, kind, s, off, slide, why) => {
      let r = out.get(key); if (!r) out.set(key, (r = { who, kind, part: part(s), frames: 0, off: 0, worst: 0, at: 0, slide: 0, slideAt: 0, why: '', deep: 0, deepAt: 0 }))
      r.frames++; if (off > OFF) r.off++
      if (off < r.deep) { r.deep = +off.toFixed(3); r.deepAt = +s.toFixed(2) }
      if (off > r.worst) { r.worst = +off.toFixed(3); r.at = +s.toFixed(2); r.why = why }
      if (slide > r.slide) { r.slide = +slide.toFixed(2); r.slideAt = +s.toFixed(2) }
    }
    window.__pregame()
    // the ground under a man off the ice: the highest thing under his middle that is not a person
    const ray = new (R.camera.position.constructor)(), floors = new Map()
    const people = new Set([...R.allPoses(), ...R.officials(), ...R.benchFigs()].map((o) => o.rig.root))
    const RC = window.__raycaster?.()
    const floorUnder = (x, y, z) => {
      const k = `${x.toFixed(1)},${z.toFixed(1)}`; if (floors.has(k)) return floors.get(k)
      let best = null
      if (RC) { ray.set(x, y + 1.2, z); RC.set(ray, { x: 0, y: -1, z: 0 }); RC.far = 8
        const solid = []
        const walk = (o) => { if (!o.visible || people.has(o)) return; if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry?.attributes.position && !o.geometry.isInstancedBufferGeometry) solid.push(o); o.children.forEach(walk) }
        walk(R.scene)
        const hit = RC.intersectObjects(solid, false)[0]
        best = hit ? { y: hit.point.y, name: hit.object.name || hit.object.type } : null }
      floors.set(k, best); return best
    }
    if (T) for (const [o, names] of [[R, ['updatePose', 'lockFeet', 'inertialize', 'idleLife', 'preStand', 'groundStick', 'skatesDown', 'iceUnder']], [R.feet, ['step', 'align']], [R.lastWord, ['step']], [R.core, ['pose', 'keep', 'restore']]]) for (const n of names) {
      const f = o[n]; if (typeof f !== 'function') continue
      o[n] = function (...a) { const v = f.apply(this, a)
        if (T.on) { const m = R.allPoses().find((q) => a[0] === q || a[0] === q.rig); if (m && (T.id === '*' || m.playerId === T.id)) steps.push([m.playerId, `${T.s.toFixed(2)} ${n}: L ${steel(m.rig, 'L').y.toFixed(3)} R ${steel(m.rig, 'R').y.toFixed(3)}, hips ${m.rig.bones.hips.matrixWorld.elements[13].toFixed(3)}, root ${m.rig.root.position.y.toFixed(3)}`]) }
        return v }
    }
    const N = Math.round(Math.min(upto, show.secs + after) * fps)
    for (let i = 0; i < N; i++) {
      const s = i / fps
      if (T) { const h = T.all.find((x) => Math.abs(s - x.t) < 0.5 / fps); T.on = !!h; T.id = h?.id; T.s = s }
      R.animLoop((now += 1000 / fps))
      for (const [o, kind] of pose()) {
        const id = o.playerId ?? `official ${R.officials().indexOf(o)}`
        if (!o.rig.visible) { was.delete(o); continue }
        const y = low(o.rig), v = Math.hypot(o.vx ?? 0, o.vz ?? 0), L = steel(o.rig, 'L'), Q = steel(o.rig, 'R'), w = was.get(o)
        const dr = R.parked.has(o.rig) ? null : drawnLow(o.rig)
        if (dr !== null) { const g = gap.get(id) ?? { n: 0, sum: 0, max: -9, at: 0, min: 9, minAt: 0 }; const d = dr - y; g.n++; g.sum += d; if (d > g.max) { g.max = d; g.at = s } if (d < g.min) { g.min = d; g.minAt = s } gap.set(id, g) }
        // (a skate that is down while he stands: how fast it goes over the ice)
        let slide = 0
        if (w && w.id === id && v < 0.5) for (const [a, c] of [[L, w.L], [Q, w.R]]) if (a.y < 0.03 && c.y < 0.03) slide = Math.max(slide, Math.hypot(a.x - c.x, a.z - c.z) * fps)
        was.set(o, { id, L, R: Q })
        if (v < 1 && !o.rig.goalie) for (const h of ['L', 'R']) { const g = tip(o.rig, h), up = steel(o.rig, h).y, k = `${id}|${part(s)}`, r = stood.get(k) ?? stood.set(k, { id, part: part(s), n: 0, tipped: 0, lifted: 0, worst: 0, at: 0, how: '', high: 0, highAt: 0 }).get(k); r.n++; if (up > r.high) { r.high = +up.toFixed(3); r.highAt = +s.toFixed(2) } if (Math.abs(g) > 0.06) r.tipped++; if (up > 0.042) r.lifted++; if (Math.abs(g) > Math.abs(r.worst)) { r.worst = +g.toFixed(3); r.at = +s.toFixed(2); r.how = R.pre?.body(id, R.clockPos)?.how ?? (o.layer?.playing ?? []).join('+') } }
        // (over the boards and on the bench he has another floor: the bench's own people are below)
        if (Math.abs(o.worldZ?.pos ?? 0) > 42) continue
        const body = R.pre?.body(id, R.clockPos)
        note(`${id}|${part(s)}|${body?.how ?? ''}`, id, body ? `${kind}, ${body.how}` : kind, s, y, slide, `${o.mode ?? ''} v ${v.toFixed(1)} ${(o.layer?.playing ?? []).join('+')}`)
      }
      if (T?.on && T.id === '*') for (const m of R.allPoses()) if (low(m.rig) < 0.06) for (let q = steps.length - 1; q >= 0; q--) if (steps[q][0] === m.playerId) steps.splice(q, 1)
      if (i % fps === 0) for (const f of R.benchFigs()) if (f.shown && f.rig.visible) {
        const y = low(f.rig), x = f.rig.root.position.x, z = f.rig.root.position.z, g = floorUnder(x, y, z), seated = f.spot?.pose === 'seated'
        note(`bench ${f.team} ${x.toFixed(1)}|${part(s)}`, `${f.team} bench ${f.id ?? 'coach'}`, seated ? 'seated' : 'standing', s, g ? y - g.y : 0, 0, g ? `over ${g.name} at ${g.y.toFixed(2)}, he is at ${y.toFixed(2)}` : 'no floor found under him')
      }
      if (shots.some((t) => Math.round(t * fps) === i)) {
        R.composer.render = draw; R.animLoop(now); R.composer.render = () => {}
        pics.push({ s, url: R.renderer.domElement.toDataURL('image/jpeg', 0.92), men: pose().filter(([o]) => o.rig.visible && !R.parked.has(o.rig)).map(([o]) => { const v = o.rig.root.position.clone().project(R.camera); return { id: o.playerId, x: +v.x.toFixed(2), y: +v.y.toFixed(2), low: +low(o.rig).toFixed(2), tip: [+tip(o.rig, 'L').toFixed(2), +tip(o.rig, 'R').toFixed(2)], boots: +(drawnLow(o.rig) ?? 0).toFixed(2), hips: +o.rig.bones.hips.matrixWorld.elements[13].toFixed(2), how: R.pre?.body(o.playerId, R.clockPos)?.how, v: +Math.hypot(o.vx, o.vz).toFixed(1) } }) })
      }
      const drawn = R.footShade.mesh.visible, want = pose().filter(([o]) => o.rig.visible).length
      if (!drawn || R.footShade.n < want) note(`shade|${part(s)}`, 'contact shadows', 'shade', s, drawn ? want - R.footShade.n : 9, 0, `${R.footShade.n} for ${want} men`)
    }
    return { pics, stood: [...stood.values()].sort((a, b) => b.tipped + b.lifted - a.tipped - a.lifted), gaps: [...gap].map(([id, g]) => ({ id, mean: +(g.sum / g.n).toFixed(3), max: +g.max.toFixed(3), at: +g.at.toFixed(2), min: +g.min.toFixed(3), minAt: +g.minAt.toFixed(2) })).sort((a, b) => b.max - b.mean - a.max + a.mean), rows: [...out.values()].sort((a, b) => b.off - a.off || b.worst - a.worst), steps }
  }, { fps, after, trace, OFF, shots, upto })
  const off = rows.rows.filter((r) => r.off > 0)
  bad += off.length
  console.log(`seed ${seed} ${q}: ${rows.rows.length} people and parts, ${off.length} off the ice`)
  for (const r of off.slice(0, 30)) console.log(`  ${r.part.padEnd(9)} ${r.kind.padEnd(18)} ${String(r.who).padEnd(26)} ${r.off}/${r.frames} frames, worst ${r.worst} ft at ${r.at} s   ${r.why}`)
  for (const r of rows.rows.filter((r) => r.deep < -OFF).sort((a, b) => a.deep - b.deep).slice(0, 12)) console.log(`  under  ${r.part.padEnd(9)} ${r.kind.padEnd(18)} ${String(r.who).padEnd(26)} ${r.deep} ft at ${r.deepAt} s`)
  for (const r of rows.rows.filter((r) => r.slide > 0.6).sort((a, b) => b.slide - a.slide).slice(0, 12)) console.log(`  slides ${r.part.padEnd(9)} ${r.kind.padEnd(18)} ${String(r.who).padEnd(26)} ${r.slide} ft/s at ${r.slideAt} s`)
  const T = rows.stood, sum = (k) => T.reduce((a, r) => a + r[k], 0)
  console.log(`  men who stand: of ${sum('n')} skates, ${sum('tipped')} tipped over 0.7 in from heel to toe, ${sum('lifted')} off the ice`)
  for (const r of T.slice(0, 14)) console.log(`  stands ${r.part.padEnd(9)} ${String(r.id).padEnd(12)} tipped ${r.tipped}, lifted ${r.lifted} of ${r.n}; worst ${r.worst} ft at ${r.at} s, highest skate ${r.high} at ${r.highAt} s   ${r.how}`)
  for (const g of rows.gaps.slice(0, 8)) console.log(`  drawn boots over ours: ${g.id} mean ${g.mean}, most ${g.max} ft at ${g.at} s, least ${g.min} at ${g.minAt} s`)
  for (const c of rows.pics) { writeFileSync(`${opt('dir', '.')}/${seed}-${c.s.toFixed(2)}.jpg`, Buffer.from(c.url.split(',')[1], 'base64')); delete c.url; console.log(c.s); for (const m of c.men) console.log('    ', JSON.stringify(m)) }
  for (const s of rows.steps) console.log('   ', ...s)
  all.push({ seed, q, ...rows })
  await p.close()
}
if (opt('out', '')) writeFileSync(opt('out', ''), JSON.stringify(all, null, 1))
await b.close()
if (bad) process.exitCode = 1
