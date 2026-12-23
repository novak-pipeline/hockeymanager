/**
 * DEADLINE DAY HARNESS — what one deadline day holds: the league's trades and
 * when they land, who the rivals call about, whether the offers are ones a real
 * GM would take, and how the calls spread over the hours. Excluded from the
 * normal suite (it sims seasons):
 *   DD_RUN=1 DD_DIR=<cache folder> [DD_FIC=5100,5137] [DD_MOD=<database.json> DD_MOD_SEEDS=71,72]
 *   [DD_OUT=<file>] node vitest.mjs run src/engine/career/deadlineDay.harness.test.ts
 * The league the evening before is cached in DD_DIR, so a second run measures
 * new code on the SAME leagues. DD_SAVE=<dir> also parks each at 8:00 AM as a
 * user-data folder for scripts/dev/deadline-snap.mjs.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data'
import { Rng } from '@engine/shared/rng'
import { evaluateProposal, playerValue, pickValue, type StoredTradeOffer } from '@engine/league/trades'
import type { DraftPick, Player, Team } from '@domain'
import { Career } from './career'
import { clockLabel, type DeadlineClockState } from './deadlineClock'

interface Inside {
  currentDay: number
  deadlineDay: number
  year: number
  deadlineClock: DeadlineClockState | null
  tradeOffers: StoredTradeOffer[]
  userTeam: Team
  data: { players: Map<string, Player>; teams: Map<string, Team> }
  clubPostureFor(t: string): { posture: 'contend' | 'retool' | 'rebuild' }
}
const inside = (c: Career): Inside => c as unknown as Inside
const STAMP = '2026-07-02T00:00:00.000Z'

/** The league on the eve of the deadline: from the cache, or simmed and cached. */
function eve(key: string, make: () => Career): Career {
  const file = `${process.env.DD_DIR}/${key}.json`
  if (existsSync(file)) return Career.fromSnapshot(JSON.parse(readFileSync(file, 'utf8')))
  const c = make()
  for (let g = 0; g < 400 && inside(c).currentDay < inside(c).deadlineDay; g++) if (!c.advanceDay()) break
  mkdirSync(process.env.DD_DIR!, { recursive: true })
  const snap = JSON.stringify(c.exportSnapshot('t', STAMP))
  writeFileSync(file, snap)
  return Career.fromSnapshot(JSON.parse(snap))
}

const tierOf = (i: Inside, id: string): string => {
  const p = i.data.players.get(id)!
  if (!i.userTeam.roster.includes(p.id)) return 'farm/prospect'
  const rank = i.userTeam.roster.map((x) => i.data.players.get(x)!).sort((a, b) => playerValue(b) - playerValue(a)).indexOf(p)
  return rank < 4 ? 'top 4' : rank < 9 ? '5th-9th' : rank < 16 ? '10th-16th' : '17th on'
}

