// 3D store stills at 1920x1080 around each goal: the run-in, the shot, and the celebration, on several cameras.
// Uses the owner's models (git-ignored) and the Arena Lights look; output stays in build/ (git-ignored).
//   R3D_PORT=5183 node scripts/dev/render3d-harness/steam-3d.mjs <outdir> [--seed=3] [--goals=4] [--cams=director,helmet,action,broadcast]
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
const [dir, ...rest] = process.argv.slice(2)
const flag = (k, d) => { const f = rest.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seed = flag('seed', 3)
const goals = Number(flag('goals', 4))
const cams = flag('cams', 'director,helmet,action').split(',')
// Seconds around the goal for each camera: helmet and action see the attack, director sees the celebration.
const offsets = { close: [0.8, 1.6, 2.4, 3.2, 4.0], director: [-0.6, 1.5, 2.5, 3.5, 4.5, 5.5], helmet: [-3, -2, -1.2, -0.5], action: [-2.5, -1.2, -0.3, 2.5], broadcast: [-2, -0.5] }
await mkdir(dir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
for (const cam of cams) {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  // 'close' is the broadcast preset with a pinned lens on the scorer (set per frame below).
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5183}/?hud=0&seed=${seed}&engine=agent&model=owner&style=arenaLights&cam=${cam === 'close' ? 'broadcast' : cam}&cuts=normal&w=1920&h=1080`)
  await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 180000 })
  await page.waitForTimeout(2000)
  await page.evaluate(() => {
    const r = window.__r3d
    r.renderer.setAnimationLoop(null)
    r.adaptQuality = () => {}
    const real = r.composer.render.bind(r.composer)
    let now = performance.now()
    performance.now = () => now
    const poses = () => [...r.homePoses, ...r.awayPoses]
    // Pin a 30 deg lens `d` ft from the player, `az` deg round from his front, at height h.
    const aimAt = (id, d, az, h) => {
      const p = poses().find((q) => q.playerId === id && q.rig.visible)
      if (!p) return
      const a = p.angle + (az * Math.PI) / 180
      r.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * d, py: h, pz: p.worldZ.pos + Math.cos(a) * d, lx: p.worldX.pos, ly: 2.8, lz: p.worldZ.pos, fov: 30 })
    }
    window.__at = (t, o = {}) => {
      if (o.helmet) r.setHelmetPlayer(o.helmet)
      // Run the game up to t from 8 s before on a fixed clock, then draw that one frame.
      r.seekFraction(Math.max(0, t - 8) / window.__duration)
      r.play()
      r.composer.render = () => {}
      let n = 0
      while (r.clockPos < t - 0.017 && n++ < 4000) { if (o.close) aimAt(o.close, o.d, o.az, o.h); r.animLoop((now += 1000 / 60)) }
      if (o.close) aimAt(o.close, o.d, o.az, o.h)
      r.composer.render = real
      r.animLoop((now += 1000 / 60))
      return r.renderer.domElement.toDataURL('image/png')
    }
  })
  // A goal's playT is its time on the playback clock (what seekFraction and clockPos use).
  const all = await page.evaluate(() => window.__stream.filter((e) => e.type === 'goal').map((e) => ({ t: e.playT ?? (e.period - 1) * 1200 + e.t, who: e.scorer ?? e.by ?? null })))
  // --knee=1: only scorers whose celebration is the one-knee slide (animCatalog.celebrationFor: hash01(id#celly) < 0.6).
  const hash01 = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) } return ((h >>> 0) % 10007) / 10007 }
  const list = all.filter((g) => flag('knee', '0') !== '1' || (g.who && hash01(g.who + '#celly') < 0.6)).slice(0, goals)
  for (const [gi, { t: gt, who }] of list.entries()) {
    for (const off of offsets[cam] ?? [0]) {
      const o = cam === 'helmet' ? { helmet: who } : cam === 'close' ? { close: who, d: 13, az: off < 2 ? 25 : -35, h: 4.2 } : {}
      const png = await page.evaluate(([t, o]) => window.__at(t, o), [gt + off, o])
      const name = `${dir}/s${seed}-g${gi + 1}-${cam}-${off >= 0 ? '+' : ''}${off}.png`
      await writeFile(name, Buffer.from(png.split(',')[1], 'base64'))
      console.log(name)
    }
  }
  await page.close()
}
await b.close()
