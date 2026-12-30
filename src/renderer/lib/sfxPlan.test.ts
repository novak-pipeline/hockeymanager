/**
 * The match sound plan: every event type maps to a sound, the plan only uses keys the build
 * produces (scripts/sfx/keys.json), variants never repeat back to back, skates stay sparse.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameEvent, GameEventType, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import {
  BED_KEYS, EVENT_SFX, SCENE_KEYS, SFX_KEYS, VariantPicker, clockSeconds, hardness, jitter, listenerAt,
  planGameSfx, pressureAt, spatial, type SfxKey,
} from './sfxPlan'

const data = generateLeague({ seed: 41 })
const resolve = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i]!)!
const home = team(2)
const game = agentSimGame(home, team(5), resolve, { seed: 7, intensity: 1 })
const homeIds = new Set<string>(home.roster)
const plan = planGameSfx(game.stream, { homeIds })

describe('match sfx plan', () => {
  it('uses exactly the sound set the build produces', () => {
    const keys = JSON.parse(readFileSync(join(__dirname, '../../../scripts/sfx/keys.json'), 'utf8')).keys as string[]
    expect([...SFX_KEYS].sort()).toEqual([...keys].sort())
  })

  it('every event type in a real game makes a sound from its table', () => {
    const seen = new Set<GameEventType>(game.stream.map((e) => e.type))
    const voiced = new Set(plan.cues.map((c) => c.src))
    for (const c of plan.cues) expect(EVENT_SFX[c.src], `${c.src} -> ${c.key}`).toContain(c.key)
    // types that make a sound only sometimes (a carry taps 45% of the time; a bench door only on the fly)
    const conditional = new Set<GameEventType>(['lineChange', 'penalty', 'goal'])
    for (const t of seen) {
      if (EVENT_SFX[t].length === 0 || conditional.has(t)) continue
      expect(voiced.has(t), `no sound for ${t}`).toBe(true)
    }
    // the table covers every key but the beds (under everything, from the crowd model) and the sounds away from play
    const tabled = new Set(Object.values(EVENT_SFX).flat())
    const others = new Set<SfxKey>([...BED_KEYS, ...SCENE_KEYS])
    for (const k of SFX_KEYS) expect(tabled.has(k) !== others.has(k), k).toBe(true)
  })

  it('the plan is time-sorted and the skates stay sparse', () => {
    for (let i = 1; i < plan.cues.length; i++) expect(plan.cues[i]!.at).toBeGreaterThanOrEqual(plan.cues[i - 1]!.at)
    const skates = plan.cues.filter((c) => c.src === 'frame')
    expect(skates.length).toBeGreaterThan(200)
    const perSec = new Map<number, number>()
    for (const c of skates) perSec.set(Math.floor(c.at), (perSec.get(Math.floor(c.at)) ?? 0) + 1)
    // at most 7 in any clock second (SKATE_PER_S)
    expect(Math.max(...perSec.values())).toBeLessThanOrEqual(7)
    expect(skates.length / (plan.cues[plan.cues.length - 1]!.at / 60)).toBeLessThan(240) // < 4 a second on average
    const kinds = new Set(skates.map((c) => c.key))
    expect(kinds).toEqual(new Set<SfxKey>(['skate_stride', 'skate_stop', 'skate_cross']))
  })

  it('the horn and the roar are for home goals only', () => {
    const goals = game.stream.filter((e) => e.type === 'goal')
    const homeGoals = goals.filter((g) => g.type === 'goal' && homeIds.has(g.scorer)).length
    expect(plan.cues.filter((c) => c.key === 'horn_goal').length).toBe(homeGoals)
  })

  it('never picks the same variant twice in a row, nor one of the last two when it has four', () => {
    let seed = 3
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const p = new VariantPicker(rand)
    for (const n of [2, 3, 5, 6]) {
      let last = -1, before = -1
      const counts = new Array(n).fill(0)
      for (let i = 0; i < 2000; i++) {
        const v = p.pick(`k${n}`, n)
        expect(v).not.toBe(last)
        if (n >= 4) expect(v).not.toBe(before)
        before = last
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(n)
        counts[v]++
        last = v
      }
      for (const c of counts) expect(c).toBeGreaterThan(2000 / n / 2) // every variant gets used
    }
    expect(p.pick('one', 1)).toBe(0)
  })

  it('a home shot past the net from in close gets a groan, one from the point does not, and theirs never', () => {
    const miss = (shooter: string, x: number): GameEvent => ({ t: 100, period: 1, type: 'missedShot', shooter, from: { x, y: 0 }, target: { x: 1, y: 0.1 }, result: 'wide' }) as GameEvent
    const of = (e: GameEvent) => planGameSfx([e], { homeIds: new Set(['h']) }).cues
    const slot = of(miss('h', 0.78)), point = of(miss('h', 0.3)), theirs = of(miss('a', 0.78))
    expect(slot.map((c) => c.key)).toContain('crowd_groan')
    expect(point.map((c) => c.key)).not.toContain('crowd_groan')
    expect(theirs.map((c) => c.key)).not.toContain('crowd_groan')
    const jump = (l: typeof slot): number => Math.max(0, ...l.flatMap((c) => c.moods ?? []).map((m) => m.amount))
    expect(jump(slot)).toBeGreaterThan(jump(theirs))
    expect(jump(point)).toBe(0)
  })

  it('a sound is as hard as what made it', () => {
    const hits = game.stream.filter((e) => e.type === 'hit')
    const cues = plan.cues.filter((c) => c.src === 'hit' && (c.key === 'boards_body' || c.key === 'check') && c.bus === 'fx')
    expect(cues.length).toBeGreaterThanOrEqual(hits.length)
    const soft = cues.filter((c) => c.hard! < 0.35), big = cues.filter((c) => c.hard! > 0.65)
    const mean = (l: typeof cues): number => l.reduce((a, c) => a + c.gain, 0) / Math.max(1, l.length)
    if (soft.length && big.length) expect(mean(big)).toBeGreaterThan(mean(soft) * 1.3)
    // a small one is one bump: no glass, no crowd
    for (const h of hits) if (h.type === 'hit' && (h.force ?? 0.5) < 0.5) {
      // (planned on its own: in the whole game a big hit may fall within a tenth of a second of it)
      const own = planGameSfx([h], { homeIds: new Set([h.by as string]) }).cues
      expect(own.length).toBeGreaterThan(0)
      expect(own.some((c) => c.key === 'glass_body' || c.bus === 'crowd')).toBe(false)
    }
    expect(hardness('check', 1).lowpassHz).toBeGreaterThan(hardness('check', 0.2).lowpassHz * 2)
    expect(hardness('check', 1).rate).toBeLessThan(hardness('check', 0).rate)
  })

  it('a save sounds like what he stopped it with', () => {
    const want = { glove: 'save_glove', blocker: 'save_blocker', stick: 'save_blocker', chest: 'save_pad', pad: 'save_pad' } as const
    const saves = game.stream.flatMap((e) => (e.type === 'save' && e.saveWith ? [want[e.saveWith]] : []))
    expect(saves.length).toBeGreaterThan(10)
    const played = plan.cues.filter((c) => c.src === 'save' && c.bus === 'fx').map((c) => c.key)
    for (const k of ['save_glove', 'save_blocker', 'save_pad'] as const) expect(played.filter((x) => x === k).length).toBeGreaterThanOrEqual(saves.filter((x) => x === k).length)
  })

  it('knows whose end the play is in', () => {
    const P = plan.pressure!
    expect(P.length).toBe(plan.puckT.length)
    expect(Math.max(...P)).toBeGreaterThan(0.8)
    expect(Math.min(...P)).toBeLessThan(-0.8)
    // a home shot from close in is taken with the building up, a visitors' one is not
    const shots = game.stream.filter((e) => e.type === 'shot' && e.danger > 0.15)
    const at = (ours: boolean): number[] => shots.flatMap((e) => (e.type === 'shot' && homeIds.has(e.shooter) === ours ? [pressureAt(plan, (e.playT ?? e.t) - 0.3)] : []))
    const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length
    expect(mean(at(true))).toBeGreaterThan(0.3)
    expect(mean(at(false))).toBeLessThan(-0.3)
  })

  it('the same game plans the same sounds', () => {
    expect(planGameSfx(game.stream, { homeIds }).cues).toEqual(plan.cues)
  })

  it('jitter and space behave', () => {
    for (let i = 0; i < 200; i++) {
      const j = jitter('stick_pass')
      expect(Math.abs(j.rate - 1)).toBeLessThanOrEqual(0.07)
      expect(Math.abs(j.gainDb)).toBeLessThanOrEqual(1.5)
    }
    expect(spatial(0.8, 0, 0).pan).toBeGreaterThan(0.3)
    expect(spatial(-0.8, 0, 0).pan).toBeLessThan(-0.3)
    expect(spatial(0.8, 0, 0.8).pan).toBeCloseTo(0)
    expect(spatial(0.9, 0, -0.9).gain).toBeLessThan(spatial(0, 0, 0).gain)
    expect(clockSeconds('04:31')).toBe(271)
    expect(Math.abs(listenerAt(plan, 600))).toBeLessThanOrEqual(1)
  })
})
