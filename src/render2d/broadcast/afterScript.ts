/** The graphics over the scenes after a series (render3d/cup): who won it, the best man of the playoffs, whoever has the Cup. On the show's own clock. */
import type { AfterGame } from '@engine/story/afterGame'
import type { OverlayCue, OverlayData } from './types'

export function afterCards(a: AfterGame, parts: ReadonlyArray<{ name: string; from: number; to: number }>, clubs: Record<'home' | 'away', string>): OverlayCue[] {
  const out: OverlayCue[] = [], lose = a.winner === 'home' ? 'away' : 'home'
  const put = (name: string, lead: number, data: OverlayData, tail = 0.4): void => {
    const p = parts.find((q) => q.name === name)
    if (p) out.push({ channel: 'overlay', id: `after:${name}`, clock: 'pregame', at: (p.from + lead) * 1000, holdMs: Math.max(0, p.to - p.from - lead - tail) * 1000, priority: 3, data })
  }
  const result: OverlayData = { kind: 'storyCard', storylineId: 'after', title: a.title.toUpperCase(), detail: a.detail, side: a.winner }
  const c = a.cup
  if (!c) { put('shake-meet', 0.8, result); return out }
  if (c.ours === 'lost') { put('cold-watch', 1, result); put('cold-lift', 4, { ...result, title: `${c.year} CHAMPIONS`, detail: clubs[a.winner] }); return out }
  put('mob', 3.7, result)
  if (c.mvp) put('best', 1.2, { kind: 'manPlate', playerId: c.mvp.id, kicker: c.mvp.award, facts: c.mvp.facts })
  if (c.captain) put('captain', 2.8, { kind: 'manPlate', playerId: c.captain.id, kicker: 'The captain', facts: c.captain.facts })
  for (const m of c.lap) put(`lap-${m.id}`, 0.3, { kind: 'manPlate', playerId: m.id, kicker: m.kicker, facts: m.facts })
  put('picture', 1, { kind: 'storyCard', storylineId: 'after', title: `${c.year} CHAMPIONS`, detail: `${clubs[a.winner]}, over ${clubs[lose]}`, side: a.winner }, 0)
  return out
}
