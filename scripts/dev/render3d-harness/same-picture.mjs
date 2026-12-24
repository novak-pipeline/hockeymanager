// Is a change that should only be faster really invisible? Two harnesses (before and after) play the same seconds; every bone of every
// man and the pictures are compared, the bones to the last bit. A build against itself gives 0: check that first. Silent.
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
  // (nothing may move before the comparison does: frames played by the real clock while the page loads leave springs and holds
  // behind that a seek does not clear, and the same build then differs from itself by an inch)
  await page.addInitScript(() => {
    let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    performance.now = () => 1e7
    window.requestAnimationFrame = () => 0
  })
  await page.goto(`http://localhost:${port}/?hud=0&w=1280&h=720&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000, polling: 200 }); await page.waitForTimeout(1500)
  runs.push(await page.evaluate(async ({ ats, frames, step }) => {
    const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; if (step) R.setQuality(step)
    let clock = 1e7, seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    R.lastFrameTime = clock; R.wallTime = 100
    performance.now = () => clock // (the bench is posed again by the real clock: a faster build would do it on other frames)
    const go = (k) => { for (let i = 0; i < k; i++) { clock += 1000 / 60; R.animLoop(clock) } }, out = { bones: [], pics: [] }
    const ice = [...R.allPoses(), ...R.officials()].map((p) => p.rig), men = [...ice, ...R.benchFigs().map((f) => f.rig)], names = Object.keys(ice[0].bones)
    Object.assign(out, { names, ice: ice.length })
    for (const at of ats) {
      R.seekFraction(at / window.__duration); R.setSpeed(1); R.play()
      for (let i = 0; i < frames; i++) {
        go(1)
        // (the numbers as they are, not rounded: the men on the ice first, then the bench, whose men are posed in turns)
        const row = []
        for (const r of men) for (const n of names) { const e = r.visible && r.bones[n] ? r.bones[n].matrixWorld.elements : null; for (const k of [12, 13, 14, 0, 5]) row.push(e ? e[k] : 0) }
        out.bones.push(row)
        if (i % 80 === 0) out.pics.push(R.renderer.domElement.toDataURL('image/png').split(',')[1])
      }
    }
    return out
  }, { ats, frames, step: +f('step', 0) }))
  await page.close()
}
const { names, ice } = runs[0], W = names.length * 5
let shown = 0
for (const [who, from, to] of [['on the ice', 0, ice * W], ['on the bench', ice * W, Infinity]]) {
  let bad = 0, most = 0, all = 0, moved = 0
  runs[0].bones.forEach((r, i) => {
    const s = runs[1].bones[i], was = runs[0].bones[i - 1], off = {}
    for (let k = from; k < Math.min(to, r.length); k++) {
      all++
      if (was && r[k] !== was[k]) moved++
      const d = Math.abs(r[k] - s[k])
      if (d > 0) { bad++; most = Math.max(most, d); (off[Math.floor(k / W)] ??= new Set()).add(names[Math.floor((k % W) / 5)]) }
    }
    for (const m in off) if (shown++ < 10) console.log(`  ${who}: play ${ats[Math.floor(i / frames)]}, frame ${i % frames}, man ${m}: ${[...off[m]].slice(0, 8).join(' ')}`)
  })
  console.log(`bones ${who}: ${bad} of ${all} numbers not the same, furthest ${most}; ${Math.round((moved / all) * 100)}% of them move from picture to picture`)
}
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
