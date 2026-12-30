/**
 * FREE-AGENT BIDS: how many clubs are really in on each man on July 1, what he signs for and when. Self-skips:
 *
 *   FB_RUN=1 [FB_SEEDS=7,2029,515] [FB_SEASONS=1] [FB_MOD_DB=<database.json>] vitest run src/engine/audit/faBids.harness.test.ts
 *
 * The first summer is the takeover's; each season after it adds one. A star should draw 8 to 12 clubs, a middling man
 * 2 to 5, many depth men one or none.
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, modCareerStartYear, validateModDatabase } from '@data'
import { Career } from '@engine/career/career'
import { runAutopilot } from '@engine/career/autopilot/autopilot'
import { askTerms, capFloorFor, capUsedFor } from '@engine/league/contracts'
import { faStature, type FaStature } from '@engine/league/faDecision'
import { ratedOverall } from '@engine/ratings/composites'

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
const q = (xs: number[], f: number): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? 0 }

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!process.env.FB_RUN)('free-agent bids', () => {
  it('reports the market', () => {
    const db = process.env.FB_MOD_DB
    for (const seed of (process.env.FB_SEEDS ?? '7,2029,515').split(',').map(Number)) {
      const mod = db && existsSync(db) ? validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))) : null
      const data = mod ? loadModDatabase(mod, { seed, startYear: modCareerStartYear(mod, 'offseason') }) : generateFictionalWorld({ seed })
      const career = new Career(data, seed, data.league.teams[3]!)
      const c = career as any
      career.startAtOffseason()
      const open = new Map<number, Map<string, { ask: number; tier: FaStature; bids: number; ovr: number }>>()
      const signed: Array<{ year: number; id: string; day: number; salary: number; years: number }> = []
      const shape = c.shapeAiDeals.bind(c)
      const snap = (): void => {
        if (c.phase !== 'offseason' || c.offseason?.stage !== 'freeAgency' || open.has(c.year)) return
        const m = new Map<string, { ask: number; tier: FaStature; bids: number; ovr: number }>()
        const book = c.faBook()
        for (const id of c.faPool) {
          const p = c.data.players.get(id)
          if (!p) continue
          const ask = askTerms(p, c.year).salary
          m.set(id as string, { ask, tier: faStature(ask, c.userTeam.finances.salaryCap), bids: c.faLiveOffers(p, book).length, ovr: ratedOverall(p) })
        }
        open.set(c.year, m)
      }
      c.shapeAiDeals = (signings: any[]): void => {
        if (c.phase === 'offseason' && c.offseason?.stage === 'freeAgency') {
          for (const s of signings) signed.push({ year: c.year, id: s.playerId, day: c.offseason.faDay, salary: s.salary, years: s.years })
        }
        shape(signings)
      }
      const ends = new Map<number, string>()
      const opening = (): void => {
        if (c.phase !== 'regularSeason' || ends.has(c.year)) return
        // the good men of the summer who are on no club of the league now: what they asked, who bid, where they are
        const nhl = new Set(c.data.league.teams.flatMap((t: any) => c.data.teams.get(t).roster))
        const good = [...(open.get(c.year - 1) ?? open.get(c.year) ?? new Map()).entries()].filter(([, v]) => v.ovr >= 73)
        const lost = good.filter(([id]) => !nhl.has(id))
        // ... and the good men on the market now, whenever they came to it
        for (const id of c.faPool) {
          const p = c.data.players.get(id)
          if (!p || ratedOverall(p) < 73) continue
          const v = (open.get(c.year - 1) ?? open.get(c.year))?.get(id as string)
          const news = (c.news as any[]).filter((n) => `${n.headline} ${n.body}`.includes(p.name)).slice(-4).map((n) => `${n.day ?? ''} ${n.headline}`)
          console.log(`[FB]     UNSIGNED ${ratedOverall(p).toFixed(0)} ${p.position} age ${p.age} pot ${p.potential ?? '?'} ask ${(askTerms(p, c.year).salary / 1e6).toFixed(2)}M ${v ? `in the class, bids ${v.bids}` : 'not in the July class'} rights ${p.rightsTeamId ?? '-'} contract ${JSON.stringify(p.contract)} | ${news.join(' ; ')}`)
        }
        console.log(`[FB] seed ${seed} ${c.year}: ${good.length} men of 73+ in the class, ${lost.length} on no club at opening`)
        for (const [id, v] of lost) {
          const p = c.data.players.get(id), at = [...c.data.teams.values()].find((t: any) => t.roster.includes(id)) as any
          console.log(`[FB]     ${v.ovr.toFixed(0)} ${p?.position} age ${p?.age ?? '?'} ask ${(v.ask / 1e6).toFixed(2)}M ${v.tier} bids ${v.bids} -> ${at ? `${at.name} (${at.leagueId ?? at.league ?? ''})` : c.faPool.includes(id) ? 'unsigned' : 'gone'}`)
        }
        const clubs = c.data.league.teams.filter((t: any) => t !== c.userTeamId).map((t: any) => c.data.teams.get(t))
        const used = clubs.map((t: any) => capUsedFor(t, c.data.players) / t.finances.salaryCap)
        const under = clubs.filter((t: any) => capUsedFor(t, c.data.players) < capFloorFor(t.finances.salaryCap)).length
        const left = c.faPool.map((id: any) => c.data.players.get(id)).filter(Boolean).map((p: any) => ratedOverall(p)).sort((a: number, b: number) => b - a)
        ends.set(c.year, `cap used mean ${(100 * mean(used)).toFixed(1)}% low ${(100 * Math.min(...used)).toFixed(1)}% under floor ${under}; rosters ${Math.min(...clubs.map((t: any) => t.roster.length))}-${Math.max(...clubs.map((t: any) => t.roster.length))}; best unsigned ${left.slice(0, 8).map((x: number) => x.toFixed(0)).join(' ')}`)
      }
      runAutopilot(career, { seasons: Number(process.env.FB_SEASONS ?? 1), source: 'faBids', onStep: () => { snap(); opening() } })
      for (let i = 0; i < 150 && !(c.phase === 'regularSeason' && !ends.has(c.year)) && ends.size === 0; i++) {
        snap()
        if (c.phase === 'offseason') { if (career.getDashboard().draftPending) career.autoDraft(); else career.advanceOffseason() } else career.advanceDay()
      }
      opening()
      for (const [year, m] of open) {
        console.log(`[FB] seed ${seed} summer ${year + 1} class ${m.size}`)
        const all = [...m.entries()].sort((a, b) => b[1].ask - a[1].ask)
        console.log(`[FB]   top ten bids: ${all.slice(0, 10).map(([, v]) => v.bids).join(' ')}`)
        for (const tier of ['top', 'middle', 'depth'] as const) {
          const men = all.filter(([, v]) => v.tier === tier)
          const b = men.map(([, v]) => v.bids)
          const s = men.flatMap(([id, v]) => signed.filter((x) => x.year === year && x.id === id).map((x) => ({ ...x, r: x.salary / v.ask })))
          console.log(`[FB]   ${tier.padEnd(6)} n ${men.length} bids min ${Math.min(...b)} med ${q(b, 0.5)} p90 ${q(b, 0.9)} max ${Math.max(...b)} none ${b.filter((x) => x === 0).length} | signed by AI in July ${s.length} price/ask ${mean(s.map((x) => x.r)).toFixed(3)} (max ${Math.max(0, ...s.map((x) => x.r)).toFixed(2)}) years ${mean(s.map((x) => x.years)).toFixed(2)} day mean ${mean(s.map((x) => x.day)).toFixed(1)} p90 ${q(s.map((x) => x.day), 0.9)}`)
        }
        console.log(`[FB]   opening night: ${ends.get(year + 1) ?? [...ends.values()][0] ?? '-'}`)
      }
      expect(open.size).toBeGreaterThan(0)
    }
  }, 7_200_000)
})
