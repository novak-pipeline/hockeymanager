/**
 * A highlight clip on a renderer: the full player builds one per clip it shows, The Feed's inline video keeps ONE
 * and moves it from post to post (a single WebGL context however long the timeline). Clips are re-rendered live
 * from their event stream, so any camera works on any clip: the flat 2D rink, every camera the match viewer has,
 * and the replay angles. Switching between 3D cameras re-aims; switching to or from 2D swaps the renderer.
 * Also: poster frames (one picture of a clip, drawn once and cached) and pausing the drawing off-screen.
 */
import { MatchTimeline, RinkRenderer, type MatchView, type PlayerLabels, type RinkColors } from '@render2d'
import { discColour, dressGame } from '@render2d/clubArt/gameKits'
import { Rink3dRenderer, type CameraPreset } from '@render3d'
import type { HighlightClip } from '../../../worker/protocol'
import { render3dPrefs } from '../../lib/matchGraphics'
import type { HighlightCamera } from '../../lib/matchCamera'
import { clubLogoUrl } from '../Crest'
import { looksOf, modLooks } from '../../lib/looks'
import { surname } from './markText'
import { partBefore } from '@engine/highlights/parts'
import { PartReel } from './reel'
import { t } from '../../i18n'

const AWAY_WHITE = 0xf4f5f7
const lum = (rgb: number): number => (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255
const dark = (p: number, s: number): number => (lum(p) <= 0.72 ? p : lum(s) <= 0.72 ? s : 0x1a2a4a)

/** The colours, kits and name labels a clip is drawn with. */
export function clipArt(clip: HighlightClip): { colors: RinkColors; colors3d: RinkColors; labels: PlayerLabels } {
  const labels: PlayerLabels = {}, looks = looksOf(clip.photos)
  for (const [pid, name] of Object.entries(clip.names)) {
    const n = clip.numbers[pid]
    const h = clip.hands[pid]
    const skinTone = clip.skinTones?.[pid]
    const size = clip.sizes?.[pid]
    labels[pid] = { ...(skinTone !== undefined ? { skinTone } : {}), lastName: surname(name), ...(n !== undefined ? { number: n } : {}), ...(clip.letters?.[pid] ? { letter: clip.letters[pid] } : {}), ...(h ? { handedness: h } : {}), ...(size ? { heightCm: size[0], weightKg: size[1] } : {}), ...(clip.builds?.[pid] ? { build: clip.builds[pid] } : {}), ...(clip.heads?.[pid] ? { head: clip.heads[pid] } : {}), ...(looks[pid] ? { look: looks[pid] } : {}), ...(clip.marks?.[pid] ? { marks: clip.marks[pid] } : {}) }
  }
  const worn = dressGame(clip.home, clip.away, clip.night), usual = dark(clip.home.colors.primary, clip.home.colors.secondary)
  const colors: RinkColors = { home: discColour(worn.home, usual, 'home'), away: discColour(worn.away, AWAY_WHITE, 'away') }
  const colors3d: RinkColors = {
    home: usual,
    away: dark(clip.away.colors.primary, clip.away.colors.secondary),
    homeName: clip.home.name,
    awayName: clip.away.name,
    homeClub: [clip.home.colors.primary, clip.home.colors.secondary],
    awayClub: [clip.away.colors.primary, clip.away.colors.secondary],
    ...(worn.home ? { homeKit: worn.home.art } : {}),
    ...(worn.away ? { awayKit: worn.away.art } : {}),
  }
  return { colors, colors3d, labels }
}

/** The words in the corner of a clip in parts. */
export const reelWords = { goal: (n: number, of: number): string => t('highlights.goalOf', { n, of }), get hats(): string { return t('highlights.hats') } }

type Ren = RinkRenderer | Rink3dRenderer

export class ClipStage {
  /** The element the renderer draws into; put it where the clip should be seen (attach). */
  readonly el: HTMLDivElement
  private ren: Ren | null = null
  private clip: HighlightClip | null = null
  private dur = 1
  private cam: HighlightCamera = '2d'
  private helmet: string | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private dead = false
  private playing = true
  private speed = 1
  private running = true
  private at = 0
  /** A clip in parts (a hat trick), or null: one goal. */
  private reel: PartReel | null = null
  /** Playback position, seconds into the clip. */
  onTime: ((s: number) => void) | null = null
  /** The clip ran out. Return true when the host moved on to something else; otherwise it loops. */
  onEnd: (() => boolean) | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'clip-stage'
  }

  get current(): HighlightClip | null { return this.clip }
  get camera(): HighlightCamera { return this.cam }
  get len(): number { return this.reel ? this.reel.length : this.clip ? Math.max(0.1, this.clip.to - this.clip.from) : 0.1 }
  get is3d(): boolean { return this.ren instanceof Rink3dRenderer }

  /** Operations run one after another (a renderer swap is async; a second call never races the first). */
  private run<T>(op: () => Promise<T>): Promise<T> {
    const next = this.queue.then(op, op)
    this.queue = next.catch(() => undefined)
    return next
  }

  /** Show a clip from a camera, playing or held on its first frame. */
  show(clip: HighlightClip, cam: HighlightCamera, opts: { playing?: boolean; helmet?: string | null } = {}): Promise<void> {
    return this.run(async () => {
      if (this.dead) return
      this.cam = cam
      this.helmet = opts.helmet ?? null
      this.playing = opts.playing ?? true
      await this.ensure(cam !== '2d')
      this.load(clip)
    })
  }

  /** Another camera on the same clip (the clip carries on from where it was). */
  setCamera(cam: HighlightCamera, helmet?: string | null): Promise<void> {
    return this.run(async () => {
      if (this.dead) return
      const was = this.time()
      this.cam = cam
      if (helmet !== undefined) this.helmet = helmet
      const swap = (cam !== '2d') !== this.is3d
      await this.ensure(cam !== '2d')
      if (swap && this.clip) this.load(this.clip)
      else this.aim()
      this.seek(was)
    })
  }

  private async ensure(want3d: boolean): Promise<void> {
    if (want3d) await modLooks()
    if (this.ren && this.is3d === want3d) return
    this.ren?.destroy()
    this.ren = null
    const art = this.clip ? clipArt(this.clip) : null
    const r: Ren = want3d
      ? await Rink3dRenderer.create(this.el, art?.colors3d, render3dPrefs())
      : await RinkRenderer.create(this.el, art?.colors)
    if (this.dead) { r.destroy(); return }
    this.ren = r
    if (!this.running) r.setRunning(false)
    requestAnimationFrame(() => this.ren?.resize())
  }

  private load(clip: HighlightClip): void {
    const r = this.ren
    if (!r) return
    this.clip = clip
    this.at = 0
    this.reel?.destroy()
    this.reel = null
    if (clip.parts?.length) {
      const { colors3d } = clipArt(clip)
      const his = clip.parts[0]!.homeSide
      this.reel = new PartReel(clip.parts, this.el, { home: clip.home.abbr, away: clip.away.abbr, homeColor: colors3d.home, awayColor: colors3d.away, wipe: his ? colors3d.home : colors3d.away }, reelWords)
    }
    this.tape()
    r.onUpdate((v) => this.tick(r, v))
    r.setSpeed(this.speed)
    this.aim()
    r.seekFraction((this.reel ? this.reel.part.from : clip.from) / this.dur)
    if (this.playing) r.play()
  }

  /** The tape that is on, onto the renderer. */
  private tape(): void {
    const r = this.ren
    const clip = this.clip
    if (!r || !clip) return
    const reel = this.reel
    const stream = reel ? reel.stream : clip.stream
    const home = new Set(clip.homePlayerIds)
    const tl = new MatchTimeline(stream, (id) => home.has(id), reel ? partBefore(reel.part) : undefined)
    this.dur = tl.duration || 1
    const art = clipArt(clip)
    if (r instanceof Rink3dRenderer) {
      r.setEventStream(stream)
      r.load(tl, art.colors3d, art.labels)
      void Promise.all([clubLogoUrl(clip.home.name, clip.home.identity), clubLogoUrl(clip.away.name, clip.away.identity)]).then(([h, a]) => {
        if (this.ren === r && this.clip === clip && (h || a)) void r.setTeamLogos({ home: h ?? null, away: a ?? null })
      })
    } else {
      r.load(tl, art.colors, art.labels)
    }
  }

  /** Go to a part (its tape when it is another one) and a second of it. */
  private toPart(i: number, at: number): void {
    const [r, reel] = [this.ren, this.reel]
    if (!r || !reel) return
    const was = reel.index
    if (reel.go(i)) this.tape()
    r.seekFraction(at / this.dur)
    if (reel.index !== was) this.aim()
    if (this.playing) r.play()
  }

  private aim(): void {
    const r = this.ren
    const clip = this.clip
    if (!(r instanceof Rink3dRenderer) || !clip) return
    const angle = this.cam === 'replay' || this.cam === 'behindNet'
    r.setCamera(angle || this.cam === '2d' ? 'broadcast' : (this.cam as CameraPreset))
    r.setHelmetPlayer(this.cam === 'helmet' ? (this.helmet ?? clip.subjectId ?? null) : null)
    // (the hats have a picture of their own, from whatever camera the goals are watched)
    const hats = this.reel?.part.kind === 'hats'
    r.showHats(hats)
    r.setReplay(angle && !hats ? (this.reel?.part.at ?? clip.at) : null, {
      ...(this.cam === 'behindNet' ? { mode: 'behindNet' as const } : {}),
      ...(clip.subjectId ? { subject: clip.subjectId } : {}),
    })
  }

  private tick(r: Ren, v: MatchView): void {
    const clip = this.clip
    if (r !== this.ren || !clip) return
    if (this.reel) return this.tickParts(r, this.reel, v)
    const s = v.progress * this.dur - clip.from
    this.at = Math.max(0, Math.min(this.len, s))
    this.onTime?.(this.at)
    if (s >= this.len || v.ended) {
      if (this.onEnd?.()) return
      r.seekFraction(clip.from / this.dur)
      if (this.playing) r.play()
    }
  }

  private tickParts(r: Ren, reel: PartReel, v: MatchView): void {
    const at = v.progress * this.dur
    this.at = reel.time(at)
    reel.show(at)
    this.onTime?.(this.at)
    if (reel.cutting || (at < reel.part.to && !v.ended)) return
    const next = reel.index + 1
    if (next < reel.parts.length) {
      const p = reel.parts[next]!
      // (the hats are the same tape, from another place: a plain cut)
      if (p.stream) reel.cut(() => this.toPart(next, p.from))
      else { reel.go(next); this.aim(); if (v.ended) r.pause() }
      return
    }
    if (this.onEnd?.()) return
    reel.cut(() => this.toPart(0, reel.parts[0]!.from))
  }

  private time(): number { return this.at }

  play(): void { this.playing = true; this.ren?.play() }
  pause(): void { this.playing = false; this.ren?.pause() }
  get isPlaying(): boolean { return this.playing }
  setSpeed(x: number): void { this.speed = x; this.ren?.setSpeed(x) }
  /** Seconds into the clip. */
  seek(s: number): void {
    if (this.reel) {
      const to = this.reel.where(s)
      this.reel.stopCut()
      this.toPart(to.i, to.at)
      if (!this.playing) this.ren?.pause()
      return
    }
    if (this.clip) this.ren?.seekFraction((this.clip.from + Math.max(0, Math.min(this.len, s))) / this.dur)
  }

  /** Put the picture in `host` (moving the one renderer there; its GL context goes with the canvas). */
  attach(host: HTMLElement): void {
    if (this.el.parentElement !== host) host.appendChild(this.el)
    this.resize()
  }
  resize(): void { requestAnimationFrame(() => this.ren?.resize()) }

  /** Stop drawing (off-screen, nothing to show) or start again. */
  setRunning(on: boolean): void {
    this.running = on
    this.ren?.setRunning(on)
  }

  /**
   * A poster frame of a clip: shown from the current camera a beat before the moment, as an image (object URL).
   * Leaves the stage holding that clip, paused there.
   */
  poster(clip: HighlightClip, cam: HighlightCamera): Promise<string | null> {
    return this.run(async () => {
      if (this.dead) return null
      this.cam = cam
      this.playing = false
      await this.ensure(cam !== '2d')
      const r = this.ren
      if (!r) return null
      this.load(clip)
      r.pause()
      if (this.reel) {
        // (a hat trick: the hats on their way down; without them his last goal there is)
        const hats = this.reel.parts.findIndex((p) => p.kind === 'hats')
        const p = this.reel.parts[hats < 0 ? this.reel.parts.length - 1 : hats]!
        this.toPart(hats < 0 ? this.reel.parts.length - 1 : hats, hats < 0 ? p.at - 0.4 : Math.min(p.to, p.at + 5.4))
        r.pause()
        try { return await r.snapshot() } catch { return null }
      }
      const at = Math.max(clip.from, Math.min(clip.to, clip.at - 0.4))
      r.seekFraction(at / this.dur)
      try { return await r.snapshot() } catch { return null }
    })
  }

  destroy(): void {
    this.dead = true
    this.reel?.destroy()
    this.reel = null
    this.ren?.destroy()
    this.ren = null
    this.el.remove()
  }
}
