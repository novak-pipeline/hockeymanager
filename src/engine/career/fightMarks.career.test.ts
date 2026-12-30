/** The career keeps the marks of fights until they heal (domain/faceMarks.ts), out of simulated games too, and hands them to a watched game. */
import { expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { FaceMark, GameStream, KeptMark, PlayerId } from '@domain'
import { healDays } from '@domain'
import { fighterOf, planFight } from '@engine/agent/fight'
import { fightMarksOf } from '@engine/shared/fightMarks'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'

type Inside = { fightMarks: Record<string, KeptMark[]>; todayISO(): string; exportSnapshot: Career['exportSnapshot'] }

it('a season start leaves marks on some men; they survive a save, reach the watched game and heal', () => {
  const data = generateLeague({ seed: 2207 }), c = new Career(data, 2207, data.league.teams[0]!), me = c as unknown as Inside
  let seen = 0
  for (let i = 0; i < 25; i++) {
    c.advance(1)
    const kept = Object.values(me.fightMarks).flat()
    seen = Math.max(seen, kept.length)
    for (const m of kept) expect(Date.parse(me.todayISO()) - Date.parse(m.on)).toBeLessThan((healDays(m) + 3) * 86400000)
  }
  expect(seen).toBeGreaterThan(0)

  const [a, b] = data.league.teams, man = data.teams.get(a!)!.roster[0] as string
  me.fightMarks = { [man]: [{ place: 'eye', side: 'L', force: 0.85, on: new Date(Date.parse(me.todayISO()) - 3 * 86400000).toISOString().slice(0, 10) }] }
  const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-29T00:00:00.000Z')))
  const back = Career.fromSnapshot(snap)
  expect((back as unknown as Inside).fightMarks).toEqual(me.fightMarks)
  expect(back.devExhibition(a as string, b as string, 3, 'classic').playerMarks).toEqual({ [man]: [{ place: 'eye', side: 'L', force: 0.85, days: 3 }] })

  delete snap.fightMarks
  const old = Career.fromSnapshot(snap)
  expect((old as unknown as Inside).fightMarks).toEqual({})
  expect(old.devExhibition(a as string, b as string, 3, 'classic').playerMarks).toBeUndefined()
  expect(old.exportSnapshot('t', '2026-12-29T00:00:00.000Z')).not.toHaveProperty('fightMarks')
}, 240000)

it('a simulated fight marks men as often as a watched one, the same every time', () => {
  const d = generateLeague({ seed: 99 }), men = [...d.players.values()].filter((p) => p.position !== 'G'), rng = new Rng(5), N = 1200
  const bled = (m: Map<PlayerId, FaceMark[]>): number => ([...m.values()].flat().some((q) => q.cut) ? 1 : 0)
  let sim = 0, watched = 0
  for (let i = 0; i < N; i++) {
    const h = men[rng.int(men.length)]!, a = men[rng.int(men.length)]!
    if (h === a) continue
    const major = (player: PlayerId) => ({ type: 'penalty', t: 300, period: 1, player, infraction: 'fighting', minutes: 5 })
    const go = () => fightMarksOf([major(a.id), major(h.id)] as unknown as GameStream, (id) => id === h.id, (id) => d.players.get(id), `g${i}`)
    const got = go()
    if (i < 20) expect([...go()]).toEqual([...got])
    sim += bled(got)
    const beats = planFight(fighterOf(h), fighterOf(a), new Rng(i), 2).beats
    watched += bled(fightMarksOf([{ type: 'fight', t: 300, period: 1, home: h.id, away: a.id, beats }, major(a.id), major(h.id)] as unknown as GameStream, (id) => id === h.id, (id) => d.players.get(id), 'x'))
  }
  expect(sim / N).toBeGreaterThan(0.2)
  expect(sim / N).toBeLessThan(0.35)
  expect(Math.abs(sim - watched) / N).toBeLessThan(0.06)
}, 120000)
