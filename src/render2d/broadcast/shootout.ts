/** One playback interval per try. Results become public at impact. */
import { playAbsT, type GameStream, type ShootoutEnd } from '@domain'

export interface Take {
  start: number
  impact: number
  end: ShootoutEnd
  index: number
}

export function shootoutTakes(stream: GameStream): Take[] {
  const takes: Take[] = []
  let start = Infinity
  for (const e of stream) {
    if (e.type === 'shootoutStart') start = playAbsT(e)
    if (e.type === 'shootoutEnd' && start <= playAbsT(e))
      takes.push({ start, impact: playAbsT(e), end: e, index: takes.length })
  }
  return takes
}

export function takeAt(takes: Take[], t: number): Take | undefined {
  if (!takes.length || t < takes[0]!.start) return
  for (let i = takes.length - 1; i >= 0; i--) if (takes[i]!.start <= t) return takes[i]
}

export function tryMarks(takes: Take[], now: number, side: 'home' | 'away', round: number) {
  const count = Math.max(3, round)
  return Array.from({ length: Math.min(count, 6) }, (_, i) => {
    const n = Math.max(1, count - 5) + i
    const take = takes.find(a => a.end.round === n && a.end.side === side)
    return !take || take.impact > now ? 'pending' : take.end.made ? 'made' : 'miss'
  })
}
