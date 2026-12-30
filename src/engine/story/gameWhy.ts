/**
 * POSTGAME TRUTH (docs/COUNTERS.md §Postgame): what actually decided a user
 * game, built from the event stream and the box score, for every user game
 * (watched on the agent engine or simmed on the quick sim, which both tag shot
 * origins). The owner (2026-12-20): "make the interviews afterwards reflect
 * what ACTUALLY went right or wrong not just generic coach filler".
 *
 * `buildGameWhy` measures the night: shots and chance quality (xG, good
 * chances), special teams and discipline, each goalie against what he faced,
 * where the chances came from (the rush, the forecheck, the cycle, the
 * point), and the system matchup from counters.ts (which rule fired, and what
 * it did on the ice tonight). Every factor gets a size in goals; the biggest
 * one that went the winner's way is the decisive factor.
 *
 * The prose helpers turn the factors into the coach's line at the podium, a
 * sentence for the match report and the assistant coach's read. Every line
 * cites the numbers it came from; nothing is said that the facts do not hold.
 * Pure and deterministic (pickStable / renderStable keyed by the game).
 */
import type { GameEvent, PlayerId, ShotOrigin } from '@domain'
import type { GamePlayerStat } from '@engine/shared/outcome'
import type { ContentVariant } from './contentEngine'
import { plural, possessive, renderStable } from './prose'
import type { CounterHit, CounterId } from '@engine/league/counters'
import { SYSTEM_META, type CoachSystemId } from '@engine/league/coachProfile'

export type WhyKind =
  | 'oppGoalie' // their goalie beat what he faced (or leaked)
  | 'ourGoalie'
  | 'specialTeams'
  | 'discipline'
  | 'chances' // even-strength chance quality / volume
  | 'rush'
  | 'forecheck'
  | 'system' // a counter from counters.ts that fired and showed up

export interface WhyFactor {
  kind: WhyKind
  /** Who it helped. */
  favours: 'us' | 'them'
  /** Size in goals (how much of the score it explains). */
  size: number
  /** The facts its lines are written from (all real numbers / names). */
  facts: Record<string, string>
  /** For kind 'system': the counter rule. */
  counter?: CounterId
}

export interface SideNight {
  goals: number
  shots: number
  attempts: number
  xg: number
  goodChances: number
  ppGoals: number
  ppChances: number
  penalties: number
  pim: number
  /** Shots on goal and goals by origin. */
  byOrigin: Record<ShotOrigin, { shots: number; goals: number }>
  takeaways: number
  /** The goalie who faced the most shots. */
  goalie: { name: string; saves: number; shotsAgainst: number; goalsAgainst: number; xgAgainst: number } | null
}

export interface GameWhy {
  us: SideNight
  them: SideNight
  factors: WhyFactor[]
  /** The biggest factor that went the winner's way (null on a night with nothing to say). */
  decisive: WhyFactor | null
  won: boolean
}

export interface GameWhyInput {
  stream: readonly GameEvent[]
  playerStats: ReadonlyMap<PlayerId, GamePlayerStat>
  /** Player ids on the user's club (anyone else is the opponent). */
  userIds: ReadonlySet<string>
  userGoals: number
  oppGoals: number
  name: (id: PlayerId) => string
  isGoalie: (id: PlayerId) => boolean
  userSystem: CoachSystemId | null
  oppSystem: CoachSystemId | null
  /** Counter rules with the user attacking / the opponent attacking (counters.ts counterHits). */
  userHits: readonly CounterHit[]
  oppHits: readonly CounterHit[]
}

const ORIGIN_LIST: readonly ShotOrigin[] = ['rush', 'cycle', 'point', 'rebound', 'oneTimer', 'scramble']
/** A shot at or above this danger is a good chance (both sims' 0..1 scale). */
export const GOOD_CHANCE = 0.62

function emptySide(): SideNight {
  const byOrigin = {} as SideNight['byOrigin']
  for (const o of ORIGIN_LIST) byOrigin[o] = { shots: 0, goals: 0 }
  return { goals: 0, shots: 0, attempts: 0, xg: 0, goodChances: 0, ppGoals: 0, ppChances: 0, penalties: 0, pim: 0, byOrigin, takeaways: 0, goalie: null }
}

/** Measure the night for both clubs. */
export function measureNight(inp: GameWhyInput): { us: SideNight; them: SideNight } {
  const us = emptySide()
  const them = emptySide()
  const side = (id: PlayerId | string): SideNight => (inp.userIds.has(id as string) ? us : them)
  const lastShot = new Map<string, ShotOrigin>()
  for (const e of inp.stream) {
    if (e.type === 'shot') {
      const s = side(e.shooter)
      s.shots++
      s.attempts++
      if (e.danger >= GOOD_CHANCE) s.goodChances++
      const o = e.origin ?? 'cycle'
      s.byOrigin[o].shots++
      lastShot.set(e.shooter as string, o)
    } else if (e.type === 'missedShot' || e.type === 'blockedShot') {
      side(e.shooter).attempts++
    } else if (e.type === 'goal') {
      const s = side(e.scorer)
      if (e.strength === 'pp') s.ppGoals++
      const o = lastShot.get(e.scorer as string)
      if (o && e.strength !== 'en') s.byOrigin[o].goals++
    } else if (e.type === 'penalty') {
      const s = side(e.player)
      s.pim += e.minutes
      if (e.minutes < 4) {
        s.penalties++
        ;(s === us ? them : us).ppChances++
      }
    } else if (e.type === 'takeaway') {
      side(e.by).takeaways++
    }
  }
  us.goals = inp.userGoals
  them.goals = inp.oppGoals
  // the quick sim books takeaways on the box score, not the stream
  const streamTakeaways = inp.stream.some((e) => e.type === 'takeaway')
  for (const [pid, st] of inp.playerStats) {
    const s = side(pid)
    s.xg += st.xg ?? 0
    if (inp.isGoalie(pid) && st.shotsAgainst > 0 && (!s.goalie || st.shotsAgainst > s.goalie.shotsAgainst)) {
      s.goalie = { name: inp.name(pid), saves: st.saves, shotsAgainst: st.shotsAgainst, goalsAgainst: st.goalsAgainst, xgAgainst: st.xgAgainst ?? 0 }
    }
    if (!streamTakeaways) s.takeaways += st.takeaways
  }
  return { us, them }
}

