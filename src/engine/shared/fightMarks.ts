/**
 * The marks a night's fights leave (domain/faceMarks.ts), for the career. A watched game carries every punch in its `fight` events. A
 * simulated one only has the two majors, so the fight itself is planned here, by the same planner, off a stream of its own: the men in it
 * look as they would have, and no result knows of it.
 */
import type { FaceMark, FightBeat, GameStream, Player, PlayerId } from '@domain'
import { addMarks, blowsOn } from '@domain'
import { fighterOf, planFight } from '@engine/agent/fight'
import { deriveSeed, Rng } from '@engine/shared/rng'

const KEY = 0xb1ac
const idHash = (id: string): number => { let h = 2166136261; for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619); return h >>> 0 }

/** Who came out of tonight's fights with what on his face (men without a mark are not in it). `game` = any text that is this game's own. */
export function fightMarksOf(stream: GameStream, isHome: (id: PlayerId) => boolean, resolve: (id: PlayerId) => Player | undefined, game: string): Map<PlayerId, FaceMark[]> {
  const out = new Map<PlayerId, FaceMark[]>()
  const note = (home: PlayerId, away: PlayerId, beats: readonly FightBeat[]): void => {
    for (const [id, who] of [[home, 'home'], [away, 'away']] as const) {
      const blows = blowsOn(beats, who).map(({ at: _, ...m }): FaceMark => m)
      if (blows.length) out.set(id, addMarks([...(out.get(id) ?? []), ...blows]))
    }
  }
  const planned = stream.some((e) => e.type === 'fight')
  let first: { player: PlayerId; period: number; t: number } | null = null
  for (const e of stream) {
    if (e.type === 'fight') note(e.home as PlayerId, e.away as PlayerId, e.beats)
    if (planned || e.type !== 'penalty' || e.infraction !== 'fighting') continue
    const id = e.player as PlayerId
    if (!first || first.period !== e.period || Math.abs(first.t - e.t) > 1 || isHome(first.player) === isHome(id)) { first = { player: id, period: e.period, t: e.t }; continue }
    const [h, a] = isHome(id) ? [id, first.player] : [first.player, id], H = resolve(h), A = resolve(a)
    first = null
    if (H && A) note(h, a, planFight(fighterOf(H, 0.8), fighterOf(A, 0.8), new Rng(deriveSeed(idHash(game), KEY, Math.round((e.period * 1200 + e.t) * 100), idHash(h as string), idHash(a as string))), 2).beats)
  }
  return out
}
