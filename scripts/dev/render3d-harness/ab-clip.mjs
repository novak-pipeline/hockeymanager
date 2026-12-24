// A silent side-by-side clip of the same stride, shot and hit in two versions, drawn frame by frame (needs ffmpeg).
//   R3D_PORT=5193 node scripts/dev/render3d-harness/ab-clip.mjs <out.mp4> --v=before: --v=after:skater=new [--slow=1] [--dist=9]
//     [--high=4.6 --fov=44 (broadcast: --dist=60 --high=24 --fov=26)]
//     [--show=stride,shot,hit,slap,wrist,poke,faceoff,pass,fall,celly] [--goal=1 (whose celebration: goals before it)] [--keep=1 (leaves the frames beside the clip)]
import { createRequire } from 'node:module'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [out, ...args] = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const variants = args.filter((a) => a.startsWith('--v=')).map((a) => { const s = a.slice(4), i = s.indexOf(':'); return [s.slice(0, i), s.slice(i + 1)] })
const FPS = 30, lens = { dist: Number(opt('dist', 9)), high: Number(opt('high', 4.6)), fov: Number(opt('fov', 44)) }, show = opt('show', 'stride,shot,hit').split(','), tmp = out + '-frames'
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const url = (q) => `http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=720&h=720&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&${q}`
/** A fresh page every time: what was played before changes the men's smoothing, so a page used for the search drifts off the other. */
async function open(q) {
  const p = await b.newPage({ viewport: { width: 720, height: 720 } })
  await p.goto(url(q))
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await p.waitForTimeout(3000)
  await p.evaluate(({ dist, high, fov }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play()
    const draw = R.composer.render.bind(R.composer); R.composer.render = () => {}; if (R.lensPass) R.lensPass.enabled = false
    let clock = performance.now() + 1000, at = null, az = 0
    window.__step = () => { clock += 1000 / 60; R.animLoop(clock) }
    // (from 3 s of game time before the moment, so every man has settled)
    window.__cue = (s) => { R.seekFraction(Math.max(0, s.t - 3) / R.timeline.duration); for (let i = 0; i < 600 && R.clockPos < s.t; i++) window.__step(); at = null }
    window.__shoot = (s, i) => {
      window.__step(); window.__step(); R.ownerAtlasUp?.flush()
      const o = [...R.homePoses, ...R.awayPoses].find((o) => o.playerId === s.id && o.rig.visible)
      if (!o) return null
      const rig = o.rig, h = rig.bones.chest.getWorldPosition(R.camera.position.clone())
      at = at ? at.lerp(h, 0.25) : h.clone()
      if (i === 0) az = rig.root.rotation.y + s.az
      const cam = R.camera
      // (on the ice side of the glass)
      if (i === 0 && (Math.abs(at.x + Math.sin(az) * dist) > 92 || Math.abs(at.z + Math.cos(az) * dist) > 38) && high < 10) az += Math.PI
      cam.position.set(at.x + Math.sin(az) * dist, high, at.z + Math.cos(az) * dist); cam.fov = fov; cam.lookAt(at.x, 3.0, at.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld()
      draw(1 / 60)
      return { jpg: R.renderer.domElement.toDataURL('image/jpeg', 0.95), t: +R.clockPos.toFixed(3), x: +h.x.toFixed(2), z: +h.z.toFixed(2), on: o.layer?.playing.join('+') ?? '' }
    }
  }, lens)
  return p
}
// the moments, by game clock and man: a hard hit and a shot from the game's own events, a stride found by playing
const scout = await open(variants[0][1])
const plan = await scout.evaluate(([show, nth, both]) => {
  const R = window.__r3d, out = []
  const inside = (e) => e.t > 5 && Math.abs(e.x) < 82 && Math.abs(e.z) < 34
  // (is he a home skater on the ice then?)
  const ours = (e) => { window.__cue({ t: e.t - 0.9 }); return [...R.homePoses, ...(both ? R.awayPoses : [])].some((o) => o.playerId === e.by && o.rig.visible && !o.rig.goalie && o.mode === 'play') }
  let stride = null
  for (let f = 0.05; f < 0.95 && !stride && show.includes('stride'); f += 0.03) {
    R.seekFraction(f)
    const run = new Map()
    for (let i = 0; i < 700 && !stride; i++) {
      window.__step()
      for (const o of R.homePoses) {
        const ok = o.rig.visible && !o.rig.goalie && o.mode === 'play' && o.speedSm > 0.6 && Math.abs(o.worldZ.pos) < 30 && Math.abs(o.worldX.pos) < 80 && !/shot|pass|deke|poke|hit|check|stop|celly/.test(o.layer?.playing.join(' ') ?? '')
        const r = ok ? run.get(o.playerId) ?? { t: R.clockPos, n: 0 } : null
        if (r && ++r.n > 130) stride = { k: 'stride', t: r.t, id: o.playerId, n: 60, az: 0.9 }
        run.set(o.playerId, r)
      }
    }
  }
  if (stride) out.push(stride)
  const shot = show.includes('shot') && R.releases.filter(inside).slice(0, 12).find(ours)
  if (shot) out.push({ k: 'shot', t: shot.t - 0.9, id: shot.by, n: 60, az: 0.9 })
  // the rest by the game's event stream: who, how long before it we start, how many frames, from what side
  const T = (e) => e.playT ?? (e.period - 1) * 1200 + e.t, shots = (kind) => (e) => (/^(shot|missedShot|goal|blockedShot)$/.test(e.type) && e.shotType === kind ? e.shooter ?? e.scorer : null)
  let goals = 0
  const kinds = {
    hit: [(e) => (e.type === 'hit' && e.force !== 'light' ? e.by : null), 0.9, 60, 0.7],
    slap: [shots('slap'), 0.9, 50, 0.9], wrist: [shots('wrist'), 0.7, 40, 0.9], pass: [(e) => (e.type === 'pass' ? e.from : null), 0.5, 30, 0.9],
    poke: [(e) => (/poke|takeaway/.test(e.type) ? e.by ?? e.player : null), 0.6, 36, 0.9], faceoff: [(e) => (e.type === 'faceoff' ? e.winner : null), 1.2, 50, 1.6],
    fall: [(e) => (e.type === 'hit' && e.knockdown ? e.on : null), 0.3, 75, 1.2], celly: [(e) => (e.type === 'goal' && goals++ >= Number(nth) ? e.scorer ?? e.shooter : null), -1.0, 90, -0.4],
  }
  for (const [k, [who, before, n, az]] of Object.entries(kinds)) {
    if (!show.includes(k)) continue
    const e = window.__stream.filter((e) => who(e) && T(e) > 5).map((e) => ({ t: T(e) - before + 0.9, by: who(e) })).slice(0, 14).find(ours)
    if (e) out.push({ k, t: e.t - 0.9, id: e.by, n, az })
  }
  out.sort((a, b) => show.indexOf(a.k) - show.indexOf(b.k))
  return out
}, [show, opt('goal', 0), variants.some(([, q]) => q.includes('teams=both'))])
await scout.close()
const seen = {}
for (const [name, q] of variants) {
  let n = 0
  seen[name] = []
  for (const s of plan) {
    const p = await open(q)
    await p.evaluate((s) => window.__cue(s), s)
    for (let i = 0; i < s.n; i++) {
      const r = await p.evaluate(([s, i]) => window.__shoot(s, i), [s, i])
      if (!r) throw new Error(`${name}: ${s.k}: he is not on the ice`)
      seen[name].push(r)
      writeFileSync(`${tmp}/${name}-${String(n++).padStart(4, '0')}.jpg`, Buffer.from(r.jpg.split(',')[1], 'base64'))
    }
    await p.close()
  }
}
// the same man at the same moment in the same place, or the clip proves nothing
const [A, B] = variants.map(([n]) => seen[n]); let at = 0
for (const s of plan) {
  let dt = 0, dx = 0
  for (let i = at; i < at + s.n && B; i++) { dt = Math.max(dt, Math.abs(A[i].t - B[i].t)); dx = Math.max(dx, Math.hypot(A[i].x - B[i].x, A[i].z - B[i].z)) }
  console.log(`${s.k} frames ${at}-${at + s.n - 1} man ${s.id} clock ${s.t.toFixed(2)}: apart at most ${dt.toFixed(3)} s, ${dx.toFixed(2)} ft; moves ${[...new Set(A.slice(at, at + s.n).map((r) => r.on))].join(' | ')}`)
  at += s.n
}
await b.close()
const slow = Number(opt('slow', 1)), inputs = variants.flatMap(([n]) => ['-framerate', String(FPS / slow), '-i', `${tmp}/${n}-%04d.jpg`])
const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', variants.length > 1 ? `hstack=inputs=${variants.length}` : 'null', '-an', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', out], { stdio: 'inherit' })
console.log('clip', r.status === 0 ? out : 'failed')
if (!opt('keep', '')) rmSync(tmp, { recursive: true, force: true })
