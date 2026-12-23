/**
 * Season harness for staff deals (docs/STAFF-CONTRACTS.md): plays seasons of the fictional world and prints what the
 * staff costs, who came up, what was settled and how the other clubs' men moved. Runs only when asked:
 *
 *   SD_RUN=1 SD_SEED=2029 SD_POLICY=gm|agm|nothing SD_SEASONS=4 npx vitest run src/engine/career/staffDeals.harness.test.ts
 *   SD_OUT=<file> takes the report; SD_SAVES=<dir> also writes saves for the photo walk (scripts/dev/staff-deals-snap.mjs).
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = Number(process.env.SD_SEED ?? 2029)
const POLICY = process.env.SD_POLICY ?? 'gm'
const SEASONS = Number(process.env.SD_SEASONS ?? 4)
const SAVES = process.env.SD_SAVES ?? ''

describe.skipIf(!process.env.SD_RUN)('staff deals over seasons', () => {
  it('plays', () => {
    const data = generateFictionalWorld({ seed: SEED })
    const c: any = new Career(data, SEED, data.league.teams[4]!)
    const out: string[] = []
    const say = (s: string): void => { out.push(s) }
    const m = (n: number): string => `$${(n / 1e6).toFixed(2)}M`
    const save = (slot: string): void => {
      if (!SAVES) return
      mkdirSync(join(SAVES, 'saves'), { recursive: true })
      writeFileSync(join(SAVES, 'saves', `${slot}.json`), JSON.stringify(c.exportSnapshot(slot, new Date(0).toISOString())))
    }
    const wages = (): void => {
      const all = c.data.league.teams.map((t: string) => { const b = c.staffBill(t); return b.staff + b.coach }).sort((a: number, b: number) => a - b)
      const heads = c.data.league.teams.filter((t: string) => c.getTeamStaff(t).headCoach?.name).length
      const b = c.staffBill()
      say(`${c.year} wages: league low ${m(all[0])} median ${m(all[all.length >> 1])} high ${m(all.at(-1))}; ours coach ${m(b.coach)} rest ${m(b.staff)} owed ${m(b.owedStaff + b.owedCoach)} budget ${m(c.staffDesk.budget)}; head coaches ${heads}/${all.length}`)
      expect(heads).toBe(all.length)
    }
    if (POLICY === 'agm') c.setStaffDealsMode('agm')
    wages()
    let opened = -1
    let closed = -1
    let season = c.year
    let mails = 0
    const seen = new Set<string>()
    const step = (x: any): void => {
      for (const n of x.news) {
        if (n.action?.screen !== 'staffDeals' || seen.has(n.id)) continue
        seen.add(n.id)
        mails++
        say(`  MAIL ${n.speaker} (${n.speakerRole}): ${n.headline}\n    ${n.body.replace(/\n/g, '\n    ')}`)
      }
      if (x.staffWindowOpen() && opened !== x.year) {
        opened = x.year
        save(`staff-window-${x.year}`)
        const v = x.getStaffDeals()
        say(`  window ${x.year}: ${v.waiting} up`)
        for (const r of v.rows.filter((q: any) => q.talk)) {
          say(`   ${r.job} ${r.name} ${r.stars}* now ${r.pay} asks ${r.talk.ask}x${r.talk.years}${r.talk.suitor ? ` WANTED by ${r.talk.suitor}` : ''} | for: ${r.forHim.join(' ')} | against: ${r.against.join(' ')} | leans: ${r.leans.join(' ')} | agm: ${r.agm ?? '-'}`)
        }
        if (POLICY === 'gm') {
          let i = 0
          for (const r of v.rows.filter((q: any) => q.talk)) {
            i++
            const best = v.market[r.role]?.[0]
            if (i % 3 === 0 && r.role !== 'headCoach' && best) { say(`   replace ${r.name}: ${x.hireStaff(r.role, best.id, r.id).message}`); continue }
            let bid = Math.round(r.talk.ask * 0.88)
            for (let k = 0; k < 6; k++) {
              const a = x.offerStaffDeal(r.id, bid, r.talk.years)
              say(`   offer ${r.name} ${bid}: ${a.message}`)
              if (a.signed || !a.ok) break
              bid = k < 2 ? Math.round(bid * 1.03) : x.staffDesk.cases.find((q: any) => q.staffId === r.id).ask
            }
          }
          const extra = x.getStaffDeals().rows.find((r: any) => r.status === 'set' && r.role === 'scout' && r.canLetGo)
          if (extra) say(`   let go ${extra.name}: ${x.letStaffGo(extra.id).message}`)
        }
      }
      if (x.staffMovesLog && closed !== x.staffMovesLog.year) {
        closed = x.staffMovesLog.year
        const l = x.staffMovesLog
        say(`  July 1 ${closed}: other clubs ${l.left}/${l.men} left (${Math.round((l.left / l.men) * 100)}%), ${l.hiredFromMarket} seats filled off the market, ${JSON.stringify(l.byRole)}; pool ${x.staffDesk.market.length}; empty desks ${x.staffDesk.emptyDesks.length}`)
        save(`staff-july-${closed}`)
      }
      if (x.year !== season && x.seasonPhase === 'regularSeason') {
        season = x.year
        wages()
        const ts = x.getTeamStaff(x.userTeamId)
        say(`  opening ${season}: ${ts.assistantCoaches.length} assistants, ${ts.scouts.length} scouts, ${ts.physios.length} physios; ${x.getStaffDeals().rows.map((r: any) => `${r.job} ${r.term}`).join(', ')}`)
        expect(ts.assistantCoaches.length * ts.scouts.length * ts.physios.length).toBeGreaterThan(0)
        const ids: string[] = []
        for (const t of x.data.league.teams) {
          const q = x.getTeamStaff(t)
          const men = [q.headCoach, q.assistantGM, ...q.assistantCoaches, ...q.scouts, ...q.physios]
          for (const s of men) expect(s.contract, s.name).toBeTruthy()
          ids.push(...men.map((s: any) => s.id))
        }
        expect(new Set(ids).size).toBe(ids.length)
      }
    }
    try {
      runAutopilot(c, { seasons: SEASONS, source: 'staffDeals', onStep: step })
    } finally {
      say(`staff mails: ${mails} in ${SEASONS} seasons`)
      if (process.env.SD_OUT) writeFileSync(process.env.SD_OUT, out.join('\n'))
    }
  }, 3_600_000)
})
