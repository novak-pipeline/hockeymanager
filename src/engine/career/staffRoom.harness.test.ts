/**
 * STAFF ROOM HARNESS: how often the regular staff meeting convenes in a season,
 * what it asks, whether each answer changed the club (both are replayed from the
 * same save, and read again a week later), and every line spoken. Fictional
 * league. Excluded from the normal suite (it sims seasons):
 *   SR_RUN=1 SR_SEEDS=2 node vitest.mjs run src/engine/career/staffRoom.harness.test.ts
 * SR_SEED0 (6100) first seed · SR_SEASONS (1) · SR_MODE onDemand|weekly|delegate · SR_BRANCH=0 skips
 * the replay · SR_OUT=<file> transcript. SR_SAVE=<dir> instead parks saves on meetings for
 * scripts/dev/staff-meeting-snap.mjs.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import type { StaffCall } from './staffRoom'

/** What an answer can move, as the club stands. */
function clubNow(c: Career): string {
  const i = c as unknown as {
    userTeam: { roster: string[]; tactics: unknown; affiliateId?: string; lines: { forwards: string[][]; defensePairs: string[][]; goalies: string[]; powerPlayUnits: string[][] } }
    practiceState: { perPlayerFocus: unknown }; data: { players: Map<string, { resting?: boolean }> }
  }
  const t = i.userTeam
  return JSON.stringify([[...t.roster].sort(), t.lines.forwards.map((l) => [...l].sort()), t.lines.defensePairs.map((l) => [...l].sort()), t.lines.goalies, [...(t.lines.powerPlayUnits[0] ?? [])].sort(), t.tactics, i.practiceState.perPlayerFocus, t.roster.filter((id) => i.data.players.get(id)?.resting)])
}
const callsOf = (c: Career): StaffCall[] => (c as unknown as { staffCalls: StaffCall[] }).staffCalls

