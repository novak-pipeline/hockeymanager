/**
 * PLAYOFF ROOM HARNESS: how often the staff call the GM in during a series,
 * what they ask, whether each answer changed the club (every answer is replayed
 * from the same save and read again after the next game), and every line spoken.
 * Excluded from the normal suite (it sims seasons):
 *   PR_RUN=1 PR_SEEDS=3 node vitest.mjs run src/engine/career/playoffRoom.harness.test.ts
 * PR_SEED0 (31) first seed · PR_SEASONS (1) springs each · PR_MOD=<database.json> real rosters ·
 * PR_BRANCH=0 skips the replay · PR_OUT=<file> transcript · PR_SAVE=<dir> also parks saves on
 * meetings for scripts/dev/staff-meeting-snap.mjs.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import type { StaffCall } from './staffRoom'

interface Inner {
  staffCalls: StaffCall[]
  userTeam: { roster: string[]; tactics: unknown; lines: { forwards: string[][]; defensePairs: string[][]; goalies: string[]; powerPlayUnits: string[][] } }
  data: { players: Map<string, { injuryStatus: unknown }> }
}
const inner = (c: Career): Inner => c as unknown as Inner
/** What an answer can move, as the club stands. */
function clubNow(c: Career): string {
  const t = inner(c).userTeam
  return JSON.stringify([t.lines.forwards.map((l) => [...l].sort()), t.lines.defensePairs.map((l) => [...l].sort()), t.lines.goalies, [...(t.lines.powerPlayUnits[0] ?? [])].sort(), t.tactics, t.roster.filter((id) => inner(c).data.players.get(id)?.injuryStatus)])
}