describe.runIf(process.env.DD_RUN === '1')('deadline day measurement', () => {
  it('walks deadline days and counts', () => {
    const out: string[] = []
    const total: Record<string, number> = {}
    const bump = (k: string, n = 1): void => { total[k] = (total[k] ?? 0) + n }
    const days: Array<{ key: string; c: Career }> = []
    for (const s of (process.env.DD_FIC ?? '5100,5137,5174,5211').split(',').filter(Boolean).map(Number)) {
      days.push({ key: `fic-${s}`, c: eve(`fic-${s}`, () => { const d = generateFictionalWorld({ seed: s }); return new Career(d, s, d.league.teams[(s % 37) * 5 % d.league.teams.length]!) }) })
    }
    if (process.env.DD_MOD) for (const s of (process.env.DD_MOD_SEEDS ?? '71,72').split(',').map(Number)) {
      days.push({ key: `mod-${s}`, c: eve(`mod-${s}`, () => {
        const d = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.DD_MOD!, 'utf8'))), { seed: s })
        return new Career(d, s, d.league.teams[(s * 11) % d.league.teams.length]!)
      }) })
    }
    for (const { key } of days) {
      // Reload per day: the value reads are module-wide and belong to the last career built.
      const c = eve(key, () => { throw new Error('cached above') })
      const i = inside(c)
      for (let g = 0; g < 3 && c.getDeadlineDay() === null; g++) c.advanceDay()
      if (process.env.DD_SAVE) {
        mkdirSync(`${process.env.DD_SAVE}/${key}/saves`, { recursive: true })
        writeFileSync(`${process.env.DD_SAVE}/${key}/saves/autosave.json`, JSON.stringify(c.exportSnapshot('autosave', STAMP)))
      }
      const dd = c.getDeadlineDay()!
      out.push(`\n##### ${key} ${i.userTeam.name} (${i.data.teams.size} clubs in the world): ${dd.stance} ${dd.capLine}`)
      const seen = new Set<string>()
      const calls: string[] = []
      let n = 0, sane = 0, low = 0
      const byHour: Record<string, number> = {}
      const names = new Set<string>()
      const t0 = Date.now()
      const read = (): void => {
        for (const o of i.tradeOffers) {
          if (seen.has(o.offerId) || o.counter) continue
          seen.add(o.offerId)
          const target = i.data.players.get(o.userGivesPlayerIds[0] as string)
          if (!target) continue
          const got = o.userReceivesPlayerIds.map((id) => i.data.players.get(id as string)!)
          const picks = (o.userReceivesPicks as DraftPick[])
          const worth = got.reduce((a, p) => a + playerValue(p), 0) + picks.reduce((a, k) => a + pickValue(k, { year: i.year }), 0)
          const give = playerValue(target)
          const verdict = evaluateProposal({
            give: { players: got, picks }, receive: { players: [target], picks: [] }, partnerTeam: i.userTeam, partnerPlayers: i.data.players as never,
            rng: new Rng(1), relationship: 50, context: { posture: i.clubPostureFor(i.userTeam.id as string).posture, deadlineProximity: 1 },
            nonRosterIds: new Set([...got, target].filter((p) => ![...i.data.teams.values()].some((t) => t.tier !== 'ahl' && t.tier !== 'world' && t.roster.includes(p.id))).map((p) => p.id as string)),
          } as Parameters<typeof evaluateProposal>[0]).verdict
          const minute = i.deadlineClock!.minute
          n++; bump(`calls: ${tierOf(i, target.id as string)}`)
          names.add(target.id as string)
          if (verdict === 'accept') { sane++; bump('calls a sane GM takes') }
          if (worth < give * 0.6) { low++; bump('calls under 60% of value') }
          if (target.contract.yearsRemaining <= 1) bump('calls on expiring deals')
          byHour[`${Math.floor(minute / 60)}`] = (byHour[`${Math.floor(minute / 60)}`] ?? 0) + 1
          calls.push(`  CALL ${clockLabel(minute)} ${i.data.teams.get(o.partnerTeamId as string)!.abbreviation} on ${target.name} (${target.position} ${target.age}, ${tierOf(i, target.id as string)}, v${give.toFixed(1)}): ${got.map((p) => `${p.name} (${p.position} ${p.age} v${playerValue(p).toFixed(1)})`).join(', ')} ${picks.map((k) => `${k.year} R${k.round}`).join(', ')} = ${worth.toFixed(1)} ${verdict} :: ${o.message}`)
        }
      }
      read()
      for (let k = 0; k < 14; k++) { c.advanceDeadlineClock('block', { force: true }); read() }
      const clock = i.deadlineClock!
      const hist = new Array<number>(15).fill(0)
      for (const e of clock.wire) if (e.deal && e.kind !== 'you') { hist[(e.minute - 480) / 30]!++; bump(`deals size ${e.size}`) }
      out.push(`  league deals ${clock.dealsLeague} by half-hour ${hist.join(',')} | calls ${n} on ${names.size} men, by hour ${JSON.stringify(byHour)} | sane ${sane}, low ${low} | ${Date.now() - t0} ms`)
      bump('days'); bump('league deals', clock.dealsLeague); bump('calls', n)
      out.push(...calls)
      for (const e of clock.wire) out.push(`  ${clockLabel(e.minute)} [${e.kind}${e.size ? ` s${e.size}` : ''}] ${e.text}${e.note ? ` // ${e.note}` : ''}${e.why ? ` {${e.why}}` : ''}${(e as { story?: unknown }).story ? ` ${JSON.stringify((e as { story?: unknown }).story)}` : ''}`)
      for (const r of clock.air ?? []) out.push(`  AIR ${clockLabel(r.minute)} ${r.kind}: ${r.right === undefined ? "" : r.right ? "[right] " : "[wrong] "}${r.text}`)
    }
    out.push('', JSON.stringify(total, null, 1))
    if (process.env.DD_OUT) writeFileSync(process.env.DD_OUT, out.join('\n'))
    console.log(out.filter((l) => l.startsWith('\n#####') || l.startsWith('  league deals')).join('\n'), out[out.length - 1])
    expect(total['days']).toBe(days.length)
  }, 3_600_000)
})
