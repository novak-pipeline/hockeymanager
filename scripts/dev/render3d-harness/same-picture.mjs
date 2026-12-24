// Is a change that should only be faster really invisible? Two harnesses (before and after) play the same seconds; every bone of every
// man drawn and the pictures are compared. Silent.
//   node scripts/dev/render3d-harness/same-picture.mjs <beforePort> <afterPort> [--at=82,1100,1739] [--frames=240] [--step=0] [--save=<dir>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
const [a, b] = process.argv.slice(2), f = (k, d) => { const x = process.argv.find((q) => q.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const ats = f('at', '82,1100,1739').split(',').map(Number), frames = +f('frames', 240), save = f('save', '')
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,820', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const runs = []
for (const port of [a, b]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.log(port, 'page error', String(e)))
  await page.goto(`http://localhost:${port}/?hud=0&w=1280&h=720&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 }); await page.waitForTimeout(1500)
  runs.push(await page.evaluate(async ({ ats, frames, step }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; if (step) R.setQuality(step)
    let clock = 1e7, seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    R.lastFrameTime = clock; R.wallTime = 100
    performance.now = () => clock // (the bench is posed again by the real clock: a faster build would do it on other frames)
    const go = (k) => { for (let i = 0; i < k; i++) { clock += 1000 / 60; R.animLoop(clock) } }, out = { bones: [], pics: [] }
    for (const at of ats) {
      R.seekFraction(at / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < frames; i++) {
        go(1)
        if (i % 4) continue
        const row = []
        for (const p of R.allPoses()) if (p.rig.visible) for (const n in p.rig.bones) { const e = p.rig.bones[n].matrixWorld.elements; row.push(+e[12].toFixed(4), +e[13].toFixed(4), +e[14].toFixed(4)) }
        out.bones.push(row)
        if (i % 80 === 0) out.pics.push(R.renderer.domElement.toDataURL('image/png').split(',')[1])
      }
    }
    return out
  }, { ats, frames, step: +f('step', 0) }))
  await page.close()
}
let most = 0, sum = 0, n = 0, shape = 0
runs[0].bones.forEach((r, i) => { const s = runs[1].bones[i]; if (r.length !== s.length) { shape++; return } for (let k = 0; k < r.length; k += 3) { const d = Math.hypot(r[k] - s[k], r[k + 1] - s[k + 1], r[k + 2] - s[k + 2]); most = Math.max(most, d); sum += d; n++ } })
console.log(`bones: furthest apart ${most.toFixed(4)} ft, mean ${(sum / n).toFixed(6)} ft over ${n}; frames with other men drawn ${shape} of ${runs[0].bones.length}`)
const page = await browser.newPage()
for (let i = 0; i < runs[0].pics.length; i++) {
  const r = await page.evaluate(async ([x, y]) => {
    const px = async (s) => { const m = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(m.width, m.height).getContext('2d'); c.drawImage(m, 0, 0); return c.getImageData(0, 0, m.width, m.height).data }
    const p = await px(x), q = await px(y); let far = 0, sum = 0, big = 0
    for (let k = 0; k < p.length; k++) { const d = Math.abs(p[k] - q[k]); sum += d; if (d > far) far = d; if (d > 8) big++ }
    return [far, +(sum / p.length).toFixed(4), +((big / p.length) * 100).toFixed(4)]
  }, [runs[0].pics[i], runs[1].pics[i]])
  console.log(`picture ${i}: most ${r[0]} of 255, mean ${r[1]}, values more than 8 off ${r[2]}%`)
  if (save) { mkdirSync(save, { recursive: true }); runs.forEach((q, k) => writeFileSync(`${save}/${i}-${'ab'[k]}.png`, Buffer.from(q.pics[i], 'base64'))) }
}
await browser.close()
