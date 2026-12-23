/**
 * Inline highlight video in The Feed: clips play in the timeline as you scroll, like a social feed, no pop-up.
 *
 *   - ONE renderer for the whole Feed (a ClipStage, clipStage.ts), moved into the post most in view when the
 *     scrolling settles. Never a second WebGL context for the timeline.
 *   - Every other clip shows a poster frame: drawn once on that same renderer and cached (per clip and camera).
 *   - Muted inline (the clips carry no sound today); paused, and not drawing at all, once its post leaves the view
 *     or the full player is open.
 *   - A tap opens the full player (HighlightPlayer.tsx) with the camera switch.
 *
 * Posters are drawn only while the timeline is still: scrolling itself never waits on the renderer.
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { HighlightClip } from '../../../worker/protocol'
import type { SimClient } from '../../../worker/client'
import { readHighlightCamera, type HighlightCamera } from '../../lib/matchCamera'
import { Icon } from '../primitives'
import { Icons } from '../icons'
import { t } from '../../i18n'
import { ClipStage } from './clipStage'
import { useHighlights, type HighlightAsk } from './HighlightPlayer'
import './playback.css'

/** How much of a post must be on screen before its clip plays. */
const PLAY_RATIO = 0.6
/** Below this the playing clip stops at once, mid-scroll (it is leaving the view). */
const STOP_RATIO = 0.25
/** The timeline counts as still this long after the last scroll. */
const SETTLE_MS = 180
/** Posters drawn per still moment (the rest wait for the next one). */
const POSTERS_PER_SETTLE = 3

/** 'posters' = the timeline shows poster frames only and a tap plays (a slow machine; set from the console or a
 *  future graphics option: localStorage hockeyFeedInline = 'posters'). Default: clips play inline. */
const readInlineMode = (): 'play' | 'posters' => {
  try { return localStorage.getItem('hockeyFeedInline') === 'posters' ? 'posters' : 'play' } catch { return 'play' }
}

const posters = new Map<string, string>()
const clips = new Map<string, HighlightClip | null>()
const keep = <K, V>(m: Map<K, V>, k: K, v: V, max: number): void => {
  m.delete(k)
  m.set(k, v)
  if (m.size > max) {
    const old = m.keys().next().value as K
    const gone = m.get(old)
    m.delete(old)
    // a poster dropped from the cache gives its image back
    if (typeof gone === 'string' && gone.startsWith('blob:')) URL.revokeObjectURL(gone)
  }
}
const nextFrame = (): Promise<void> => new Promise((ok) => requestAnimationFrame(() => ok()))
const posterKey = (id: string, cam: HighlightCamera): string => `${id}|${cam}`
export const posterOf = (id: string, cam: HighlightCamera): string | null => posters.get(posterKey(id, cam)) ?? null

interface Entry {
  el: HTMLElement
  slot: HTMLElement
  ids: string[]
  ratio: number
  /** Which clip of a Top 5 is on (they count down, 5 first). */
  idx: number
  order: number[]
  setPoster(url: string | null): void
  setLive(on: boolean): void
  setNoTape(on: boolean): void
}

export class InlineFeed {
  private stage: ClipStage | null = null
  private entries = new Set<Entry>()
  private byEl = new Map<Element, Entry>()
  private io: IntersectionObserver | null
  private active: Entry | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private busy = false
  private again = false
  private held = false
  private dead = false
  private unsub: () => void
  private lastScroll = 0

