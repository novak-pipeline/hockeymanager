/**
 * QA bots — the nightly run (docs/QA-BOTS.md). Spawns each bot in its own
 * process against the BUILT app (build first: `npm run qa:bots` does), each in
 * its own scratch profile, then merges their findings into one report:
 *
 *   build/qa/<date>_s<seed>/report.md  + report.html + issues.json + shots/
 *   build/qa/known-issues.json         (cross-night ledger: NEW vs KNOWN)
 *   build/qa/latest.txt                (path of the newest report)
 *
 * Options:
 *   --seed N           world seed (default: derived from today's date, so every night differs)
 *   --bots a,b,c       subset of newPlayer,clicker,saver (default all)
 *   --serial           run bots one after another instead of in parallel
 *   --budget-min M     per-bot time budget in minutes (default 150; the saver gets 2/3)
 *   --days D           how far into the year to play (default 372 = a full year)
 *   --out DIR          report root (default <repo>/build/qa)
 *   --keep-userdata    keep each bot's scratch profile (saves) for debugging
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, writeFileSync, createWriteStream } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeReport } from './lib/report.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..', '..')
const arg = (k, def) => {
  const i = process.argv.indexOf(`--${k}`)
  return i > 0 ? process.argv[i + 1] : def
}
const today = new Date()
const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
const dateSeed = Number(ymd.replace(/-/g, '')) % 100000
const seed = Number(arg('seed', dateSeed))
const bots = String(arg('bots', 'newPlayer,clicker,saver')).split(',').map((s) => s.trim()).filter(Boolean)
const serial = process.argv.includes('--serial')
const budget = Number(arg('budget-min', 150))
const days = Number(arg('days', 372))
const base = arg('out', join(root, 'build', 'qa'))
const keep = process.argv.includes('--keep-userdata')

if (!existsSync(join(root, 'out', 'main', 'index.js'))) {
  console.error('No built app at out/main/index.js — run `npm run qa:bots` (it builds first) or `npx electron-vite build`.')
  process.exit(2)
}

let runId = `${ymd}_s${seed}`
let outDir = join(base, runId)
for (let k = 2; existsSync(outDir); k++) { runId = `${ymd}_s${seed}-${k}`; outDir = join(base, runId) }
mkdirSync(outDir, { recursive: true })
const startedAt = new Date().toISOString()
console.log(`QA bots ${runId}: ${bots.join(', ')} · seed ${seed} · ${serial ? 'serial' : 'parallel'} · budget ${budget} min/bot · ${days} days\n  → ${outDir}`)

/** Kill a bot AND its Electron app (on Windows a plain kill leaves Electron orphaned). */
const children = new Set()
function killTree(p) {
  if (!p || p.exitCode !== null) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(p.pid)], { stdio: 'ignore' })
  else p.kill('SIGKILL')
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { for (const p of children) killTree(p); process.exit(130) })

// Each bot takes a different club so one night covers several squads.
const clubFor = (i) => (seed * 7 + i * 5) % 97

function runBot(name, i) {
  return new Promise((resolve) => {
    const b = name === 'saver' ? Math.round(budget * 0.67) : budget
    const args = [join(here, 'bot.mjs'), '--bot', name, '--seed', String(seed), '--club', String(clubFor(i)), '--out', outDir, '--budget-min', String(b), '--days', String(days)]
    if (keep) args.push('--keep-userdata')
    const logFile = createWriteStream(join(outDir, `${name}.log`))
    const p = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    children.add(p)
    const tee = (chunk) => {
      logFile.write(chunk)
      for (const line of String(chunk).split(/\r?\n/)) if (/^\[\w+\] (launched|done|aborted)/.test(line)) console.log('  ' + line)
    }
    p.stdout.on('data', tee)
    p.stderr.on('data', tee)
    // Hard stop: budget + 30 min of grace (startup, the last sweep, report).
    const killer = setTimeout(() => { logFile.write('\n[run] hard timeout — killing bot\n'); killTree(p) }, (b + 30) * 60000)
    p.on('exit', (code) => {
      children.delete(p)
      clearTimeout(killer)
      logFile.end()
      const f = join(outDir, `${name}-issues.json`)
      let data = { bot: name, seed, counters: {}, issues: [], meta: { status: `bot process exited ${code} without results` } }
      if (existsSync(f)) { try { data = JSON.parse(readFileSync(f, 'utf8')) } catch { /* keep default */ } }
      if (code !== 0 && !existsSync(f)) data.issues.push({ fp: `harness-${name}`, kind: 'harness', severity: 'low', screen: '-', title: `${name} bot process failed (exit ${code}); see ${name}.log`, steps: [], count: 1, bot: name, console: [] })
      resolve(data)
    })
  })
}

const results = []
if (serial) for (const [i, b] of bots.entries()) results.push(await runBot(b, i))
else results.push(...(await Promise.all(bots.map((b, i) => runBot(b, i)))))

const finishedAt = new Date().toISOString()
const { issues } = writeReport(results, {
  runId, outDir, seed, startedAt, finishedAt,
  ledgerFile: join(base, 'known-issues.json'),
  notes: [`Bots: ${bots.join(', ')}; ${serial ? 'serial' : 'parallel'}; per-bot budget ${budget} min; window 1366×768 (layout also checked at 1920×1080).`],
})
writeFileSync(join(base, 'latest.txt'), join(outDir, 'report.html') + '\n')
const sev = (s) => issues.filter((i) => i.severity === s).length
console.log(`\nDone in ${((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000).toFixed(1)} min: ${issues.length} issues (${issues.filter((i) => i.status === 'new').length} new) — ${sev('critical')} critical, ${sev('high')} high, ${sev('medium')} medium, ${sev('low')} low`)
for (const r of results) console.log(`  ${r.bot}: ${r.meta?.status ?? '?'} · reached ${r.meta?.reached ?? '?'} · ${r.meta?.minutes ?? '?'} min`)
console.log(`Report: ${join(outDir, 'report.html')}`)
