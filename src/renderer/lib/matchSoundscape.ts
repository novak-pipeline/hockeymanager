/**
 * Runs a game's sound plan against the viewer's clock (DOM-free; MatchSfx is the sink).
 *
 * It fires the planned cues the playback crosses — but only in continuous live play: a seek,
 * a fast-forward, a cut, or a replay passes cues without firing them (the same rule the
 * broadcast cues follow, CUE_JUMP_S), so a jump never machine-guns a minute of hockey into one
 * frame. When the plan runs faster than real time (a highlights mode at 2×+) the small stuff
 * (skates, stick taps) drops out first.
 *
 * It also runs the building (crowdModel.ts): the night, the score, the clock, where the play is and
 * what just happened set the levels of the crowd's layers. The moods run on the wall clock, so a
 * roar dies away under the replay instead of being cut or held. Around the game it plays the shows
 * (showSounds.ts) on the picture's own seconds.
 *
 * The picture's clock stops dead with the last event and while the viewer is paused. The building does
 * not: idle(), called by a timer, lets a roar die away, and plays what the last horn set off.
 */
import { CrowdMoods, crowdEdge, crowdMix, type CrowdMix, type CrowdNight, type Mood, type MoodPush } from './crowdModel'
import type { ShowSound } from './showSounds'
import { clockSeconds, listenerAt, pressureAt, type PlannedCue, type SfxBus, type SfxKey, type SfxPlan } from './sfxPlan'

export interface SoundSink {
  play(key: SfxKey, gain: number, x: number, y: number, bus: SfxBus, listenerX: number, hard?: number): void
  setCrowd(mix: CrowdMix): void
  duck(seconds: number): void
}

export interface SoundscapeView {
  period: number
  clock: string
  homeScore: number
  awayScore: number
  /** The playback stands at the end of the game. */
  ended?: boolean
}

/** A clock jump bigger than this (s) is a seek / cut, not playback (MatchViewer's CUE_JUMP_S). */
export const SOUND_JUMP_S = 4
/** The crowd's levels are sent this often (s of wall clock), and at once when something happens. */
const CROWD_EVERY_S = 0.1

const SMALL = (k: SfxKey): boolean => k.startsWith('skate') || k === 'stick_handle' || k === 'stick_receive' || k === 'puck_drop' || k === 'hat_land'
const BIG = new Set<SfxKey>(['whistle', 'horn_goal', 'horn_period', 'post', 'shot_slap', 'crowd_roar', 'crowd_cheer', 'crowd_groan', 'crowd_boo', 'crowd_away', 'crowd_swell', 'crowd_clap', 'organ', 'boards_body', 'glass_body'])
const PLAIN: CrowdNight = { playoff: false, size: 0.85 }

export class MatchSoundscape {
  private head = 0
  private lastAbs = -1
  private lastWall = 0
  private rate = 1
  private readonly moods = new CrowdMoods()
  private lastCrowdAt = -1e9
  private pressure = 0
  /** After the last event: the cues still to come, on the wall clock from when the picture stopped. */
  private tail: { from: number; abs: number; head: number } | null = null
  private last: { absT: number; view: SoundscapeView } | null = null
  private show: { sound: ShowSound; head: number; s: number } | null = null
  /** The last levels sent to the sink. */
  mix: CrowdMix | null = null

  constructor(
    private readonly plan: SfxPlan,
    private readonly heatAt: (absT: number) => number,
    private readonly sink: SoundSink,
    private night: CrowdNight = PLAIN,
  ) {
    this.moods.stamina = night.playoff ? 1.25 : 1
  }

  /** What kind of night it is (known a moment after the game opens). */
  setNight(night: CrowdNight): void {
    this.night = night
    this.moods.stamina = night.playoff ? 1.25 : 1
  }

