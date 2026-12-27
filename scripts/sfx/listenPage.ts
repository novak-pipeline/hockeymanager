/**
 * Plays the listening page's moments through the game's own sound code into memory (scripts/sfx/listen.mjs
 * bundles this twice: with today's src/renderer/lib and, to compare, with an older commit's).
 * The page's AudioContext is an OfflineAudioContext: it has no output device, nothing is ever heard.
 */
import { MatchSfx } from '@lib/sfx'
import { planGameSfx } from '@lib/sfxPlan'
import { MatchSoundscape } from '@lib/matchSoundscape'
import { cardSound, cardSoundsStart } from '@lib/cardSounds'
import * as extra from '@extra'

const SR = 48000
const STEP = 0.02
/** Seconds played before the clip starts, so the beds are up; cut off again. */
const LEAD = 3

interface View { t: number; heat: number; period: number; clock: string; homeScore: number; awayScore: number }
interface Scene { id: string; at: number; from: number; to: number; end: number; playoff: boolean; homeIds: string[]; views: View[]; stream: never[] }

// repeatable: the same dice for every clip
let seed = 1
Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
let clock = 0
performance.now = () => clock * 1000

async function render(seconds: number, setup: (sfx: MatchSfx) => Promise<((t: number) => void) | void>): Promise<Float32Array[]> {
  seed = 4242
  clock = 0
  const total = seconds + LEAD
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR)
  const go = ctx.resume.bind(ctx)
  Object.defineProperty(ctx, 'state', { get: () => 'running' })
  Object.defineProperty(ctx, 'close', { value: async () => undefined })
  ;(window as unknown as Record<string, unknown>)['AudioContext'] = function () { return ctx }
  const sfx = new MatchSfx()
  const step = await setup(sfx)
  if (step) for (let t = STEP; t < total - 0.05; t += STEP) {
    void ctx.suspend(t).then(async () => {
      clock = ctx.currentTime
      step(clock - LEAD)
      // let the sounds' own "ended" events and any loading land before the next step
      await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0) })
      void go()
    })
  }
  const out = await ctx.startRendering()
  return [0, 1].map((c) => out.getChannelData(c).slice(LEAD * SR))
}

const viewAt = (s: Scene, t: number): View => { let v = s.views[0]!; for (const q of s.views) if (q.t <= t) v = q; return v }

const api = {
  /** A stretch of a watched game, as the match viewer drives it. */
  async game(s: Scene): Promise<Float32Array[]> {
    return render(s.to - s.from, async (sfx) => {
      await sfx.loadRecorded()
      const plan = planGameSfx(s.stream, { homeIds: new Set(s.homeIds) })
      const Sc = MatchSoundscape as unknown as new (...a: unknown[]) => MatchSoundscape
      const sc = new Sc(plan, (t: number) => viewAt(s, t).heat, sfx, extra.night(s.playoff))
      ;(sfx.startCrowd as (n?: number) => void)(extra.isNew ? undefined : 0.3)
      sc.resync(s.from - LEAD)
      // (after the last horn the picture stands and the building goes on)
      let over = false
      // (after the last event the viewer's clock stops and it reports no more; only the timer goes on)
      return (t) => {
        const at = Math.min(s.end, s.from + t), ended = at >= s.end
        if (!over) sc.update(at, clock, { ...viewAt(s, s.from + t), ended } as never, true, true)
        over = ended
        extra.idle(sc)
      }
    })
  },
  /** The pregame show or the scenes after a series. Older code had no sound for them: the crowd's bed alone. */
  async show(seconds: number, from: number, plan: unknown): Promise<Float32Array[]> {
    return render(seconds, async (sfx) => {
      await sfx.loadRecorded()
      return extra.show(sfx, plan, from)
    })
  },
  async pack(): Promise<Float32Array[]> {
    let first = true
    // tear, five cards dealt, two plain ones, a gold and the big one: the times are PackOpening.tsx's own
    const beats: Array<[number, () => void]> = [
      [0.3, cardSound.tear], [1.84, cardSound.deal], [2.8, cardSound.deal], [3.32, cardSound.flip], [4.2, cardSound.deal], [4.72, cardSound.flip],
      [5.6, cardSound.deal], [6.12, cardSound.charge], [6.13, () => cardSound.rung(1)], [6.7, () => cardSound.rung(2)], [7.6, cardSound.gold],
      [11, cardSound.deal], [11.76, cardSound.charge], [11.77, () => cardSound.rung(1)], [12.3, () => cardSound.rung(2)], [12.8, () => cardSound.rung(3)], [13.9, cardSound.diamond],
    ]
    return render(21, async (sfx) => {
      // the recordings are in before the pack is torn, as they are when it has been on screen a moment
      await sfx.loadRecorded()
      cardSoundsStart()
      await new Promise((r) => setTimeout(r, 300))
      return (t) => { if (first) { first = false } while (beats[0] && beats[0][0] <= t) beats.shift()![1]() }
    })
  },
  async sounds(seconds: number, list: Array<[number, string, number, string]>): Promise<Float32Array[]> {
    return render(seconds, async (sfx) => {
      await sfx.loadRecorded()
      const l = [...list]
      return (t) => { while (l[0] && l[0][0] <= t) { const [, k, g, bus] = l.shift()!; sfx.play(k as never, g, 0, 0, bus as never, 0) } }
    })
  },
  /** The crowd's bed alone in an even game (listen.py looks for repeats and holes in it). */
  async bed(seconds: number): Promise<Float32Array[]> {
    return render(seconds, async (sfx) => {
      await sfx.loadRecorded()
      ;(sfx.startCrowd as (n?: number) => void)(extra.isNew ? undefined : 0.3)
    })
  },
  /** The same game with the sound off: must come back as zeros. */
  async muted(s: Scene, how: 'master' | 'off'): Promise<Float32Array[]> {
    return render(4, async (sfx) => {
      if (how === 'master') sfx.setPrefs({ master: 0, effects: 1, crowd: 1 }); else sfx.setEnabled(false)
      await sfx.loadRecorded()
      if (how === 'master') sfx.setPrefs({ master: 0, effects: 1, crowd: 1 }); else sfx.setEnabled(false)
      ;(sfx.startCrowd as () => void)()
      return (t) => { if (Math.round(t / STEP) % 25 === 0) sfx.play('horn_goal', 1, 0, 0, 'fx', 0) }
    })
  },
}
;(window as unknown as { listen: typeof api }).listen = api
