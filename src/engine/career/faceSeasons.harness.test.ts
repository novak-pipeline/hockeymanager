/**
 * Does everyone made up have a face, season after season? Plays a career on the fictional world or on a roster mod and counts,
 * each opening night and each draft day: men and staff without one, who shares, where they play, and whether two who share ever meet.
 *
 * FS_FACES=<faces.json> plays with that pool and says how many men have a face of their own country.
 *
 *   FS_SEASONS=18 FS_POOL=2000 [FS_MOD_DB=<database.json>] [FS_SEED=2029] npx vitest run src/engine/career/faceSeasons.harness.test.ts --no-file-parallelism
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { FACE_STAGES, faceBase, farFrom, isPoolFace, readFacePool, type PoolFace } from '@domain/facePool'
import { familyOf } from '@domain/roots'
import { Career } from './career'
import { isMadeUp, isMadeUpStaff } from './faceDesk'

const SEASONS = Number(process.env.FS_SEASONS ?? 0), SIZE = Number(process.env.FS_POOL ?? 2000), SEED = Number(process.env.FS_SEED ?? 2029), MOD = process.env.FS_MOD_DB
/** Men per hundred for each skin tone: scripts/faces/cast.py TONES_PER_100. */
const MIX = [16, 27, 26, 20, 4, 3, 2, 2].flatMap((n, tone) => Array<number>(n).fill(tone))

