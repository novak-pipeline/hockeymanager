/**
 * The match sound plan: every event type maps to a sound, the plan only uses keys the build
 * produces (scripts/sfx/keys.json), variants never repeat back to back, skates stay sparse.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameEventType, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import {
  BED_KEYS, CrowdBuzz, EVENT_SFX, SFX_KEYS, VariantPicker, bedMix, clockSeconds, crowdIntensity, jitter, listenerAt,
  planGameSfx, spatial, type SfxKey,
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
    // the table covers every key but the beds (they loop under everything, from the crowd model)
    const tabled = new Set(Object.values(EVENT_SFX).flat())
    for (const k of SFX_KEYS) if (!BED_KEYS.includes(k)) expect(tabled.has(k), k).toBe(true)
  })

  it('the plan is time-sorted and the skates stay sparse', () => {
    for (let i = 1; i < plan.cues.length; i++) expect(plan.cues[i]!.at).toBeGreaterThanOrEqual(plan.cues[i - 1]!.at)
    const skates = plan.cues.filter((c) => c.src === 'frame')
    expect(skates.length).toBeGreaterThan(200)
    const perSec = new Map<number, number>()
    for (const c of skates) perSec.set(Math.floor(c.at), (perSec.get(Math.floor(c.at)) ?? 0) + 1)
    // 7 per frame-second window; a cue sits inside its frame gap, so a clock second can see a few more
    expect(Math.max(...perSec.values())).toBeLessThanOrEqual(12)
    expect(skates.length / (plan.cues[plan.cues.length - 1]!.at / 60)).toBeLessThan(240) // < 4 a second on average
    const kinds = new Set(skates.map((c) => c.key))
    expect(kinds).toEqual(new Set<SfxKey>(['skate_stride', 'skate_stop', 'skate_cross']))
  })

  it('the horn and the roar are for home goals only', () => {
    const goals = game.stream.filter((e) => e.type === 'goal')
    const homeGoals = goals.filter((g) => g.type === 'goal' && homeIds.has(g.scorer)).length
    expect(plan.cues.filter((c) => c.key === 'horn_goal').length).toBe(homeGoals)
  })

  it('never picks the same variant twice in a row', () => {
    let seed = 3
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const p = new VariantPicker(rand)
    for (const n of [2, 3, 5, 6]) {
      let last = -1
      const counts = new Array(n).fill(0)
      for (let i = 0; i < 2000; i++) {
        const v = p.pick(`k${n}`, n)
        expect(v).not.toBe(last)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(n)
        counts[v]++
        last = v
      }
      for (const c of counts) expect(c).toBeGreaterThan(2000 / n / 2) // every variant gets used
    }
    expect(p.pick('one', 1)).toBe(0)
  })

  it('jitter, space and the crowd behave', () => {
    for (let i = 0; i < 200; i++) {
      const j = jitter('stick_pass')
      expect(Math.abs(j.rate - 1)).toBeLessThanOrEqual(0.07)
      expect(Math.abs(j.gainDb)).toBeLessThanOrEqual(1.5)
    }
    expect(spatial(0.8, 0, 0).pan).toBeGreaterThan(0.3)
    expect(spatial(-0.8, 0, 0).pan).toBeLessThan(-0.3)
    expect(spatial(0.8, 0, 0.8).pan).toBeCloseTo(0)
    expect(spatial(0.9, 0, -0.9).gain).toBeLessThan(spatial(0, 0, 0).gain)
    const base = { heat: 0.2, period: 1, remaining: 900, scoreDiff: 0, buzz: 0 }
    expect(crowdIntensity({ ...base, period: 3, remaining: 60 })).toBeGreaterThan(crowdIntensity(base))
    expect(crowdIntensity({ ...base, period: 4 })).toBeGreaterThan(crowdIntensity(base))
    expect(crowdIntensity({ ...base, heat: 0.9 })).toBeGreaterThan(crowdIntensity(base))
    expect(crowdIntensity({ ...base, scoreDiff: 5 })).toBeLessThan(crowdIntensity(base))
    expect(bedMix(1).bed_hot).toBeGreaterThan(bedMix(0).bed_hot)
    const b = new CrowdBuzz(5)
    b.bump(10, 0.8)
    expect(b.at(10)).toBeCloseTo(0.8)
    expect(b.at(20)).toBeLessThan(0.2)
    expect(clockSeconds('04:31')).toBe(271)
    expect(Math.abs(listenerAt(plan, 600))).toBeLessThanOrEqual(1)
  })
})
