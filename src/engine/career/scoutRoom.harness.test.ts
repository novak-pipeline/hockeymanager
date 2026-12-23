/**
 * SCOUT ROOM HARNESS: how often the scouting meeting convenes in a season, what
 * it asks, whether each answer changed anything (every option is replayed from
 * the same save and read again once the scouts are back), what came of it, and
 * every line spoken. Excluded from the normal suite:
 *   SC_RUN=1 SC_SEEDS=2 SC_SEASONS=2 SC_OUT=<file> node vitest.mjs run src/engine/career/scoutRoom.harness.test.ts
 * SC_SEED0 (6100) first seed · SC_MOD=<database.json> real rosters · SC_BRANCH=0 skips the replay ·
 * SC_SAVE=<dir> also parks saves on meetings, war rooms and the owner's meetings for the photo walk.
 * The war room before the draft is read the same way: each answer against the plan and the board it leaves.
 */
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { LOOK_DAYS, type ScoutCall } from './scoutRoom'

type Inside = {
  scouting: { knowledge: Array<[string, number]>; assignments: Array<{ scoutId: string; target: unknown }> }
  scoutCalls: ScoutCall[]; scoutErrands: unknown[]; scoutMeetingScene: unknown
}
const inside = (c: Career): Inside => c as unknown as Inside
/** What an answer can move: where the kids stand on our board, what we know of them, who is where. */
function now(c: Career, ids: string[]): string {
  const i = inside(c)
  const board = c.getDraftRankings().scoutBoard
  return JSON.stringify(ids.map((id) => [board.findIndex((r) => r.playerId === id), Math.round(i.scouting.knowledge.find(([p]) => p === id)?.[1] ?? 0)]))
}

