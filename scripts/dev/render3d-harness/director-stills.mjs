// Stills of the Director camera at given moments (the game runs up to each on a fixed clock, then the frame is drawn).
// A moment can also be a word from a shot's reason ("eyes*3" = three shots whose reason has it, each 25% / 85% through).
//   R3D_PORT=5291 node scripts/dev/render3d-harness/director-stills.mjs <outdir> <t,t,...> [--seed=3] [--cuts=normal] [--lead=2.5] [--q=extra&query]
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
const [dir, list, ...rest] = process.argv.slice(2)
const flag = (k, d) => { const f = rest.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
await mkdir(dir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5291}/?hud=0&seed=${flag('seed', 3)}&engine=agent&model=owner&style=arenaLights&cam=director&cuts=${flag('cuts', 'normal')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const r = window.__r3d
  r.renderer.setAnimationLoop(null)
  r.adaptQuality = () => {}
  const real = r.composer.render.bind(r.composer)
  let now = performance.now()
  performance.now = () => now
  window.__at = (t, lead) => {
    r.seekFraction(Math.max(0, t - lead) / window.__duration)
    r.play()
    r.composer.render = () => {}
    let n = 0
    while (r.clockPos < t - 0.034 && n++ < 2000) r.animLoop((now += 1000 / 30))
    r.composer.render = real
    r.animLoop((now += 1000 / 30))
    const d = r.directorNow()
    const c = r.camera
    return { t: r.clockPos, d, dbg: { cam: [c.position.x, c.position.y, c.position.z, c.fov].map((x) => +x.toFixed(1)), look: r.camLook, puck: r.puck, log: r.directorLog.slice(-3) }, png: r.renderer.domElement.toDataURL('image/jpeg', 0.9) }
  }
})
const plan = await page.evaluate(() => { const r = window.__r3d; r.play(); r.animLoop(performance.now() + 33); return r.director.shots })
const times = list.split(',').flatMap((w) => {
  if (!Number.isNaN(Number(w))) return [Number(w)]
  const [word, n = '2'] = w.split('*')
  const hit = plan.filter((s) => s.why.includes(word) && s.view.cam !== 'push')
  return hit.filter((_, i) => i % Math.max(1, Math.floor(hit.length / Number(n))) === 0).slice(0, Number(n)).flatMap((s) => [s.from + (s.to - s.from) * 0.25, s.from + (s.to - s.from) * 0.85])
})
for (const t of times) {
  const o = await page.evaluate(([t, l]) => window.__at(t, l), [t, Number(flag('lead', 2.5))])
  const f = `${dir}/${String(Math.round(t * 10) / 10).padStart(6, '0')}-${o.d?.cam ?? 'broadcast'}.jpg`
  await writeFile(f, Buffer.from(o.png.split(',')[1], 'base64'))
  console.log(f, o.d?.why ?? '', flag('dbg') ? JSON.stringify(o.dbg) : '')
}
await b.close()
