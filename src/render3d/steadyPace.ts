/**
 * An even pace on a fast screen. A picture that takes 8 ms on a 240 Hz screen stands for two refreshes, then three, then two: more
 * pictures a second than 80, and still it judders. This draws every second, third or fourth refresh instead, the highest whole share
 * the PC holds with room to spare, and changes its mind rarely. Only from about 116 Hz: a slower screen gets every refresh.
 *
 * Ask `due` at every refresh; draw when it says so and tell `done` how long the page's thread was at it.
 */
const mid = (xs: readonly number[], at = 0.5): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * at))] ?? 0 }

export const STEADY = {
  /** Never slower than this many pictures a second by choice. */
  least: 58,
  /** A share is tried only when the slow pictures (19 in 20 are quicker) fit in this much of its time. */
  room: 0.78,
  /** Down when more than `missed` of the pictures of the last `overS` seconds came late; up after `calmS` without. */
  missed: 0.12, overS: 2, calmS: 10,
  /** A share that did not hold is left alone this long, twice as long each time after (s). */
  againS: 30, againMostS: 480,
} as const

export class SteadyPace {
  /** Refreshes a picture stands for. */
  share = 1
  /** The screen's refresh, ms (0 = not known yet). */
  refresh = 0
  private called = -1
  private drawn = -1
  /** This many refreshes in a row were let go: the time between two such calls is the screen's own. */
  private idle = 0
  private readonly gaps: number[] = []
  private readonly costs: number[] = []
  private late = 0
  private since = 0
  private readonly again = new Map<number, { at: number; wait: number }>()

  /** With what an earlier one found out about this screen, it need not find out again. */
  constructor(known?: { refresh: number; share: number }) {
    if (known) { this.refresh = known.refresh; this.share = Math.min(known.share, this.most) }
  }

  /** The most refreshes a picture may stand for here. */
  get most(): number { return this.refresh > 0 ? Math.max(1, Math.floor(1000 / this.refresh / STEADY.least + 0.02)) : 1 }

  /** After a pause, a hidden window or another screen: nothing before this counts. */
  forget(): void { this.called = this.drawn = -1; this.idle = 0; this.late = 0; this.since = 0 }

  due(t: number): boolean {
    const gap = this.called < 0 ? 0 : t - this.called
    this.called = t
    if (gap > 250 || gap < 0) { this.forget(); this.called = t }
    else if (gap > 0) {
      if (this.idle > 0) this.learn(gap)
      // (the first call after a picture comes late when the thread, or the card behind it, was still busy: React's part is in here)
      else if (this.refresh > 0 && gap > 1.5 * this.refresh) this.cost(gap - this.refresh)
    }
    if (this.refresh === 0) {
      // every other refresh until the screen's rate is known (a sixth of a second at 240 Hz)
      if (this.idle > 0) { this.idle = 0; this.drawn = t; return true }
      this.idle++
      return false
    }
    const stood = this.drawn < 0 ? Infinity : t - this.drawn
    if (stood < (this.share - 0.5) * this.refresh) { this.idle++; return false }
    this.idle = 0
    this.drawn = t
    if (stood < 250) this.judge(t, stood)
    return true
  }

  done(ms: number): void { this.cost(ms) }

  private cost(ms: number): void { this.costs.push(ms); if (this.costs.length > 300) this.costs.shift() }

  private learn(gap: number): void {
    this.gaps.push(gap)
    if (this.gaps.length > 24) this.gaps.shift()
    if (this.gaps.length < 10) return
    // (a refresh missed while nothing was drawn makes a gap longer, never shorter)
    const is = mid(this.gaps, 0.3)
    if (this.refresh > 0 && Math.abs(is / this.refresh - 1) < 0.1) return
    this.refresh = is
    this.again.clear()
    this.start()
  }

  /** The first share on this screen: the quickest whose time the pictures so far fit in. */
  private start(): void {
    const c = mid(this.costs, 0.75)
    this.share = 1
    while (this.share < this.most && c > STEADY.room * this.share * this.refresh) this.share++
    this.late = this.since = 0
  }

  private judge(t: number, stood: number): void {
    // (another, faster screen: its refreshes come quicker than the one we know)
    if (this.share === 1 && stood < 0.75 * this.refresh) { this.refresh = 0; this.gaps.length = 0; return }
    const s = stood / 1000
    this.late += ((stood > (this.share + 0.5) * this.refresh ? 1 : 0) - this.late) * Math.min(1, s / STEADY.overS)
    this.since += s
    if (this.late > STEADY.missed) {
      if (this.since < STEADY.overS || this.share >= this.most) return
      const was = this.again.get(this.share), wait = Math.min(STEADY.againMostS, was ? was.wait * 2 : STEADY.againS)
      this.again.set(this.share, { at: t + wait * 1000, wait })
      this.share++
      this.late = this.since = 0
      return
    }
    if (this.share === 1 || this.since < STEADY.calmS || this.late > STEADY.missed / 4) return
    const to = this.share - 1
    if (t < (this.again.get(to)?.at ?? 0) || mid(this.costs, 0.95) > STEADY.room * to * this.refresh) return
    this.share = to
    this.late = this.since = 0
  }
}
