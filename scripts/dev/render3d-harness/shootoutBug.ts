/** Run the match screen's score graphic over the tied-OT fixture. */
import { createRoot } from 'react-dom/client'
import { createElement } from 'react'
import { ShootoutBug } from '@renderer/components/broadcast/ShootoutBug'
import { shootoutTakes, takeAt } from '@render2d/broadcast/shootout'
import type { GameStream } from '@domain'

export function mountBug(stream: GameStream, teams: {home: string; away: string; name(id: string): string; number(id: string): number; skip?: (() => void) | undefined}) {
  const takes = shootoutTakes(stream)
  const div = document.body.appendChild(document.createElement('div'))
  div.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:5'
  const root = createRoot(div)
  let last = ''
  return (now: number) => {
    const take = takeAt(takes, now)
    if (!take) return
    if (now >= takes.at(-1)!.impact + 2.5) {
      root.render(null)
      last = ''
      return
    }
    const key = take.index + ':' + (now >= take.impact)
    if (key === last) return
    last = key
    root.render(createElement(ShootoutBug, { take, takes, now, home: teams.home, away: teams.away,
      name: teams.name(take.end.shooter), number: teams.number(take.end.shooter), goals: 8 + (teams.number(take.end.shooter) * 7 % 29), ...(teams.skip ? { skip: teams.skip } : {}) }))
  }
}
