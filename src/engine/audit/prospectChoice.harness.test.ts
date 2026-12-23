/**
 * Where drafted kids choose to play, counted: every rights-held junior in the
 * world on opening day, by league and by what he picks for next season.
 *
 *   PC_RUN=1 [PC_FICTIONAL=1] [PC_SEED=2029] [PC_SEASONS=2: play on first] npx --no-install vitest run src/engine/audit/prospectChoice.harness.test.ts
 */
import { it } from 'vitest'
import { readFileSync } from 'node:fs'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '@engine/career/career'
import { runAutopilot } from '@engine/career/autopilot/autopilot'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { decide, mainReason, offersFor, programClubs } from '@engine/world/prospectChoice'

/* eslint-disable @typescript-eslint/no-explicit-any */
it.runIf(process.env['PC_RUN'] === '1')('where they go', () => {
  const say = (s: string): void => { process.stdout.write(`PC ${s}\n`) }
  const seed = Number(process.env['PC_SEED'] ?? 2029)
  const data: any = process.env['PC_FICTIONAL']
    ? generateFictionalWorld({ seed })
    : loadModDatabase(validateModDatabase(JSON.parse(readFileSync('mods/nhl-ehm/database.json', 'utf8'))), { seed })
  const c: any = new Career(data, seed, data.league.teams[0])
  const census = (when: string): void => {
    const out: Record<string, string> = {}
    for (const k of programClubs(data.league.competitions, data.teams, data.players, c.year)) {
      const [n, clubsN, drafted, ovr] = (out[k.key] ?? '0/0/0/0').split('/').map(Number) as [number, number, number, number]
      const men = k.team.roster.map((id) => data.players.get(id)).filter(Boolean)
      out[k.key] = [n + men.length, clubsN + 1, drafted + men.filter((p: any) => p.nhlDrafted && p.rightsTeamId).length, ovr + men.reduce((s: number, p: any) => s + ratedOverall(p), 0)].join('/')
    }
    say(`${when} (a club / drafted men / average rating): ${Object.entries(out).map(([k, v]) => { const [n, cl, d, o] = v.split('/').map(Number) as [number, number, number, number]; return `${k} ${(n / cl).toFixed(1)}/${d}/${(o / n).toFixed(0)}` }).join('  ')}`)
  }
  census('opening')
  const seasons = Number(process.env['PC_SEASONS'] ?? 0)
  for (let i = 0; i < seasons; i++) { runAutopilot(c, { seasons: 1, source: 'vanilla' } as any); census(`after ${i + 1}`) }
  const clubs = programClubs(data.league.competitions, data.teams, data.players, c.year + 1)
  say(`== ${process.env['PC_FICTIONAL'] ? 'fictional' : 'imported'} ${seed}`)
  const tally = new Map<string, Record<string, number>>()
  const why: Record<string, number> = {}
  const taken = new Map<string, number>()
  const shown: string[] = []
  for (const { p, from } of c.choosers(clubs)) {
    const signed = c.signedEntryLevel(p)
    const offers = offersFor({ p, from, clubs, signed, taken })
    const d = decide(offers)
    const key = `${from.key} ${p.age}${signed ? ' signed' : ''}`
    const row = tally.get(key) ?? {}
    tally.set(key, row)
    const to = !d ? 'no place' : d.offer.stay ? 'stay' : d.offer.leagueKey
    row[to] = (row[to] ?? 0) + 1
    if (!d) continue
    if (!d.offer.stay) taken.set(d.offer.teamId, (taken.get(d.offer.teamId) ?? 0) + 1)
    const r = `${d.offer.stay ? 'stay' : 'go'}:${mainReason(d.offer, offers.find((o) => o !== d.offer))}`
    why[r] = (why[r] ?? 0) + 1
    if (shown.length < 24) {
      shown.push(`${p.name} ${p.position} ${p.age} ${ratedOverall(p).toFixed(0)}/${ratedPotential(p).toFixed(0)} ${from.key}: ${offers.map((o) => `${o.stay ? '*' : ''}${o.leagueKey}#${o.rank}=${o.score.toFixed(2)}`).join('  ')} -> ${to} (${r})`)
    }
  }
  for (const [k, v] of [...tally].sort((a, b) => (a[0] < b[0] ? -1 : 1))) say(`${k.padEnd(18)} ${JSON.stringify(v)}`)
  say(`why ${JSON.stringify(why)}`)
  for (const s of shown) say(s)
}, 1_800_000)
