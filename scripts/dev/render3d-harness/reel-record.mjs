// Record the viewer's clip reel (?viewer=1&reel=1): every clip the rig has, one after another on
// one skater, and write the schedule beside the video so the clip names can be burned in.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/reel-record.mjs <out.webm> [--speed=0.5] [--az=0.9] [--dist=12] [--model=owner]
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
const [out, ...flags] = process.argv.slice(2)
const opt = (k, d) => { const f = flags.find((x) => x.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const port = Number(process.env.R3D_PORT ?? 5175)
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${port}/?viewer=1&reel=1&model=${opt('model', 'owner')}&engine=agent&seed=3&t=0.3&arena=0&vspeed=${opt('speed', 0.5)}&vaz=${opt('az', 0.9)}&vdist=${opt('dist', 12)}`)
await page.waitForFunction(() => Array.isArray(window.__reel), null, { timeout: 120000 })
await page.evaluate(() => { document.querySelector('#host > div:last-child').style.display = 'none' })
await page.waitForTimeout(1500)
const { b64, reel } = await page.evaluate(async () => {
  const canvas = document.querySelector('canvas')
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm'
  const rec = new MediaRecorder(canvas.captureStream(60), { mimeType: mime, videoBitsPerSecond: 12_000_000 })
  const chunks = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const done = new Promise((r) => (rec.onstop = r))
  rec.start(250)
  window.__reelT0 = performance.now()
  const total = window.__reel[window.__reel.length - 1].end
  await new Promise((r) => setTimeout(r, total * 1000 + 300))
  rec.stop()
  await done
  const u = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer())
  let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return { b64: btoa(s), reel: window.__reel }
})
await writeFile(out, Buffer.from(b64, 'base64'))
await writeFile(out.replace(/\.webm$/, '.json'), JSON.stringify(reel))
await browser.close()
console.log('wrote', out, reel.length, 'clips', Math.round(reel[reel.length - 1].end), 's')
