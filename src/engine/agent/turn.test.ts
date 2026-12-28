// TURN: a skater's body turns at a rate a body has, and a turn has to be started and stopped (docs/3D-NEXT-LEVEL.md "Backwards shot").
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from './agentSim'
import { makeBody, stepBody, TURN } from './physics'

const data = generateLeague({ seed: 7 })
const skater = [...data.players.values()].find((p) => p.position === 'C')!
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

describe('TURN: how fast a body turns', () => {
  it('a pivot from forward to backward takes over half a second and stops on its mark', () => {
    const b = makeBody(skater, 0, 0, 1)
    let half = 0
    for (let i = 0; i < 100; i++) {
      stepBody(b, { tx: 0, ty: 0, speed: 0, arrive: true, urgency: 0.5, faceX: -50, faceY: 1 }, 0.02)
      if (!half && Math.abs(wrap(Math.atan2(b.hy, b.hx))) > Math.PI / 2) half = (i + 1) * 0.02
    }
    expect(half).toBeGreaterThan(0.3)
    expect(half).toBeLessThan(0.7)
    expect(Math.abs(wrap(Math.atan2(b.hy, b.hx) - Math.atan2(1, -50)))).toBeLessThan(0.05)
    expect(Math.abs(b.w)).toBeLessThan(0.2)
  })

  it('nobody turns more than his rate allows between two frames, and no shot leaves a spin', () => {
    const [h, a] = data.league.teams
    const res = (id: PlayerId): Player => data.players.get(id)!
    const out = agentSimGame(data.teams.get(h!)!, data.teams.get(a!)!, res, { seed: 21 })
    const top = TURN.base + TURN.agility
    let prev: { t: number; period: number; f: Map<string, number> } | null = null
    let fastest = 0
    let over = new Set<string>()
    for (const e of out.stream) {
      // (a man who turns at the door and comes straight back over the boards starts afresh there)
      if (e.type === 'lineChange') { over = new Set(e.onIce.map(String)); continue }
      if (e.type !== 'frame') { if (e.type === 'faceoff' || e.type === 'goal' || e.type === 'whistle') prev = null; continue }
      const f = new Map([...e.home, ...e.away].filter((b) => b.facing !== undefined).map((b) => [b.player as string, b.facing!]))
      if (prev && prev.period === e.period && e.t > prev.t && e.t - prev.t < 0.6) for (const [id, x] of f) {
        const was = prev.f.get(id)
        const b = [...e.home, ...e.away].find((m) => (m.player as string) === id)!
        if (over.has(id) && Math.abs(b.pos.y) > 0.9) continue
        if (was !== undefined) fastest = Math.max(fastest, Math.abs(wrap(x - was)) / (e.t - prev.t))
      }
      prev = { t: e.t, period: e.period, f }
      over = new Set()
    }
    expect(fastest).toBeGreaterThan(1)
    // (facings are written to 0.01 rad)
    expect(fastest).toBeLessThanOrEqual(top + 0.15)
  })
})
