// Capture stills + a glide clip from the office harness, headless (no window on screen).
//   node scripts/dev/office-harness/shoot.mjs --out=<dir> [--port=5181] [--w=1920] [--h=1080] [--fps=30] [--no-video] [--views=hero,tv] [--look=exposure=1.1,bake=1]
// Stills -> <out>/office_<shot>.png ; clip frames -> <out>/frames/f_00000.png (encode with encode_clip.py).
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const out = args.out || '.cache/office-prototype'
const port = Number(args.port || 5181), W = Number(args.w || 1920), H = Number(args.h || 1080), fps = Number(args.fps || 30)
// --q=demo=1,boxes=2 passes extra harness query params (demo wall, day-one boxes, offday, door)
const lookQ = [...(args.look || '').split(','), ...(args.q || '').split(',')].filter(Boolean).join('&')
await mkdir(`${out}/frames`, { recursive: true })
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: W, height: H } })
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text()) })
page.on('pageerror', (e) => console.log('[pageerror]', e.message))
await page.goto(`http://localhost:${port}/?clean=1&manual=1&w=${W}&h=${H}&${lookQ}`)
await page.waitForFunction(() => window.__office?.ready, null, { timeout: 180000 })
console.log('gpu:', await page.evaluate(() => {
  const gl = document.querySelector('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info')
  return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'
}))
const grab = async (file) => {
  const b64 = await page.evaluate(() => window.__office.grab().split(',')[1])
  await writeFile(file, Buffer.from(b64, 'base64'))
}
for (const s of (args.views || 'hero,computer,phone,trophies,door,board,tv,window,lounge').split(',')) {
  if (!(await page.evaluate((v) => window.__office.viewer.hasShot(v), s))) continue
  await page.evaluate((s) => { window.__office.shot(s); window.__office.shot(s) }, s)
  await grab(`${out}/office_${s}.png`)
  console.log('still', s)
}
if (!args['no-video']) {
  const len = await page.evaluate(() => window.__office.tour.length)
  const n = Math.ceil(len * fps)
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.__office.tourFrame(t), i / fps)
    await grab(`${out}/frames/f_${String(i).padStart(5, '0')}.png`)
    if (i % 60 === 0) console.log('frame', i, '/', n)
  }
  console.log('frames', n, 'len', len.toFixed(2), 's')
}
await browser.close()
