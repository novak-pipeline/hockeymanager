/**
 * Match graphics settings: the 3D renderer's player-facing options
 * (Render3dOptions). Stored in localStorage beside the other
 * match settings (hockeyMatch*); read when a watched game builds its 3D
 * renderer, so a change applies from the next game (frame pacing, picked in the match itself, at once).
 */
import type { ArtStyle } from '../../render3d/artStyle'
import { QUALITY_MODES, type QualityMode } from '../../render3d/qualityLadder'

/** The one look the match has (owner, 2026-12-24: "make it default look and only look"). A look an older build
 *  stored is never read. */
const MATCH_LOOK: ArtStyle = 'tvBroadcast'

/** Motion blur on the players, sticks and puck (the rink itself never blurs). On unless switched off. */
const LS_BLUR = 'hockeyMatchMotionBlur'
export function readMotionBlur(): boolean {
  try { return localStorage.getItem(LS_BLUR) !== 'off' } catch { return true }
}
export function writeMotionBlur(on: boolean): void {
  try { localStorage.setItem(LS_BLUR, on ? 'on' : 'off') } catch { /* ignore */ }
}

/** Blood in fights: on unless switched off; off leaves bruises only. */
const LS_BLOOD = 'hockeyMatchFightBlood'
export function readFightBlood(): boolean {
  try { return localStorage.getItem(LS_BLOOD) !== 'off' } catch { return true }
}
export function writeFightBlood(on: boolean): void {
  try { localStorage.setItem(LS_BLOOD, on ? 'on' : 'off') } catch { /* ignore */ }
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

/** How the 3D view keeps time on a fast screen: 'steady' (default) = an even pace, 'fastest' = as many pictures as the PC can draw. */
export type FramePacing = 'steady' | 'fastest'
const LS_PACING = 'hockeyMatchFramePacing'
export function readFramePacing(): FramePacing {
  try { return localStorage.getItem(LS_PACING) === 'fastest' ? 'fastest' : 'steady' } catch { return 'steady' }
}
export function writeFramePacing(v: FramePacing): void {
  try { localStorage.setItem(LS_PACING, v) } catch { /* ignore */ }
}

/** The options a watched game hands Rink3dRenderer.create (defaults left out). The experimental mocap clips are not
 *  one of them: their switch was removed 2026-12-24, and a choice an older build stored is never read. */
export function render3dPrefs(): { artStyle: ArtStyle; motionBlur?: number; fightBlood?: boolean; quality?: QualityMode; steadyPace?: boolean } {
  const out: ReturnType<typeof render3dPrefs> = { artStyle: MATCH_LOOK }
  if (readMotionBlur()) out.motionBlur = 1
  if (!readFightBlood()) out.fightBlood = false
  const quality = readQuality()
  if (quality !== 'auto') out.quality = quality
  if (readFramePacing() === 'fastest') out.steadyPace = false
  return out
}
