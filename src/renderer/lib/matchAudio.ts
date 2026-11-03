/**
 * Match audio settings: master, effects and crowd volume for watched games (0..1 each).
 * Stored in localStorage beside the other match settings (hockeyMatch*); the match viewer
 * reads them when a game opens and listens for changes, so a slider moves the live mix.
 */
const LS_KEY = 'hockeyMatchAudio'
export const MATCH_AUDIO_EVENT = 'hockey:match-audio'

export interface MatchAudioPrefs {
  master: number
  effects: number
  crowd: number
}

export const DEFAULT_MATCH_AUDIO: MatchAudioPrefs = { master: 0.8, effects: 0.85, crowd: 0.75 }

const unit = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d)

export function readMatchAudio(): MatchAudioPrefs {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return { ...DEFAULT_MATCH_AUDIO }
    const o = JSON.parse(raw) as Partial<MatchAudioPrefs>
    return {
      master: unit(o.master, DEFAULT_MATCH_AUDIO.master),
      effects: unit(o.effects, DEFAULT_MATCH_AUDIO.effects),
      crowd: unit(o.crowd, DEFAULT_MATCH_AUDIO.crowd),
    }
  } catch {
    return { ...DEFAULT_MATCH_AUDIO }
  }
}

export function writeMatchAudio(p: MatchAudioPrefs): void {
  const clean = { master: unit(p.master, DEFAULT_MATCH_AUDIO.master), effects: unit(p.effects, DEFAULT_MATCH_AUDIO.effects), crowd: unit(p.crowd, DEFAULT_MATCH_AUDIO.crowd) }
  try { localStorage.setItem(LS_KEY, JSON.stringify(clean)) } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent(MATCH_AUDIO_EVENT, { detail: clean })) } catch { /* no window (tests) */ }
}
