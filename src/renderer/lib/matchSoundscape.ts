/**
 * Runs a game's sound plan against the viewer's clock (DOM-free; MatchSfx is the sink).
 *
 * It fires the planned cues the playback crosses — but only in continuous live play: a seek,
 * a fast-forward, a cut, or a replay passes cues without firing them (the same rule the
 * broadcast cues follow, CUE_JUMP_S), so a jump never machine-guns a minute of hockey into one
 * frame. When the plan runs faster than real time (a highlights mode at 2×+) the small stuff
 * (skates, stick taps) drops out first.
 *
 * It also runs the building: the crowd's intensity (rivalry heat, the score, the clock, and the
 * buzz of what just happened) drives the beds, whistles and horns duck them, and a hot crowd
 * starts a chant in a lull.
 */
import { CrowdBuzz, clockSeconds, crowdIntensity, listenerAt, type PlannedCue, type SfxBus, type SfxKey, type SfxPlan } from './sfxPlan'

export interface SoundSink {
  play(key: SfxKey, gain: number, x: number, y: number, bus: SfxBus, listenerX: number): void
  setCrowd(intensity: number): void
  duck(seconds: number): void
  chant(seconds: number): void
}

export interface SoundscapeView {
  period: number
  clock: string
  homeScore: number
  awayScore: number
}

/** A clock jump bigger than this (s) is a seek / cut, not playback (MatchViewer's CUE_JUMP_S). */
export const SOUND_JUMP_S = 4

const SMALL = (k: SfxKey): boolean => k.startsWith('skate') || k === 'stick_handle' || k === 'stick_receive' || k === 'puck_drop'
const BIG = new Set<SfxKey>(['whistle', 'horn_goal', 'horn_period', 'post', 'shot_slap', 'crowd_roar', 'crowd_groan', 'crowd_boo', 'crowd_swell', 'organ', 'boards_body', 'glass_body'])

export class MatchSoundscape {
  private head = 0
  private lastAbs = -1
  private lastWall = 0
  private rate = 1
  private buzz = new CrowdBuzz(5)
  private lastCrowdAt = -1e9
  private lastChant = -1e9
  /** The last intensity sent to the sink (the demo reads it). */
  intensity = 0

  constructor(
    private readonly plan: SfxPlan,
    private readonly heatAt: (absT: number) => number,
    private readonly sink: SoundSink,
  ) {}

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
    const prev = this.lastAbs
    const jumped = prev < 0 || absT < prev || absT - prev > SOUND_JUMP_S
    if (!live || jumped) {
      this.resync(absT)
      this.lastWall = wallS
      if (jumped && prev >= 0) this.buzz.reset(absT)
    } else {
      const dw = wallS - this.lastWall
      if (dw > 0.001) this.rate = this.rate * 0.85 + ((absT - prev) / dw) * 0.15
      this.lastWall = wallS
      this.lastAbs = absT
      const lx = follow ? listenerAt(this.plan, absT) : 0
      const cues = this.plan.cues
      while (this.head < cues.length && cues[this.head]!.at <= absT) {
        const c = cues[this.head++]!
        if (this.rate > 1.7 && SMALL(c.key)) continue
        if (this.rate > 3.5 && !BIG.has(c.key)) continue
        this.sink.play(c.key, c.gain, c.x, c.y, c.bus, lx)
        if (c.buzz) this.buzz.bump(c.at, c.buzz)
        if (c.duck) this.sink.duck(c.duck)
        if (c.key === 'whistle' && this.intensity > 0.55 && c.at - this.lastChant > 120) {
          this.sink.chant(10)
          this.lastChant = c.at
        }
        fired.push(c)
      }
    }
    // the building's level, a few times a second of game time
    if (Math.abs(absT - this.lastCrowdAt) >= 0.25) {
      this.lastCrowdAt = absT
      this.intensity = crowdIntensity({
        heat: this.heatAt(absT),
        period: view.period,
        remaining: clockSeconds(view.clock),
        scoreDiff: view.homeScore - view.awayScore,
        buzz: this.buzz.at(absT),
      })
      this.sink.setCrowd(this.intensity)
    }
    return fired
  }
}