const r1 = (x: number): string => (Math.round(x * 10) / 10).toFixed(1)
const sysName = (s: CoachSystemId | null): string => (s ? SYSTEM_META[s].label.toLowerCase() : 'system')
const fcName = (s: CoachSystemId | null): string => (s ? SYSTEM_META[s].forecheckName : 'forecheck')

/** Every factor the night supports, sized in goals, biggest first. */
export function buildGameWhy(inp: GameWhyInput): GameWhy {
  const { us, them } = measureNight(inp)
  const won = inp.userGoals > inp.oppGoals
  const f: WhyFactor[] = []

  // Goaltending against expected: a goalie who stopped more (or fewer) than his chances say.
  const gsax = (g: SideNight['goalie']): number => (g ? g.xgAgainst - g.goalsAgainst : 0)
  const theirG = them.goalie
  if (theirG && Math.abs(gsax(theirG)) >= 0.9) {
    const v = gsax(theirG)
    f.push({ kind: 'oppGoalie', favours: v > 0 ? 'them' : 'us', size: Math.abs(v), facts: { goalie: theirG.name, saves: String(theirG.saves), shots: String(theirG.shotsAgainst), xg: r1(theirG.xgAgainst), ga: String(theirG.goalsAgainst) } })
  }
  const ourG = us.goalie
  if (ourG && Math.abs(gsax(ourG)) >= 0.9) {
    const v = gsax(ourG)
    f.push({ kind: 'ourGoalie', favours: v > 0 ? 'us' : 'them', size: Math.abs(v), facts: { goalie: ourG.name, saves: String(ourG.saves), shots: String(ourG.shotsAgainst), xg: r1(ourG.xgAgainst), ga: String(ourG.goalsAgainst) } })
  }

  // Special teams and the discipline behind them.
  const ppDiff = us.ppGoals - them.ppGoals
  if (ppDiff !== 0) {
    const penGap = them.penalties - us.penalties // + = they took more
    const disciplineStory = Math.abs(penGap) >= 2 && Math.sign(penGap) === Math.sign(ppDiff)
    f.push({
      kind: disciplineStory ? 'discipline' : 'specialTeams',
      favours: ppDiff > 0 ? 'us' : 'them',
      size: Math.abs(ppDiff) * 0.95,
      facts: { ppg: String(us.ppGoals), ppc: String(us.ppChances), oppPpg: String(them.ppGoals), oppPpc: String(them.ppChances), pen: String(us.penalties), oppPen: String(them.penalties) },
    })
  }

  // Chance quality at even strength (xG less the power-play goals' share as a rough cut).
  const xgDiff = us.xg - them.xg
  if (Math.abs(xgDiff) >= 0.7 && us.shots !== them.shots) { // (every chance line speaks of who had more shots)
    f.push({ kind: 'chances', favours: xgDiff > 0 ? 'us' : 'them', size: Math.abs(xgDiff) * 0.7, facts: { shotsAgree: Math.sign(us.shots - them.shots) === Math.sign(xgDiff) ? '1' : '0', shots: String(us.shots), oppShots: String(them.shots), xg: r1(us.xg), oppXg: r1(them.xg), good: String(us.goodChances), oppGood: String(them.goodChances) } })
  }

  // Where the goals came from: the rush and the forecheck.
  const rushG = us.byOrigin.rush.goals - them.byOrigin.rush.goals
  const rushS = us.byOrigin.rush.shots - them.byOrigin.rush.shots
  if (Math.abs(rushG) >= 1 && (Math.abs(rushG) >= 2 || Math.abs(rushS) >= 3)) {
    const ours = rushG > 0
    const s = ours ? us : them
    f.push({ kind: 'rush', favours: ours ? 'us' : 'them', size: Math.abs(rushG) * 0.8 + Math.min(1, Math.abs(rushS) / 8) * 0.3, facts: { shots: String(s.byOrigin.rush.shots), goals: String(s.byOrigin.rush.goals), other: String((ours ? them : us).byOrigin.rush.shots) } })
  }
  const fcG = us.byOrigin.scramble.goals - them.byOrigin.scramble.goals
  const fcS = us.byOrigin.scramble.shots - them.byOrigin.scramble.shots
  if (Math.abs(fcG) >= 1 && (Math.abs(fcG) >= 2 || Math.abs(fcS) >= 2)) {
    const ours = fcG > 0
    const s = ours ? us : them
    f.push({ kind: 'forecheck', favours: ours ? 'us' : 'them', size: Math.abs(fcG) * 0.8 + Math.min(1, Math.abs(fcS) / 6) * 0.3, facts: { shots: String(s.byOrigin.scramble.shots), goals: String(s.byOrigin.scramble.goals), takeaways: String(s.takeaways) } })
  }

  // The system matchup: each rule that fired, and what it did tonight on the chances it touches.
  const systemFactor = (hit: CounterHit, attackerIsUs: boolean): WhyFactor | null => {
    const att = attackerIsUs ? us : them
    let shots = 0
    let goals = 0
    let moved = 0
    const xgPerShot = att.shots > 0 ? att.xg / Math.max(1, att.attempts) : 0.09
    for (const o of ORIGIN_LIST) {
      const k = hit.origins[o]
      if (k === undefined || k === 1) continue
      shots += att.byOrigin[o].shots
      goals += att.byOrigin[o].goals
      moved += att.byOrigin[o].shots * xgPerShot * (1 - 1 / k)
    }
    if (shots === 0) return null
    const helpsAttacker = moved > 0
    // a rule that helped the attack only decided something if those chances went in; one that
    // blunted it only did if it held (two or more goals through it anyway and it plainly did not)
    if (helpsAttacker && goals === 0) return null
    if (!helpsAttacker && goals >= 2) return null
    const favoursUs = attackerIsUs === helpsAttacker
    // a rule that bit, AND the scoresheet agrees (goals on those chances, or none when it suppressed them)
    const agrees = helpsAttacker ? goals >= 1 : goals === 0 && shots >= 2
    const size = Math.abs(moved) + (agrees ? 0.35 + 0.25 * goals : 0)
    return {
      kind: 'system', favours: favoursUs ? 'us' : 'them', size, counter: hit.id,
      facts: {
        shots: String(shots), goals: String(goals),
        attacker: attackerIsUs ? 'us' : 'them',
        ourSystem: sysName(inp.userSystem), theirSystem: sysName(inp.oppSystem),
        ourFc: fcName(inp.userSystem), theirFc: fcName(inp.oppSystem),
        takeaways: String(att.takeaways),
      },
    }
  }
  for (const h of inp.userHits) { const x = systemFactor(h, true); if (x && x.size >= 0.4) f.push(x) }
  for (const h of inp.oppHits) { const x = systemFactor(h, false); if (x && x.size >= 0.4) f.push(x) }

  f.sort((a, b) => b.size - a.size)
  const winner: 'us' | 'them' | null = inp.userGoals === inp.oppGoals ? null : won ? 'us' : 'them'
  // (nothing measured went the winner's way: no reason is given, never the loser's edge as why he won)
  const decisive = (winner ? f.find((x) => x.favours === winner) : f[0]) ?? null
  return { us, them, factors: f, decisive, won }
}

