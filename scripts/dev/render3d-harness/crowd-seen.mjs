// Is there a crowd for every camera that looks at the stands? Each shot is drawn with the fans and without: at how many of the
// taken seats in the picture does that make a difference? The lower bowl must be as full for every camera as it is for the wide one. Free cameras low on the ice looking all round (drawn the way the
// film tools do: the camera moved just before the picture is made), then the game's own: goal replays, close-ups, the live director.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/crowd-seen.mjs <outdir> [--seed=3]      exit 1 = an empty stand
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
const dir = process.argv[2], seed = process.argv.find((a) => a.startsWith('--seed='))?.slice(7) ?? 3
mkdirSync(dir, { recursive: true })
/** A stand is empty when it shows under this much of what the wide camera's shows (men, posts and the net hide some from low down). */
const OF_WIDE = 0.75
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--window-size=1000,620', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
const p = await b.newPage({ viewport: { width: 960, height: 540 } })
p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 200)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=960&h=540&seed=${seed}&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast&skater=new&teams=both`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 180000 }); await p.waitForTimeout(2500)
await p.evaluate(() => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now() + 1000
  const cam = R.camera, V = cam.position.constructor, crowd = []
  R.scene.traverse((o) => { if (/crowd-impostors|people-near/.test(o.name)) crowd.push(o) })
  const c = document.createElement('canvas'); c.width = 960; c.height = 540
  const g = c.getContext('2d', { willReadFrequently: true })
  const shot = () => { R.composer.render(0); g.drawImage(R.renderer.domElement, 0, 0, 960, 540); return g.getImageData(0, 0, 960, 540).data }
  window.__steps = (n) => { for (let i = 0; i < n; i++) R.animLoop((now += 1000 / 30)) }
  window.__to = (t) => { R.seekFraction(t / window.__duration); R.play(); window.__steps(12) }
  window.__see = (name, at, look, fov) => {
    // (a free camera is always put in while the wide one is live, in one go: that is when the two disagree)
    if (at) { let t = 60; do window.__to(t += 7); while ((cam.position.z > -60 || cam.position.y < 28) && t < 900) }
    const keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov]
    if (at) { cam.position.set(...at); cam.fov = fov; cam.lookAt(new V(...look)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true) }
    const heads = []
    const at4 = R.arena.impostors.mesh.geometry.getAttribute('aAnchor')
    for (let i = 0; i < at4.count; i++) { if (at4.getY(i) > 32) continue; const q = new V(at4.getX(i), at4.getY(i) + 3, at4.getZ(i)).project(cam); if (Math.abs(q.x) < 0.98 && Math.abs(q.y) < 0.98 && q.z < 1) heads.push(Math.round((q.x + 1) * 480), Math.round((1 - q.y) * 270)) }
<<<<<<< HEAD
    shot(); const pic = R.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23)
    // (counted without the lens blur: a close-up melts its crowd on purpose)
    const lens = R.lensPass, lensOn = lens?.enabled; if (lens) lens.enabled = false
    const withFans = shot()
    const was = crowd.map((o) => o.visible); crowd.forEach((o) => { o.visible = false })
    const bare = shot(); crowd.forEach((o, i) => { o.visible = was[i] }); if (lens) lens.enabled = lensOn
=======
    const withFans = shot(), pic = R.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23)
    const was = crowd.map((o) => o.visible); crowd.forEach((o) => { o.visible = false })
    const bare = shot(); crowd.forEach((o, i) => { o.visible = was[i] })
>>>>>>> c1c12f1cbc8e654d0af2406ee02e14e5b6114cf4
    let n = 0; for (let i = 0; i < bare.length; i += 4) if (Math.abs(bare[i] - withFans[i]) + Math.abs(bare[i + 1] - withFans[i + 1]) + Math.abs(bare[i + 2] - withFans[i + 2]) > 9) n++
    const differs = (x, y) => { const i = (y * 960 + x) * 4; return Math.abs(bare[i] - withFans[i]) + Math.abs(bare[i + 1] - withFans[i + 1]) + Math.abs(bare[i + 2] - withFans[i + 2]) > 3 }
    let taken = 0; const seats = heads.length / 2
    for (let i = 0; i < heads.length; i += 2) { let hit = false; for (let y = -1; y < 2 && !hit; y++) for (let x = -1; x < 2 && !hit; x++) { const X = heads[i] + x, Y = heads[i + 1] + y; hit = X >= 0 && Y >= 0 && X < 960 && Y < 540 && differs(X, Y) } if (hit) taken++ }
    const f = cam.getWorldDirection(new V())
    const r = { name, seats, taken: seats ? Math.round((taken / seats) * 100) : 0, changed: +(n / (bare.length / 4) * 100).toFixed(2), z: +cam.position.z.toFixed(0), toward: f.z < -0.25 ? 'box side' : f.z > 0.25 ? 'bench side' : 'end', pic }
    if (at) { cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true) }
    return r
  }
})
const all = []
let wide = 100
const add = async (r) => { const { pic, ...x } = r; all.push(x); if (x.name === 'wide') wide = x.taken; if (x.seats > 60 && x.taken < wide * OF_WIDE) x.EMPTY = true; if (x.EMPTY || !/live/.test(x.name)) writeFileSync(`${dir}/${x.name}.jpg`, Buffer.from(pic, 'base64')) }
for (const [n, at, look, fov = 45] of [['wide', [0, 40, -97], [0, 2, 12], 40], ['net-left-to-boxes', [-72, 5, 9], [-93, 4, -9], 40], ['net-right-to-boxes', [72, 5, 9], [93, 4, -9], 40], ['behind-net-left', [-97, 6, 3], [-60, 6, -6], 50], ['behind-net-right', [97, 6, -3], [60, 6, 6], 50], ['face', [20, 5.6, 4], [23, 5.4, -4], 24], ['rink-side-boxes', [30, 5, -39], [10, 7, 42], 50], ['rink-side-benches', [30, 5, 39], [10, 7, -42], 50], ['ice-to-boxes', [0, 5.4, 15], [6, 8, -42]], ['ice-to-boxes-left', [40, 5.4, 10], [60, 9, -42]], ['ice-to-boxes-right', [-40, 5.4, 10], [-60, 9, -42]], ['ice-to-benches', [0, 5.4, -15], [6, 8, 42]], ['ice-to-end', [30, 5.4, 0], [100, 9, 5]], ['bench-to-boxes', [10, 8, 47], [0, 9, -42]], ['corner-to-boxes', [85, 12, 30], [0, 6, -45]], ['high-far-side', [0, 40, 97], [0, 4, 0]]]) await add(await p.evaluate(([n, a, l, f]) => window.__see(n, a, l, f), [n, at, look, fov]))
const goals = await p.evaluate(() => window.__stream.filter((e) => e.type === 'goal').map((e) => e.playT ?? (e.period - 1) * 1200 + e.t))
for (const [i, t] of goals.slice(0, 4).entries()) for (const side of [1, -1]) {
  await p.evaluate(([t, side]) => { const R = window.__r3d; R.setReplay(t, { side }); window.__to(t - 3) }, [t, side])
  for (let k = 0; k < 4; k++) { await p.evaluate(() => window.__steps(30)); await add(await p.evaluate((n) => window.__see(n), `replay-${i}-${side > 0 ? 'far' : 'near'}-${k}`)) }
  await p.evaluate(() => window.__r3d.setReplay(null))
}
for (const kind of ['face', 'back', 'side', 'coach', 'benchWide']) { const ok = await p.evaluate((k) => { window.__to(420); const y = window.__r3d.debugCloseUp(k); window.__steps(3); return y }, kind); if (ok) await add(await p.evaluate((n) => window.__see(n), `closeup-${kind}`)) }
await p.evaluate(() => window.__r3d.debugCloseUp(null))
// the live picture round goals, draws and whistles, a look every two seconds: only low or off the usual stand counts
for (const t of [...goals.slice(0, 5), 120, 600, 1195]) { await p.evaluate((t) => window.__to(t - 2), t); for (let k = 0; k < 9; k++) { await p.evaluate(() => window.__steps(60)); if (await p.evaluate(() => window.__r3d.camera.position.y < 28 || window.__r3d.camera.position.z > -60)) await add(await p.evaluate((n) => window.__see(n), `live-${Math.round(t)}-${k}`)) } }
for (const r of all) console.log(`${r.EMPTY ? 'EMPTY ' : ''}${r.name}: seats in the picture ${r.seats}, ${r.taken}% show a man, picture changed by fans ${r.changed}% (camera z ${r.z}, toward the ${r.toward})`)
const bad = all.filter((r) => r.EMPTY)
console.log(`${all.length} shots, ${all.filter((r) => r.toward === 'box side').length} toward the penalty-box side, ${bad.length} empty`)
await b.close(); process.exit(bad.length ? 1 : 0)
