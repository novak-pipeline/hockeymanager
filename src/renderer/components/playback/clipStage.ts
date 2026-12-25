/**
 * A highlight clip on a renderer: the full player builds one per clip it shows, The Feed's inline video keeps ONE
 * and moves it from post to post (a single WebGL context however long the timeline). Clips are re-rendered live
 * from their event stream, so any camera works on any clip: the flat 2D rink, every camera the match viewer has,
 * and the replay angles. Switching between 3D cameras re-aims; switching to or from 2D swaps the renderer.
 * Also: poster frames (one picture of a clip, drawn once and cached) and pausing the drawing off-screen.
 */
import { MatchTimeline, RinkRenderer, type MatchView, type PlayerLabels, type RinkColors } from '@render2d'
import { teamKitArt } from '@render2d/clubArt/kit'
import { liveIdentity } from '@render2d/clubArt/liveIdentity'
import { Rink3dRenderer, type CameraPreset } from '@render3d'
import type { HighlightClip } from '../../../worker/protocol'
import { render3dPrefs } from '../../lib/matchGraphics'
import type { HighlightCamera } from '../../lib/matchCamera'
import { clubLogoUrl } from '../Crest'
import { surname } from './markText'

const AWAY_WHITE = 0xf4f5f7
const lum = (rgb: number): number => (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255
const dark = (p: number, s: number): number => (lum(p) <= 0.72 ? p : lum(s) <= 0.72 ? s : 0x1a2a4a)

/** The colours, kits and name labels a clip is drawn with. */
export function clipArt(clip: HighlightClip): { colors: RinkColors; colors3d: RinkColors; labels: PlayerLabels } {
  const labels: PlayerLabels = {}
  for (const [pid, name] of Object.entries(clip.names)) {
    const n = clip.numbers[pid]
    const h = clip.hands[pid]
    const skinTone = clip.skinTones?.[pid]
    const size = clip.sizes?.[pid]
    labels[pid] = { ...(skinTone !== undefined ? { skinTone } : {}), lastName: surname(name), ...(n !== undefined ? { number: n } : {}), ...(clip.letters?.[pid] ? { letter: clip.letters[pid] } : {}), ...(h ? { handedness: h } : {}), ...(size ? { heightCm: size[0], weightKg: size[1] } : {}), ...(clip.builds?.[pid] ? { build: clip.builds[pid] } : {}) }
  }
  const colors: RinkColors = { home: dark(clip.home.colors.primary, clip.home.colors.secondary), away: AWAY_WHITE }
  const homeIdentity = liveIdentity(clip.home.identity, clip.home.name)
  const awayIdentity = liveIdentity(clip.away.identity, clip.away.name)
  const colors3d: RinkColors = {
    home: colors.home,
    away: dark(clip.away.colors.primary, clip.away.colors.secondary),
    homeName: clip.home.name,
    awayName: clip.away.name,
    homeClub: [clip.home.colors.primary, clip.home.colors.secondary],
    awayClub: [clip.away.colors.primary, clip.away.colors.secondary],
    ...(homeIdentity ? { homeKit: teamKitArt(homeIdentity, clip.home.colors, 'home', clip.home.abbr) } : {}),
    ...(awayIdentity ? { awayKit: teamKitArt(awayIdentity, clip.away.colors, 'away', clip.away.abbr) } : {}),
  }
  return { colors, colors3d, labels }
}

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
  get len(): number { return this.clip ? Math.max(0.1, this.clip.to - this.clip.from) : 0.1 }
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
    const home = new Set(clip.homePlayerIds)
    const tl = new MatchTimeline(clip.stream, (id) => home.has(id))
    this.dur = tl.duration || 1
    const art = clipArt(clip)
    if (r instanceof Rink3dRenderer) {
      r.setEventStream(clip.stream)
      r.load(tl, art.colors3d, art.labels)
      void Promise.all([clubLogoUrl(clip.home.name, clip.home.identity), clubLogoUrl(clip.away.name, clip.away.identity)]).then(([h, a]) => {
        if (this.ren === r && this.clip === clip && (h || a)) void r.setTeamLogos({ home: h ?? null, away: a ?? null })
      })
    } else {
      r.load(tl, art.colors, art.labels)
    }
    r.onUpdate((v) => this.tick(r, v))
    r.setSpeed(this.speed)
    this.aim()
    r.seekFraction(clip.from / this.dur)
    if (this.playing) r.play()
  }

  private aim(): void {
    const r = this.ren
    const clip = this.clip
    if (!(r instanceof Rink3dRenderer) || !clip) return
    const angle = this.cam === 'replay' || this.cam === 'behindNet'
    r.setCamera(angle || this.cam === '2d' ? 'broadcast' : (this.cam as CameraPreset))
    r.setHelmetPlayer(this.cam === 'helmet' ? (this.helmet ?? clip.subjectId ?? null) : null)
    r.setReplay(angle ? clip.at : null, {
      ...(this.cam === 'behindNet' ? { mode: 'behindNet' as const } : {}),
      ...(clip.subjectId ? { subject: clip.subjectId } : {}),
    })
  }

  private tick(r: Ren, v: MatchView): void {
    const clip = this.clip
    if (r !== this.ren || !clip) return
    const s = v.progress * this.dur - clip.from
    this.at = Math.max(0, Math.min(this.len, s))
    this.onTime?.(this.at)
    if (s >= this.len || v.ended) {
      if (this.onEnd?.()) return
      r.seekFraction(clip.from / this.dur)
      if (this.playing) r.play()
    }
  }

  private time(): number { return this.at }

  play(): void { this.playing = true; this.ren?.play() }
  pause(): void { this.playing = false; this.ren?.pause() }
  get isPlaying(): boolean { return this.playing }
  setSpeed(x: number): void { this.speed = x; this.ren?.setSpeed(x) }
  /** Seconds into the clip. */
  seek(s: number): void {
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
      const at = Math.max(clip.from, Math.min(clip.to, clip.at - 0.4))
      r.seekFraction(at / this.dur)
      try { return await r.snapshot() } catch { return null }
    })
  }

  destroy(): void {
    this.dead = true
    this.ren?.destroy()
    this.ren = null
    this.el.remove()
  }
}
