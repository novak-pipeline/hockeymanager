/**
 * WHO IS LEFT AT THE END OF THE JULY MARKET, and why each club passed on him.
 *   LM_RUN=1 LM_SEED=23 LM_SEASONS=4 node node_modules/vitest/vitest.mjs run src/engine/audit/lateMarket.harness.test.ts --disable-console-intercept=true
 * A man of 74+ without a North American club on opening night is a fault of the market. One-year deals signed late are counted with the
 * share of his ask he took.
 */
import { it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'
import { ratedOverall } from '@engine/ratings/composites'
import { askTerms, clubWant, MAX_ROSTER_SIZE } from '@engine/league/contracts'

/* eslint-disable @typescript-eslint/no-explicit-any */
it.runIf(process.env.LM_RUN === '1')('the late market', () => {
  const seed = Number(process.env.LM_SEED ?? 23), data: any = generateFictionalWorld({ seed }), c = new Career(data, seed, data.league.teams[3]) as any
  const last = new Map<string, { line: string; ask: number; o: number }>()
  let seen = -1, shown = -1
  runAutopilot(c, { seasons: Number(process.env.LM_SEASONS ?? 4), source: 'late market', onStep: () => {
    const os = c.offseason
    if (os?.stage === 'freeAgency' && c.faPool.length && seen !== c.year * 100 + os.faDay) {
      seen = c.year * 100 + os.faDay
      const book = c.faBook()
      for (const id of c.faPool) {
        const p = c.data.players.get(id)
        if (!p || ratedOverall(p) < 74) continue
        const a = askTerms(p, c.year), r: Record<string, number> = {}
        for (const t of book.clubs) {
          const over = t.team.finances.salaryCap * 0.02 * t.gm.capDiscipline
          const why = t.team.roster.length >= MAX_ROSTER_SIZE ? 'full' : t.room - over < a.salary ? (t.posture === 'rebuild' ? 'rebuild, no room' : 'no room') : t.posture === 'rebuild' && p.age > 25 ? 'rebuild' : (t.landed ?? 0) >= 2 ? 'two signed' : clubWant(t, p) <= 0.5 ? 'no use' : 'could'
          r[why] = (r[why] ?? 0) + 1
        }
        const most = Math.max(...book.clubs.map((t: any) => t.room)) / 1e6
        last.set(id, { ask: a.salary, o: ratedOverall(p), line: `day ${os.faDay} ${ratedOverall(p).toFixed(0)} ${p.position} ${p.age}y ask ${(a.salary / 1e6).toFixed(1)}M x${a.years}, most room ${most.toFixed(1)}M, offers ${c.faLiveOffers(p, book).length}, decides day ${c.faDecisionDayFor(p)}, richest ${[...book.clubs].sort((x: any, y: any) => y.room - x.room).slice(0, 4).map((t: any) => `${(t.room / 1e6).toFixed(1)}M ${t.team.roster.length} men ${t.posture} landed ${t.landed ?? 0} want ${clubWant(t, p).toFixed(1)}`).join(' / ')} ${JSON.stringify(r)}` })
      }
    }
    if (c.phase === 'regularSeason' && shown !== c.year && last.size) {
      shown = c.year
      const at = new Map<string, string>(c.data.league.teams.flatMap((t: any) => [t, c.data.teams.get(t).affiliateId]).flatMap((t: any) => (c.data.teams.get(t)?.roster ?? []).map((id: string) => [id, c.data.teams.get(t).abbreviation])))
      const lost = [...last].filter(([id]) => !at.has(id))
      const paid = [...last].filter(([id]) => at.has(id)).map(([id, x]) => { const k = c.data.players.get(id).contract; return { one: k.yearsRemaining === 1, share: k.salary / x.ask, o: x.o, m: k.salary / 1e6 } })
      const cheap = paid.filter((x) => x.share < 0.7).sort((a, b) => a.share - b.share)
      console.log(`LATE ${seed} ${c.year}: ${last.size} men of 74+, ${lost.length} without a club; one-year deals ${paid.filter((x) => x.one).length}; under 70 % of the ask ${cheap.length}: ${cheap.map((x) => `${x.o.toFixed(0)} ${x.m.toFixed(1)}M (${(100 * x.share).toFixed(0)} %)`).join(', ')}`)
      for (const [, x] of lost) console.log('LATE   ' + x.line)
      last.clear()
    }
  } })
}, 3_600_000)
