// The owner skater alone, close up, in poses kept from real games (studio.ts).
//   R3D_PORT=5193 node scripts/dev/render3d-harness/studio.mjs <poses.json> <job.json: { shots, cell, cols, color }> <out.jpg> [<dump.json>]
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core'), [poses, job, out, dump] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 1500)) })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/studio.html`)
await p.waitForFunction(() => 'shoot' in window, null, { timeout: 60000 })
const r = await p.evaluate((j) => window.shoot(j), { ...JSON.parse(readFileSync(job, 'utf8')), poses: JSON.parse(readFileSync(poses, 'utf8')), dump: !!dump })
writeFileSync(out, Buffer.from(r.url.split(',')[1], 'base64')); console.log(JSON.stringify(r.info)); if (dump) writeFileSync(dump, JSON.stringify(r.dump))
await b.close()
