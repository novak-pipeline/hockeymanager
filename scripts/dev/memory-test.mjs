#!/usr/bin/env node
/**
 * memory-test.mjs - opens and leaves the REAL match screen again and again and counts what is still alive after each time:
 * renderers, WebGL contexts, big canvases, the page's memory, and what the closed renderer still held. Silent.
 *   node ../../../node_modules/vite/bin/vite.js --config scripts/dev/vite.renderer-dev.config.mjs --port 5216
 *   node scripts/dev/memory-test.mjs [port=5216] [times=10] [seconds of play each time=4]
 */
import { chromium } from 'playwright-core'
const port = process.argv[2] ?? 5216, times = +(process.argv[3] ?? 10), secs = +(process.argv[4] ?? 4)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--window-size=1300,820', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
const said = new Map()
page.on('console', (m) => { if (/webgl|three|context/i.test(m.text())) { const t = m.text().replace(/0x[0-9a-f]+/gi, '#').slice(0, 260); said.set(t, (said.get(t) ?? 0) + 1) } })
await page.addInitScript(() => {
  window.WebSocket = class extends EventTarget { close() {} send() {} }
  for (const [k, v] of [['hockeyMatchArtStyle', 'tvBroadcast'], ['hockeyMatchQuality', 'high'], ['hockeyMatchRenderer', '3d'], ['hockeyMatchPanel', 'closed']]) localStorage.setItem(k, v)
})
await page.goto(`http://localhost:${port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=80`, { timeout: 180000 })
await page.waitForFunction(() => '__bcOpen' in window, null, { timeout: 180000 })
const cdp = await page.context().newCDPSession(page)
const count = async (expr) => {
  const { result } = await cdp.send('Runtime.evaluate', { expression: expr, objectGroup: 'c' })
  if (!result.objectId) return 0
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup: 'c' })
  const { result: n } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { return this.length }', returnByValue: true })
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'c' })
  return n.value
}
// what is still held by a closed renderer: every texture, material, geometry and target somebody still listens to
const who = async () => {
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'Object.getPrototypeOf(window.__texProto)', objectGroup: 'w' })
  if (!result.objectId) return
  const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup: 'w' })
  const { result: n } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true, functionDeclaration: `function () {
    const m = {}
    for (const o of this) { const l = o._listeners?.dispose?.length; if (!l) continue
      const k = [o.type ?? '', o.constructor.name, o.name || '', o.image ? (o.image.width + 'x' + o.image.height) : '', o.userData?.shared ? 'shared' : '', o.attributes ? Object.entries(o.attributes).map(([n, a]) => n + ':' + a.count).join(',') : '', 'listeners ' + l].join(' ')
      m[k] = (m[k] ?? 0) + 1 }
    return m }` })
  console.log('still listened to:', JSON.stringify(n.value, null, 1))
}
for (let i = 1; i <= times; i++) {
  if (i > 1) await page.evaluate(() => window.__bcOpen(true))
  await page.waitForFunction(() => !!document.querySelector('.match-canvas canvas') && !!window.__r3dViewer, null, { timeout: 180000 })
  await page.waitForTimeout(secs * 1000)
  const open = await page.evaluate(() => {
    const r = window.__r3dViewer; r.seekFraction(0.2 + Math.random() * 0.6)
    window.__proto = Object.getPrototypeOf(r); window.__info = r.renderer.info; window.__texProto = Object.getPrototypeOf(Object.getPrototypeOf(r.atlasTex))
    return { ...r.renderer.info.memory, programs: r.renderer.info.programs.length }
  })
  await page.waitForTimeout(500)
  const left = await page.evaluate(async () => {
    window.__bcOpen(false); await new Promise((r) => setTimeout(r, 600))
    const l = { ...window.__info.memory, programs: window.__info.programs?.length ?? 0 }
    window.__info = null; window.__r3dAll.length = 0
    return l
  })
  await page.mouse.move(5 + i, 5)
  for (let k = 0; k < 3; k++) { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(150) }
  const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
  console.log(`${i}: open ${JSON.stringify(open)} | closed renderer still counts ${JSON.stringify(left)} | alive: renderers ${await count('window.__proto')}, contexts ${await count('WebGL2RenderingContext.prototype')}, GL textures ${await count('WebGLTexture.prototype')}, buffers ${await count('WebGLBuffer.prototype')}, canvases ${await count('HTMLCanvasElement.prototype')}, bitmaps ${await count('ImageBitmap.prototype')} | heap ${(usedSize / 1e6).toFixed(0)} MB, arrays ${((backingStorageSize ?? 0) / 1e6).toFixed(0)} MB`)
}
await who()
for (const [t, n] of said) console.log(`console x${n}: ${t}`)
await b.close()
