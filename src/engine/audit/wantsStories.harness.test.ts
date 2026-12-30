/**
 * LIFE STORIES (docs/PLAYER-WANTS.md): follows a few dozen men over some seasons and writes down, season by season, what
 * each wanted, believed, was told and did, so a person can read them and say which ones ring false.
 *
 *   WA_RUN=1 WA_SEED=2029 AP_SEASONS=6 WA_MEN=15 WA_SKIP=0 WA_OUT=<file.txt> node node_modules/vitest/vitest.mjs run src/engine/audit/wantsStories.harness.test.ts
 *
 * Also counts what no person should have to look for: a man whose act contradicts what he last said.
 */
import { expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { asPlayerId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { own01, type Mind, type MindFacts, type MindMemo } from '@engine/mind/mind'
import { goalLabel, leverLine, reasonLine, stanceKey, STANCE_LABEL, waitLine, waitUntil, wantWhy } from '@engine/mind/mindWords'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.WA_SEED ?? 2029)
const SEASONS = Number(process.env.AP_SEASONS ?? 6)
const MEN = Number(process.env.WA_MEN ?? 15)
const SKIP = Number(process.env.WA_SKIP ?? 0)
const word = (v: number): string => (v > 0.5 ? 'very good' : v > 0.15 ? 'good' : v > -0.15 ? 'so-so' : v > -0.5 ? 'poor' : 'very poor')

it.runIf(process.env.WA_RUN === '1')('life stories', () => {
  const data: any = generateFictionalWorld({ seed: SEED })
  const probe = new Career(data, SEED, data.league.teams[0]) as any
  const ranks: Map<string, number> = probe.strengthRanks()
  const best = data.league.teams.find((t: any) => ranks.get(t) === 1)
  const career = new Career(generateFictionalWorld({ seed: SEED }) as any, SEED, best)
  const c = career as any
  // A third from the GM's own club, the rest from anywhere: men in their prime and around the turns of a career.
  const all = c.data.league.teams.flatMap((tid: any) => c.data.teams.get(tid).roster.map((id: any) => ({ id: id as string, mine: tid === c.userTeamId, p: c.data.players.get(id) })))
    .filter((x: any) => x.p && x.p.age <= 34 && ratedOverall(x.p) >= 66).sort((a: any, b: any) => own01(a.id, `draw${SEED}`) - own01(b.id, `draw${SEED}`))
  const third = Math.round(MEN / 3)
  const pick = [...all.filter((x: any) => x.mine).slice(SKIP * third, (SKIP + 1) * third), ...all.filter((x: any) => !x.mine).slice(SKIP * (MEN - third), (SKIP + 1) * (MEN - third))]
  const book = new Map<string, string[]>(pick.map((x: any) => [x.id, []]))
  const last = new Map<string, { stance: string; club: string; year: number }>()
  const odd: string[] = []
  /** Not a contradiction of his: the club did not keep a man who wanted to stay. */
  const letGo: string[] = []
  const counts = { alerts: 0, notes: 0, asksOut: 0, seasons: 0 }
  const seen = new Set<string>()
  const once = (k: string): boolean => (seen.has(k) ? false : (seen.add(k), true))
  const where = (id: string): string => {
    for (const tid of c.data.league.teams) {
      const t = c.data.teams.get(tid)
      if (t.roster.includes(id)) return t.name
      if (c.data.teams.get(t.affiliateId)?.roster.includes(id)) return `${t.name} (farm)`
    }
    return c.faPool.includes(id) ? 'the market' : 'out of the league'
  }
  const entry = (when: string): void => {
    for (const [id, lines] of book) {
      const p = c.data.players.get(asPlayerId(id))
      if (!p || p.retiredYear !== undefined) { if (once(`ret${id}`)) lines.push(`  ${c.year} ${when}: retired`); continue }
      if (where(id) === 'out of the league') { if (once(`out${id}${c.year}`)) lines.push(`  ${c.year} ${when}: out of the league`); continue }
      const r = c.mindOf(id) as { f: MindFacts; memo: MindMemo; mind: Mind } | null
      if (!r) continue
      const { f, memo, mind } = r
      const d = p.position === 'D'
      const club = where(id)
      const w = mind.wants.slice(0, 3).map((x) => `${goalLabel(x.key, f)} (${wantWhy(f, d, x.why)})`).join('; ')
      const b = mind.belief
      const st = STANCE_LABEL[stanceKey(f, mind)]
      const ev = (memo.e ?? []).slice(-3).map((e) => `${e.k}${e.x ? `:${e.x}` : ''}`).join(', ')
      lines.push(`  ${c.year} ${when}: ${club}, age ${p.age}, ${ratedOverall(p)}, plays ${f.rung} thinks ${f.self}, ${p.contract.yearsRemaining}y left at ${(p.contract.salary / 1e6).toFixed(1)}M, ${f.free ? 'free to go' : 'restricted'}, morale ${Math.round(p.morale)}`)
      lines.push(`      wants ${w}`)
      lines.push(`      club ${word(b.path)}, place ${word(b.place)}, their word ${word(b.word)}, people ${word(b.people)}, worth ${word(b.worth)}${ev ? ` | carries ${ev}` : ''}`)
      if ([...(c.pendingExtensions ?? []), ...(c.aiPendingExtensions ?? [])].some((e: any) => e.playerId === id)) lines.push('      his next deal is signed')
      else if (p.contract.yearsRemaining <= 1 || mind.option === 'out') lines.push(`      says: ${st}${mind.wait ? ` | ${waitLine(f, d, mind.wait.why)} (${waitUntil(mind.wait)})` : ` | ${reasonLine(f, d, mind)}`} | would: ${mind.option}, else ${mind.runnerUp} | ${mind.voice} | gap ${mind.gap.toFixed(2)}${mind.levers.length ? ` | levers: ${mind.levers.map((l) => leverLine(f, d, l)).join(' / ')}` : ''}`)
      last.set(id, { stance: mind.stance, club: club.replace(' (farm)', ''), year: c.year })
    }
  }
  const sigs = new Map<string, string>()
  const watch = (): void => {
    for (const [id, lines] of book) {
      const p = c.data.players.get(asPlayerId(id))
      if (!p) continue
      const ext = [...(c.pendingExtensions ?? []), ...(c.aiPendingExtensions ?? [])].find((e: any) => e.playerId === id)
      const k = `${where(id).replace(' (farm)', '')}|${p.contract.salary}|${p.contract.expiryYear}|${ext ? ext.salary : ''}`
      const was = sigs.get(id)
      if (was && was !== k) {
        const [a, sal, exp, e0] = was.split('|'), [b, sal2, exp2, e2] = k.split('|')
        const when = c.phase === 'regularSeason' ? `day ${c.currentDay}` : c.phase === 'offseason' ? `summer (${c.offseason?.stage})` : c.phase
        if (e2 && !e0) lines.push(`  ** ${c.year} ${when}: extension with ${b}, ${(ext.salary / 1e6).toFixed(1)}M x ${ext.years}`)
        else if (a !== b) lines.push(`  ** ${c.year} ${when}: ${a} -> ${b}${sal !== sal2 || exp !== exp2 ? `, ${(Number(sal2) / 1e6).toFixed(1)}M through ${exp2}` : ''}`)
        else if (sal !== sal2 || exp !== exp2) lines.push(`  ** ${c.year} ${when}: new deal with ${b}, ${(Number(sal2) / 1e6).toFixed(1)}M through ${exp2}`)
        const l = last.get(id)
        if (l && l.year >= c.year - 1 && a === l.club) {
          if (l.stance === 'gone' && a !== 'out of the league' && a === b && (exp !== exp2 || (e2 && !e0)) && p.age >= 27) odd.push(`${p.name}: said he was leaving, then signed (${c.year})`)
          if (l.stance === 'stay' && b === 'the market') letGo.push(`${p.name} (${c.year}, ${ratedOverall(p)}, ${p.age}, from ${a})`)
        }
      }
      sigs.set(id, k)
    }
  }
  let mail = 0
  runAutopilot(career, {
    seasons: SEASONS, source: 'fictional world',
    onStep: () => {
      watch()
      const y = c.year
      if (c.phase === 'regularSeason') {
        if (c.currentDay >= 45 && once(`a${y}`)) entry('November')
        if (c.currentDay >= 115 && once(`b${y}`)) entry('January')
      }
      if (c.phase === 'playoffs' && once(`c${y}`)) { entry('April'); counts.seasons++ }
      if (c.offseason?.stage === 'resign' && once(`d${y}`)) entry('June')
      if (c.offseason?.stage === 'freeAgency' && once(`e${y}`)) {
        entry('July')
        const st = c.minds.state
        counts.alerts += st.alerts?.ids.length ?? 0
        if (st.noted === y) counts.notes++
        counts.asksOut += c.interactions.filter((i: any) => i.kind === 'tradeRequest' && i.year === y).length
        mail++
      }
    },
  })
  const text = pick.map((x: any, i: number) => {
    const p = x.p
    return `#${i + 1} ${p.name}, ${p.position}, from ${p.birthplace}${x.mine ? ' (the GM\'s club)' : ''} | ambition ${p.personality.ambition} loyalty ${p.personality.loyalty} drive ${p.personality.determination} professional ${p.personality.professionalism} temper ${p.personality.temperament}\n${book.get(x.id)!.join('\n')}`
  }).join('\n\n')
  const size = JSON.stringify(c.minds.state).length
  if (process.env.WA_OUT) writeFileSync(process.env.WA_OUT, `seed ${SEED}, ${SEASONS} seasons. minds in the save: ${size} bytes for ${Object.keys(c.minds.state.men).length} men. ${JSON.stringify(counts)}\nCONTRADICTIONS: ${odd.length}\n${odd.join('\n')}\nLET GO THOUGH HE WANTED TO STAY: ${letGo.length} ${letGo.join('; ')}\n\n${text}\n`)
  expect(book.size).toBeGreaterThan(0)
}, 3_600_000)
