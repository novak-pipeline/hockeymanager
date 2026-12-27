// Frame time of The Office in the harness at 1080p (headless Chrome on the real GPU), per composed shot.
//   node scripts/dev/office-harness/perf.mjs [--port=5197] [--q=demo=1,pucks=32] [--n=240]
// Each frame is forced to finish (1-px read-back), so the number is the frame's real GPU+CPU cost.
import { chromium } from 'playwright-core'
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, '1'] : [s.slice(0, i), s.slice(i + 1)] }))
const port = Number(args.port || 5197), n = Number(args.n || 240)
const q = (args.q || 'demo=1,pucks=32,banners=1').split(',').filter(Boolean).join('&')
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('[pageerror]', e.message))
await p.goto(`http://localhost:${port}/?clean=1&manual=1&w=1920&h=1080&${q}`)
await p.waitForFunction(() => window.__office?.ready, null, { timeout: 180000 })
for (const s of ['hero', 'computer', 'phone', 'trophies', 'door', 'board', 'tv', 'window', 'lounge']) {
  if (!(await p.evaluate((v) => window.__office.viewer.hasShot(v), s))) continue
  const ms = await p.evaluate(({ s, n }) => { window.__office.shot(s); return window.__office.perf(n) }, { s, n })
  console.log(`${s.padEnd(9)} ${ms.toFixed(2)} ms/frame  (${(1000 / ms).toFixed(0)} fps)`)
}
await b.close()