/* ──────────────────────────────── prose ──────────────────────────────── */
//
// Three voices (game-writing §3): the coach at the podium (first person, plain,
// a little guarded), the beat writer's report (past tense, third person, the
// fact then the detail), and the assistant coach's read on the bench (clipped,
// numbers first). Slots: {goalie} {saves} {shots} {xg} {ga} {ppg} {ppc} {oppPpg}
// {oppPpc} {pen} {oppPen} {oppShots} {oppXg} {good} {oppGood} {goals} {other}
// {takeaways} {ourSystem} {theirSystem} {ourFc} {theirFc} {us} {opp} {oppPoss}.
// Conditions: kind, us (the factor helped the user), won. Siblings at equal
// specificity, three or more per bucket.

const V = (id: string, kind: WhyKind | `system.${CounterId}`, us: boolean, text: string): ContentVariant => ({ id, conditions: { kind, us }, text })
/** Chance lines split on whether the shot count went the same way as the chances (a line never claims "we outshot them" when we didn't). */
const V2 = (id: string, kind: WhyKind, us: boolean, shotsAgree: boolean, text: string): ContentVariant => ({ id, conditions: { kind, us, shotsAgree }, text })

const COACH: ContentVariant[] = [
  V('cw.og.t.a', 'oppGoalie', false, `Their goalie was the difference. {goalie} stopped {saves} of {shots}, and we had the looks to score more than {goalsWord}.`),
  V('cw.og.t.b', 'oppGoalie', false, `We had enough chances to win it. {goalie} made {savesW} and took them away.`),
  V('cw.og.t.c', 'oppGoalie', false, `We got pucks to the net and {goalie} stopped them. {savesW}. He was better than we were.`),
  V('cw.og.u.a', 'oppGoalie', true, `We finished tonight. {gaW} on {shotsW}, and a few of those weren't easy looks.`),
  V('cw.og.u.b', 'oppGoalie', true, `We made our chances count. {ga} past {goalie} on {shotsW}.`),
  V('cw.og.u.c', 'oppGoalie', true, `Our shooters picked corners tonight. {goalie} saw {shots} and {ga} went in.`),
  V('cw.ug.u.a', 'ourGoalie', true, `{goalie} won us that game. {savesW}, and they had real looks at him.`),
  V('cw.ug.u.b', 'ourGoalie', true, `Start with {goalie}. {savesW} on {shots}, and some of them were grade-A chances.`),
  V('cw.ug.u.c', 'ourGoalie', true, `We gave up more than I'd like, and {goalie} cleaned it up. {savesW}.`),
  V('cw.ug.t.a', 'ourGoalie', false, `We needed a save and didn't get one. {gaW} on {shotsW} is a tough night in net.`),
  V('cw.ug.t.b', 'ourGoalie', false, `{ga} went in on {shotsW}. That's not all on {goalie}, but we need him to steal one now and then.`),
  V('cw.ug.t.c', 'ourGoalie', false, `They made their chances count. {gaW} on {shotsW}, and we'll look at every one.`),
  V('cw.ug.t.d', 'ourGoalie', false, `{goalie} will want a couple of those back. {gaW} on {shotsW}.`),
  V('cw.ug.t.e', 'ourGoalie', false, `I'm not putting {ga} goals on one man, but {goalie} knows what we need from him.`),
  V('cw.ug.t.f', 'ourGoalie', false, `Ask {goalie} and he'll tell you himself: {gaW} on {shotsW} isn't good enough.`),
  V('cw.st.u.a', 'specialTeams', true, `The power play came through for us. We went {ppg} for {ppc}.`),
  V('cw.st.u.b', 'specialTeams', true, `Special teams were the difference. We scored {ppg} with the extra man and they got {oppPpg}.`),
  V('cw.st.u.c', 'specialTeams', true, `Our power play went {ppg} for {ppc}. When it clicks like that we're hard to beat.`),
  V('cw.st.t.a', 'specialTeams', false, `Their power play beat us. {oppPpg} on {oppPpc}, and we went {ppg} for {ppc}.`),
  V('cw.st.t.b', 'specialTeams', false, `Special teams cost us. They scored {oppPpg} with the man advantage and we got {ppg}.`),
  V('cw.st.t.c', 'specialTeams', false, `The penalty kill let in {oppPpgW}. That's the game.`),
  V('cw.dc.u.a', 'discipline', true, `They took {oppMinorsW} and we scored {ppg} on them.`),
  V('cw.dc.u.b', 'discipline', true, `They gave us {ppcW} and we made them pay {ppgTimes}.`),
  V('cw.dc.u.c', 'discipline', true, `Discipline won that one. {oppPenW} against them, {pen} against us.`),
  V('cw.dc.t.a', 'discipline', false, `We took {penW}. You can't do that against a power play like theirs, and they scored {oppPpg}.`),
  V('cw.dc.t.b', 'discipline', false, `Too many trips to the box. {minorsW}, {oppPpgW} against.`),
  V('cw.dc.t.c', 'discipline', false, `We beat ourselves. {penW}, and they made us pay {oppPpgTimes}.`),
  V2('cw.ch.u.s.a', 'chances', true, true, `We controlled the play. {shotsW} to {oppShots}, and we had the better looks.`),
  V2('cw.ch.u.s.b', 'chances', true, true, `That's how we want to play. We outshot them {shots}-{oppShots} and got to the middle.`),
  V2('cw.ch.u.s.c', 'chances', true, true, `We had the puck most of the night. {shotsW} to {oppShots}, and the good looks were ours.`),
  V2('cw.ch.u.x.a', 'chances', true, false, `They had more shots, we had the better ones: {xg} expected goals to their {oppXg}.`),
  V2('cw.ch.u.x.b', 'chances', true, false, `Don't read the shot clock. They shot from everywhere, we shot from the slot.`),
  V2('cw.ch.u.x.c', 'chances', true, false, `We picked our spots. Fewer shots than them, better chances.`),
  V2('cw.ch.t.s.a', 'chances', false, true, `They were better than us. {oppShots} shots to {shots}, and they got to the slot more than we did.`),
  V2('cw.ch.t.s.b', 'chances', false, true, `They outplayed us. {oppShots}-{shots} on the shot clock tells you most of it.`),
  V2('cw.ch.t.s.c', 'chances', false, true, `We spent too much time in our own end. They outshot us {oppShots}-{shots}.`),
  V2('cw.ch.t.x.a', 'chances', false, false, `We had the shots, they had the chances. {oppXg} expected goals to our {xg}.`),
  V2('cw.ch.t.x.b', 'chances', false, false, `We threw a lot at the net from the outside. They got to the slot.`),
  V2('cw.ch.t.x.c', 'chances', false, false, `Shots don't tell it. Their looks were better than ours all night.`),
  V('cw.ru.u.a', 'rush', true, `We hurt them off the rush. {goalsW} in transition, and that's our game.`),
  V('cw.ru.u.b', 'rush', true, `Our speed was the difference. {rushW}, {goalsW}.`),
  V('cw.ru.u.c', 'rush', true, `Every time they turned it over we were gone. {goalsW} off the rush.`),
  V('cw.ru.t.a', 'rush', false, `They beat us in transition. {rushW} against, {goalsW}. We were caught up ice too often.`),
  V('cw.ru.t.b', 'rush', false, `We gave them odd-man rushes and they scored on {goals} of them. That's on our structure.`),
  V('cw.ru.t.c', 'rush', false, `Too many chances off the rush. {shots} of them, and they buried {goals}.`),
  V('cw.fc.u.a', 'forecheck', true, `Our forecheck won it. We got pucks back in their end and scored {goalsW} off it.`),
  V('cw.fc.u.b', 'forecheck', true, `We were on their D all night. {takeawaysW}, {goalsW} off loose pucks.`),
  V('cw.fc.u.c', 'forecheck', true, `That's the forecheck working. They couldn't get out of their end, and {goals} went in off turnovers.`),
  V('cw.fc.t.a', 'forecheck', false, `They pinned us in. We couldn't get the puck out and they scored {goalsW} off turnovers.`),
  V('cw.fc.t.b', 'forecheck', false, `Their forecheck beat our breakout. {goalsW} off loose pucks in our end.`),
  V('cw.fc.t.c', 'forecheck', false, `We kept turning it over in our own zone, and {goalsW} came right off it.`),
  // the system matchup, one bucket per rule and side
  V('cw.sy.tr.u.a', 'system.trapBluntsRush', true, `We clogged the neutral zone and took their speed away. {rushW} for them, {goalsW}.`),
  V('cw.sy.tr.u.b', 'system.trapBluntsRush', true, `The plan was to take the rush away, and we did. They had {chancesW} in transition and scored {goalsW}.`),
  V('cw.sy.tr.u.c', 'system.trapBluntsRush', true, `They want to play fast. Our {ourFc} wouldn't let them: {rushW}, {goalsW}.`),
  V('cw.sy.tr.t.a', 'system.trapBluntsRush', false, `Their {theirFc} took our speed away. {rushW} and {goalsW} for a team that lives on the rush.`),
  V('cw.sy.tr.t.b', 'system.trapBluntsRush', false, `We couldn't get through the neutral zone. They sat back, and we had {chancesW} off the rush.`),
  V('cw.sy.tr.t.c', 'system.trapBluntsRush', false, `We kept trying to beat the trap with speed, and it doesn't work. {goalsW} on {rushW}.`),
  V('cw.sy.sp.u.a', 'system.stretchBeatsPinch', true, `Their D pinched all night and we went over the top. {rushW}, {goalsW}.`),
  V('cw.sy.sp.u.b', 'system.stretchBeatsPinch', true, `We knew they'd pinch. The stretch pass was there all night: {goalsW} off the rush.`),
  V('cw.sy.sp.u.c', 'system.stretchBeatsPinch', true, `Every pinch was a chance for us. {rushesW} the other way, {goals} in the net.`),
  V('cw.sy.sp.t.a', 'system.stretchBeatsPinch', false, `They got through our forecheck with the stretch pass all night. {rushW}, {goalsW}.`),
  V('cw.sy.sp.t.b', 'system.stretchBeatsPinch', false, `Our D pinched and they went right over us. {goalsW} off the rush.`),
  V('cw.sy.sp.t.c', 'system.stretchBeatsPinch', false, `We forechecked hard and they made us pay for it. {chancesW} behind our D, {goals} went in.`),
  V('cw.sy.fd.u.a', 'system.forecheckPunishesD', true, `Their D couldn't handle our forecheck. {takeawaysW}, {goalsW} off loose pucks.`),
  V('cw.sy.fd.u.b', 'system.forecheckPunishesD', true, `We went after their breakout and it cracked. {goalsW} came off turnovers in their end.`),
  V('cw.sy.fd.u.c', 'system.forecheckPunishesD', true, `Two men in on their D all night, and {goalsW} came off the forecheck.`),
  V('cw.sy.fd.t.a', 'system.forecheckPunishesD', false, `Their forecheck got to our D. {goalsW} off pucks we coughed up in our own end.`),
  V('cw.sy.fd.t.b', 'system.forecheckPunishesD', false, `We couldn't break out. They had two men on us every time, and {goals} went in off it.`),
  V('cw.sy.fd.t.c', 'system.forecheckPunishesD', false, `Our breakout broke down. {takeawaysW} for them, {goalsW}.`),
  V('cw.sy.cm.u.a', 'system.cycleBeatsMan', true, `They played us man-to-man and we wore them out down low. {goalsW} off the cycle.`),
  V('cw.sy.cm.u.b', 'system.cycleBeatsMan', true, `Our cycle pulled their D out of position. {chancesW} down low, {goalsW}.`),
  V('cw.sy.cm.u.c', 'system.cycleBeatsMan', true, `We held it in their end and they chased. That's where {goals} of ours came from.`),
  V('cw.sy.cm.t.a', 'system.cycleBeatsMan', false, `They cycled us to death. We chased in our end and they scored {goalsW} off it.`),
  V('cw.sy.cm.t.b', 'system.cycleBeatsMan', false, `Our coverage got pulled apart down low. {goalsW} off the cycle.`),
  V('cw.sy.cm.t.c', 'system.cycleBeatsMan', false, `We couldn't get the puck off them below the dots. {chancesW} down low, {goalsW}.`),
  V('cw.sy.pt.u.a', 'system.possessionBeatsTrap', true, `They sat back in the trap and we took the zone. {goalsW} off the cycle.`),
  V('cw.sy.pt.u.b', 'system.possessionBeatsTrap', true, `We didn't need the rush tonight. We held it in their end and {goals} went in.`),
  V('cw.sy.pt.u.c', 'system.possessionBeatsTrap', true, `Their trap gave us the blue line, and we made a living down low: {chancesW}, {goalsW}.`),
  V('cw.sy.pt.t.a', 'system.possessionBeatsTrap', false, `We sat back and they held the puck. {goalsW} off the cycle.`),
  V('cw.sy.pt.t.b', 'system.possessionBeatsTrap', false, `Our trap gave them the zone and they used it. {chancesW} down low.`),
  V('cw.sy.pt.t.c', 'system.possessionBeatsTrap', false, `They didn't try to beat our neutral zone, they just kept it. {goalsW} from below the dots.`),
  V('cw.sy.dc.u.a', 'system.dumpChaseBeatsTrap', true, `They sat back, so we chipped it in and went to work. {goalsW} off loose pucks.`),
  V('cw.sy.dc.u.b', 'system.dumpChaseBeatsTrap', true, `The trap wants you to dump it. We did, and we won the pucks back: {goalsW}.`),
  V('cw.sy.dc.u.c', 'system.dumpChaseBeatsTrap', true, `We won the race to the corners all night. {takeawaysW}, {goalsW}.`),
  V('cw.sy.dc.t.a', 'system.dumpChaseBeatsTrap', false, `They dumped it in and outworked us to it. {goalsW} off loose pucks.`),
  V('cw.sy.dc.t.b', 'system.dumpChaseBeatsTrap', false, `We let them chip it past us and win it back. {goalsW} came from that.`),
  V('cw.sy.dc.t.c', 'system.dumpChaseBeatsTrap', false, `Our neutral zone held, then we lost the battles in the corners. {goalsW} off it.`),
  V('cw.sy.cp.u.a', 'system.collapseConcedesPoint', true, `They packed the slot, so we shot from the point. {goalsW} from the blue line.`),
  V('cw.sy.cp.u.b', 'system.collapseConcedesPoint', true, `They gave us the points and our D made them pay. {shotsW} from up top, {goalsW}.`),
  V('cw.sy.cp.u.c', 'system.collapseConcedesPoint', true, `We got pucks through from the blue line all night. That's how you beat a team that collapses.`),
  V('cw.sy.cp.t.a', 'system.collapseConcedesPoint', false, `We protected the slot and they beat us from the point. {goalsW} from the blue line.`),
  V('cw.sy.cp.t.b', 'system.collapseConcedesPoint', false, `They got pucks through from up top. {pointW}, {goalsW}.`),
  V('cw.sy.cp.t.c', 'system.collapseConcedesPoint', false, `We gave them the points and they had the shooters to use them. {goalsW} from up top.`),
]

