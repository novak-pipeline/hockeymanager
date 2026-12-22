/**
 * Save maker for the Watching photo walk (scripts/dev/watching-snap.mjs): a
 * fictional career three weeks into the season with ~300 names stashed, looked
 * at, then three more weeks played so the list has real news on it. Also writes
 * an "old" copy with no Watching data (pins and a shortlist only) to prove old
 * saves load. Runs only when asked; writes into an ISOLATED user-data folder:
 *
 *   WATCH_SNAP_SAVES=<dir> npx vitest run src/engine/career/watchingSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { Player, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

const OUT = process.env.WATCH_SNAP_SAVES ?? ''

describe.skipIf(!OUT)('save maker for the Watching list', () => {
  it('three weeks in, ~300 stashed, three more weeks of news', () => {
    const seed = 5150
    const data = generateLeague({ seed })
    const userTeam = data.league.teams[3]!
    const career = new Career(data, seed, userTeam)
    career.advance(21)
    const onClub = new Map<string, TeamId>()
    for (const t of data.teams.values()) for (const id of t.roster) onClub.set(id as string, t.id)
    const nhl = new Set(data.league.teams.map((t) => t as string))
    const own = new Set<string>([...data.teams.get(userTeam)!.roster.map((x) => x as string)])
    const all = [...data.players.values()].filter((p) => p.retiredYear === undefined && !own.has(p.id as string))
    const byOvr = (a: Player, b: Player): number => ratedOverall(b) - ratedOverall(a)
    const nhlMen = all.filter((p) => nhl.has(onClub.get(p.id as string) as string)).sort(byOvr).slice(0, 180)
    const young = all.filter((p) => p.age <= 19 && !nhl.has(onClub.get(p.id as string) as string)).sort(byOvr).slice(0, 90)
    const pool = new Set(((career as unknown as { faPool: string[] }).faPool ?? []).map((x) => x as string))
    const fa = all.filter((p) => pool.has(p.id as string)).sort(byOvr).slice(0, 30)
    const ids = [...nhlMen, ...young, ...fa].map((p) => p.id as string)
    for (const id of ids) career.addToWatching(id)
    for (const id of ids.slice(0, 12)) career.watchPlayer(id)
    career.markWatchingSeen()
    career.advance(21)
    // The GM signs one of the free agents he was watching: he should fold away as "now ours".
    const tries: string[] = []
    sign: for (const p of [...fa].reverse()) {
      for (const salary of [900_000, 1_250_000, 2_000_000]) {
        try {
          const r = career.signFreeAgent(p.id as string, salary, 1)
          tries.push(`${p.name} ${salary}: ${r.signed} ${r.message}`)
          if (r.signed) break sign
        } catch (e) { tries.push(`${p.name}: ${String(e)}`); break }
      }
    }
    // STAGED for the photo of the Gone strip (no free agent was in the pool and
    // nobody retires in November): the oldest watched veteran retires, and one
    // watched prospect's rights move to us.
    const vet = [...nhlMen].sort((a, b) => b.age - a.age)[0]!
    vet.retiredYear = (career as unknown as { year: number }).year
    const kid = young[young.length - 1]!
    const kidClub = data.teams.get(onClub.get(kid.id as string)!)!
    kidClub.roster = kidClub.roster.filter((x) => x !== kid.id)
    data.teams.get(userTeam)!.roster.push(kid.id)
    tries.push(`staged: ${vet.name} retired, ${kid.name} moved to our club`)
    const v = career.getWatching()
    expect(v.rows.length + v.gone.length).toBe(new Set(ids).size)
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    const snap = career.exportSnapshot('watching', new Date(0).toISOString())
    writeFileSync(join(OUT, 'saves', 'watching.json'), JSON.stringify(snap))
    const old = JSON.parse(JSON.stringify(snap)) as { scouting: Record<string, unknown> }
    delete old.scouting.watching
    delete old.scouting.watchingLookedAt
    delete old.scouting.watchingMail
    old.scouting.shortlist = ids.slice(20, 26)
    mkdirSync(join(OUT, 'old', 'saves'), { recursive: true })
    writeFileSync(join(OUT, 'old', 'saves', 'old-save.json'), JSON.stringify(old))
    const lines = v.rows.filter((r) => r.changes.length).slice(0, 40).map((r) => `${r.name} [${r.triage}]: ${r.changes.map((c) => c.text).join(' | ')}`)
    writeFileSync(join(OUT, 'watching.meta.json'), JSON.stringify({
      names: ids.length, rows: v.rows.length, gone: v.gone.map((g) => `${g.name}: ${g.why}`), changed: v.changedCount,
      summary: v.summary.map((s) => `${s.name}: ${s.text}`), lines, tries: tries.slice(-6),
      kinds: v.rows.flatMap((r) => r.changes.map((c) => c.kind)).reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {}),
      triage: v.rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.triage]: (m[r.triage] ?? 0) + 1 }), {}),
    }, null, 2))
  }, 600_000)
})
