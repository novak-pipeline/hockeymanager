/**
 * The soundtrack: track list, the listener's settings, and the shuffle order (pure, DOM-free).
 *
 * The track list is the tracked manifest (soundtrackManifest.json, written by scripts/music);
 * the audio itself is not in git (src/main/musicArt.ts). musicPlayer.ts plays what this decides.
 */
import manifest from './soundtrackManifest.json'

export interface Track {
  /** Stable id, also the file's slug. */
  id: string
  title: string
  /** `<id>.ogg`, served by the main process. */
  file: string
  seconds: number
  bpm: number
  mood: string
}

const isTrack = (t: unknown): t is Track => {
  const o = t as Partial<Track> | null
  return !!o && typeof o.id === 'string' && typeof o.title === 'string' && typeof o.file === 'string'
    && typeof o.seconds === 'number' && typeof o.bpm === 'number' && typeof o.mood === 'string'
}

/** Every track the game knows about, in album order. */
export const TRACKS: readonly Track[] = ((manifest as { tracks?: unknown[] }).tracks ?? []).filter(isTrack)

/** The title screen's theme (the owner's track). It loops on the menus before a career and is never in the shuffle;
 *  not in the manifest, which scripts/music rewrites. */
export const THEME: Track = { id: 'octane-riff', title: 'Octane Riff', file: 'octane-riff.ogg', seconds: 173, bpm: 0, mood: 'Title theme' }

/** The tracks whose audio is actually on this machine. */
export function availableTracks(tracks: readonly Track[], files: readonly string[]): Track[] {
  const have = new Set(files)
  return tracks.filter((t) => have.has(t.file))
}

// ── Settings ──────────────────────────────────────────────────────────────────

const LS_KEY = 'hockeyMusic'
export const MUSIC_EVENT = 'hockey:music'

export interface MusicPrefs {
  /** Music plays between games. */
  on: boolean
  /** 0..1 */
  volume: number
}

export const DEFAULT_MUSIC: MusicPrefs = { on: true, volume: 0.6 }

const unit = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d)

export function cleanMusicPrefs(o: Partial<MusicPrefs> | null | undefined): MusicPrefs {
  return {
    on: typeof o?.on === 'boolean' ? o.on : DEFAULT_MUSIC.on,
    volume: unit(o?.volume, DEFAULT_MUSIC.volume),
  }
}

export function readMusicPrefs(): MusicPrefs {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return cleanMusicPrefs(raw ? (JSON.parse(raw) as Partial<MusicPrefs>) : null)
  } catch {
    return { ...DEFAULT_MUSIC }
  }
}

export function writeMusicPrefs(p: MusicPrefs): void {
  const clean = cleanMusicPrefs(p)
  try { localStorage.setItem(LS_KEY, JSON.stringify(clean)) } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent(MUSIC_EVENT, { detail: clean })) } catch { /* no window (tests) */ }
}

// ── Shuffle order ─────────────────────────────────────────────────────────────

/** Fisher-Yates on a copy. `rng` returns [0, 1). */
export function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = a[i]!
    a[i] = a[j]!
    a[j] = t
  }
  return a
}

/** Pressing Previous this far into a song restarts it; earlier, it goes back a song. */
export const RESTART_AFTER_S = 3

/**
 * A shuffled run through the tracks that never plays a song twice before every song has had
 * its turn, never plays the same song back to back across a reshuffle, and remembers where it
 * has been so Previous walks back through what was actually heard.
 */
export class Playlist {
  private ids: string[]
  private readonly rng: () => number
  /** What has been played, oldest first; `at` points at the current song. */
  private history: string[] = []
  private at = -1
  /** The rest of this pass through the deck. */
  private upcoming: string[] = []

  constructor(ids: readonly string[], rng: () => number = Math.random) {
    this.ids = [...new Set(ids)]
    this.rng = rng
  }

  get size(): number { return this.ids.length }

  current(): string | null {
    return this.at >= 0 ? this.history[this.at] ?? null : null
  }

  /** Move to the next song (the first call starts the run). Null when there is nothing to play. */
  next(): string | null {
    if (this.ids.length === 0) return null
    if (this.at < this.history.length - 1) {
      this.at++
      return this.current()
    }
    if (this.upcoming.length === 0) this.deal()
    const id = this.upcoming.shift()!
    this.history.push(id)
    // Previous only needs a session's worth; keep the list from growing without bound.
    if (this.history.length > 200) this.history.shift()
    this.at = this.history.length - 1
    return id
  }

  /** Step back to the song before this one; at the start of the run it stays put. */
  prev(): string | null {
    if (this.at > 0) this.at--
    return this.current()
  }

  /** Previous as a listener means it: restart a song that is under way, else go back one. */
  prevAt(positionS: number): { id: string | null; restart: boolean } {
    if (positionS > RESTART_AFTER_S || this.at <= 0) return { id: this.current(), restart: true }
    return { id: this.prev(), restart: false }
  }

  /**
   * The set of playable songs changed (a file went missing, a pack was installed). Songs that
   * are gone leave the history and the deck; the current song stays current if it survives.
   */
  setIds(ids: readonly string[]): void {
    const keep = new Set(ids)
    this.ids = [...keep]
    const before = this.history.slice(0, Math.max(0, this.at + 1)).filter((id) => keep.has(id))
    const after = this.history.slice(this.at + 1).filter((id) => keep.has(id))
    this.history = [...before, ...after]
    this.at = before.length - 1
    this.upcoming = this.upcoming.filter((id) => keep.has(id))
  }

  private deal(): void {
    const deck = shuffled(this.ids, this.rng)
    const last = this.history[this.history.length - 1]
    // No song back to back across the seam: move a repeat off the top.
    if (deck.length > 1 && deck[0] === last) {
      const swap = 1 + Math.floor(this.rng() * (deck.length - 1))
      deck[0] = deck[swap]!
      deck[swap] = last
    }
    this.upcoming = deck
  }
}

/** `m:ss` for a track length or a play position. */
export function fmtTrackTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
