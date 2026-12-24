/**
 * Match graphics settings: the 3D renderer's player-facing options
 * (Render3dOptions.artStyle / .mocap). Stored in localStorage beside the other
 * match settings (hockeyMatch*); read when a watched game builds its 3D
 * renderer, so a change applies from the next game.
 */
import { ART_STYLES, type ArtStyle } from '../../render3d/artStyle'
import { QUALITY_MODES, type QualityMode } from '../../render3d/qualityLadder'

const LS_ART_STYLE = 'hockeyMatchArtStyle'
const LS_MOCAP = 'hockeyMatchMocap'

/** The style a player gets until they pick one (owner decision 2026-12-15: Arena Lights; Clean Broadcast before). */
export const DEFAULT_ART_STYLE: ArtStyle = 'arenaLights'

/** The labels the player sees, in menu order. */
export const ART_STYLE_OPTIONS: ReadonlyArray<{ value: ArtStyle; label: string }> = [
  { value: 'current', label: 'Classic' },
  { value: 'arenaLights', label: 'Arena Lights' },
  { value: 'tvBroadcast', label: 'TV Broadcast' },
  { value: 'cleanBroadcast', label: 'Clean Broadcast' },
  { value: 'cartoony', label: 'Cartoon' },
]

export function readArtStyle(): ArtStyle {
  try {
    const v = localStorage.getItem(LS_ART_STYLE)
    if (v && (ART_STYLES as readonly string[]).includes(v)) return v as ArtStyle
  } catch { /* ignore */ }
  return DEFAULT_ART_STYLE
}
export function writeArtStyle(v: ArtStyle): void {
  try { localStorage.setItem(LS_ART_STYLE, v) } catch { /* ignore */ }
}

/** Motion blur on the players, sticks and puck (the rink itself never blurs). On unless switched off. */
const LS_BLUR = 'hockeyMatchMotionBlur'
export function readMotionBlur(): boolean {
  try { return localStorage.getItem(LS_BLUR) !== 'off' } catch { return true }
}
export function writeMotionBlur(on: boolean): void {
  try { localStorage.setItem(LS_BLUR, on ? 'on' : 'off') } catch { /* ignore */ }
}

/** How much detail the 3D view draws: auto (default) steps down by itself on a slow PC, the others hold one step. */
const LS_QUALITY = 'hockeyMatchQuality'
export function readQuality(): QualityMode {
  try {
    const v = localStorage.getItem(LS_QUALITY)
    if (v && (QUALITY_MODES as readonly string[]).includes(v)) return v as QualityMode
  } catch { /* ignore */ }
  return 'auto'
}
export function writeQuality(v: QualityMode): void {
  try { localStorage.setItem(LS_QUALITY, v) } catch { /* ignore */ }
}

/** Video-mocap clips: experimental, off unless switched on. */
export function readMocap(): boolean {
  try { return localStorage.getItem(LS_MOCAP) === 'on' } catch { return false }
}
export function writeMocap(on: boolean): void {
  try { localStorage.setItem(LS_MOCAP, on ? 'on' : 'off') } catch { /* ignore */ }
}

/** The options a watched game hands Rink3dRenderer.create (defaults left out). */
export function render3dPrefs(): { artStyle?: ArtStyle; mocap?: boolean; motionBlur?: number; quality?: QualityMode } {
  const out: ReturnType<typeof render3dPrefs> = {}
  const style = readArtStyle()
  if (style !== 'current') out.artStyle = style
  if (readMocap()) out.mocap = true
  if (readMotionBlur()) out.motionBlur = 1
  const quality = readQuality()
  if (quality !== 'auto') out.quality = quality
  return out
}
