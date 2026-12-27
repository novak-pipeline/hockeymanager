/**
 * A clip in parts (engine/highlights/parts.ts) on a renderer: which part is on, its score and clock in a corner, and the
 * short wipe from one to the next. The highlight player, the Feed's inline video and My Replays all play it through this,
 * so the time they show, their scrubber and their cameras are the same for one goal and for a whole hat trick. A clip
 * without parts never comes here.
 */
import { partAt, partSheet, partStart, partStream, partsLength, type ClipPart } from '@engine/highlights/parts'

const WIPE_MS = 420

export interface ReelLook { home: string; away: string; homeColor: number; awayColor: number; wipe: number }

const css = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`
/** Black or white, whichever reads on it. */
const ink = (c: number): string => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255) > 140 ? '#10141a' : '#ffffff')

export class PartReel {
  readonly length: number
  private i = 0
  private wipe: HTMLDivElement
  private bug: HTMLDivElement
  private timer: ReturnType<typeof setTimeout> | null = null
  private said = ''

  constructor(readonly parts: readonly ClipPart[], host: HTMLElement, look: ReelLook, private words: { goal(n: number, of: number): string; hats: string }) {
    this.length = partsLength(parts)
    this.bug = document.createElement('div')
    this.bug.className = 'reel-bug'
    this.bug.innerHTML = '<span class="a"><b></b><i></i></span><span class="h"><b></b><i></i></span><span class="c"></span><span class="w"></span>'
    const [a, h] = [this.bug.querySelector<HTMLElement>('.a')!, this.bug.querySelector<HTMLElement>('.h')!]
    a.querySelector('b')!.textContent = look.away
    h.querySelector('b')!.textContent = look.home
    a.style.background = css(look.awayColor); a.style.color = ink(look.awayColor)
    h.style.background = css(look.homeColor); h.style.color = ink(look.homeColor)
    this.wipe = document.createElement('div')
    this.wipe.className = 'reel-wipe'
    this.wipe.style.background = css(look.wipe)
    host.append(this.bug, this.wipe)
  }

  get part(): ClipPart { return this.parts[this.i]! }
  get index(): number { return this.i }
  /** Put the clip on a part. True when that is another tape than the one before (it must be loaded). */
  go(i: number): boolean {
    const was = partStream(this.parts, this.i)
    this.i = Math.max(0, Math.min(this.parts.length - 1, i))
    return partStream(this.parts, this.i) !== was
  }
  get stream(): ReturnType<typeof partStream> { return partStream(this.parts, this.i) }
  /** Seconds into the clip, from a second of the tape that is on. */
  time(at: number): number { return partStart(this.parts, this.i) + Math.max(0, Math.min(this.part.to, at) - this.part.from) }
  where(s: number): { i: number; at: number } { return partAt(this.parts, s) }

  /** The corner: score, period, clock and which of his goals this is. */
  show(at: number): void {
    const p = this.part
    const s = partSheet(p, this.stream, at)
    const goals = this.parts.filter((x) => x.kind === 'goal')
    const period = s.period <= 3 ? `P${s.period}` : s.period === 4 ? 'OT' : `OT${s.period - 3}`
    const text = [s.away, s.home, `${period} ${s.clock}`, p.kind === 'hats' ? this.words.hats : this.words.goal(p.n, Math.max(...goals.map((g) => g.n)))]
    if (text.join() === this.said) return
    this.said = text.join()
    ;['.a i', '.h i', '.c', '.w'].forEach((q, k) => { this.bug.querySelector(q)!.textContent = String(text[k]) })
  }

  /** A band of the club's colour goes across; `change` runs while it covers the picture. */
  cut(change: () => void): void {
    if (this.timer) return
    this.wipe.classList.remove('on')
    void this.wipe.offsetWidth
    this.wipe.classList.add('on')
    this.timer = setTimeout(() => { this.timer = null; change() }, WIPE_MS / 2)
  }
  /** A cut is under way: the picture is still the old part's. */
  get cutting(): boolean { return this.timer !== null }
  stopCut(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.wipe.classList.remove('on')
  }
  destroy(): void {
    this.stopCut()
    this.wipe.remove()
    this.bug.remove()
  }
}
