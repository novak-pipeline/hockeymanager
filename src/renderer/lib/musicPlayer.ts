/**
 * The music player: one <audio> element playing the soundtrack between games.
 *
 * soundtrack.ts decides WHAT plays (track list, shuffle order, settings); this plays it. Audio
 * comes from the main process (window.hockey.music, src/main/musicArt.ts) one track at a time.
 * With no bridge or no audio files the player reports `count: 0` and does nothing, so the UI
 * hides it. A watched game holds the music (hold('match', true)): the match has its own
 * soundscape and booth.
 */
import {
  Playlist, THEME, TRACKS, availableTracks, readMusicPrefs, writeMusicPrefs,
  type MusicPrefs, type Track,
} from './soundtrack'

interface MusicBridge {
  list(): Promise<string[]>
  file(name: string): Promise<Uint8Array | null>
}
function musicBridge(): MusicBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { hockey?: { music?: MusicBridge } }).hockey?.music ?? null
}

export interface MusicState {
  /** Tracks with audio on this machine. 0 = no player. */
  count: number
  track: Track | null
  /** Sound is coming out (or about to): on, not paused, not held. */
  playing: boolean
  /** The listener paused it (this session only; the on/off setting is the one that persists). */
  paused: boolean
  /** Something else has the floor (a watched game). */
  held: boolean
  on: boolean
  volume: number
}

const FADE_MS = 500
/** Slider position to element volume: squared, so the low half of the slider is usable. */
const gainOf = (v: number): number => v * v

class MusicPlayer {
  private prefs: MusicPrefs = readMusicPrefs()
  private tracks: Track[] = []
  /** The title theme, if its audio is here; `title` = the menus before a career are up. */
  private theme: Track | null = null
  private title = false
  private readonly playlist = new Playlist([])
  private el: HTMLAudioElement | null = null
  private url: string | null = null
  private loaded: Track | null = null
  private loadToken = 0
  private paused = false
  private readonly holds = new Set<string>()
  private fade: ReturnType<typeof setInterval> | null = null
  private started = false
  private gestureArmed = false
  private readonly listeners = new Set<() => void>()
  private state: MusicState = { count: 0, track: null, playing: false, paused: false, held: false, on: this.prefs.on, volume: this.prefs.volume }

  // ── store (useSyncExternalStore) ──
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getState = (): MusicState => this.state

  private publish(): void {
    this.state = {
      count: this.tracks.length,
      track: this.loaded,
      playing: this.wants(),
      paused: this.paused,
      held: this.holds.size > 0,
      on: this.prefs.on,
      volume: this.prefs.volume,
    }
    for (const fn of this.listeners) fn()
  }

  private wants(): boolean {
    return this.prefs.on && !this.paused && this.holds.size === 0 && (this.onTheme() || this.tracks.length > 0)
  }

  /** The theme is what should play now. */
  private onTheme(): boolean {
    return this.title && this.theme !== null
  }

  // ── lifecycle ──

  /** Find the audio and start playing if the setting says so. Safe to call more than once. */
  async start(): Promise<void> {
    if (this.started) return
    this.started = true
    const bridge = musicBridge()
    if (!bridge) return
    let files: string[] = []
    try { files = await bridge.list() } catch { /* no music */ }
    this.tracks = availableTracks(TRACKS, Array.isArray(files) ? files : [])
    this.playlist.setIds(this.tracks.map((t) => t.id))
    this.theme = Array.isArray(files) && files.includes(THEME.file) ? THEME : null
    this.publish()
    this.sync()
  }

  /** The menus before a career are up (the theme loops), or a career has opened (it fades out for the songs). */
  setTitle(on: boolean): void {
    if (this.title === on) return
    this.title = on
    if (on) this.paused = false
    this.publish()
    this.sync()
  }

  // ── controls ──

  toggle(): void {
    if (!this.prefs.on) { this.setOn(true); return }
    this.paused = !this.paused
    this.publish()
    this.sync()
  }

  next(): void {
    this.paused = false
    if (this.onTheme()) { this.sync(); return }
    void this.load(this.playlist.next())
  }

  prev(): void {
    this.paused = false
    if (this.onTheme()) {
      if (this.el) this.el.currentTime = 0
      this.sync()
      return
    }
    const { id, restart } = this.playlist.prevAt(this.el?.currentTime ?? 0)
    if (restart && this.el && this.loaded && this.loaded.id === id) {
      this.el.currentTime = 0
      this.publish()
      this.sync()
      return
    }
    void this.load(id)
  }

