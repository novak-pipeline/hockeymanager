// Flow of play from one harness game, for docs/3D-EA-STUDY.md: every event, stoppage and frame-based number the study
// compares with NHL 27 (shots and passes a live minute, time per zone, speeds, men in shot, whistle to drop).
//   R3D_PORT=5196 node scripts/dev/render3d-harness/ea-study-events.mjs out.json --seed=5
import { chromium } from 'playwright-core'
import { writeFile } from 'node:fs/promises'
const seed = (process.argv.find((a) => a.startsWith('--seed=')) ?? '--seed=5').slice(7)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5196}/?hud=0&arena=0&w=300&h=200&seed=${seed}&engine=agent&model=default`)
await p.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
const out = await p.evaluate(() => {
  const r = window.__r3d
  const abs = (e) => e.playT ?? (e.period - 1) * 1200 + e.t
  const ev = window.__stream.filter((e) => e.type !== 'frame').map((e) => {
    const { type, period, t } = e
    return { type, at: +abs(e).toFixed(2), period, t, kind: e.kind ?? e.shotType ?? e.reason ?? null, by: e.by ?? e.shooter ?? e.from ?? null, force: e.force ?? null }
  })
  const fr = []
  for (let t = 0; t < window.__duration; t += 0.2) {
    const s = r.timeline.sampleAt(t)
    if (!s) continue
    fr.push([+t.toFixed(1), r.deadAt(t) !== null ? 1 : 0, +(s.puck.x * 100).toFixed(1), +(s.puck.y * 42.5).toFixed(1), s.carrier ? 1 : 0, ...[...s.home, ...s.away].map((q) => [+(q.x * 100).toFixed(1), +(q.y * 42.5).toFixed(1)])])
  }
  return { ev, fr, plan: window.__fullPlan, dur: window.__duration }
})
await writeFile(process.argv[2], JSON.stringify(out))
await b.close()
console.log(out.ev.length, 'events', out.fr.length, 'samples')
