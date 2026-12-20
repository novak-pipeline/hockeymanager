// Every goal of a harness game with HOW the goalie was beaten (GoalEvent.beat), the shot behind it and
// its playback time and fraction (for `t=`): pick goals of different causes to record.
//   R3D_PORT=5192 node scripts/dev/render3d-harness/goal-causes.mjs [--seed=3]
import { chromium } from 'playwright-core'
const seed = (process.argv.find((a) => a.startsWith('--seed=')) ?? '--seed=3').slice(7)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&w=300&h=200&seed=${seed}&engine=agent&model=default`)
await p.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
const out = await p.evaluate(() => {
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t)
  const d = window.__duration
  let shot = null
  const goals = []
  for (const e of window.__stream) {
    if (e.type === 'shot') shot = e
    if (e.type !== 'goal') continue
    const t = abs(e)
    goals.push({ t: +t.toFixed(1), frac: +(t / d).toFixed(5), how: e.beat?.how ?? '-', net: Math.sign(shot?.target.x ?? e.pos.x), y: e.beat?.y, side: e.beat?.side, goalieOffFt: e.beat?.goalieOffFt, strength: e.strength, shotType: shot?.shotType, origin: shot?.origin, gap: shot?.goalieGap, shotT: shot ? +abs(shot).toFixed(2) : null })
  }
  return { d, goals }
})
console.log(JSON.stringify(out, null, 1))
await b.close()
