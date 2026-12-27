#!/usr/bin/env node
/**
 * The old broadcasts on the real match screen (dev/broadcast-harness.html): the score graphics, a goal's lower third and the
 * replay in each look, and today's beside them. Silent, a throwaway Chrome profile.
 *   npx vite --config scripts/dev/vite.renderer-dev.config.mjs --port <port>
 *   node scripts/dev/classic-viewer-snap.mjs <outDir> [--port=5179] [--eras=off,film,earlyColour,videotape] [--r=3d]
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const out = process.argv[2], arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
if (!out) throw new Error('usage: classic-viewer-snap.mjs <outDir>')
mkdirSync(out, { recursive: true })
const r = arg('r', '3d')
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const era of arg('eras', 'off,film,earlyColour,videotape').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.on('pageerror', (e) => console.log(era, 'page error', String(e).slice(0, 200)))
  await page.addInitScript(({ era, k }) => { localStorage.setItem('hockeyMatchClassic', JSON.stringify({ era, strength: k })); localStorage.setItem('hockeyMatchReplays', 'on') }, { era, k: Number(arg('strength', 0.7)) })
  const url = (at) => `http://localhost:${arg('port', 5179)}/dev/broadcast-harness.html?r=${r}&days=30&fixture=8&at=${at}`
  const snap = async (name, sel, wait = 500) => {
    try { await page.waitForFunction((q) => [...document.querySelectorAll(q)].some((e) => !e.closest('[data-warm-cards]')), sel, { timeout: 60_000 }); await page.waitForTimeout(wait); await page.screenshot({ path: join(out, `${era}-${r}-${name}.png`) }); console.log(era, name) } catch (e) { console.log(era, 'MISSED', name, String(e).split('\n')[0]) }
  }
  await page.goto(url(0), { waitUntil: 'load', timeout: 180_000 })
  await page.waitForFunction(() => window.__bc?.goalTimes, null, { timeout: 180_000 })
  const goal = (await page.evaluate(() => window.__bc.goalTimes))[0]
  await page.goto(url((goal - 5).toFixed(1)), { waitUntil: 'load', timeout: 180_000 })
  // (with a start time the game runs by itself once the picture is made)
  await page.waitForFunction((three) => !!document.querySelector('.match-canvas canvas') && (!three || !!window.__r3dViewer?.playing), r === '3d', { timeout: 300_000 })
  await snap('play', '.bc-scorebug', 1500)
  await snap('goal', '.bc-lt', 900)
  await snap('replay', '.bc-scorebug .replay', 1500)
  await page.close()
}
await browser.close()