const REPORT: ContentVariant[] = [
  V('rw.og.t.a', 'oppGoalie', false, `{goalie} made {savesW} for {opp}, and the {us} had chances worth {xg} goals.`),
  V('rw.og.t.b', 'oppGoalie', false, `{goalie} faced {shotsW} and gave up {ga}. On those chances it could have been more.`),
  V('rw.og.t.c', 'oppGoalie', false, `The {us} found {goalie} in the way all night: {savesW} on {shotsW}.`),
  V('rw.og.u.a', 'oppGoalie', true, `The {us} beat {goalie} {gaTimes} on {shotsW}, more than the chances said they would.`),
  V('rw.og.u.b', 'oppGoalie', true, `{goalie} gave up {ga} on {shotsW}, and the {us} finished what they got.`),
  V('rw.og.u.c', 'oppGoalie', true, `It was a rough night for {goalie}: {gaW} on {shotsW}.`),
  V('rw.ug.u.a', 'ourGoalie', true, `{goalie} made {savesW} on chances worth {xg} goals.`),
  V('rw.ug.u.b', 'ourGoalie', true, `{goalie} turned away {saves} of {shots}, and {opp} had the better of the looks.`),
  V('rw.ug.u.c', 'ourGoalie', true, `The {us} were outchanced, and {goalie} made {savesW} to cover for it.`),
  V('rw.ug.t.a', 'ourGoalie', false, `{goalie} allowed {ga} on {shotsW}, more than the chances against him called for.`),
  V('rw.ug.t.b', 'ourGoalie', false, `{opp} needed only {shotsW} to score {ga} on {goalie}.`),
  V('rw.ug.t.c', 'ourGoalie', false, `{goalie} gave up {ga} on {shotsW}. The {us} needed a save or two more from him.`),
  V('rw.st.u.a', 'specialTeams', true, `The power play went {ppg} for {ppc}; {opp} went {oppPpg} for {oppPpc}.`),
  V('rw.st.u.b', 'specialTeams', true, `Special teams decided it: {ppgW} to {oppPpg}.`),
  V('rw.st.u.c', 'specialTeams', true, `The {us} scored {ppg} with the man advantage in {ppcChancesW}.`),
  V('rw.st.t.a', 'specialTeams', false, `{opp} scored {oppPpg} on the power play in {oppPpcChancesW}; the {us} went {ppg} for {ppc}.`),
  V('rw.st.t.b', 'specialTeams', false, `Special teams went the other way: {oppPpgW} for {opp}, {ppg} for the {us}.`),
  V('rw.st.t.c', 'specialTeams', false, `The penalty kill allowed {oppPpg} in {oppPpcTimes} shorthanded.`),
  V('rw.dc.u.a', 'discipline', true, `{opp} took {oppMinorsW} and the {us} scored {ppgTimes} on the power play.`),
  V('rw.dc.u.b', 'discipline', true, `{oppPenW} against {opp}, {pen} against the {us}, and {ppgW}.`),
  V('rw.dc.u.c', 'discipline', true, `The {us} drew {ppcW} and cashed {ppg}.`),
  V('rw.dc.t.a', 'discipline', false, `The {us} took {minorsW}, and {opp} scored {oppPpg} on the power play.`),
  V('rw.dc.t.b', 'discipline', false, `{penW} against the {us}, {oppPpgW} against.`),
  V('rw.dc.t.c', 'discipline', false, `{opp} had {oppPpcW} and scored on {oppPpg} of them.`),
  V2('rw.ch.u.s.a', 'chances', true, true, `The {us} outshot {opp} {shots}-{oppShots} and had {xg} expected goals to {oppXg}.`),
  V2('rw.ch.u.s.b', 'chances', true, true, `The shots were {shots}-{oppShots}, and the {us} got to the slot more often.`),
  V2('rw.ch.u.s.c', 'chances', true, true, `The {us} had the better of the play, {shotsW} to {oppShots}.`),
  V2('rw.ch.u.x.a', 'chances', true, false, `{opp} had more shots, {oppShots}-{shots}, but the {us} had the better chances: {xg} expected goals to {oppXg}.`),
  V2('rw.ch.u.x.b', 'chances', true, false, `The {us} were outshot {oppShots}-{shots} and still had the better looks.`),
  V2('rw.ch.u.x.c', 'chances', true, false, `The {us} had {xg} expected goals to {oppXg} for {opp}.`),
  V2('rw.ch.t.s.a', 'chances', false, true, `{opp} outshot the {us} {oppShots}-{shots} and had {oppXg} expected goals to {xg}.`),
  V2('rw.ch.t.s.b', 'chances', false, true, `The shots were {oppShots}-{shots} for {opp}, and most of the good looks were theirs.`),
  V2('rw.ch.t.s.c', 'chances', false, true, `{opp} had the better of the play, {oppShots} shots to {shots}.`),
  V2('rw.ch.t.x.a', 'chances', false, false, `The {us} outshot {opp} {shots}-{oppShots}, but the better chances went the other way: {oppXg} expected goals to {xg}.`),
  V2('rw.ch.t.x.b', 'chances', false, false, `The {us} had more shots and fewer good ones.`),
  V2('rw.ch.t.x.c', 'chances', false, false, `{opp} had the better chances, {oppXg} expected goals to {xg}.`),
  V('rw.ru.u.a', 'rush', true, `The {us} scored {goalsW} off the rush on {chancesW} in transition.`),
  V('rw.ru.u.b', 'rush', true, `The {us} got {goalsW} off the rush.`),
  V('rw.ru.u.c', 'rush', true, `The {us} had {rushW} to {other} for {opp}, and scored {goalsW}.`),
  V('rw.ru.t.a', 'rush', false, `{opp} scored {goalsW} off the rush on {chancesW} in transition.`),
  V('rw.ru.t.b', 'rush', false, `{opp} got {goalsW} off the rush.`),
  V('rw.ru.t.c', 'rush', false, `{opp} had {rushW} to {other} for the {us}, and scored {goalsW}.`),
  V('rw.fc.u.a', 'forecheck', true, `The forecheck produced {goalsW} off loose pucks in the {opp} end.`),
  V('rw.fc.u.b', 'forecheck', true, `The {us} had {takeawaysW} and scored {goalsW} off turnovers.`),
  V('rw.fc.u.c', 'forecheck', true, `The {us} got {goalsW} off pucks won back on the forecheck.`),
  V('rw.fc.t.a', 'forecheck', false, `{opp} scored {goalsW} off turnovers in the {us} end.`),
  V('rw.fc.t.b', 'forecheck', false, `The {opp} forecheck had {takeawaysW} and {goalsW} off loose pucks.`),
  V('rw.fc.t.c', 'forecheck', false, `{opp} got {goalsW} off pucks the {us} gave away in their own end.`),
  V('rw.sy.tr.u.a', 'system.trapBluntsRush', true, `The {us} sat in their {ourFc} and held {opp} to {rushW} and {goalsW} in transition.`),
  V('rw.sy.tr.u.b', 'system.trapBluntsRush', true, `{opp} could not get through the neutral zone: {rushW}, {goalsW}.`),
  V('rw.sy.tr.u.c', 'system.trapBluntsRush', true, `The {us} took the rush away from a team that lives on it, {chancesW} and {goalsW}.`),
  V('rw.sy.tr.t.a', 'system.trapBluntsRush', false, `The {opp} {theirFc} held the {us} to {rushW} and {goalsW} in transition.`),
  V('rw.sy.tr.t.b', 'system.trapBluntsRush', false, `The {us} could not get through the neutral zone: {rushW}, {goalsW}.`),
  V('rw.sy.tr.t.c', 'system.trapBluntsRush', false, `{opp} sat back and took away the rush, {chancesW} and {goalsW} for the {us}.`),
  V('rw.sy.sp.u.a', 'system.stretchBeatsPinch', true, `{opp} pinched and the {us} went over the top: {rushW}, {goalsW}.`),
  V('rw.sy.sp.u.b', 'system.stretchBeatsPinch', true, `The stretch pass beat the {opp} forecheck, {goalsW} off the rush.`),
  V('rw.sy.sp.u.c', 'system.stretchBeatsPinch', true, `The {us} turned {opp} pinches into {rushW} and scored {goalsW}.`),
  V('rw.sy.sp.t.a', 'system.stretchBeatsPinch', false, `{opp} beat the {us} forecheck with the stretch pass: {rushW}, {goalsW}.`),
  V('rw.sy.sp.t.b', 'system.stretchBeatsPinch', false, `The {us} pinched and {opp} went over the top, {goalsW} off the rush.`),
  V('rw.sy.sp.t.c', 'system.stretchBeatsPinch', false, `{opp} turned the {us} pinches into {rushW} and scored {goalsW}.`),
  V('rw.sy.fd.u.a', 'system.forecheckPunishesD', true, `The {us} forecheck broke the {opp} breakout: {takeawaysW}, {goalsW} off loose pucks.`),
  V('rw.sy.fd.u.b', 'system.forecheckPunishesD', true, `{opp} defenders could not get it out, and {goalsW} came off turnovers.`),
  V('rw.sy.fd.u.c', 'system.forecheckPunishesD', true, `Two men in deep paid off: {goalsW} off pucks won in the {opp} end.`),
  V('rw.sy.fd.t.a', 'system.forecheckPunishesD', false, `The {opp} forecheck broke the {us} breakout: {takeawaysW}, {goalsW} off loose pucks.`),
  V('rw.sy.fd.t.b', 'system.forecheckPunishesD', false, `The {us} defence could not get it out, and {goalsW} came off turnovers.`),
  V('rw.sy.fd.t.c', 'system.forecheckPunishesD', false, `{opp} sent two men in all night and scored {goalsW} off pucks won in the {us} end.`),
  V('rw.sy.cm.u.a', 'system.cycleBeatsMan', true, `The {us} cycle pulled the {opp} man coverage apart: {goalsW} from down low.`),
  V('rw.sy.cm.u.b', 'system.cycleBeatsMan', true, `{opp} chased bodies in their own end, and the {us} scored {goalsW} off the cycle.`),
  V('rw.sy.cm.u.c', 'system.cycleBeatsMan', true, `The {us} had {chancesW} off the cycle against a team playing man-to-man.`),
  V('rw.sy.cm.t.a', 'system.cycleBeatsMan', false, `The {opp} cycle pulled the {us} man coverage apart: {goalsW} from down low.`),
  V('rw.sy.cm.t.b', 'system.cycleBeatsMan', false, `The {us} chased bodies in their own end, and {opp} scored {goalsW} off the cycle.`),
  V('rw.sy.cm.t.c', 'system.cycleBeatsMan', false, `{opp} had {chancesW} off the cycle against the {us} man-to-man.`),
  V('rw.sy.pt.u.a', 'system.possessionBeatsTrap', true, `{opp} sat back in the trap and the {us} held the zone: {goalsW} off the cycle.`),
  V('rw.sy.pt.u.b', 'system.possessionBeatsTrap', true, `The {us} did not need the rush, scoring {goals} from below the dots.`),
  V('rw.sy.pt.u.c', 'system.possessionBeatsTrap', true, `The {opp} trap conceded the blue line, and the {us} had {chancesW} down low.`),
  V('rw.sy.pt.t.a', 'system.possessionBeatsTrap', false, `The {us} sat back in the trap and {opp} held the zone: {goalsW} off the cycle.`),
  V('rw.sy.pt.t.b', 'system.possessionBeatsTrap', false, `{opp} did not need the rush, scoring {goals} from below the dots.`),
  V('rw.sy.pt.t.c', 'system.possessionBeatsTrap', false, `The {us} trap conceded the blue line, and {opp} had {chancesW} down low.`),
  V('rw.sy.dc.u.a', 'system.dumpChaseBeatsTrap', true, `The {us} chipped it past the {opp} trap and won it back: {goalsW} off loose pucks.`),
  V('rw.sy.dc.u.b', 'system.dumpChaseBeatsTrap', true, `{goalsW} came off dump-ins the {us} won back in the corners.`),
  V('rw.sy.dc.u.c', 'system.dumpChaseBeatsTrap', true, `The {us} beat the trap with work: {takeawaysW}, {goalsW}.`),
  V('rw.sy.dc.t.a', 'system.dumpChaseBeatsTrap', false, `{opp} chipped it past the {us} trap and won it back: {goalsW} off loose pucks.`),
  V('rw.sy.dc.t.b', 'system.dumpChaseBeatsTrap', false, `{goalsW} came off dump-ins {opp} won back in the corners.`),
  V('rw.sy.dc.t.c', 'system.dumpChaseBeatsTrap', false, `{opp} beat the trap with work: {takeawaysW}, {goalsW}.`),
  V('rw.sy.cp.u.a', 'system.collapseConcedesPoint', true, `{opp} packed the slot and the {us} scored {goalsW} from the point.`),
  V('rw.sy.cp.u.b', 'system.collapseConcedesPoint', true, `The {us} defence got {shotsW} through from the blue line, {goals} of them in.`),
  V('rw.sy.cp.u.c', 'system.collapseConcedesPoint', true, `The {opp} shell left the points open, and the {us} used them for {goalsW}.`),
  V('rw.sy.cp.t.a', 'system.collapseConcedesPoint', false, `The {us} packed the slot and {opp} scored {goalsW} from the point.`),
  V('rw.sy.cp.t.b', 'system.collapseConcedesPoint', false, `{opp} got {shotsW} through from the blue line, {goals} of them in.`),
  V('rw.sy.cp.t.c', 'system.collapseConcedesPoint', false, `The {us} shell left the points open, and {opp} used them for {goalsW}.`),
]