describe.runIf(process.env.SR_RUN === '1')('staff room measurement', () => {
  it('walks seasons and counts', () => {
    const out: string[] = []
    const n = Number(process.env.SR_SEEDS ?? 2)
    const seed0 = Number(process.env.SR_SEED0 ?? 6100)
    const seasons = Number(process.env.SR_SEASONS ?? 1)
    const branch = process.env.SR_BRANCH !== '0'
    const per: number[] = []
    const kinds: Record<string, number> = {}
    const dead: string[] = []
    const refused: string[] = []
    const verdicts: Record<string, number> = {}
    let asked = 0, changed = 0, heldWeek = 0, weekRead = 0, landed = 0, payoffs = 0, reads = 0, leans = 0, splitSame = 0
    const stand: Record<string, number> = {}
    for (let s = 0; s < n; s++) {
      const seed = seed0 + s * 41
      const data = generateLeague({ seed })
      const c = new Career(data, seed, data.league.teams[(s * 7 + seed) % data.league.teams.length]!)
      const mode = process.env.SR_MODE as 'weekly' | 'onDemand' | 'delegate' | undefined
      if (mode) c.setStaffMeetingMode(mode)
      for (let y = 0; y < seasons; y++) {
        if (y > 0) runAutopilot(c, { seasons: 1, source: 'staffRoom' })
        let meetings = 0
        out.push(`\n##### seed ${seed} season ${y + 1}`)
        for (let g = 0; g < 320; g++) {
          const v = c.getStaffMeeting()
          if (v && v.proposals.some((p) => p.ask)) {
            meetings++
            out.push(`\n=== meeting ${meetings}, day ${v.day}: ${v.opening}`)
            for (const p of v.payoffs ?? []) { payoffs++; out.push(`   BACK [${p.verdict}] ${p.title}: ${p.text}`); for (const l of p.lines) out.push(`      ${l.name}: ${l.text}`) }
            for (const p of v.people ?? []) for (const r of p.reads) { reads++; out.push(`   READ ${p.name} (${p.right}-${p.wrong}): ${r}`) }
            for (const p of v.proposals) {
              if (!p.ask) { out.push(`   INFO ${p.title}: ${p.intro.join(' ')} [${(p.facts ?? []).join(' | ')}]`); continue }
              asked++
              kinds[p.ask.kind] = (kinds[p.ask.kind] ?? 0) + 1
              out.push(`\n [${p.ask.kind}] ${p.title}\n   why: ${p.ask.why}`)
              for (const m of p.ask.men) out.push(`   ${m.role || 'the man'}: ${m.name} ${m.position} ${m.age} | ${m.rows.map((r) => `${r.label} ${r.value}`).join(', ')}${m.strip ? ` | ${m.strip.games.map((x) => (m.strip!.kind === 'saves' ? x.toFixed(3) : x)).join(' ')}` : ''}`)
              for (const t of p.ask.takes) { if (t.lean) { leans++; out.push(`   LEAN ${t.name}: ${t.lean}`) } stand[`${t.speakerId}:${t.stance}`] = (stand[`${t.speakerId}:${t.stance}`] ?? 0) + 1; out.push(`   ${t.stance === 'for' ? '+' : '-'} ${t.name} (${t.title}): ${t.text}`) }
              if (new Set(p.ask.takes.map((t) => t.stance)).size < 2) splitSame++
              for (const o of p.options) out.push(`   > ${o.label} | up: ${o.stake} | then: ${o.result}${o.id === p.defaultOptionId ? ' (staff default)' : ''}`)
              if (branch) {
                const snap = c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
                const before = clubNow(c)
                const ends = p.options.map((o) => {
                  const b = Career.fromSnapshot(structuredClone(snap))
                  b.answerStaffQuestion(p.id, o.id)
                  const did = b.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!
                  if (!did.took) refused.push(`${seed} d${v.day} ${p.ask!.kind}: ${did.receipt}`)
                  const now = clubNow(b)
                  for (let k = 0; k < 7; k++) b.advanceDay()
                  return [now, clubNow(b)] as const
                })
                if (ends[0]![0] !== ends[1]![0]) changed++
                else dead.push(`${seed} d${v.day} ${p.ask.kind}${ends[0]![0] === before ? ' (yes did nothing)' : ''}`)
                weekRead++
                if (ends[0]![1] !== ends[1]![1]) heldWeek++
              }
              const who = p.ask.takes[(meetings + g) % p.ask.takes.length]!.speakerId
              c.pressStaff(p.id, who)
              c.answerStaffQuestion(p.id, p.options[(meetings + s) % 2]!.id)
              const a = c.getStaffMeeting()!.proposals.find((x) => x.id === p.id)!.ask!
              if (a.pressed) out.push(`   PRESSED ${p.ask.takes.find((t) => t.speakerId === who)!.name}: ${a.pressed.text}`)
              out.push(`   GM: ${a.chosen} -> ${a.took ? '' : 'NO: '}${a.receipt}`)
              if (a.took) landed++
              for (const t of a.reactions ?? []) out.push(`   ~ ${t.name}: ${t.text}`)
            }
            c.submitStaffMeeting({})
          }
          const d = c.getDashboard()
          if (d.phase !== 'regularSeason' && meetings > 0) break
          if (!c.advanceDay()) break
        }
        per.push(meetings)
        for (const k of callsOf(c)) if (k.status === 'settled' && k.year === c.getDashboard().year) verdicts[k.favoured!] = (verdicts[k.favoured!] ?? 0) + 1
        for (const x of c.getInbox().items.filter((i) => /^Ten games on|^How the change in system/.test(i.headline)).reverse()) out.push(`   INBOX d${x.day} ${x.headline}\n      ${x.body.replace(/\n+/g, '\n      ')}`)
      }
    }
    out.push('', JSON.stringify({ per, asked, kinds, landed, changed: `${changed}/${weekRead}`, stillDifferentAWeekOn: `${heldWeek}/${weekRead}`, dead, refused, payoffs, reads, leans, verdicts, stand, splitSame }))
    if (process.env.SR_OUT) writeFileSync(process.env.SR_OUT, out.join('\n'))
    console.log(out[out.length - 1])
    expect(per.length).toBe(n * seasons)
  }, 1_800_000)
})

describe.runIf(!!process.env.SR_SAVE)('staff meeting saves for the photo walk', () => {
  it('parks a fictional career on a first meeting, a later one, and one before a playoff game', () => {
    const save = (c: Career, name: string): void => {
      const dir = `${process.env.SR_SAVE}/${name}/saves`
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${dir}/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', '2026-07-02T00:00:00.000Z')))
    }
    const seed = Number(process.env.SR_SEED0 ?? 6182)
    const data = generateLeague({ seed })
    const c = new Career(data, seed, data.league.teams[seed % data.league.teams.length]!)
    const done = new Set<string>()
    for (let g = 0; g < 330 && done.size < 4; g++) {
      const v = c.getStaffMeeting()
      if (v) {
        const asks = v.proposals.filter((p) => p.ask)
        const name = asks.length === 0 ? 'playoff' : (v.payoffs?.length ?? 0) >= 2 && v.people!.some((p) => p.reads.length > 0) ? 'later' : (v.payoffs?.length ?? 0) === 0 && asks.length === 2 ? 'first' : asks.some((p) => p.ask!.kind === 'net') ? 'net' : null
        if (name && !done.has(name)) { done.add(name); save(c, name) }
        for (const p of asks) c.answerStaffQuestion(p.id, p.options[g % 2]!.id)
        c.submitStaffMeeting({})
      }
      c.step()
    }
    writeFileSync(`${process.env.SR_SAVE}/parked.txt`, [...done].join(' '))
    expect(done.has('later')).toBe(true)
  }, 1_800_000)
})
