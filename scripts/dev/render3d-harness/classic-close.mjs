// The men of the old broadcasts close up (src/render3d/classic): skaters, a goalie, the bench, the board. Silent.
//   R3D_PORT=5261 node scripts/dev/render3d-harness/classic-close.mjs <outDir> [--eras=film,earlyColour,videotape] [--at=125] [--q=strength=0]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
const [out, ...flags] = process.argv.slice(2), f = (k, d) => flags.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,820', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
for (const era of f('eras', 'film,earlyColour,videotape').split(',')) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => console.log(era, 'page error', String(e)))
  p.on('console', (m) => { if (m.type() === 'error' || /shader error|not loaded/i.test(m.text())) console.log(era, m.text().slice(0, 900)) })
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5261}/?hud=0&w=1280&h=720&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast${era === 'now' ? '' : `&classic=${era}`}&${f('q', '')}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
  await p.waitForTimeout(1500)
  const pics = await p.evaluate((at) => {
    const R = window.__r3d, pics = {}
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    let c = 1000
    const step = (n) => { for (let i = 0; i < n; i++) R.animLoop((c += 1000 / 60)) }
    R.seekFraction((at - 2) / window.__duration); R.play(); step(120)
    const shot = (name, px, py, pz, lx, ly, lz, fov) => { R.setDebugCamera({ px, py, pz, lx, ly, lz, fov }); step(1); pics[name] = R.renderer.domElement.toDataURL('image/png').split(',')[1] }
    const man = (name, m, d, turn, h, ly, fov = 30) => { const a = m.angle + turn, x = m.rig.root.position.x, z = m.rig.root.position.z; shot(name, x + Math.sin(a) * d, h, z + Math.cos(a) * d, x, ly, z, fov) }
    const on = [...R.homePoses, ...R.awayPoses].filter((m) => m.rig.visible && m.mode === 'play')
    on.slice(0, 4).forEach((m, i) => man(`man${i}`, m, i % 2 ? 9 : 6, [0.5, -2.6, 0.2, 1.3][i], 5.8, i % 2 ? 3.4 : 4.9))
    man('goalie', R.homeGoaliePose, 9, 0.5, 5, 3.2); man('goalieFace', R.awayGoaliePose, 5, 0.3, 4.6, 4.2)
    shot('board', 0, 30, 95, 0, 42, 0, 30); shot('bench', 12, 7, 18, 18, 4.4, 44, 34)
    return pics
  }, Number(f('at', 125)))
  for (const [k, v] of Object.entries(pics)) writeFileSync(`${out}/${era}-${k}.png`, Buffer.from(v, 'base64'))
  console.log(era, 'done'); await p.close()
}
await b.close()