const P = (v: string | undefined, one: string): string => plural(Number(v ?? 0), one)

/** The assistant coach's read: one clipped line per factor, numbers first (several shown together, so short). */
const ASSIST: Record<WhyKind, (x: WhyFactor) => string> = {
  oppGoalie: (x) => x.favours === 'them' ? `${x.facts.goalie}: ${P(x.facts.saves, 'save')} on chances worth ${x.facts.xg}.` : `Beat ${x.facts.goalie} ${times(Number(x.facts.ga))} on ${P(x.facts.shots, 'shot')}, chances worth ${x.facts.xg}.`,
  ourGoalie: (x) => x.favours === 'us' ? `${x.facts.goalie}: ${P(x.facts.saves, 'save')} on chances worth ${x.facts.xg}.` : `${x.facts.goalie}: ${x.facts.ga} against on chances worth ${x.facts.xg}.`,
  specialTeams: (x) => `Power play ${x.facts.ppg} for ${x.facts.ppc}; theirs ${x.facts.oppPpg} for ${x.facts.oppPpc}.`,
  discipline: (x) => `Penalties ${x.facts.pen}-${x.facts.oppPen}; power-play goals ${x.facts.ppg}-${x.facts.oppPpg}.`,
  chances: (x) => `Shots ${x.facts.shots}-${x.facts.oppShots}, good chances ${x.facts.good}-${x.facts.oppGood}, xG ${x.facts.xg}-${x.facts.oppXg}.`,
  rush: (x) => x.favours === 'us' ? `Off the rush: ${P(x.facts.shots, 'chance')}, ${P(x.facts.goals, 'goal')} for us.` : `Off the rush: ${P(x.facts.shots, 'chance')}, ${P(x.facts.goals, 'goal')} against.`,
  forecheck: (x) => x.favours === 'us' ? `Forecheck: ${P(x.facts.takeaways, 'takeaway')}, ${P(x.facts.goals, 'goal')} off loose pucks.` : `Their forecheck: ${P(x.facts.goals, 'goal')} off our turnovers.`,
  system: (x) => systemAssist(x),
}