  /** Move the head to `absT` without firing anything (seek / cut / replay). */
  resync(absT: number): void {
    const c = this.plan.cues
    let lo = 0
    let hi = c.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (c[m]!.at <= absT) lo = m + 1
      else hi = m
    }
    this.head = lo
    this.lastAbs = absT
  }

  /**
   * Called every rendered frame.
   * @param live    continuous live play (not a replay, not a fast-forward)
   * @param follow  the listener follows the play (3D broadcast camera); false = centre ice (2D)
   */
  update(absT: number, wallS: number, view: SoundscapeView, live: boolean, follow: boolean): PlannedCue[] {
    const fired: PlannedCue[] = []
    if (this.show) { this.lastWall = wallS; return fired }
    this.last = { absT, view }
    const prev = this.lastAbs
    const jumped = prev < 0 || absT < prev || absT - prev > SOUND_JUMP_S
    const dw = Math.max(0, wallS - this.lastWall)
    let stirred = false
    if (!live || jumped) {
      this.resync(absT)
      if (live && !view.ended) this.tail = null
      // (a replay or a fast-forward leaves the moods to die away; a jump in live play is another part of the game)
      if (jumped && live && prev >= 0 && Math.abs(absT - prev) > 30) this.moods.clear()
    } else {
      if (dw > 0.001) this.rate = this.rate * 0.85 + ((absT - prev) / dw) * 0.15
      this.lastAbs = absT
      const lx = follow ? listenerAt(this.plan, absT) : 0
      const cues = this.plan.cues
      while (this.head < cues.length && cues[this.head]!.at <= absT) {
        const c = cues[this.head++]!
        if (c.moods) { for (const m of c.moods) this.moods.push(wallS, m); stirred = true }
        if (this.rate > 1.7 && SMALL(c.key)) continue
        if (this.rate > 3.5 && !BIG.has(c.key)) continue
        this.sink.play(c.key, c.gain, c.x, c.y, c.bus, lx, c.hard)
        if (c.duck) this.sink.duck(c.duck)
        fired.push(c)
      }
    }
    this.lastWall = wallS
    if (live && view.ended && !jumped && !this.tail) this.tail = { from: wallS, abs: absT, head: this.head }
    if (stirred || Math.abs(wallS - this.lastCrowdAt) >= CROWD_EVERY_S) {
      this.breathe(absT, wallS, view, live)
    }
    return fired
  }

  /** Called by a timer: keeps the building going while the picture's clock stands. */
  idle(wallS: number): void {
    if (this.show || !this.last) return
    const tail = this.tail, cues = this.plan.cues
    let stirred = false
    while (tail && tail.head < cues.length && cues[tail.head]!.at - tail.abs <= wallS - tail.from) {
      const c = cues[tail.head++]!
      if (wallS - tail.from - (c.at - tail.abs) > 1.5) continue
      if (c.moods) { for (const m of c.moods) this.moods.push(wallS, m); stirred = true }
      this.sink.play(c.key, c.gain, c.x, c.y, c.bus, 0, c.hard)
      if (c.duck) this.sink.duck(c.duck)
    }
    if (!stirred && (wallS - this.lastWall < 0.15 || wallS - this.lastCrowdAt < CROWD_EVERY_S)) return
    this.breathe(this.last.absT, wallS, this.last.view, false)
  }

  /** Works out the crowd's levels and sends them. */
  private breathe(absT: number, wallS: number, view: SoundscapeView, live: boolean): void {
    const dt = Math.min(1, Math.max(0, wallS - this.lastCrowdAt))
    this.lastCrowdAt = wallS
    // a building warms to a long shift over some seconds, and lets go a little slower
    const to = live ? pressureAt(this.plan, absT) : 0
    this.pressure += (to - this.pressure) * (1 - Math.exp(-dt / (Math.abs(to) > Math.abs(this.pressure) ? 1.8 : 2.6)))
    const now = { heat: this.heatAt(absT), period: view.period, remaining: clockSeconds(view.clock), scoreDiff: view.homeScore - view.awayScore, pressure: this.pressure }
    this.send(crowdMix(crowdEdge(now, this.night), this.pressure, this.moods.at(wallS), this.night))
  }

  /** Something the broadcast stages (an ovation, a tribute): the building answers. */
  stir(wallS: number, moods: readonly MoodPush[], key?: SfxKey, gain = 0.7): void {
    for (const m of moods) this.moods.push(wallS, m)
    if (key) this.sink.play(key, gain, 0, 0, 'crowd', 0)
  }

  /** A show takes the floor (before the game, after a series) until endShow(). */
  startShow(sound: ShowSound): void {
    this.show = { sound, head: 0, s: -1 }
  }

  endShow(): void { this.show = null }

  /** The show's picture is `s` seconds in. */
  showAt(s: number, wallS: number): void {
    const q = this.show
    if (!q) return
    // (a hitch or a skip passes cues without firing them, as in the game)
    const live = s >= q.s && s - q.s < SOUND_JUMP_S
    while (q.head < q.sound.cues.length && q.sound.cues[q.head]!.at <= s) {
      const c = q.sound.cues[q.head++]!
      if (!live && s - c.at > 0.5) continue
      this.sink.play(c.key, c.gain, c.x, c.y, c.bus, 0)
      if (c.duck) this.sink.duck(c.duck)
    }
    q.s = s
    if (Math.abs(wallS - this.lastCrowdAt) < CROWD_EVERY_S) return
    this.lastCrowdAt = wallS
    const m: Record<Mood, number> = { up: 0, lift: 0, boo: 0, hush: 0, clap: 0, ...q.sound.mood(s) }
    this.send(crowdMix(this.night.playoff ? 0.4 : 0.22, 0, m, this.night))
  }

  private send(mix: CrowdMix): void {
    this.mix = mix
    this.sink.setCrowd(mix)
  }
}
