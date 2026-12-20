/**
 * QA bots — the nightly report: merge every bot's issues, mark each NEW or
 * KNOWN against build/qa/known-issues.json (the cross-night ledger), and write
 * report.md + report.html (screenshots inline) into the run folder.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SEVERITY_ORDER } from './issues.mjs'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function loadLedger(file) {
  if (!existsSync(file)) return { issues: {}, runs: [] }
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return { issues: {}, runs: [] } }
}

/**
 * @param runs   [{ bot, seed, counters, issues, meta }] from each bot
 * @param ctx    { runId, outDir, ledgerFile, startedAt, finishedAt, seed, notes[] }
 */
export function writeReport(runs, ctx) {
  const ledger = loadLedger(ctx.ledgerFile)
  const merged = new Map()
  for (const r of runs) {
    for (const i of r.issues ?? []) {
      const ex = merged.get(i.fp)
      if (ex) { ex.count += i.count; ex.bots.add(i.bot); continue }
      merged.set(i.fp, { ...i, bots: new Set([i.bot]) })
    }
  }
  const issues = [...merged.values()].map((i) => {
    const known = ledger.issues[i.fp]
    return { ...i, bots: [...i.bots], status: known ? 'known' : 'new', firstSeen: known?.firstSeen ?? ctx.runId, nights: (known?.nights ?? 0) + 1 }
  })
  issues.sort((a, b) => (SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]) || (a.status === 'new' ? -1 : 1) - (b.status === 'new' ? -1 : 1) || b.count - a.count)

  // Ledger update: everything seen tonight; remember what went missing.
  const seen = new Set(issues.map((i) => i.fp))
  for (const i of issues) {
    ledger.issues[i.fp] = { fp: i.fp, kind: i.kind, severity: i.severity, screen: i.screen, title: i.title, firstSeen: i.firstSeen, lastSeen: ctx.runId, nights: i.nights }
  }
  const notSeen = Object.values(ledger.issues).filter((k) => !seen.has(k.fp) && k.lastSeen !== ctx.runId)
  ledger.runs = [...(ledger.runs ?? []), { runId: ctx.runId, seed: ctx.seed, issues: issues.length, new: issues.filter((i) => i.status === 'new').length }].slice(-120)
  writeFileSync(ctx.ledgerFile, JSON.stringify(ledger, null, 2))

  const bySev = (s) => issues.filter((i) => i.severity === s).length
  const coverage = runs.map((r) => `| ${r.bot} | ${r.meta?.club ?? ''} | ${r.meta?.reached ?? ''} | ${r.counters?.advances ?? 0} | ${r.counters?.screensVisited ?? 0} | ${r.counters?.controlsClicked ?? 0} | ${r.counters?.saves ?? 0}/${r.counters?.relaunches ?? 0} | ${r.meta?.minutes ?? ''} | ${r.meta?.status ?? ''} |`)
  const md = []
  md.push(`# QA bots — ${ctx.runId}`)
  md.push('')
  md.push(`Seed ${ctx.seed} · started ${ctx.startedAt} · finished ${ctx.finishedAt} · ${issues.length} issues (${issues.filter((i) => i.status === 'new').length} new): ${bySev('critical')} critical, ${bySev('high')} high, ${bySev('medium')} medium, ${bySev('low')} low.`)
  md.push('')
  for (const n of ctx.notes ?? []) md.push(`> ${n}`)
  md.push('')
  md.push('| bot | club | reached | advances | screens | clicks | saves/relaunches | minutes | status |')
  md.push('|---|---|---|---|---|---|---|---|---|')
  md.push(...coverage)
  md.push('')
  md.push('## Issues')
  md.push('')
  issues.forEach((i, n) => {
    md.push(`### ${n + 1}. [${i.severity.toUpperCase()}] ${i.status === 'new' ? '**NEW** ' : ''}${i.title}`)
    md.push('')
    md.push(`- **Screen:** ${i.screen}${i.phase ? ` (${i.phase})` : ''} · **kind:** ${i.kind} · **seen:** ${i.count}× by ${i.bots.join(', ')} · **id:** \`${i.fp}\` · first seen ${i.firstSeen}`)
    if (i.screenshot) md.push(`- **Screenshot:** [${i.screenshot}](${i.screenshot})`)
    if (i.samples?.length) md.push(`- **Detail:**\n${i.samples.map((s) => '  ```\n  ' + String(s).replace(/\n/g, '\n  ') + '\n  ```').join('\n')}`)
    md.push(`- **Steps to reproduce:**`)
    i.steps.forEach((s, k) => md.push(`  ${k + 1}. ${s}`))
    if (i.console?.length) md.push(`- **Console excerpt:**\n  \`\`\`\n  ${i.console.map((c) => c.slice(0, 300)).join('\n  ')}\n  \`\`\``)
    md.push('')
  })
  if (notSeen.length) {
    md.push('## Known issues not seen tonight (fixed, or not reached)')
    md.push('')
    for (const k of notSeen.slice(0, 80)) md.push(`- \`${k.fp}\` [${k.severity}] ${k.screen}: ${k.title} (last seen ${k.lastSeen})`)
  }
  writeFileSync(join(ctx.outDir, 'report.md'), md.join('\n') + '\n')
  writeFileSync(join(ctx.outDir, 'issues.json'), JSON.stringify({ runId: ctx.runId, seed: ctx.seed, issues, runs: runs.map((r) => ({ bot: r.bot, counters: r.counters, meta: r.meta })) }, null, 2))

  const sevColor = { critical: '#ff4d4f', high: '#ff9f43', medium: '#f6d743', low: '#8899aa' }
  const cards = issues.map((i, n) => `
<section class="iss ${i.status}" data-sev="${i.severity}">
  <h3><span class="sev" style="background:${sevColor[i.severity]}">${i.severity}</span>${i.status === 'new' ? '<span class="new">NEW</span>' : ''} ${n + 1}. ${esc(i.title)}</h3>
  <p class="meta">${esc(i.screen)}${i.phase ? ` · ${esc(i.phase)}` : ''} · ${esc(i.kind)} · ${i.count}× · ${esc(i.bots.join(', '))} · <code>${i.fp}</code> · first seen ${esc(i.firstSeen)}</p>
  <div class="row">
    ${i.screenshot ? `<a href="${esc(i.screenshot)}" target="_blank"><img loading="lazy" src="${esc(i.screenshot)}"></a>` : '<div class="noshot">no screenshot</div>'}
    <div class="txt">
      ${i.samples?.length ? `<pre>${esc(i.samples.join('\n—\n'))}</pre>` : ''}
      <ol>${i.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${i.console?.length ? `<details><summary>console (${i.console.length})</summary><pre>${esc(i.console.join('\n'))}</pre></details>` : ''}
    </div>
  </div>
</section>`).join('\n')
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>QA bots ${esc(ctx.runId)}</title>
<style>
body{background:#0e1117;color:#dde3ea;font:14px/1.45 system-ui,Segoe UI,sans-serif;margin:24px;max-width:1500px}
h1{font-size:22px;margin:0 0 6px} h3{font-size:15px;margin:0 0 4px}
table{border-collapse:collapse;margin:12px 0} td,th{border:1px solid #2a3140;padding:4px 8px;text-align:left}
.iss{border:1px solid #2a3140;border-radius:8px;padding:12px;margin:12px 0;background:#141a23}
.iss.new{border-color:#4d7cff}
.sev{color:#111;border-radius:4px;padding:1px 6px;margin-right:6px;font-size:12px;text-transform:uppercase;font-weight:700}
.new{background:#4d7cff;color:#fff;border-radius:4px;padding:1px 6px;margin-right:6px;font-size:12px}
.meta{color:#8fa0b3;margin:2px 0 8px;font-size:12px}
.row{display:flex;gap:14px;align-items:flex-start} .row img{width:560px;border:1px solid #2a3140;border-radius:4px}
.txt{flex:1;min-width:0} pre{white-space:pre-wrap;background:#0b0f15;padding:8px;border-radius:4px;font-size:12px;overflow:auto;max-height:260px}
.noshot{width:560px;color:#667}
.filters button{background:#1d2532;color:#dde3ea;border:1px solid #2a3140;border-radius:4px;padding:3px 10px;margin-right:4px;cursor:pointer}
</style></head><body>
<h1>QA bots — ${esc(ctx.runId)}</h1>
<p>Seed ${esc(ctx.seed)} · ${esc(ctx.startedAt)} → ${esc(ctx.finishedAt)} · <b>${issues.length}</b> issues, <b>${issues.filter((i) => i.status === 'new').length}</b> new · ${bySev('critical')} critical · ${bySev('high')} high · ${bySev('medium')} medium · ${bySev('low')} low</p>
${(ctx.notes ?? []).map((n) => `<p class="meta">${esc(n)}</p>`).join('')}
<table><tr><th>bot</th><th>club</th><th>reached</th><th>advances</th><th>screens</th><th>clicks</th><th>saves/relaunches</th><th>minutes</th><th>status</th></tr>
${runs.map((r) => `<tr><td>${esc(r.bot)}</td><td>${esc(r.meta?.club)}</td><td>${esc(r.meta?.reached)}</td><td>${r.counters?.advances ?? 0}</td><td>${r.counters?.screensVisited ?? 0}</td><td>${r.counters?.controlsClicked ?? 0}</td><td>${r.counters?.saves ?? 0}/${r.counters?.relaunches ?? 0}</td><td>${esc(r.meta?.minutes)}</td><td>${esc(r.meta?.status)}</td></tr>`).join('')}
</table>
<div class="filters">Show: <button onclick="f('')">all</button><button onclick="f('new')">new only</button><button onclick="f('critical')">critical</button><button onclick="f('high')">high</button><button onclick="f('medium')">medium</button><button onclick="f('low')">low</button></div>
${cards}
${notSeen.length ? `<h2>Known issues not seen tonight</h2><ul>${notSeen.slice(0, 80).map((k) => `<li><code>${k.fp}</code> [${esc(k.severity)}] ${esc(k.screen)}: ${esc(k.title)} (last ${esc(k.lastSeen)})</li>`).join('')}</ul>` : ''}
<script>function f(x){for(const s of document.querySelectorAll('.iss')){s.style.display=!x||(x==='new'?s.classList.contains('new'):s.dataset.sev===x)?'':'none'}}</script>
</body></html>`
  writeFileSync(join(ctx.outDir, 'report.html'), html)
  return { issues, notSeen }
}
