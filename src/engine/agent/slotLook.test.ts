/**
 * A good look in the slot is shot (brain.ts SLOT_LOOK; the looks are drawn from the picture by analysis/slotLook.ts, not from the
 * engine's own rules). Owner 2026-12-14 and 2026-12-22: "a great position in the slot and pass it backwards instead of just shooting".
 * Numbers and the cause: docs/SLOT-LOOKS.md. Before the rule, 14% of looks went back and 10% were wasted (the look still on, no
 * better man there, and he passed it back or carried it out); both bounds fail with SLOT_LOOK and SLOT_BACK off.
 */
import { afterEach, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type SlotLook, lookSplit, slotLooks } from '@engine/analysis/slotLook'
import { agentSimGame } from './agentSim'
import { HIGH_KEEP, SLOT_BACK, SLOT_LOOK } from './brain'

const data = generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const looks = (games: number): SlotLook[] => {
  const all: SlotLook[] = []
  for (let g = 0; g < games; g++) {
    const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
    all.push(...slotLooks(agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g }).stream))
  }
  return all
}

describe('good looks in the slot', () => {
  afterEach(() => { SLOT_LOOK.on = true; SLOT_BACK.on = true; HIGH_KEEP.on = true })

  it('are shot, not passed back or carried out, and he is no robot', () => {
    const s = lookSplit(looks(8))
    const share = (n: number): number => n / s.n
    expect(s.n).toBeGreaterThan(400)
    expect(share(s.wasted)).toBeLessThan(0.05)
    expect(share(s.by['pass back'])).toBeLessThan(0.09)
    expect(share(s.by.shot)).toBeGreaterThan(0.6)
    // the extra pass is still in the game
    expect(share(s.by['pass across'] + s.by['pass forward'])).toBeGreaterThan(0.04)
  }, 300_000)

  it('the judge sees the old fault: without the rule the same bounds fail', () => {
    HIGH_KEEP.on = false // (since 29 December: it keeps him from giving it back too)
    SLOT_LOOK.on = false
    SLOT_BACK.on = false // it cures part of the same fault by itself
    const s = lookSplit(looks(8))
    expect(s.wasted / s.n).toBeGreaterThan(0.05)
    expect(s.by['pass back'] / s.n).toBeGreaterThan(0.09)
    expect(s.by.shot / s.n).toBeLessThan(0.6)
  }, 300_000)
})
