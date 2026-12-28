/**
 * WHAT THE CLUB ADVISER IS WORTH (docs/handoff/RETIREES-TO-STAFF.md): plays the same seasons with him and without him, and
 * counts his jobs, what they moved and by how much. Runs only when asked:
 *
 *   AD_RUN=1 AD_SAVE=<gzip JSON of a career whose club has a legend> AD_SEASONS=3 AD_OUT=<file> [AD_KEEP=<file: a save with him at work>] [AD_ONLY=1: skip the arm without him] \
 *     npx vitest run src/engine/career/adviser.harness.test.ts
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { asPlayerId, type Player } from '@domain'
import { ADVISER_DEV, ADVISER_EDGE } from '@engine/league/adviser'
import { askTerms } from '@engine/league/contracts'
import { developmentCohort, runDevSeason } from '@engine/audit/leverDevLab'
import { overall } from '@engine/ratings/composites'
import { runAutopilot } from './autopilot/autopilot'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEASONS = Number(process.env.AD_SEASONS ?? 3)
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)
const of = (p: Player): number => overall(p.composites, p.position)

describe.skipIf(!process.env.AD_RUN)('the club adviser over seasons', () => {
  it('counts', () => {
    const load = (): any => Career.fromSnapshot(JSON.parse(gunzipSync(readFileSync(process.env.AD_SAVE!)).toString('utf8')))
    const out: string[] = []
    const say = (s: string): void => { out.push(s); if (process.env.AD_OUT) writeFileSync(process.env.AD_OUT, out.join('\n')) }

    /* a season and its summer on the league's own young men, the same dice: nobody, him, a mentor */
    for (const kind of ['nhl', 'prospects'] as const) {
      const men = developmentCohort(99, kind)
      const arm = (devModifier: number): number => mean([1, 2, 3, 4, 5, 6].map((s) => runDevSeason(men, { devModifier }, 4000 + s).ovrGain))
      const none = arm(1)
      say(`development, ${men.size} men under 24 (${kind}), six runs, overall points in a year: alone ${none.toFixed(3)}, with him +${(arm(ADVISER_DEV) - none).toFixed(3)}, with a mentor +${(arm(1.08) - none).toFixed(3)}`)
    }

    /* how often it works: the first man on each list against the last, two legends' worth of dice, no days played */
    for (const who of ['himself', 'a poor talker'] as const) {
      const c = load()
      const m = c.getTeamStaffView().adviserMen?.[0]
      if (!m) break
      c.staffDesk.budget += 200_000
      c.hireAdviser(m.playerId)
      c.phase = 'regularSeason'
      const a = c.data.players.get(asPlayerId(m.playerId))
      if (who !== 'himself') { a.leadership = 35; a.personality.temperament = 5; a.personality.professionalism = 7 }
      // Give the quiet word somebody to be had with.
      c.userTeam.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p.age >= 27).forEach((p: any) => { p.moraleMemory = [{ kind: 'scratched', weight: -6, peak: -6, count: 1, date: '', year: c.year, day: 1, note: 'x' }] })
      const seed = c.seed
      const total = { first: [0, 0], last: [0, 0] }
      let told = 0
      let failed = 0
      const samples: string[] = []
      for (const kind of ['kid', 'talk', 'word'] as const) {
        const list = c.adviserMenFor(kind, a, c.adviser).men
        for (const end of ['first', 'last'] as const) {
          const man = end === 'first' ? list[0] : list[list.length - 1]
          if (!man) continue
          let ok = 0
          for (let n = 0; n < 150; n++) {
            c.seed = seed + n * 7919
            c.adviser.done = []
            delete c.adviser.now
            const mood = structuredClone(c.data.players.get(asPlayerId(man.playerId)).moraleMemory)
            if (!c.giveAdviserJob(kind, man.playerId).ok) throw new Error('no job')
            if (c.adviser.now) { const day = c.currentDay; c.currentDay = c.adviser.now.until; c.tickAdviser(); c.currentDay = day }
            c.data.players.get(asPlayerId(man.playerId)).moraleMemory = mood
            const d = c.adviser.done[0]
            if (d.works) ok++
            else { failed++; if (kind === 'word' || c.adviserBringsBack(kind, c.data.players.get(asPlayerId(man.playerId)), c.ownOrgIds().has(man.playerId), c.adviserReads(a).sense < 0.3)) told++ }
            if (n < 6 && !d.works && samples.length < 12) samples.push(d.text)
          }
          total[end][0]! += ok
          total[end][1]! += 150
          say(`  ${who}, ${kind}, ${end} on the list (${(man.reasons ?? []).map((r: any) => r.key).join(', ') || 'no reason'}): ${ok} of 150`)
        }
      }
      say(`${who}: best match ${total.first[0]} of ${total.first[1]}, worst ${total.last[0]} of ${total.last[1]}; ${told} of ${failed} failures still told the GM something`)
      samples.forEach((x) => say(`    ${x}`))
    }

    const play = (withHim: boolean): void => {
      let c = load()
      const y0 = c.year
      const start = new Map<string, number>()
      const grew: number[] = []
      const tally: Record<string, number> = {}
      const bump = (k: string): void => { tally[k] = (tally[k] ?? 0) + 1 }
      const market = { men: 0, tied: 0, offers: 0, flips: 0 }
      const seen = new Set<string>()
      let marketYear = 0
      let kept = false
      let asked = ''
      runAutopilot(c, {
        seasons: SEASONS, source: 'adviser',
        onStep: (x: any) => {
          c = x
          for (const id of c.ownOrgIds()) { const p = c.data.players.get(asPlayerId(id)); if (p && p.age <= 23 && !start.has(id)) start.set(id, of(p)) }
          if (!withHim) return
          if (!c.adviser) {
            for (const m of c.getTeamStaffView().adviserMen ?? []) { c.staffDesk.budget += 200_000; const r = c.hireAdviser(m.playerId); say(`  ${c.todayISO()} call: ${r.message}`); if (r.ok) break }
            if (!c.adviser) return
          }
          if (c.adviser.through === c.year && c.adviser.askedYear !== c.year && c.currentDay > 100) say(`  ${c.todayISO()} asked to stay: ${c.askAdviserToStay().message}`)
          // How often his word with a free agent would turn a choice, at a fair price and a little either side of it.
          if (c.offseason?.stage === 'freeAgency' && marketYear !== c.year && c.faPool.length > 20) {
            marketYear = c.year
            const a = c.data.players.get(c.adviser.playerId)
            const book = c.faBook()
            const edge = c.faUserEdge
            for (const id of c.faPool) {
              const p = c.data.players.get(id)
              market.men++
              if (!c.adviserTie(a, p)) continue
              market.tied++
              const ask = askTerms(p, c.year)
              for (const k of [0.95, 1, 1.05]) {
                const first = (): boolean => { const r = c.faUserChoice(p, { salary: Math.round(ask.salary * k), years: ask.years }, book); return r.field.every((f: any) => f.utility <= r.user.utility) }
                const was = first()
                c.faUserEdge = function (q: Player) { return Math.min(0.04, edge.call(this, q) + ADVISER_EDGE) }
                const now = first()
                delete c.faUserEdge
                market.offers++
                if (was !== now) market.flips++
              }
            }
          }
          const today = c.todayISO()
          if (today === asked) return // once a day is enough
          asked = today
          const v = c.getTeamStaffView().adviser
          if (!v || v.now || v.left <= 0) return
          // One of each if there is one, the young player last.
          for (const kind of ['word', 'talk', 'kid'] as const) {
            const done = c.adviser.done.some((d: any) => d.kind === kind && d.year === c.year)
            const j = v.jobs.find((q: any) => q.kind === kind)
            if (done || !j || j.shut || j.men.length === 0) continue
            c.giveAdviserJob(kind, j.men[0].playerId)
            if (kind === 'kid' && !kept && process.env.AD_KEEP && c.adviser.done.length >= 2) {
              kept = true
              writeFileSync(process.env.AD_KEEP, gzipSync(JSON.stringify(c.exportSnapshot('adviser', new Date(0).toISOString()))))
            }
            return
          }
        },
      } as any)
      for (const [id, was] of start) { const p = c.data.players.get(asPlayerId(id)); if (p) grew.push(of(p) - was) }
      for (const n of c.news ?? []) if (n.speakerRole === 'Club adviser' && !seen.has(n.id)) { seen.add(n.id); bump('reports') }
      for (const d of c.adviser?.done ?? []) { bump(`${d.kind} ${d.cut ? 'cut short' : d.works ? 'worked' : 'failed'}`); say(`  ${d.dateISO} ${d.kind} ${d.works ? 'yes' : 'no'}: ${d.text}`) }
      say(`${withHim ? 'WITH' : 'WITHOUT'} him, ${y0} to ${c.year}: ${grew.length} young men in the system grew ${mean(grew).toFixed(2)} on average; payroll ${(c.userCapUsed() / 1e6).toFixed(1)}M; staff ${c.staffBill().staff}`)
      if (withHim) say(`  jobs ${JSON.stringify(tally)}; free agents seen ${market.men}, with something in common ${market.tied}, offers tried ${market.offers}, choices his word turns ${market.flips}`)
    }
    {
      const c = load()
      const a = c.data.players.get(asPlayerId((c.getTeamStaffView().adviserMen ?? [])[0]?.playerId ?? ''))
      if (a) { c.staffDesk.budget += 200_000; c.hireAdviser(a.id) }
      const t = Date.now()
      for (let i = 0; i < 5; i++) c.adviserView()
      say(`the Staff page block takes ${((Date.now() - t) / 5).toFixed(0)} ms`)
    }
    if (SEASONS > 0) { play(true); if (!process.env.AD_ONLY) play(false) }
    expect(out.length).toBeGreaterThan(2)
  }, 7_200_000)
})