function park(c: Career, what: string): void {
  if (!process.env.SC_SAVE) return
  const dir = `${process.env.SC_SAVE}/${process.env.SC_MOD ? 'mod' : 'fic'}-${what}-${c.year}/saves`
  mkdirSync(dir, { recursive: true })
  writeFileSync(`${dir}/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', '2026-07-02T00:00:00.000Z')))
}

describe.runIf(process.env.SC_RUN === '1')('scout room measurement', () => {
  it('walks seasons and counts', () => {
    const out: string[] = []
    const seeds = Number(process.env.SC_SEEDS ?? 2), seasons = Number(process.env.SC_SEASONS ?? 1), seed0 = Number(process.env.SC_SEED0 ?? 6100)
    const per: Record<string, number> = {}, kinds: Record<string, number> = {}, verdicts: Record<string, number> = {}, men: Record<string, number> = {}
    const dead: string[] = []
    const parked = new Set<string>()
    let warOptions = 0, warMoved = 0
    let options = 0, moved = 0, payoffs = 0, reads = 0, clipped = 0, lines = 0
    for (let s = 0; s < seeds; s++) {
      const seed = seed0 + s * 41
      const data = process.env.SC_MOD ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.SC_MOD, 'utf8'))), { seed }) : generateLeague({ seed })
      const c = new Career(data, seed, data.league.teams[(s * 7 + seed) % data.league.teams.length]!)
      out.push(`\n##### seed ${seed}, ${c.getDashboard().userTeam.name}`)
      let n = 0
      parked.clear()
      for (let y = 0; y < seasons; y++) per[`${seed}:${c.year + y}`] = 0
      runAutopilot(c, {
        seasons, source: 'scoutRoom',
        onStep: () => {
          const owner = c.getDashboard().boardMeetingPending ? 'sept' : c.getSeasonReview() ? 'april' : null
          if (owner && !parked.has(`${owner}${c.year}`)) { parked.add(`${owner}${c.year}`); park(c, `${owner}-${seed}`) }
          const w = c.getPreDraftMeeting()
          if (w && !parked.has(`war${w.draftYear}`)) {
            parked.add(`war${w.draftYear}`)
            park(c, `war-${seed}`)
            out.push(`\n=== WAR ROOM ${w.draftYear}: ${w.opening} | items ${w.items.length}, argued ${w.asks?.length ?? 0}`)
            const snap = c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
            const after = (id: string, opt: string | null): string => {
              const b = Career.fromSnapshot(structuredClone(snap))
              b.submitPreDraftMeeting(opt ? { [id]: opt } : {})
              return JSON.stringify([(b as unknown as { preDraftPlan: unknown }).preDraftPlan, b.getDraftRankings().scoutBoard.slice(0, 60).map((r) => r.playerId)])
            }
            for (const a of w.asks ?? []) {
              kinds[`war:${a.kind}`] = (kinds[`war:${a.kind}`] ?? 0) + 1
              out.push(`\n [war ${a.kind}] ${a.title}\n   why: ${a.why}`)
              if (a.ranks) out.push(`   ruler: ${a.ranks.map((r) => `${r.name} ${r.rank}`).join(', ')}`)
              for (const t of a.takes) out.push(`   ${t.stance === 'for' ? '+' : '-'} ${t.name} (${t.title}, ${a.sides[t.stance === 'for' ? 0 : 1]}): ${t.text}`, `        pushed: ${a.more[t.speakerId]}`)
              const ends = a.options.map((o) => after(a.id, o.id))
              a.options.forEach((o, k) => {
                warOptions++
                const alone = ends.filter((e) => e === ends[k]).length === 1
                if (alone) warMoved++
                out.push(`   > ${o.label} | up: ${o.stake} | then: ${o.result}${alone ? '' : ' | SAME AS ANOTHER'}`)
              })
            }
            for (const i of w.items) if (!w.asks?.some((a) => a.id === i.id)) out.push(` [plain] ${i.title} (${i.options.length} options)`)
          }
          const v = c.getScoutMeeting()
          if (!v) return
          per[`${seed}:${v.year}`] = (per[`${seed}:${v.year}`] ?? 0) + 1
          park(c, `scout-${seed}-${v.day}`)
          out.push(`\n=== ${v.year} day ${v.day}, ${v.host.name}: ${v.opening}`)
          for (const p of v.payoffs ?? []) { payoffs++; out.push(`   BACK [${p.verdict}] ${p.title}: ${p.text}`); for (const l of p.lines) out.push(`      ${l.name}: ${l.text}`) }
          for (const p of v.people ?? []) { out.push(`   AT THE TABLE ${p.name}, ${p.title}, ${p.right}-${p.wrong}: ${p.eye ?? ''}`); for (const r of p.reads) { reads++; out.push(`      READ ${r}`) } }
          const choices: Record<string, string> = {}
          for (const a of v.asks ?? []) {
            kinds[a.kind] = (kinds[a.kind] ?? 0) + 1
            out.push(`\n [${a.kind}] ${a.title}\n   why: ${a.why}`)
            for (const m of a.men) out.push(`   ${m.name} ${m.position} ${m.age}, ${m.role} | ${m.rows.map((r) => `${r.label}: ${r.value}`).join(', ')}`)
            if (a.ranks) out.push(`   ruler: ${a.ranks.map((r) => `${r.name} ${r.rank}`).join(', ')}`)
            for (const t of a.takes) { lines++; if (/^[^.]{1,14}\. /.test(t.text)) clipped++; men[t.title] = (men[t.title] ?? 0) + 1; out.push(`   ${t.stance === 'for' ? '+' : '-'} ${t.name} (${t.title}): ${t.text}`, `        pushed: ${a.more[t.speakerId]}`) }
            const ids = a.men.map((m) => m.playerId)
            const p = v.proposals.find((x) => x.id === a.id)!
            if (process.env.SC_BRANCH !== '0') {
              const snap = c.exportSnapshot('t', '2026-07-02T00:00:00.000Z')
              const ends = [...a.options.map((o) => o.id), null].map((id) => {
                const b = Career.fromSnapshot(structuredClone(snap))
                if (id === null) inside(b).scoutMeetingScene = null
                else b.submitScoutMeeting({ [a.id]: id, ...Object.fromEntries(v.proposals.filter((x) => x.id !== a.id).map((x) => [x.id, x.defaultOptionId])) })
                const first = now(b, ids)
                for (let k = 0; k < LOOK_DAYS + 2; k++) b.advanceDay()
                return `${first}|${now(b, ids)}`
              })
              a.options.forEach((o, k) => {
                options++
                if (ends[k] !== ends[ends.length - 1]) moved++
                else dead.push(`${seed} d${v.day} ${a.kind}/${o.id}`)
                out.push(`   > ${o.label} | up: ${o.stake} | then: ${o.result}${o.id === p.defaultOptionId ? ' (their default)' : ''} | [our board, how well we know him] ${ends[k]}`)
              })
              out.push(`   > nothing: ${ends[ends.length - 1]}`)
            }
            const pick = a.options[(n++ + s) % a.options.length]!
            choices[a.id] = pick.id
            out.push(`   GM: ${pick.label}`)
            for (const t of a.after[pick.id] ?? []) out.push(`   ~ ${t.name}: ${t.text}`)
          }
          out.push(`   DONE: ${c.submitScoutMeeting(choices).applied.join(' ')}`)
        },
      })
      for (const k of inside(c).scoutCalls) if (k.status === 'settled') { verdicts[`${k.kind}:${k.verdict}`] = (verdicts[`${k.kind}:${k.verdict}`] ?? 0) + 1; out.push(`   CALL ${k.title} [${k.did}] ${k.verdict} (${k.stat}): ${JSON.stringify(k.each)}\n      ${k.text}\n      ${(k.lines ?? []).map((l) => `${l.name}: ${l.text}`).join('\n      ')}`) }
    }
    out.push('', JSON.stringify({ per, kinds, moved: `${moved}/${options}`, warRoom: `${warMoved}/${warOptions}`, dead, payoffs, reads, verdicts, men, clipped: `${clipped}/${lines}` }))
    if (process.env.SC_OUT) writeFileSync(process.env.SC_OUT, out.join('\n'))
    console.log(out[out.length - 1])
    expect(Object.keys(per).length).toBeGreaterThan(0)
  }, 3_600_000)
})
