import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import type { BroadcastContext, BroadcastStoryline } from '@engine/story/broadcastStorylines'
import { directBroadcast } from '../../render2d/broadcast/director'
import { aboutWhom } from '../../render2d/broadcast/pregameScript'
import { ShowDesk } from '../../render2d/broadcast/showDesk'
import { mulberry32 } from '../rng'
import { planShow, type ShowClub } from './show'

const SIDES = ['home', 'away'] as const
const ids = (side: string): string[] => Array.from({ length: 14 }, (_, i) => `${side}${i}`)
const club = (side: 'home' | 'away'): ShowClub => {
  const e = side === 'home' ? -1 : 1, at: Array<[number, number]> = [[e * 2.6, 0], [e * 4, -17], [e * 4, 17], [e * 24, -11], [e * 24, 11]]
  return { ids: ids(side), goalie: `${side}G`, end: e as -1 | 1, gate: { x: e * 22, z: 41 }, start: at.map(([x, z], i) => ({ id: `${side}${i}`, x, z, yaw: (-e * Math.PI) / 2 })), net: { id: `${side}G`, x: e * 84, z: 0, yaw: (-e * Math.PI) / 2 } }
}
const players = Object.fromEntries(SIDES.flatMap((side) => [...ids(side), `${side}G`].map((id, i) => [id, {
  id, name: `First ${id}`, side, position: id.endsWith('G') ? 'G' : 'C', seasonGoals: i, seasonAssists: 3, seasonSaves: 400, seasonLine: id.endsWith('G') ? '.910 SV% · 10-5' : `${i} G`,
}])))
const stream = [{ type: 'frame', t: 0, period: 1, playT: 0, home: ids('home').slice(0, 5).map((player) => ({ player })), away: ids('away').slice(0, 5).map((player) => ({ player })) }, { type: 'gameEnd', t: 60, period: 3 }] as unknown as GameStream
const story = (kind: string, side: 'home' | 'away', playerId: string): BroadcastStoryline => ({ id: `${kind}:${playerId}`, kind, side, playerId, title: kind, detail: '', priority: 90 }) as BroadcastStoryline

/** A whole night as the viewer has it: the director's plan and the 3D show made from it. */
const night = (i: number) => {
  const club0 = { starters: [], record: '5-3-1', form: 'WWLOW', special: { pp: 0.2, pk: 0.8 } }
  const ctx = {
    gameKey: `2026:${i}:HOM:AWY`, year: 2026, playoff: false, arenaName: 'Harbour Centre', homeName: 'Harbour Kings', awayName: 'Valley Wolves', homeAbbr: 'HAR', awayAbbr: 'VAL', homeColors: {}, awayColors: {},
    home: { ...club0, goalieId: 'homeG' }, away: { ...club0, goalieId: 'awayG' }, players,
    storylines: [...(i % 2 ? [story('debut', 'home', 'home4')] : []), ...(i % 3 ? [story('milestoneWatch', 'away', 'away7')] : [])],
  } as unknown as BroadcastContext
  const plan = directBroadcast(stream, ctx, { presentation: 'full', staged: true }), show = plan.show!
  return { cues: plan.pregame, show: planShow({ home: club('home'), away: club('away'), lefty: () => true, seed: i * 7 + 1, length: show.length, colours: { home: 0x1f4fbf, homeAccent: 0xffffff }, cards: show.cards!, ...(show.rookie ? { rookie: show.rookie } : {}) }) }
}

describe('the graphics over the pregame picture', () => {
  it.each(Array.from({ length: 30 }, (_, i) => i))('night %i: one card at a time, each over its own man, on a picture that stutters', (i) => {
    const { cues, show } = night(i), desk = new ShowDesk(cues), rng = mulberry32(i + 1)
    let up = '', gone = -9, seen = 0
    // (the picture's own steps: mostly a frame, now and then a tenth of a second)
    for (let s = 0; s < show.secs; s += rng() < 0.05 ? 0.1 : 1 / 30) {
      const { card } = desk.step(s)
      if ((card?.id ?? '') !== up) {
        // (the last one has had the time to fade out)
        if (card) { seen++; expect(up).toBe(''); expect(s - gone).toBeGreaterThan(0.25) } else gone = s
        up = card?.id ?? ''
      }
      if (!card) continue
      const who = aboutWhom(card.data), shot = show.shots!.find((q) => s >= q.from && s < q.to)
      if (shot?.name.startsWith('rookie')) expect(shot.name, `${s.toFixed(2)}`).not.toBe('rookie-mates')
      else if (who.length) expect(who, `${card.id} at ${s.toFixed(2)} over ${shot?.name}`).toContain(shot?.about)
    }
    expect(seen).toBe(cues.filter((c) => c.channel === 'overlay').length)
  })
})