function systemAssist(x: WhyFactor): string {
  const them = x.facts.attacker === 'them'
  const n = `${P(x.facts.shots, 'chance')}, ${P(x.facts.goals, 'goal')}`
  switch (x.counter) {
    case 'trapBluntsRush': return them ? `Our ${x.facts.ourFc} vs their rush: ${n}.` : `Their ${x.facts.theirFc} vs our rush: ${n}.`
    case 'stretchBeatsPinch': return them ? `Their stretch pass behind our pinch: ${n}.` : `Our stretch pass behind their pinch: ${n}.`
    case 'forecheckPunishesD': return them ? `Their forecheck on our breakout: ${n}.` : `Our forecheck on their breakout: ${n}.`
    case 'cycleBeatsMan': return them ? `Their cycle vs our man coverage: ${n}.` : `Our cycle vs their man coverage: ${n}.`
    case 'possessionBeatsTrap': return them ? `Their cycle vs our trap: ${n}.` : `Our cycle vs their trap: ${n}.`
    case 'dumpChaseBeatsTrap': return them ? `Their dump-ins vs our trap: ${n}.` : `Our dump-ins vs their trap: ${n}.`
    case 'collapseConcedesPoint': return them ? `Their point shots vs our collapse: ${n}.` : `Our point shots vs their collapse: ${n}.`
    default: return n
  }
}