  constructor(private client: SimClient) {
    this.io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => {
      for (const e of es) {
        const entry = this.byEl.get(e.target)
        if (entry) entry.ratio = e.isIntersecting ? e.intersectionRatio : 0
      }
      // leaving the view: stop now, do not wait for the scrolling to settle
      if (this.active && this.active.ratio < STOP_RATIO) this.park()
      this.schedule()
    }, { threshold: [0, 0.1, STOP_RATIO, 0.4, 0.5, PLAY_RATIO, 0.75, 0.9, 1] })
    document.addEventListener('scroll', this.onScroll, { capture: true, passive: true })
    // the full player is open: the inline clip holds still and stops drawing
    this.unsub = useHighlights.subscribe((s) => {
      const held = s.ask !== null
      if (held === this.held) return
      this.held = held
      if (held) this.park()
      else this.schedule()
    })
  }

  register(e: Entry): () => void {
    this.entries.add(e)
    this.byEl.set(e.el, e)
    this.io?.observe(e.el)
    return () => {
      this.io?.unobserve(e.el)
      this.entries.delete(e)
      this.byEl.delete(e.el)
      if (this.active === e) {
        this.park()
        this.stage?.el.remove()
      }
    }
  }

  private schedule(): void {
    if (this.dead) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; void this.settle() }, SETTLE_MS)
  }

  /** Stop the playing clip and stop drawing; its post goes back to its poster. */
  private park(): void {
    const a = this.active
    this.active = null
    this.stage?.pause()
    this.stage?.setRunning(false)
    a?.setLive(false)
  }

  private async clip(id: string): Promise<HighlightClip | null> {
    if (clips.has(id)) return clips.get(id) ?? null
    const r = await this.client.getHighlightClip(id).catch(() => null)
    const c = r && r.type === 'highlightClip' ? r.clip : null
    keep(clips, id, c, 30)
    return c
  }

  private ensureStage(): ClipStage {
    if (!this.stage) this.stage = new ClipStage()
    return this.stage
  }

  /** The timeline is still: the clip in view plays on; otherwise draw the missing posters in view, then play the
   *  post most in view. Each poster is its own frame's work, so a settle never freezes the page for long. */
  private async settle(): Promise<void> {
    if (this.dead) return
    if (this.busy) { this.again = true; return }
    this.busy = true
    try {
      const cam = readHighlightCamera()
      let best: Entry | null = null
      for (const e of this.entries) if (e.ratio >= PLAY_RATIO && (!best || e.ratio > best.ratio)) best = e
      if (this.held || readInlineMode() === 'posters') best = null
      if (best && best === this.active && this.stage) {
        // the same post is still the one in view: it plays on (drawing again after a scroll)
        this.stage.setRunning(true)
        if (!this.stage.isPlaying) this.stage.play()
        return
      }
      if (this.active) this.park()
      // posters for what is on screen (not the one about to play: it gets its poster as it starts)
      const missing = [...this.entries].filter((e) => e.ratio > 0 && e !== best && !posters.has(posterKey(e.ids[e.order[0]!]!, cam)))
      if (missing.length > 0) {
        const stage = this.ensureStage()
        // drawn out of sight: the stage sits in no post while it makes posters
        stage.el.remove()
        stage.setRunning(false)
        for (const e of missing.slice(0, POSTERS_PER_SETTLE)) {
          if (this.dead || this.moving()) break
          const id = e.ids[e.order[0]!]!
          const c = await this.clip(id)
          if (!c) { e.setNoTape(true); continue }
          await nextFrame()
          const url = await stage.poster(c, cam)
          if (url) { keep(posters, posterKey(id, cam), url, 120); e.setPoster(url) }
        }
        if (missing.length > POSTERS_PER_SETTLE) this.again = true
      }
      if (!best || this.moving()) return
      const stage = this.ensureStage()
      const id = best.ids[best.order[best.idx]!]!
      const c = await this.clip(id)
      if (this.dead || this.held || best.ratio < PLAY_RATIO) return
      if (!c) { best.setNoTape(true); return }
      const key = posterKey(id, cam)
      stage.el.remove()
      await nextFrame()
      if (!posters.has(key)) {
        // one load serves both: the poster frame, then the clip plays from its start
        const url = await stage.poster(c, cam)
        if (url) { keep(posters, key, url, 120); if (best.idx === 0) best.setPoster(url) }
      } else {
        await stage.show(c, cam, { playing: false })
      }
      if (this.dead || this.held || best.ratio < PLAY_RATIO) return
      this.active = best
      stage.attach(best.slot)
      stage.setRunning(true)
      const entry = best
      stage.onEnd = () => {
        // a Top 5 runs on to the next play; a single moment loops
        if (entry.ids.length < 2 || this.active !== entry) return false
        entry.idx = (entry.idx + 1) % entry.ids.length
        void this.clip(entry.ids[entry.order[entry.idx]!]!).then((next) => {
          if (next && this.active === entry && !this.dead) void stage.show(next, readHighlightCamera(), { playing: true })
        })
        return true
      }
      stage.seek(0)
      stage.play()
      entry.setLive(true)
    } finally {
      this.busy = false
      if (this.again && !this.dead) { this.again = false; this.schedule() }
    }
  }

  /** The timeline is moving (a scroll in the last SETTLE_MS). */
  private moving(): boolean { return performance.now() - this.lastScroll < SETTLE_MS }

  /**
   * A scroll: a 3D clip holds its frame while the timeline moves (the page scrolls at the screen's own rate, the
   * clip carries on when the scrolling stops); a 2D clip costs next to nothing and keeps playing.
   */
  private onScroll = (): void => {
    this.lastScroll = performance.now()
    if (this.active && this.stage?.is3d) this.stage.setRunning(false)
    this.schedule()
  }

  destroy(): void {
    this.dead = true
    if (this.timer) clearTimeout(this.timer)
    this.io?.disconnect()
    this.unsub()
    document.removeEventListener('scroll', this.onScroll, { capture: true })
    this.stage?.destroy()
    this.stage = null
  }
}

