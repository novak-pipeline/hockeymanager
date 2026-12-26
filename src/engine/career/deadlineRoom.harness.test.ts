/**
 * DEADLINE ROOM HARNESS — how many real questions a deadline day asks, how often
 * the answer changed anything, and every line spoken, over several seeds on the
 * fictional league. Excluded from the normal suite (it sims seasons):
 *   DR_RUN=1 DR_SEEDS=6 node vitest.mjs run src/engine/career/deadlineRoom.harness.test.ts
 * DR_OUT=<file> writes the transcript.
 * DR_SAVE=<dir> instead writes saves parked at 8:00 AM on deadline day, one
 * user-data folder per seed in DR_SEED_LIST (plus DR_YEAR2=1: the next year's,
 * with last year's calls on the desk; DR_CLUB=<n> picks the club), for scripts/dev/deadline-snap.mjs.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import type { RoomChoice } from './deadlineRoom'

/** 'pay' is no answer on the page: the GM opens the package on the trade desk and sends it. */
const take = (c: Career, choice: RoomChoice): { ok: boolean; message?: string } => {
  const q = c.getDeadlineDay()!.room!.question!
  if (choice !== 'pay') return c.answerDeadlineQuestion(q.id, choice)
  const give = q.packages?.[0]?.give
  const r = give && c.proposeTrade({ partnerTeamId: q.teamId, givePlayerIds: give.playerIds, givePickIds: give.pickIds, receivePlayerIds: [q.playerId], receivePickIds: [] } as never)
  return { ok: r?.verdict === 'accept', ...(r ? { message: r.message } : {}) }
}

