// Official shots: close stills of the linesman at several moments of a game (in play along the boards, at a
// faceoff set, at the drop, just after), on a fixed clock, for judging the officials.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/official-shot.mjs <outDir> [--seed=3] [--model=owner]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const [outDir = 'official-shot', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&seed=${flag('seed', 3)}&engine=agent&model=${flag('model', 'owner')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
const fo = await page.evaluate(() => { const R = window.__r3d; R.renderer.setAnimationLoop(null); return R.faceoffs.slice(3, 40).map((f) => ({ t: f.t, set: f.set, x: f.x, z: f.z })) })
const f = fo.find((x) => Math.abs(x.x) > 40) ?? fo[0]
const moments = [['play-a', f.set - 14], ['play-b', f.set - 8], ['skate-in', f.set - 1], ['set', f.t - 1.2], ['drop', f.t - 0.05], ['after', f.t + 1.5], ['away', f.t + 5]]
for (const [name, t] of moments) {
  const info = await page.evaluate(({ t }) => {
    const R = window.__r3d
    R.seekFraction(Math.max(0, t - 3) / window.__duration); R.setSpeed(1); R.play()
    let c = performance.now()
    for (let i = 0; i < 180; i++) { c += 1000 / 60; R.animLoop(c) }
    const l = R.linesman
    const cam = (az, dist, h) => { const x = l.worldX.pos, z = l.worldZ.pos; R.camera.position.set(x + Math.sin(az) * dist, h, z + Math.cos(az) * dist); R.camera.fov = 32; R.camera.updateProjectionMatrix(); R.camera.lookAt(x, 3.3, z); R.renderer.render(R.scene, R.camera) }
    // from the middle of the ice toward him
    const az = Math.atan2(-l.worldX.pos * 0.3, -l.worldZ.pos)
    cam(az, 13, 5)
    return { x: +l.worldX.pos.toFixed(1), z: +l.worldZ.pos.toFixed(1), playing: l.layer?.playing, vis: l.rig.visible, puck: [+R.puck.x.toFixed(1), +R.puck.z.toFixed(1)], l2: R.linesman2 ? R.linesman2.rig.visible : null }
  }, { t })
  await page.screenshot({ path: join(outDir, `${name}.png`) })
  console.log(name, JSON.stringify(info))
}
await b.close()