function times(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`
}

function slotsFor(x: WhyFactor, us: string, opp: string): Record<string, string> {
  const n = (k: string): number => Number(x.facts[k] ?? 0)
  return {
    ...x.facts, us, opp, oppPoss: possessive(opp),
    goalsWord: plural(n('ga'), 'goal'),
    goalsW: plural(n('goals'), 'goal'), gaW: plural(n('ga'), 'goal'),
    rushW: plural(n('shots'), 'rush chance'), rushesW: plural(n('shots'), 'rush', 'rushes'),
    pointW: plural(n('shots'), 'point shot'), chancesW: plural(n('shots'), 'chance'), shotsW: plural(n('shots'), 'shot'),
    takeawaysW: plural(n('takeaways'), 'takeaway'), savesW: plural(n('saves'), 'save'),
    oppMinorsW: plural(n('oppPen'), 'minor'), oppPenW: plural(n('oppPen'), 'penalty', 'penalties'),
    penW: plural(n('pen'), 'penalty', 'penalties'), minorsW: plural(n('pen'), 'minor'),
    ppcW: plural(n('ppc'), 'power play'), oppPpcW: plural(n('oppPpc'), 'power play'),
    ppgW: plural(n('ppg'), 'power-play goal'), oppPpgW: plural(n('oppPpg'), 'power-play goal'),
    oppPpgTimes: times(n('oppPpg')), ppgTimes: times(n('ppg')), gaTimes: times(n('ga')),
    ppcChancesW: plural(n('ppc'), 'chance'), oppPpcChancesW: plural(n('oppPpc'), 'chance'), oppPpcTimes: times(n('oppPpc')),
    goodW: plural(n('good'), 'good chance'),
  }
}

function ctxFor(x: WhyFactor): Record<string, string | boolean> {
  const kind = x.kind === 'system' && x.counter ? `system.${x.counter}` : x.kind
  if (x.kind === 'chances') return { kind, us: x.favours === 'us', shotsAgree: x.facts.shotsAgree === '1' }
  return { kind, us: x.favours === 'us' }
}

/** The system factor worth adding after the decisive one (same side, real size), if the decisive one is not itself the system. */
function systemSecond(why: GameWhy): WhyFactor | null {
  const d = why.decisive
  if (!d || d.kind === 'system') return null
  return why.factors.find((x) => x.kind === 'system' && x.favours === d.favours && x.size >= 0.45) ?? null
}

/** The coach's line on what decided it, plus the system matchup when it pulled the same way (empty when the night supports nothing). */
export function coachWhyLine(why: GameWhy, key: string, us: string, opp: string): string {
  const d = why.decisive
  if (!d) return ''
  const first = renderStable(COACH, ctxFor(d), `cw|${key}`, slotsFor(d, us, opp))
  const sys = systemSecond(why)
  return spellLeads(sys ? `${first} ${renderStable(COACH, ctxFor(sys), `cw2|${key}`, slotsFor(sys, us, opp))}` : first)
}

/** "Washington Capitals beat…" is not English: a club takes its article wherever the line does not give it one. */
const REPORT_LINES: ContentVariant[] = REPORT.map((v) => ({
  ...v,
  text: v.text.replace(/(^|[.!?] )(\{opp(?:Poss)?\})/g, '$1The $2').replace(/(?<![Tt]he )(\{opp(?:Poss)?\})/g, 'the $1'),
}))

/** One sentence for the match report on what decided it. */
export function reportWhyLine(why: GameWhy, key: string, us: string, opp: string, told = ''): string {
  // The write-up may have told the goalie's night already ("made 30 saves"): then the next thing that went the same way.
  const again = (x: WhyFactor): boolean => (x.kind === 'oppGoalie' || x.kind === 'ourGoalie') && told.includes(x.facts.goalie)
  const first = why.decisive
  const d = first && again(first) ? why.factors.find((x) => x.favours === first.favours && !again(x)) : first
  if (!d) return ''
  return spellLeads(renderStable(REPORT_LINES, ctxFor(d), `rw|${key}`, slotsFor(d, us, opp)))
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const numberWord = (n: number): string => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')

/** A sentence never opens on a bare numeral: "7 past him" reads as "Seven past him". */
export function spellLeads(text: string): string {
  return text.replace(/(^|[.!?]["\u201d]?\s+)(\d{1,2})(?=\s)/g, (_m, lead: string, num: string) => {
    const w = numberWord(Number(num))
    return lead + w[0].toUpperCase() + w.slice(1)
  })
}

/** The assistant coach's read: the top factors, biggest first, one clipped line each. */
export function assistantRead(why: GameWhy, max = 3): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const x of why.factors) {
    const line = ASSIST[x.kind](x)
    if (seen.has(line)) continue
    seen.add(line)
    out.push(line)
    if (out.length >= max) break
  }
  return out
}

export const GAME_WHY_POOLS = { COACH, REPORT }