describe.runIf(process.env.DR_RUN === '1')('deadline room measurement', () => {
  it('walks deadline days and counts', () => {
    const out: string[] = []
    const n = Number(process.env.DR_SEEDS ?? 6)
    const per: number[] = []
    const kinds: Record<string, number> = {}
    const did: Record<string, number> = {}
    let branched = 0, changed = 0, changedClub = 0
    let answered = 0, landed = 0, moved = 0, results = 0, laterNews = 0, quiet = 0, blocks = 0
    const sizes = [0, 0, 0, 0]
    const airKinds: Record<string, number> = {}
    for (let s = 0; s < n; s++) {
      const seed = 5100 + s * 37
      const data = generateLeague({ seed })
      const c = new Career(data, seed, data.league.teams[(s * 5) % data.league.teams.length]!)
      for (let g = 0; g < 400 && c.getDeadlineDay() === null; g++) if (!c.advanceDay()) break
      out.push(`\n##### seed ${seed}: ${c.getDeadlineDay()?.stance}`)
      const t0 = Date.now()
      for (let g = 0; g < 60; g++) {
        const d = c.getDeadlineDay()!
        blocks++
        if (d.broadcast!.quiet) quiet++
        const q = d.room!.question
        if (q) {
          out.push(`\n[${q.label}] ${q.kind.toUpperCase()}: ${q.headline}\n   facts: ${q.facts.join(' | ')}`)
          for (const t of q.takes) out.push(`   ${t.stance === 'for' ? '+' : '-'} ${t.name} (${t.title}): ${t.text}${t.biasNote ? ` {${t.biasNote}}` : ''}`)
          for (const o of q.options) out.push(`   > ${o.label} | up: ${o.stake} | then: ${o.result}`)
          // Branch the day on every answer: does the club, or its phone, end up different?
          const snap = c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
          const ends = q.options.map((o) => {
            const b = Career.fromSnapshot(structuredClone(snap))
            take(b, o.id)
            let seen = 0
            for (let k = 0; k < 20 && !b.getDeadlineDay()!.clock!.closed; k++) { b.advanceDeadlineClock('block'); const v = b.getDeadlineDay()!; seen += v.incoming.filter((x) => JSON.stringify(x).includes(q.playerId)).length + (v.warnings ?? []).length }
            const i = b as unknown as { userTeam: { roster: string[] }; picks: Array<{ ownerTeamId: string; originalTeamId: string; year: number; round: number }>; userTeamId: string }
            return JSON.stringify([[...i.userTeam.roster].sort(), i.picks.filter((k) => k.ownerTeamId === i.userTeamId).map((k) => `${k.year}${k.round}${k.originalTeamId}`).sort(), seen])
          })
          branched++
          if (new Set(ends).size > 1) changed++
          if (new Set(ends.map((e) => JSON.stringify(JSON.parse(e).slice(0, 2)))).size > 1) changedClub++
          kinds[q.kind] = (kinds[q.kind] ?? 0) + 1
          const pick = (s + g) % q.options.length
          const choice = q.options[process.env.DR_FIRST ? 0 : pick]!.id as RoomChoice
          const r = take(c, choice)
          answered++
          if (r.ok) landed++
          out.push(`   GM: ${choice} -> ${r.ok ? 'ok' : `NO: ${r.message}`}`)
          for (const x of c.getDeadlineDay()!.room!.past[0]?.reactions ?? []) out.push(`   ~ ${x.name}: ${x.text}`)
        }
        if (d.clock!.closed) break
        c.advanceDeadlineClock('block')
      }
      const end = c.getDeadlineDay()!
      per.push(end.room!.past.length)
      for (const q of end.room!.past) if (q.result) { results++; out.push(`   = [${q.result.minute}] ${q.result.name}: ${q.result.text}`) }
      for (const d of end.broadcast!.deals) sizes[d.size]!++
      for (const r of [...end.broadcast!.reports].reverse()) { airKinds[r.kind] = (airKinds[r.kind] ?? 0) + 1; out.push(`   ON AIR ${r.label} ${r.insiderId}: ${r.text}`) }
      for (const d of end.broadcast!.deals) out.push(`   DEAL ${d.label} s${d.size} ${d.a.teamAbbr}->${d.b.teamAbbr} ${d.a.gave.map((x) => x.name)} ${d.a.picks} for ${d.b.gave.map((x) => x.name)} ${d.b.picks} :: ${d.why ?? ''} ${d.note ?? ''}${d.b.gave.length + d.b.picks.length === 0 ? ` [${end.feed.find((f) => f.when === d.label && f.text.includes(d.a.gave[0]?.name ?? '-'))?.text}]` : ''}`)
      const ms = Date.now() - t0
      const bets = (c as unknown as { deadlineBets: Array<{ did: string; status: string }> }).deadlineBets
      for (const b of bets) { did[b.did] = (did[b.did] ?? 0) + 1; if (b.did === 'bought' || b.did === 'sold') moved++ }
      for (let g = 0; g < 60; g++) { c.advanceDay() }
      const news = c.getInbox().items.filter((x) => x.headline.startsWith('Your deadline call'))
      laterNews += news.length
      for (const x of news) out.push(`   INBOX d${x.day} ${x.headline}\n      ${x.body.replace(/\n+/g, '\n      ')}`)
      out.push(`   (${ms} ms for the day)`)
    }
    out.push('', JSON.stringify({ per, branched, changed, changedClub, kinds, answered, landed, moved, results, laterNews, did, sizes, airKinds, quietBlocks: `${quiet}/${blocks}` }))
    if (process.env.DR_OUT) writeFileSync(process.env.DR_OUT, out.join('\n'))
    console.log(out[out.length - 1])
    expect(per.length).toBe(n)
  }, 1_800_000)
})

describe.runIf(!!process.env.DR_SAVE)('deadline saves for the photo walk', () => {
  it('parks fresh fictional careers at the deadline', () => {
    const toDeadline = (c: Career): boolean => {
      for (let g = 0; g < 700; g++) { if (c.getDeadlineDay() !== null) return true; c.advanceDay() }
      return false
    }
    const save = (c: Career, name: string): void => {
      const dir = `${process.env.DR_SAVE}/${name}/saves`
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${dir}/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', '2026-07-02T00:00:00.000Z')))
    }
    for (const seed of (process.env.DR_SEED_LIST ?? '5137').split(',').map(Number)) {
      const data = generateLeague({ seed })
      const c = new Career(data, seed, data.league.teams[Number(process.env.DR_CLUB ?? (((seed - 5100) / 37) * 5) % data.league.teams.length)]!)
      expect(toDeadline(c)).toBe(true)
      save(c, String(seed))
      if (process.env.DR_YEAR2 !== '1') continue
      while (!c.getDeadlineDay()!.clock!.closed) {
        const q = c.getDeadlineDay()!.room!.question
        if (q) take(c, q.options[0]!.id)
        c.advanceDeadlineClock('block')
      }
      runAutopilot(c, { seasons: 1, source: 'deadlineRoom' })
      expect(toDeadline(c)).toBe(true)
      console.log('year two', JSON.stringify(c.getDeadlineDay()!.room!.before))
      save(c, `${seed}-year2`)
    }
  }, 1_800_000)
})