  setOn(on: boolean): void {
    this.prefs = { ...this.prefs, on }
    if (on) this.paused = false
    writeMusicPrefs(this.prefs)
    this.publish()
    this.sync()
  }

  setVolume(volume: number): void {
    this.prefs = { ...this.prefs, volume: Math.min(1, Math.max(0, volume)) }
    writeMusicPrefs(this.prefs)
    if (this.el && this.fade === null) this.el.volume = gainOf(this.prefs.volume)
    this.publish()
  }

  /** Take the floor away from the music (a watched game), or give it back. */
  hold(reason: string, on: boolean): void {
    const had = this.holds.has(reason)
    if (had === on) return
    if (on) this.holds.add(reason)
    else this.holds.delete(reason)
    this.publish()
    this.sync()
  }

  // ── playback ──

  private element(): HTMLAudioElement {
    if (!this.el) {
      const el = new Audio()
      el.preload = 'auto'
      el.addEventListener('ended', () => { void this.load(this.playlist.next()) })
      el.addEventListener('error', () => { if (this.loaded) this.drop(this.loaded) })
      this.el = el
    }
    return this.el
  }

  /** Make what is heard match what is wanted. */
  private sync(): void {
    // what is loaded belongs to the other side of the title screen: fade it out, then start what does belong
    if (this.loaded && (this.loaded === this.theme) !== this.onTheme()) {
      const swap = (): void => {
        this.el?.pause()
        if (this.loaded && (this.loaded === this.theme) !== this.onTheme()) this.loaded = null
        this.publish()
        this.sync()
      }
      if (this.el && !this.el.paused) this.fadeTo(0, swap)
      else swap()
      return
    }
    if (!this.wants()) {
      const el = this.el
      if (el && !el.paused) this.fadeTo(0, () => el.pause())
      return
    }
    if (!this.loaded) {
      void this.load(this.onTheme() ? THEME.id : this.playlist.current() ?? this.playlist.next())
      return
    }
    const el = this.element()
    if (el.paused) el.volume = 0
    el.play().then(() => this.fadeTo(gainOf(this.prefs.volume)), () => this.armGesture())
  }

  private async load(id: string | null): Promise<void> {
    const track = this.onTheme() ? this.theme : this.tracks.find((t) => t.id === id) ?? null
    const token = ++this.loadToken
    if (!track) {
      this.loaded = null
      this.publish()
      return
    }
    const bridge = musicBridge()
    let bytes: Uint8Array | null = null
    try { bytes = bridge ? await bridge.file(track.file) : null } catch { /* treated as missing */ }
    if (token !== this.loadToken) return
    if (!bytes) { this.drop(track); return }
    const el = this.element()
    this.stopFade()
    el.pause()
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'audio/ogg' }))
    el.src = this.url
    el.loop = track === this.theme
    this.loaded = track
    this.publish()
    // (the title came or went while the file was being read)
    if ((track === this.theme) !== this.onTheme()) { this.sync(); return }
    if (!this.wants()) return
    el.volume = gainOf(this.prefs.volume)
    el.play().catch(() => this.armGesture())
  }

  /** A track's file is missing or will not decode: forget it and move on. */
  private drop(track: Track): void {
    if (track === this.theme) this.theme = null
    this.tracks = this.tracks.filter((t) => t.id !== track.id)
    this.playlist.setIds(this.tracks.map((t) => t.id))
    if (this.loaded?.id === track.id) this.loaded = null
    this.publish()
    if (this.tracks.length && this.wants()) void this.load(this.playlist.next())
  }

  /** Playback was refused until the listener touches the page: try again on the first touch. */
  private armGesture(): void {
    if (this.gestureArmed || typeof window === 'undefined') return
    this.gestureArmed = true
    const go = (): void => {
      window.removeEventListener('pointerdown', go)
      window.removeEventListener('keydown', go)
      this.gestureArmed = false
      this.sync()
    }
    window.addEventListener('pointerdown', go)
    window.addEventListener('keydown', go)
  }

  private stopFade(): void {
    if (this.fade !== null) clearInterval(this.fade)
    this.fade = null
  }

  private fadeTo(target: number, done?: () => void): void {
    const el = this.el
    if (!el) return
    this.stopFade()
    const from = el.volume
    const t0 = Date.now()
    this.fade = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / FADE_MS)
      el.volume = Math.min(1, Math.max(0, from + (target - from) * k))
      if (k >= 1) {
        this.stopFade()
        done?.()
      }
    }, 30)
  }
}

/** The app's one music player. */
export const music = new MusicPlayer()
