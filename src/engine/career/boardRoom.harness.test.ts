/**
 * BOARD ROOM HARNESS: seasons on autopilot with one way of answering the owner,
 * for the firing rate, his confidence and patience, and every word said in the
 * September meeting and the April review. Excluded from the normal suite:
 *   BR_RUN=1 BR_SEEDS=3 BR_SEASONS=3 BR_POLICY=agm,accept,more,patience BR_OUT=<file> \
 *     node vitest.mjs run src/engine/career/boardRoom.harness.test.ts
 * BR_SEED0 (6100) first seed. A policy with a case (acceptCase, moneyCase, patienceCase) puts two cards down.
 * BR_MOD=<database.json> real rosters; BR_SAVE=<dir> parks a save on every meeting for the photo walk.
 * Each option is also compared with its neighbours: one that changes nothing is counted as dead.
 * A policy answers the same way each year; "agm" sends the AGM.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { resolveBoardMeeting, defaultChoices, type BoardMeetingFacts } from './boardMeeting'

const POLICY: Record<string, Record<string, string>> = {
  accept: { objective: 'accept', direction: 'balance' },
  more: { objective: 'promiseMore', direction: 'now' },
  patience: { objective: 'askPatience', direction: 'youth' },
  acceptCase: { objective: 'accept', direction: 'balance' },
  moneyCase: { objective: 'promiseMoney', direction: 'now' },
  patienceCase: { objective: 'askPatience', direction: 'youth' },
}
const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-')

describe.runIf(process.env.BR_RUN === '1')('board room measurement', () => {
  it('walks seasons', () => {
    const out: string[] = []
    const table: string[] = []
    const seeds = Number(process.env.BR_SEEDS ?? 3)
    const seasons = Number(process.env.BR_SEASONS ?? 3)
    const seed0 = Number(process.env.BR_SEED0 ?? 6100)
    for (const policy of (process.env.BR_POLICY ?? 'agm,accept,more,patience').split(',')) {
      const conf: number[] = [], pat: number[] = [], confAfter: number[] = [], patAfter: number[] = []
      let fired = 0, played = 0, meetings = 0, reviews = 0, met = 0, missed = 0, options = 0, dead = 0, cards = 0, landed = 0, asked = 0, granted = 0
      for (let s = 0; s < seeds; s++) {
        const seed = seed0 + s * 41
        const data = process.env.BR_MOD ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.BR_MOD, 'utf8'))), { seed }) : generateLeague({ seed })
        const c = new Career(data, seed, data.league.teams[(s * 11 + seed) % data.league.teams.length]!)
        const board = (): { confidence: number; patience: number } => (c as unknown as { boardState: { confidence: number; patience: number } }).boardState
        out.push(`\n##### ${policy} seed ${seed}`)
        const park = (what: string): void => {
          if (!process.env.BR_SAVE) return
          const dir = `${process.env.BR_SAVE}/${process.env.BR_MOD ? 'mod' : 'fic'}-${policy}-${what}-${c.year}/saves`
          mkdirSync(dir, { recursive: true })
          writeFileSync(`${dir}/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', '2026-07-02T00:00:00.000Z')))
        }
        if (c.getDashboard().boardMeetingPending) park('first')
        const t = runAutopilot(c, {
          seasons, source: 'boardRoom',
          onStep: () => {
            const m = policy === 'agm' ? null : c.getBoardMeeting()
            if (m) {
              meetings++
              if (c.getDashboard().boardMeetingPending) park('sept')
              out.push(`\n=== September ${m.year}, owner ${m.cast[0]!.name}, confidence ${Math.round(board().confidence)} patience ${Math.round(board().patience)}`)
              for (const l of m.opening) out.push(`   ${l.speakerId}: ${l.text}`)
              for (const a of m.agenda) {
                out.push(` [${a.id}] ${a.title}`)
                for (const l of a.intro) out.push(`   ${l.speakerId}: ${l.text}`)
                for (const o of a.options) out.push(`   > ${o.label} (${o.detail})`)
              }
              const choices: Record<string, string> = {}
              for (const a of m.agenda) {
                const want = POLICY[policy]![a.id]
                choices[a.id] = a.options.find((o) => o.id === want)?.id ?? a.options[(m.year + s) % a.options.length]!.id
              }
              const room = m.room!
              cards += room.cards.length
              if (policy.endsWith('Case')) {
                const put = [...room.cards].sort((x, y) => Number(y.time) - Number(x.time)).slice(0, 2)
                choices['evidence'] = put.map((x) => x.id).join(',')
                landed += put.filter((x) => x.lands).length
              }
              if (room.recall) out.push(`   * owner: ${room.recall}`)
              out.push(`   * ${room.mood} need ${room.need}; book ${room.book.map((b) => `${b.date} ${b.said} ${b.kept ?? 'open'}`).join(' | ')}`)
              for (const x of room.cards) out.push(`   [card ${x.id}] ${x.fact} ${x.before ?? ''} -> ${x.lands ? 'LANDS' : 'flat'}: ${x.reply}`)
              out.push(`   heard: ${Object.values(room.heard).join(' / ')}`)
              for (const a of room.asks) {
                out.push(`   ## ${a.title} | ${a.ownerAsks ?? a.why}`)
                for (const t of a.takes) out.push(`     ${t.name} (${t.title}, ${a.sides[t.stance === 'for' ? 0 : 1]}): ${t.text}  [pushed] ${a.more[t.speakerId]}`)
                for (const o of a.options) out.push(`     > ${o.label} | up: ${o.stake} | then: ${o.result} | he says: ${a.says[o.id] ?? `${a.says['granted']} / ${a.says['refused']}`}`)
              }
              // Does each answer do something its neighbours do not?
              const facts = (c as unknown as { boardMeetingFacts(): BoardMeetingFacts }).boardMeetingFacts()
              for (const a of m.agenda) {
                const seen = new Map<string, number>()
                for (const o of a.options) {
                  const { closingLines: _w, summary: _s, ...fx } = resolveBoardMeeting(m, facts, { ...defaultChoices(m), [a.id]: o.id })
                  const k = JSON.stringify([fx, a.id === 'wc-invest' ? o.id : ''])
                  seen.set(k, (seen.get(k) ?? 0) + 1)
                  options++
                }
                for (const n of seen.values()) if (n > 1) dead += n
              }
              if (choices['objective'] === 'askPatience') asked++
              const r = c.submitBoardMeeting(choices)
              if ((c as unknown as { boardMemory: Array<{ granted?: boolean }> }).boardMemory.slice(-1)[0]?.granted) granted++
              for (const l of r.lines) out.push(`   ~ ${l.speakerId}: ${l.text}`)
              confAfter.push(board().confidence); patAfter.push(board().patience)
            }
            const v = c.getSeasonReview()
            if (v) {
              reviews++
              park('april')
              conf.push(board().confidence); pat.push(board().patience)
              out.push(`\n=== April ${v.year}, confidence ${Math.round(board().confidence)} patience ${Math.round(board().patience)}`)
              for (const l of v.opening) out.push(`   ${l.speakerId}: ${l.text}`)
              const sp = v.spring!
              for (const b of sp.book) out.push(`   * ${b.date}: ${b.said} ${b.kept}`)
              for (const t of [...sp.settled, ...sp.ask.takes]) out.push(`   ${t.name} (${t.title}): ${t.text}`)
              for (const o of v.agenda[0]!.options) out.push(`   > ${o.label} (${o.detail})`)
              if (policy !== 'agm') for (const l of c.submitSeasonReview(v.agenda[0]!.options[0]!.id).lines) out.push(`   ~ ${l.speakerId}: ${l.text}`)
              else c.submitSeasonReview('')
            }
          },
        })
        fired += t.summary.firings
        played += t.meta.seasonsPlayed
        for (const e of (c as unknown as { chronicle: { events: Array<{ kind: string; details?: { resolved?: string }; headline: string; userInvolved?: boolean }> } }).chronicle.events) {
          if (e.kind !== 'promise' || !e.userInvolved || !e.headline.startsWith('Board-room')) continue
          if (e.details?.resolved === 'met') met++
          if (e.details?.resolved === 'missed') missed++
        }
      }
      table.push(`${policy}: seasons ${played}, fired ${fired}, meetings ${meetings}, reviews ${reviews}, after September conf ${avg(confAfter)} patience ${avg(patAfter)}, at the review conf ${avg(conf)} patience ${avg(pat)}, promises kept ${met} missed ${missed}, options ${options} dead ${dead}, cards a meeting ${meetings ? (cards / meetings).toFixed(1) : '-'}, landed ${landed}, time asked ${asked} granted ${granted}`)
    }
    out.push('', ...table)
    if (process.env.BR_OUT) writeFileSync(process.env.BR_OUT, out.join('\n'))
    console.log(table.join('\n'))
    expect(table.length).toBeGreaterThan(0)
  }, 5_400_000)
})