const InlineFeedContext = createContext<InlineFeed | null>(null)
export const InlineFeedProvider = InlineFeedContext.Provider

/** One InlineFeed for a mounted timeline; destroyed (renderer and all) when the timeline goes. */
export function useInlineFeed(client: SimClient): InlineFeed | null {
  const [feed, setFeed] = useState<InlineFeed | null>(null)
  useEffect(() => {
    const f = new InlineFeed(client)
    setFeed(f)
    return () => { f.destroy(); setFeed(null) }
  }, [client])
  return feed
}

/** A highlights post's clip, inline: the poster, the clip playing when the post is the one in view, tap for more. */
export function InlineClip({ ask, top5 }: { ask: HighlightAsk; top5: boolean }): JSX.Element {
  const feed = useContext(InlineFeedContext)
  const box = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const cam = readHighlightCamera()
  const order = ask.momentIds.length > 1 ? ask.momentIds.map((_, i) => i).reverse() : [0]
  const [poster, setPoster] = useState<string | null>(() => posterOf(ask.momentIds[order[0]!]!, cam))
  const [live, setLive] = useState(false)
  const [noTape, setNoTape] = useState(false)
  const key = ask.momentIds.join(',')
  useEffect(() => {
    const el = box.current
    const sl = slot.current
    if (!feed || !el || !sl) return
    return feed.register({ el, slot: sl, ids: ask.momentIds, ratio: 0, idx: 0, order, setPoster, setLive, setNoTape })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, key])
  const open = (): void => useHighlights.getState().show(ask)
  return (
    // A single clip that will not re-create leaves the words standing on their own, not an empty player.
    <div ref={box} hidden={noTape && !live && ask.momentIds.length === 1} className={`feed-inline${cam === '2d' ? ' r2d' : ''}${live ? ' live' : ''}`} role="button" tabIndex={0}
      aria-label={top5 ? t('highlights.watchTop5') : t('highlights.watch')} title={t('highlights.tapForMore')}
      onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}>
      <div ref={slot} className="feed-inline-view" />
      {poster ? <img className="feed-inline-poster" src={poster} alt="" draggable={false} /> : <div className="feed-inline-poster feed-inline-blank" />}
      {!live && <span className="feed-inline-play"><Icon size={24}><Icons.Play /></Icon></span>}
      {noTape && !live && <span className="feed-inline-note">{t('highlights.noTapeShort')}</span>}
      {top5 && <span className="feed-inline-tag">{t('highlights.top5')}</span>}
    </div>
  )
}
