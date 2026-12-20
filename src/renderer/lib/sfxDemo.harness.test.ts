/**
 * SFX demo plan (on demand: `npm run build:sfx -- --demo`, or SFX_DEMO=1 npx vitest run <this>).
 *
 * Sims a watched game, runs 60 s of it through the SAME planner, soundscape and variant/jitter
 * rules the match viewer uses (a recording sink stands in for Web Audio), and writes the
 * resolved mix — every hit with its variant, rate, gain, pan and brightness, plus the crowd
 * intensity, ducks and chants — to .cache/sfx-demo/plan.json. scripts/sfx/demo.py renders it
 * offline from the built export and analyses the result.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { GameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { computeGameHeat, gameHeatAt } from '@engine/story/rivalryHeat'
import { periodBases } from '../../render2d/timeline'
import { MatchSoundscape, type SoundSink } from './matchSoundscape'
import { MIX, SOUND_LEVEL } from './sfx'
import { VariantPicker, jitter, planGameSfx, spatial, type SfxBus, type SfxKey } from './sfxPlan'

const RUN = !!process.env.SFX_DEMO
const LAB = (process.env.SFX_LAB || 'K:/sfx-lab').replace(/\\/g, '/')
const OUT = join(__dirname, '../../../.cache/sfx-demo')

describe.skipIf(!RUN)('sfx demo plan', () => {
  it('writes 60 s of a watched game as a resolved mix', () => {
    const manPath = join(LAB, 'export', 'manifest.json')
    expect(existsSync(manPath), 'run npm run build:sfx first').toBe(true)
    const man = JSON.parse(readFileSync(manPath, 'utf8')) as { sounds: Record<string, { files: Array<{ file: string }> }> }

    const data = generateLeague({ seed: 41 })
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    const team = (i: number) => data.teams.get(data.league.teams[i]!)!
    // a game with a home goal in it (try a few seeds)
    let game = agentSimGame(team(2), team(5), resolve, { seed: 7, intensity: 1 })
    let homeIds = new Set<string>(team(2).roster)
    for (let s = 7; s < 20; s++) {
      game = agentSimGame(team(2), team(5), resolve, { seed: s, intensity: 1 })
      if (game.stream.some((e) => e.type === 'goal' && homeIds.has(e.scorer))) break
    }
    homeIds = new Set<string>(team(2).roster)
    const plan = planGameSfx(game.stream, { homeIds })
    const heat = computeGameHeat(game.stream, { sideOf: (id) => (homeIds.has(id) ? 'home' : 'away') })
    const bases = periodBases(game.stream)
    const timed = game.stream.filter((e) => e.type !== 'frame').map((ev) => ({ at: playAbsT(ev, bases), ev })).sort((a, b) => a.at - b.at)

    // the window: 40 s before the first home goal (else the busiest minute)
    const goal = timed.find((x) => x.ev.type === 'goal' && homeIds.has((x.ev as Extract<GameEvent, { type: 'goal' }>).scorer))
    const start = Math.max(1, (goal?.at ?? 600) - 40)
    const dur = 60

    // the viewer's state at a time (score, period, clock)
    let ix = 0
    const view = { period: 1, clock: '20:00', homeScore: 0, awayScore: 0 }
    const advanceView = (t: number): void => {
      while (ix < timed.length && timed[ix]!.at <= t) {
        const ev = timed[ix++]!.ev
        view.period = ev.period
        const left = Math.max(0, (ev.period >= 4 ? 300 : 1200) - ev.t)
        view.clock = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(Math.floor(left % 60)).padStart(2, '0')}`
        if (ev.type === 'goal') { if (homeIds.has(ev.scorer)) view.homeScore++; else view.awayScore++ }
      }
    }

    let seed = 12345
    const rand = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const picker = new VariantPicker(rand)
    let now = 0
    const hits: Array<Record<string, number | string>> = []
    const ducks: Array<{ t: number; s: number }> = []
    const chants: Array<{ t: number; s: number }> = []
    const crowd: Array<{ t: number; i: number }> = []
    const sink: SoundSink = {
      play(key: SfxKey, gain: number, x: number, y: number, bus: SfxBus, lx: number) {
        const n = man.sounds[key]?.files.length ?? 0
        if (!n) return
        const v = picker.pick(key, n)
        const j = jitter(key, rand)
        const sp = bus === 'fx' ? spatial(x, y, lx) : { pan: (rand() * 2 - 1) * 0.15, gain: 1, lowpassHz: 20000 }
        hits.push({
          t: +(now - start).toFixed(4), key, file: man.sounds[key]!.files[v]!.file, bus,
          rate: +j.rate.toFixed(4), gain: +(Math.min(1.5, gain) * (SOUND_LEVEL[key] ?? 0.7) * 10 ** (j.gainDb / 20) * sp.gain).toFixed(4),
          pan: +sp.pan.toFixed(3), lowpass: Math.round(sp.lowpassHz),
        })
      },
      setCrowd(i: number) { crowd.push({ t: +(now - start).toFixed(3), i: +i.toFixed(3) }) },
      duck(s: number) { ducks.push({ t: +(now - start).toFixed(3), s }) },
      chant(s: number) { chants.push({ t: +(now - start).toFixed(3), s }) },
    }
    const sc = new MatchSoundscape(plan, (t) => gameHeatAt(heat, t), sink)
    advanceView(start)
    sc.resync(start)
    for (let f = 0; f <= dur * 60; f++) {
      now = start + f / 60
      advanceView(now)
      sc.update(now, now, view, true, true)
    }
    const variantsByKey: Record<string, number> = {}
    for (const [k, s] of Object.entries(man.sounds)) variantsByKey[k] = s.files.length
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, 'plan.json'), JSON.stringify({ mix: MIX, start, dur, goalAt: goal ? goal.at - start : null, hits, crowd, ducks, chants, variantsByKey }, null, 1))
    // consecutive hits of one sound never reuse the variant
    const lastFile = new Map<string, string>()
    for (const h of hits) {
      expect(lastFile.get(h.key as string)).not.toBe(h.file)
      lastFile.set(h.key as string, h.file as string)
    }
    expect(hits.length).toBeGreaterThan(60)
    console.log(`sfx demo: ${hits.length} hits in ${dur} s from ${start.toFixed(0)} s (home goal at +${goal ? (goal.at - start).toFixed(1) : '-'} s)`)
  }, 300_000) // sims up to a dozen games to find a home goal
})
