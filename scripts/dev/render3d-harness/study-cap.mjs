// Fixed-clock capture of the real match picture, for before/after work: the same seconds of play,
// same seed, same camera, frame for frame, whatever the machine's load. Always silent.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/study-cap.mjs <outDir> --t=<s> --secs=4 [--fps=30]
//     [--cam=broadcast|close] [--who=carrier|home:N|away:N|homeg|awayg|<playerId>] [--az=60 --dist=18 --h=5 --fov=30]
//     [--style=arenaLights] [--seed=3] [--w=1920] [--world=1 (azimuth in the rink's frame)] [--noimg=1 (log.json only)] [--q=<extra harness query>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [outDir, ...flags] = process.argv.slice(2)
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const n = (k, d) => Number(f(k, d))
const w = n('w', 1920), h = Math.round((w * 9) / 16), fps = n('fps', 30), step = Math.round(60 / fps)
mkdirSync(outDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', `--window-size=${w + 20},${h + 100}`, '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: w, height: h } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5183}/?hud=0&w=${w}&h=${h}&seed=${n('seed', 3)}&engine=agent&model=${f('model', 'owner')}&kits=1&style=${f('style', 'arenaLights')}&blur=1&${f('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
const listing = await page.evaluate((t) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  window.__clock = 1000
  window.__step = (k = 1) => { for (let i = 0; i < k; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
  R.seekFraction(Math.max(0, t - 2.5) / window.__duration); R.setSpeed(1); R.play(); window.__step(60)
  for (let i = 0; i < 1800 && R.clockPos < t - 1 / 60; i++) window.__step(1)
  // every drawn man this frame: where he is on the picture, his pose's key numbers
  const V = R.camera.position.clone()
  window.__ps = () => [...R.homePoses.map((p, k) => ['h' + k, p]), ...R.awayPoses.map((p, k) => ['a' + k, p]), ['hg', R.homeGoaliePose], ['ag', R.awayGoaliePose]]
    .filter(([, p]) => p?.rig?.visible && p.mode !== 'idle' && p.mode !== 'bench').map(([k, p]) => {
      const B = p.rig.bones, at = (b) => { const m = B[b].matrixWorld.elements; return [m[12], m[13], m[14]].map((x) => +x.toFixed(3)) }
      V.set(p.worldX.pos, 2.6, p.worldZ.pos).project(R.camera)
      const px = Math.round((V.x + 1) / 2 * R.renderer.domElement.clientWidth), py = Math.round((1 - V.y) / 2 * R.renderer.domElement.clientHeight)
      const y1 = V.set(p.worldX.pos, 0, p.worldZ.pos).project(R.camera).y, y2 = V.set(p.worldX.pos, 6.2, p.worldZ.pos).project(R.camera).y
      const ph = Math.round((y2 - y1) / 2 * R.renderer.domElement.clientHeight), bw = p.rig.bladeWorld?.(), hb = p.rig.habit
      return { k, id: p.playerId, px, py, ph, off: !!p.official, by: bw ? +bw.y.toFixed(2) : 0, bl: bw ? [bw.x, bw.y, bw.z].map((x) => +x.toFixed(3)) : 0, fa: [at('forearm_L'), at('forearm_R')], loose: p.rig.rideStat.free, ho: hb ? [hb.w, hb.lean, hb.hip, hb.raise, hb.oneHand, hb.neck, hb.drive].map((x) => +x.toFixed(2)) : 0, x: +p.worldX.pos.toFixed(3), z: +p.worldZ.pos.toFixed(3), a: +p.angle.toFixed(3), c: p.layer?.playing ?? [], hip: at('hips'), ch: at('chest'), hd: at('head'), fl: at('foot_L'), fr: at('foot_R'), kl: at('shin_L'), kr: at('shin_R'), tl: at('thigh_L'), tr: at('thigh_R'), hl: at('hand_L'), hr: at('hand_R'), sl: at('upperarm_L'), sr: at('upperarm_R') }
    })
  return { at: R.clockPos, info: R.debugInfo(), dur: window.__duration }
}, n('t', 60))
console.log(JSON.stringify(listing))
const frames = Math.round(n('secs', 4) * fps), log = []
for (let i = 0; i < frames; i++) {
  const { b64, m } = await page.evaluate(({ step, cam, who, az, dist, ch, fov, world, noimg }) => {
    const R = window.__r3d
    const all = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.mode !== 'idle')
    const pick = () => {
      if (who === 'homeg') return R.homeGoaliePose
      if (who === 'awayg') return R.awayGoaliePose
      const m = /^(home|away):(\d+)$/.exec(who)
      if (m) return (m[1] === 'home' ? R.homePoses : R.awayPoses).filter((p) => p.rig.visible && p.mode !== 'idle')[Number(m[2])]
      if (who !== 'carrier') return all.find((p) => p.playerId === who)
      if (window.__held) return window.__held
      const d = (o) => Math.hypot(o.worldX.pos - R.puck.x, o.worldZ.pos - R.puck.z)
      return (window.__held = all.sort((a, b) => d(a) - d(b))[0])
    }
    if (cam === 'close') {
      const aim = () => {
        const p = pick(); if (!p) return
        const a = (world ? 0 : (window.__az0 ??= p.angle)) + (az * Math.PI) / 180
        R.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * dist, py: ch, pz: p.worldZ.pos + Math.cos(a) * dist, lx: p.worldX.pos, ly: 2.8, lz: p.worldZ.pos, fov })
      }
      for (let k = 0; k < step; k++) { aim(); window.__step(1) }
    } else window.__step(step)
    const p = pick()
    return { b64: noimg ? '' : R.renderer.domElement.toDataURL('image/jpeg', 0.93).split(',')[1], m: { t: +R.clockPos.toFixed(3), who: p?.playerId ?? null, v: p ? +Math.hypot(p.worldX.vel ?? 0, p.worldZ.vel ?? 0).toFixed(1) : null, clips: p?.layer?.playing ?? [], ps: window.__ps() } }
  }, { step, cam: f('cam', 'broadcast'), who: f('who', 'carrier'), az: n('az', 60), dist: n('dist', 18), ch: n('h', 5), fov: n('fov', 30), world: f('world', '0') === '1', noimg: f('noimg', '0') === '1' })
  if (b64) writeFileSync(join(outDir, `f-${String(i).padStart(4, '0')}.jpg`), Buffer.from(b64, 'base64'))
  log.push(m)
}
writeFileSync(join(outDir, 'log.json'), JSON.stringify(log))
console.log(frames, 'frames', log[0].t, log.at(-1).t, 'on ice', log[0].ps.map((p) => p.k).join(' '))
if (errs.length) console.log('page errors', errs.slice(0, 4))
await browser.close()