describe.runIf(process.env.PR_RUN === '1')('playoff room measurement', () => {
  it('walks springs and counts', () => {
    const out: string[] = []
    const mod = process.env.PR_MOD
    const branch = process.env.PR_BRANCH !== '0'
    const per: number[] = []
    const kinds: Record<string, number> = {}
    const verdicts: Record<string, number> = {}
    const stand: Record<string, number> = {}
    const dead: string[] = []
    const lapsed: string[] = []
    const refused: string[] = []
    let asked = 0, series = 0, pre = 0, turn = 0, pressN = 0
    for (let s = 0; s < Number(process.env.PR_SEEDS ?? 2); s++) {
      const seed = Number(process.env.PR_SEED0 ?? 31) + s * 41
      const data = mod ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(mod, 'utf8'))), { seed }) : generateLeague({ seed })
      const strength = (tid: (typeof data.league.teams)[number]): number => data.teams.get(tid)!.roster.map((id) => ratedOverall(data.players.get(id)!)).sort((a, b) => b - a).slice(0, 18).reduce((n, x) => n + x, 0)
      const best = [...data.league.teams].sort((a, b) => strength(b) - strength(a))[s % 4]!
      const c = new Career(data, seed, best)
      for (let y = 0; y < Number(process.env.PR_SEASONS ?? 1); y++) {
        if (y > 0) runAutopilot(c, { seasons: 1, source: 'playoffRoom' })
        while (c.advanceDay()) { /* the season */ }
        out.push(`\n##### seed ${seed} spring ${c.year}`)
        const seen = new Set<string>()
        const count: Record<string, number> = {}
        const mails = new Set(c.getInbox().items.map((n) => n.id))
        for (let g = 0; g < 80 && c.seasonPhase === 'playoffs'; g++) {
          for (const r of c.getPlayoffs()?.rounds ?? []) for (const x of r.series) if ([x.highSeed.teamId, x.lowSeed.teamId].includes(best as string)) { seen.add(x.seriesId); count[x.seriesId] ??= 0 }
          const v = c.getStaffMeeting()
          if (v?.series) {
            const live = [...seen].pop()!
            count[live] = (count[live] ?? 0) + 1
            const at = v.series.games.some((x) => x.gf !== undefined) ? 'turn' : 'pre'
            if (at === 'pre') pre++; else turn++
            out.push(`\n=== ${at}, ${v.series.round}, before Game ${v.series.next}: ${v.series.games.filter((x) => x.gf !== undefined).map((x) => `${x.gf}-${x.ga}`).join(' ')}\n${v.people?.find((p) => p.id === 'hc')?.name}: ${v.opening}`)
            for (const p of v.payoffs ?? []) { out.push(`   ${v.backTitle ?? 'BACK'} [${p.verdict}] ${p.title}: ${p.text}`); for (const l of p.lines) out.push(`      ${l.name}: ${l.text}`) }
            for (const p of v.people ?? []) for (const r of p.reads) out.push(`   READ ${p.name} (${p.right}-${p.wrong}): ${r}`)
            if (process.env.PR_SAVE) {
              const dir = `${process.env.PR_SAVE}/${mod ? 'mod' : 'fic'}-${seed}-${c.year}-${v.proposals.map((p) => p.ask?.kind).join('_')}-g${v.series.next}/saves`
              mkdirSync(dir, { recursive: true })
              writeFileSync(`${dir}/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', '2026-12-22T00:00:00.000Z')))
            }
            for (const [i, p] of v.proposals.entries()) {
              const ask = p.ask!
              asked++
              kinds[ask.kind] = (kinds[ask.kind] ?? 0) + 1
              out.push(`\n [${ask.kind}] ${p.title}\n   why: ${ask.why}`)
              for (const m of ask.men) out.push(`   ${m.role}: ${m.name} ${m.position} ${m.age} | ${m.rows.map((r) => `${r.label} ${r.value}`).join(', ')}`)
              for (const t of ask.takes) { stand[`${t.speakerId}:${t.stance}`] = (stand[`${t.speakerId}:${t.stance}`] ?? 0) + 1; out.push(`   ${t.stance === 'for' ? '+' : '-'} ${t.name} (${t.title}): ${t.text}`) }
              for (const o of p.options) out.push(`   > ${o.label} | up: ${o.stake} | then: ${o.result}${o.id === p.defaultOptionId ? ' (staff default)' : ''}\n        ${(ask.pictures?.[o.id]?.rows ?? []).map((r) => `${r.label}: ${r.men.map((m) => m.name.split(' ').pop() + (m.mark ? `*${m.mark}` : '')).join(' ')}`).join(' | ')}`)
              if (branch) {
                const snap = c.exportSnapshot('t', '2026-12-22T00:00:00.000Z')
                const ends = p.options.map((o) => {
                  const b = Career.fromSnapshot(structuredClone(snap))
                  b.answerStaffQuestion(p.id, o.id)
                  const did = b.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!
                  if (!did.took) refused.push(`${seed} ${ask.kind}: ${did.receipt}`)
                  const now = clubNow(b)
                  // The coach sets his lines for the night: the answer has to outlast that.
                  ;(b as unknown as { prepareTeamsForDay(): void }).prepareTeamsForDay()
                  return [now, clubNow(b)] as const
                })
                if (new Set(ends.map((e) => e[0])).size < ends.length) dead.push(`${seed} ${ask.kind} ${p.title}`)
                if (new Set(ends.map((e) => e[1])).size < ends.length) lapsed.push(`${seed} ${ask.kind} ${p.title}`)
              }
              const who = ask.takes[(asked + i) % ask.takes.length]!
              if (c.pressStaff(p.id, who.speakerId).ok) { pressN++; out.push(`   PUSH ${who.name}: ${c.getStaffMeeting()!.proposals[i]!.ask!.pressed!.text}`) }
              const pick = p.options[asked % p.options.length]!
              c.answerStaffQuestion(p.id, pick.id)
              const done = c.getStaffMeeting()!.proposals[i]!.ask!
              out.push(`   ANSWER ${pick.label} -> ${done.receipt}`)
              for (const t of done.reactions ?? []) out.push(`      ${t.name}: ${t.text}`)
            }
            c.submitStaffMeeting({})
          }
          c.step()
          for (const n of c.getInbox().items) if (!mails.has(n.id)) { mails.add(n.id); if (/how your decisions turned out/.test(n.headline)) out.push(`\n   MAIL ${n.headline}\n${n.body}`) }
        }
        series += seen.size
        per.push(...Object.values(count))
        for (const x of inner(c).staffCalls.filter((x) => x.po && x.year === c.year)) verdicts[`${x.kind}:${x.sided}:${x.status === 'open' ? 'OPEN' : x.favoured}`] = (verdicts[`${x.kind}:${x.sided}:${x.status === 'open' ? 'OPEN' : x.favoured}`] ?? 0) + 1
      }
    }
    const text = out.join('\n')
    const head = [`series ${series}, meetings per series ${JSON.stringify(per)}, before ${pre}, turned ${turn}, questions ${asked}, pushed ${pressN}`, `kinds ${JSON.stringify(kinds)}`, `verdicts ${JSON.stringify(verdicts)}`, `stands ${JSON.stringify(stand)}`, `answers alike at once: ${dead.join('; ') || 'none'}`, `alike once the coach has set his lines: ${lapsed.join('; ') || 'none'}`, `refused: ${refused.join('; ') || 'none'}`].join('\n')
    if (process.env.PR_OUT) writeFileSync(process.env.PR_OUT, `${head}\n${text}`)
    console.log(head)
    expect(text).not.toMatch(/\{\w+\}|undefined|NaN/)
  }, 1_800_000)
})
