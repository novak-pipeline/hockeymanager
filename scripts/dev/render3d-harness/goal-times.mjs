// Goal times of a harness game (playback seconds) and its length: {"d":..., "goals":[...]}.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/goal-times.mjs [--seed=3]
import { chromium } from 'playwright-core'
const seed = (process.argv.find((a) => a.startsWith('--seed=')) ?? '--seed=3').slice(7)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&w=300&h=200&seed=${seed}&engine=agent&model=default`)
await p.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
console.log(JSON.stringify(await p.evaluate(() => { const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t); return { d: window.__duration, goals: window.__stream.filter((e) => e.type === 'goal').map((e) => +abs(e).toFixed(1)) } })))
await b.close()