describe.skipIf(!SEASONS)('faces over a long career', () => {
  it('nobody made up is ever without one', () => {
    const file = process.env.FS_FACES
    const pool: PoolFace[] = file ? readFacePool(JSON.parse(readFileSync(file, 'utf8'))).slice(0, SIZE) : Array.from({ length: SIZE }, (_, i) => ({ id: `dhm-${String(i + 1).padStart(4, '0')}`, tone: MIX[(i * 37) % 100]!, stages: [...FACE_STAGES] }))
    const data = MOD ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf8'))), { seed: SEED }) : generateFictionalWorld({ seed: SEED })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c: any = new Career(data, SEED, data.league.teams[3]!), from = c.year as number, t0 = Date.now()
    let bare = 0, wrong = 0
    const count = (when: string): void => {
      const t1 = Date.now()
      c.handOutFaces(pool)
      const took = Date.now() - t1, at = new Map<string, { club?: string; level: string }>()
      for (const t of c.data.teams.values()) for (const id of t.roster) at.set(id, { club: t.id, level: t.tier === 'ahl' ? 'farm' : t.tier === 'world' ? 'other leagues' : 'NHL' })
      const by = new Map<string, Array<{ club?: string | undefined; level: string; draft?: number | undefined; id: string }>>(), put = (f: string, w: { club?: string | undefined; level: string; draft?: number | undefined; id: string }): void => { const l = by.get(faceBase(f)); if (l) l.push(w); else by.set(faceBase(f), [w]) }
      let men = 0, none = 0, gone = 0
      const real = [...c.data.players.values()].some((p) => !isMadeUp(p))
      for (const p of c.data.players.values()) {
        if (!isMadeUp(p)) { if (p.faceId !== undefined && isPoolFace(p.faceId)) wrong++; continue }
        if (p.retiredYear !== undefined) { if (isPoolFace(p.faceId)) gone++; continue }
        men++
        if (!isPoolFace(p.faceId)) { none++; continue }
        put(p.faceId, { ...(at.get(p.id) ?? { level: 'no club' }), draft: p.draftYear ?? (p.age <= 20 ? c.year + 18 + (c.seasonPhase === 'offseason' ? 1 : 0) - p.age : undefined), id: p.id })
      }
      let staff = 0
      const seen = new Set<string>()
      for (const [club, ts] of c.teamStaffMap) for (const m of [...(Career as unknown as { allStaff: (t: unknown) => Array<{ id: string; faceId?: string; formerPlayerId?: string }> }).allStaff(ts), ts.owner]) {
        if (!m || seen.has(m.id)) continue
        seen.add(m.id)
        const former = m.formerPlayerId ? c.data.players.get(m.formerPlayerId) : undefined
        if (former ? !isMadeUp(former) : !isMadeUpStaff(m, real)) continue
        staff++
        if (!isPoolFace(m.faceId)) none++; else if (!former || former.faceId !== m.faceId) put(m.faceId, { club, level: 'staff', id: m.id })
      }
      // where the made-up men are from: everybody, and those a GM meets (NHL, farm)
      const from: Record<string, [number, number, number]> = {}
      for (const p of c.data.players.values()) if (isMadeUp(p) && p.retiredYear === undefined) { const n = (from[p.nationality ?? '?'] ??= [0, 0, 0]), l = at.get(p.id)?.level; n[0]++; if (l === 'NHL' || l === 'farm') n[1]++; if (p.age <= 20) n[2]++ }
      process.stdout.write(`[FN] ${c.year} ${when}: staff ${staff}; ${Object.entries(from).sort((a, b) => b[1][0] - a[1][0]).map(([n, v]) => `${n} ${v.join('/')}`).join(', ')}\n`)
      const byId = new Map(pool.map((f) => [f.id, f])), near: Record<string, number[]> = {}
      for (const p of c.data.players.values()) {
        const f = isMadeUp(p) && p.retiredYear === undefined && p.faceId && byId.get(faceBase(p.faceId))
        if (!f || !f.from || !p.nationality) continue
        const far = farFrom(f, p.nationality, familyOf(p)), l = at.get(p.id)?.level ?? 'no club', k = far < 20 ? 0 : far === 20 ? 1 : far < 200 ? 2 : far < 1000 ? 3 : 4
        ;(near[l] ??= [0, 0, 0, 0, 0])[k]!++
        if (l === 'NHL') (near[`NHL ${p.nationality}`] ??= [0, 0, 0, 0, 0])[k]!++
      }
      if (file) process.stdout.write(`[FC] ${c.year} ${when}, own country / second choice / neighbour / anybody / out of place: ${Object.entries(near).map(([l, v]) => `${l} ${v.join('/')}`).join(', ')}\n`)
      const share: Record<string, number> = {}, all: Record<string, number> = {}
      const stuck: Record<string, number> = {}
      let most = 0, club = 0, farm = 0, bench = 0, nhl = 0, draft = 0, mine = 0
      for (const l of by.values()) {
        most = Math.max(most, l.length)
        for (const w of l) { all[w.level] = (all[w.level] ?? 0) + 1; if (l.length > 1) share[w.level] = (share[w.level] ?? 0) + 1; if (l.length > 1 && w.club === c.userTeamId) mine++ }
        for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) {
          const [a, b] = [l[i]!, l[j]!]
          if (a.club !== undefined && a.club === b.club) {
            const nhlClub = c.data.teams.get(a.club)?.tier, big = nhlClub === 'nhl' || nhlClub === undefined
            if (big && a.level === 'NHL' && b.level === 'NHL') club++; else if (big) bench++; else if (nhlClub === 'ahl') farm++
          }
          if (a.level === 'NHL' && b.level === 'NHL') {
            nhl++
            // (why neither of them can change)
            const why = [a, b].map((w) => (c.faceMemory.moved.has(w.id) ? 'changed once' : w.club === c.userTeamId ? "the GM's" : c.faceMemory.seen.has(w.id) ? 'page opened' : c.facesShown().has(w.id) ? 'in the news or scouted' : 'free')).sort().join(' + ')
            stuck[why] = (stuck[why] ?? 0) + 1
          }
          if (a.draft !== undefined && a.draft === b.draft && a.draft > c.year) draft++
        }
      }
      bare += none
      process.stdout.write(`[FS] ${c.year} ${when}: ${men} men, ${staff} staff, without ${none}; sharing ${Object.keys(all).map((k) => `${k} ${share[k] ?? 0}/${all[k]}`).join(', ')}; most to one face ${most}; pairs: one NHL club ${club} (with its staff ${bench}, one farm club ${farm}), both NHL ${nhl}${nhl ? ` ${JSON.stringify(stuck)}` : ''}, one coming draft ${draft}; GM's men who share ${mine}; given another face so far ${c.faceMemory.moved.size}, seen by the GM ${c.facesShown().size}; retired keeping theirs ${gone}; ${took} ms (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`)
    }
    // (a GM looks at people: four men of the league a day, by turns, and from then on their faces are fixed)
    let turn = 0
    const browse = (): void => { const ids = [...c.data.teams.values()].filter((t) => t.tier !== 'world').flatMap((t) => t.roster as string[]); for (let k = 0; k < 4; k++) c.faceMemory.seen.add(ids[(turn++ * 37) % ids.length]!) }
    count('start')
    let guard = 0, held = 0, year = c.year
    while (c.year < from + SEASONS && guard++ < SEASONS * 2000) {
      if (c.draftPending()) { count('draft day'); c.autoDraft(); continue }
      if (c.step()) held = 0
      else if (c.getGMJobMarket().available) {
        // (a dismissed GM holds the calendar until he takes a vacancy: he takes one, as in seasonSanity.test.ts)
        const jobs = c.getGMJobMarket().openings as Array<{ teamId: string; sure?: boolean; interest?: string }>
        const job = jobs.find((o) => o.sure) ?? jobs.find((o) => o.interest !== 'longshot') ?? jobs[0]
        if (!job || !c.acceptGMJob(job.teamId).ok) break
        process.stdout.write(`[FS] ${c.year}: the GM was fired and took another club\n`)
      } else if (++held > 200) break
      // (the app hands out before every answer it gives, so on every day the GM is there)
      c.handOutFaces(pool)
      browse()
      if (c.year !== year) { year = c.year; count('new season') }
    }
    process.stdout.write(`[FS] ended in ${c.year} after ${guard} steps (${c.seasonPhase})\n`)
    // (a run cut short proves nothing about the seasons it never played)
    expect(c.year).toBe(from + SEASONS)
    expect(bare).toBe(0)
    expect(wrong).toBe(0)
  }, 6 * 3600_000)
})
