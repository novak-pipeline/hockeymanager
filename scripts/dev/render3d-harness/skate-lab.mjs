// One real skater put on a path of our own, in the real renderer: is the skating right? (docs/handoff/skating.md)
//   node scripts/dev/render3d-harness/skate-lab.mjs <out dir> --path=stop|cross|back|tour|start [--port=5202] [--core=1] [--man=0] [--extra=...]
//     --view=side|front|back|wide  --every=6 (frames a picture) --from= --to= (s) [--size=360x360] [--black=1] [--play=<clip>@<s>] [--gait=classic|long|quick|tall|heavy] (his way of skating; run from the repo root)
//   Prints speed, move, knees, lean, the slide of a skate on the ice across its blade, and the fastest bone, over the whole path.
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const [out, ...f] = process.argv.slice(2), opt = (k, d) => f.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
mkdirSync(out, { recursive: true })
const [w, h] = opt('size', '360x360').split('x').map(Number)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: w, height: h } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
await p.addInitScript(() => { let a = 7; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } })
await p.goto(`http://localhost:${opt('port', 5202)}/?hud=0&w=${w}&h=${h}&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=tvBroadcast&core=${opt('core', 1)}&${opt('extra', '')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 }); await p.waitForTimeout(3500)
const run = (path, gait) => p.evaluate(async ({ path, man, view, every, from, to, play, black, gait, style }) => {
  const R = window.__r3d, V3 = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play()
  let c = (window.__c ??= 1e6); performance.now = () => c
  const draw = (window.__draw ??= R.composer.render.bind(R.composer)); R.composer.render = () => {}
  // ── the path: speed asked for, turn of the travel, and his facing off it, second by second ──
  const P = {
    stop: { x: -62, z: 14, dir: Math.PI / 2, secs: 7, a: (t, v) => (t < 0.7 ? 0 : t < 4.6 ? 15 * (1 - v / 29) : -30), turn: () => 0, off: () => 0 },
    start: { x: -30, z: 14, dir: Math.PI / 2, secs: 3, a: (t, v) => (t < 0.7 ? 0 : 16 * (1 - v / 29)), turn: () => 0, off: () => 0 },
    glide: { x: -80, z: 14, dir: Math.PI / 2, secs: 8, v0: 14, a: (t) => (t < 4 ? 0 : -1.5), turn: () => 0, off: () => 0 },
    cross: { x: -40, z: 0, dir: 0, secs: 8, v0: 12, a: (t, v) => 5 * (1 - v / 20), turn: (t) => (t < 4 ? 1.15 : -1.15), off: () => 0 },
    carve: { x: -40, z: -20, dir: Math.PI / 2, secs: 6, v0: 21, a: (t) => (t > 1.4 && t < 2.6 ? -5 : 0), turn: (t) => (t > 1.4 && t < 2.6 ? 2.3 : 0), off: () => 0 },
    back: { x: 0, z: 14, dir: Math.PI / 2, secs: 7, v0: 0, a: (t, v) => 8 * (1 - v / 17), turn: (t) => (t > 4 ? 0.7 : 0), off: () => Math.PI },
    pivot: { x: -60, z: 14, dir: Math.PI / 2, secs: 6, v0: 16, a: () => 0, turn: () => 0, off: (t) => (t < 2 ? 0 : t < 4 ? Math.PI * Math.min(1, (t - 2) / 0.5) : Math.PI * (1 + Math.min(1, (t - 4) / 0.5))) },
  }[path]
  const pts = []; { let { x, z, dir } = P, v = P.v0 ?? 0
    for (let k = 0; k <= P.secs * 60; k++) { const t = k / 60; v = Math.max(0, v + P.a(t, v) / 60); dir += P.turn(t) / 60; x += Math.sin(dir) * v / 60; z += Math.cos(dir) * v / 60; pts.push({ x, z, yaw: dir + P.off(t) }) } }
  R.seekFraction(0.03)
  const men = [...R.homePoses, ...R.awayPoses]
  let k = 0, me = null
  const was = (window.__was ??= R.updatePose.bind(R))
  R.updatePose = (pose, wx, wz, dt, simDt, px, pz, max, face, ...rest) => {
    if (pose !== me) return was(pose, wx, wz, dt, simDt, px, pz, max, face, ...rest)
    const q = pts[Math.min(k, pts.length - 1)]
    pose.mode = 'play'
    return was(pose, q.x, q.z, k === 0 ? 0 : dt, simDt, q.x + Math.sin(q.yaw) * 40, q.z + Math.cos(q.yaw) * 40, max, Math.PI / 2 - q.yaw, ...rest)
  }
  const tick = () => { window.__c = c += 1000 / 60; R.animLoop(c) }
  for (let i = 0; i < 30; i++) tick()
  me = men.filter((m) => m.rig.visible)[man]
  // (he is made anew when he is put on the path: his style is set every frame)
  let his = null
  if (gait) { const { styleFor } = await import(style); for (let n = 0; !his; n++) { const s = styleFor(`lab${n}`); if (s.gait === gait) his = s } }
  const wear = () => { const s = R.core.men.get(me.rig); if (his && s) s.style = his }
  const at = (b) => b.getWorldPosition(new V3())
  const imgs = [], rows = [], log = []
  // (--black=1: him alone, black on white)
  let Col; R.scene.traverse((o) => { if (o.isLight) Col = o.color.constructor })
  const shape = () => {
    const keep = new Set(), T = R.renderer, Z = R.scene, bg = Z.background, fog = Z.fog, off = []
    me.rig.root.traverse((o) => keep.add(o)); for (let q = me.rig.root.parent; q; q = q.parent) keep.add(q)
    Z.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && !keep.has(o) && o.layers.mask) { off.push([o, o.layers.mask]); o.layers.mask = 0 } })
    Z.background = new Col(0xff00ff); Z.fog = null; T.setRenderTarget(null); T.render(Z, R.camera); Z.background = bg; Z.fog = fog; for (const [o, k] of off) o.layers.mask = k
  }
  let last = null
  for (k = 0; k < pts.length; k++) {
    if (R.contactAt) R.contactAt = (id, t, x, z) => ({ x, z })
    if (play && k === Math.round(Number(play.split('@')[1] ?? 1) * 60)) me.layer.play(play.split('@')[0])
    tick(); wear()
    const B = me.rig.bones, d = me.rig.dims, yaw = me.rig.root.rotation.y
    me.rig.root.updateMatrixWorld(true)
    const hips = at(B.hips), neck = at(B.neck), now = { q: {}, f: {} }
    const row = { t: k / 60, v: Math.hypot(me.vx, me.vz), lean: Math.acos(Math.min(1, (neck.y - hips.y) / neck.distanceTo(hips))) * 57.3, hip: hips.y, fastAt: k, move: R.core.read(me.rig).move, clips: me.layer.playing.join('+') }
    for (const h of ['L', 'R']) {
      const T = at(B['thigh_' + h]), K = at(B['shin_' + h]), F = at(B['foot_' + h]), e = B['foot_' + h].matrixWorld.elements
      row['knee' + h] = 180 - Math.acos(Math.max(-1, Math.min(1, T.clone().sub(K).normalize().dot(F.clone().sub(K).normalize())))) * 57.3
      const low = Math.min(...[-0.3, 0.16, 0.6].map((z) => F.y - d.skate * e[5] + z * e[9]))
      row['low' + h] = low
      const pf = last?.f[h]
      if (pf && low < 0.05) { const hl = Math.hypot(e[8], e[10]) || 1; row['slip' + h] = Math.abs((F.x - pf.x) * 60 * e[10] - (F.z - pf.z) * 60 * e[8]) / hl }
      now.f[h] = F
    }
    for (const n of ['hips', 'chest', 'head', 'thigh_L', 'thigh_R', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'upperarm_L', 'upperarm_R', 'forearm_L', 'forearm_R', 'hand_L', 'hand_R']) {
      const q = B[n].getWorldQuaternion(B[n].quaternion.clone()); now.q[n] = q
      if (last) { const s = 2 * Math.acos(Math.min(1, Math.abs(q.dot(last.q[n])))) * 60; if (s > (row.fast ?? 0)) { row.fast = s; row.bone = n } }
    }
    last = now; rows.push(row)
    if (k / 60 >= from && k / 60 <= to && k % every === 0) {
      const vis = [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose, ...R.officials()].filter((m) => m && m !== me).map((m) => [m.rig, m.rig.visible])
      for (const [r] of vis) r.visible = false
      const cam = R.camera, C = [cam.position.clone(), cam.quaternion.clone(), cam.fov]
      const a = pts[k].yaw + ({ side: -Math.PI / 2, front: 0.5, back: Math.PI - 0.5 }[view] ?? 0)
      if (view === 'wide') { cam.position.set(0, 40, 97); cam.fov = 13; cam.lookAt(hips.x, 2.5, hips.z) }
      else if (view === 'fix') { cam.position.set(hips.x, 4.5, hips.z + 14); cam.fov = 34; cam.lookAt(hips.x, 2.7, hips.z) }
      else { cam.position.set(hips.x + Math.sin(a) * 14, 4, hips.z + Math.cos(a) * 14); cam.fov = 34; cam.lookAt(hips.x, 2.7, hips.z) }
      cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      if (R.lensPass) R.lensPass.enabled = false
      me.rig.syncStick(cam, R.renderer.domElement.clientHeight / (2 * Math.tan((cam.fov * Math.PI) / 360)))
      R.scene.updateMatrixWorld(true); for (const o of [me.rig.mesh, me.rig.stick?.blade, me.rig.visorMesh]) if (o) o.visible = true
      if (black) shape(); else draw(1 / 60)
      imgs.push([`${String(k).padStart(4, '0')}`, R.renderer.domElement.toDataURL('image/jpeg', 0.92)])
      log.push(`${(k / 60).toFixed(2)} v ${row.v.toFixed(1)} ${row.move} hip ${row.hip.toFixed(2)} lean ${row.lean.toFixed(0)} knees ${row.kneeL.toFixed(0)}/${row.kneeR.toFixed(0)} low ${row.lowL.toFixed(2)}/${row.lowR.toFixed(2)} ${row.clips}`)
      cam.position.copy(C[0]); cam.quaternion.copy(C[1]); cam.fov = C[2]; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      for (const [r, v] of vis) r.visible = v
    }
  }
  return { imgs, rows, log, style: R.core.men?.get(me.rig)?.style?.name, right: me.rig.rightHanded }
}, { path, man: Number(opt('man', 0)), view: opt('view', 'fix'), every: Number(opt('every', 6)), from: Number(opt('from', 0)), to: Number(opt('to', 99)), play: opt('play', ''), black: opt('black', ''), gait, style: `/@fs/${process.cwd().replace(/\\/g, '/')}/src/render3d/motion/style.ts` })
// (several of each, by commas, in one page: --path=stop,pivot --gait=long,tall, a folder each)
const paths = opt('path', 'stop').split(','), gaits = opt('gait', '').split(',')
for (const path of paths) for (const gait of gaits) {
const r = await run(path, gait), dir = paths.length * gaits.length > 1 ? `${out}/${path}-${gait}` : out
mkdirSync(dir, { recursive: true })
for (const [k, u] of r.imgs) writeFileSync(`${dir}/${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'))
if (opt('log', '')) console.log(r.log.join('\n'))
const q = (a, x) => { const s = a.filter((v) => v != null && !Number.isNaN(v)).sort((c, d) => c - d); return s.length ? s[Math.min(s.length - 1, Math.floor(x * s.length))].toFixed(2) : '-' }
const line = (n, a) => console.log(`${n.padEnd(26)} min ${q(a, 0)} p10 ${q(a, 0.1)} p50 ${q(a, 0.5)} p90 ${q(a, 0.9)} p99 ${q(a, 0.99)} max ${q(a, 1)}`)
console.log(`path ${path} core ${opt('core', 1)} style ${r.style} ${r.right ? 'right' : 'left'} shot`)
const R = r.rows.filter((x) => x.t > 0.3)
line('straighter knee (deg)', R.map((x) => Math.min(x.kneeL, x.kneeR))); line('deeper knee', R.map((x) => Math.max(x.kneeL, x.kneeR)))
line('trunk lean', R.map((x) => x.lean)); line('hips (ft)', R.map((x) => x.hip))
line('lowest steel (ft)', R.map((x) => Math.min(x.lowL, x.lowR))); line('slide, not stopping (ft/s)', R.filter((x) => x.move !== 'stop').flatMap((x) => [x.slipL, x.slipR]))
line('fastest bone (rad/s)', R.map((x) => x.fast))
const by = {}; for (const x of R) if (x.fast > 14) by[x.bone] = (by[x.bone] ?? 0) + 1
console.log('over 14 rad/s:', JSON.stringify(by)); if (opt('why', '')) for (const x of R) if (x.move !== 'stop' && Math.max(x.slipL ?? 0, x.slipR ?? 0) > 4) console.log(`  slide ${x.t.toFixed(2)} ${(x.slipL ?? 0).toFixed(1)}/${(x.slipR ?? 0).toFixed(1)} ${x.move} low ${x.lowL.toFixed(2)}/${x.lowR.toFixed(2)}`)
if (opt('why', '')) for (const x of R) if (x.fast > 14) console.log(`  ${x.t.toFixed(2)} ${x.bone} ${x.fast.toFixed(0)} ${x.move} knees ${x.kneeL.toFixed(0)}/${x.kneeR.toFixed(0)} low ${x.lowL.toFixed(2)}/${x.lowR.toFixed(2)}`)
}
await b.close()
