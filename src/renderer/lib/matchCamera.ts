/**
 * Which 3D match camera to start on. The Director is the default, for a new viewer and for anyone who never picked
 * one; a camera picked by hand is remembered.
 */
import type { CameraPreset, DirectorPace } from '@render3d'

const LS_CAMERA = 'hockeyMatchCamera'
const LS_PACE = 'hockeyMatchDirectorPace'
const CAMERAS: readonly CameraPreset[] = ['director', 'broadcast', 'action', 'helmet', 'overhead', 'endzone', 'follow']
const PACES: readonly DirectorPace[] = ['calm', 'normal', 'lively']

function read<T extends string>(key: string, known: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key) as T | null
    return v !== null && known.includes(v) ? v : fallback
  } catch {
    return fallback
  }
}
function write(key: string, v: string): void {
  try { localStorage.setItem(key, v) } catch { /* private window: the choice lasts the match */ }
}

export const readMatchCamera = (): CameraPreset => read(LS_CAMERA, CAMERAS, 'director')
export const writeMatchCamera = (c: CameraPreset): void => write(LS_CAMERA, c)
export const readDirectorPace = (): DirectorPace => read(LS_PACE, PACES, 'normal')
export const writeDirectorPace = (p: DirectorPace): void => write(LS_PACE, p)

/**
 * The camera a highlight plays from (The Feed, a milestone mail): the flat 2D rink or any camera the match viewer
 * offers, plus the replay angles. Clips are re-rendered from the event stream, so any camera works on any clip.
 * The GM's last pick is his default; until he picks one it follows the match setting (2D unless he plays in 3D).
 */
export type HighlightCamera = '2d' | CameraPreset | 'replay' | 'behindNet'
const LS_HL_CAMERA = 'hockeyHighlightCamera'
export const HIGHLIGHT_CAMERAS: ReadonlyArray<{ id: HighlightCamera; label: string }> = [
  { id: '2d', label: '2D rink' },
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'director', label: 'Director' },
  { id: 'action', label: 'Action' },
  { id: 'helmet', label: 'Helmet' },
  { id: 'follow', label: 'Follow' },
  { id: 'endzone', label: 'Endzone' },
  { id: 'overhead', label: 'Overhead' },
  { id: 'replay', label: 'Replay angles' },
  { id: 'behindNet', label: 'Behind the net' },
]
export function readHighlightCamera(): HighlightCamera {
  let match3d = false
  try { match3d = localStorage.getItem('hockeyMatchRenderer') === '3d' } catch { /* ignore */ }
  return read(LS_HL_CAMERA, HIGHLIGHT_CAMERAS.map((c) => c.id), match3d ? 'broadcast' : '2d')
}
export const writeHighlightCamera = (c: HighlightCamera): void => write(LS_HL_CAMERA, c)
