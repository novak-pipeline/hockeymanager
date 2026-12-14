/**
 * QA bots — one bot in one process (run.mjs spawns these). Owns one isolated
 * app session and one scratch profile; writes <bot>-issues.json to the run dir.
 *
 *   node scripts/dev/qa-bots/bot.mjs --bot newPlayer --seed 123 --club 4 --out <runDir> --budget-min 120
 */
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'
import { AppSession } from './lib/app.mjs'
import { IssueLog } from './lib/issues.mjs'
import { Driver } from './lib/drive.mjs'
import { runNewPlayer } from './bots/newPlayer.mjs'
import { runClicker } from './bots/clicker.mjs'
import { runSaver } from './bots/saver.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const arg = (k, def) => {
  const i = process.argv.indexOf(`--${k}`)
  return i > 0 ? process.argv[i + 1] : def
}
const bot = arg('bot', 'newPlayer')
const seed = Number(arg('seed', 1))
const clubIndex = Number(arg('club', 0))
const out = arg('out')
const budgetMs = Number(arg('budget-min', 120)) * 60000
const days = Number(arg('days', 372))
const keep = process.argv.includes('--keep-userdata')
const BOTS = { newPlayer: runNewPlayer, clicker: runClicker, saver: runSaver }
if (!out || !BOTS[bot]) {
  console.error('usage: bot.mjs --bot newPlayer|clicker|saver --seed N --club K --out <dir> [--budget-min M] [--days D]')
  process.exit(2)
}

const userData = join(out, `userdata-${bot}`)
const session = new AppSession({ root, userData, width: 1366, height: 768 })
const log = new IssueLog({ outDir: out, bot, seed })
const d = new Driver(session, log, { say: (m) => console.log(`[${bot}] ${m}`) })
const t0 = Date.now()
let meta = { status: 'not started' }
try {
  await session.launch()
  console.log(`[${bot}] launched in ${session.launchMs}ms (profile ${userData})`)
  meta = await BOTS[bot](d, { seed, clubIndex, budgetMs, days })
} catch (e) {
  meta = { ...meta, status: `bot aborted: ${String(e.message ?? e).split('\n')[0].slice(0, 200)}` }
  console.error(`[${bot}] aborted:`, e)
  try {
    await d.collect(d.screen)
    await log.add({ kind: 'harness', severity: 'low', screen: d.screen, phase: d.phase, title: `Bot stopped early: ${String(e.message ?? e).split('\n')[0].slice(0, 120)}`, key: String(e.message ?? e).split('\n')[0].replace(/\d+/g, 'N').slice(0, 80), detail: String(e.stack ?? e).slice(0, 1500), win: session.win })
  } catch { /* window gone */ }
} finally {
  meta.minutes = ((Date.now() - t0) / 60000).toFixed(1)
  log.save({ meta })
  console.log(`[${bot}] done: ${meta.status} · reached ${meta.reached ?? '?'} · ${log.issues.size} issues · ${meta.minutes} min`)
  await session.close()
  if (!keep) { try { rmSync(userData, { recursive: true, force: true }) } catch { /* locked; harmless */ } }
}
