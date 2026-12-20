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
