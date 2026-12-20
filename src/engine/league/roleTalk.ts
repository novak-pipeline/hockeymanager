/**
 * How a player takes being asked to change roles (docs/ROLES.md §Players react).
 *
 * Moving a man UP the pecking order (grinder → power forward) pleases him.
 * Sideways, he shrugs and plays it. Moving him DOWN can start a conversation:
 * the further down and the prouder the man — a star, a veteran, a player in his
 * contract year, a low-professionalism type — the likelier he pushes back, and
 * a few refuse outright. Young players mostly go along with it.
 *
 * Forgiving by design (feedback_fun-over-realism): no morale cost for asking,
 * none for backing off, a small one only if the GM forces a role a player has
 * already refused. Deterministic per player + season + role asked.
 *
 * Pure. Player-facing lines follow .claude/skills/game-writing/SKILL.md.
 */
import type { Player, SkaterRole } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { stableSeed } from '@engine/story/prose'
import { effectiveRole, roleFit, ROLE_LABEL, ROLE_PRESTIGE } from './roles'

export type RoleReaction = 'pleased' | 'accepts' | 'talk' | 'refuses' | 'forced'

export type PushReason = 'star' | 'veteran' | 'contractYear' | 'unprofessional' | 'badFit' | 'pride'

export interface RoleReactionResult {
  reaction: RoleReaction
  /** 0–0.95: how hard he leans against it (0 for a move up or sideways). */
  pushback: number
  /** The loudest reason he has, when he pushes back. */
  reason?: PushReason
  /** Prestige steps moved (negative = down). */
  steps: number
}

/** Tuning, measured in docs/ROLES.md (refusal rates over generated rosters). */
export const ROLE_TALK = {
  perStepDown: 0.14,
  star: 0.18,
  veteran: 0.12,
  oldVeteran: 0.08,
  contractYear: 0.14,
  unprofessional: 0.14,
  professional: -0.12,
  ambitious: 0.05,
  young: -0.25,
  badFit: 0.08,
  /** Of the men who push back, the share whose answer is a flat no. */
  refuseShare: 0.3,
  /** Morale when a move up pleases him (once a season). */
  pleasedMorale: 3,
  /** Morale when the GM forces a role he refused. */
  forcedMorale: -6,
}

const roll = (key: string): number => (stableSeed(key) % 10_000) / 10_000

/**
 * His reaction to being asked to play `to`. `year` keys the dice, so asking him
 * the same thing twice in a season gets the same answer.
 */
export function roleChangeReaction(p: Player, to: SkaterRole, year: number): RoleReactionResult {
  const from = effectiveRole(p)
  if (!from || from === to) return { reaction: 'accepts', pushback: 0, steps: 0 }
  if (p.roleRefusal && p.roleRefusal.role === to && p.roleRefusal.year === year) {
    return { reaction: 'forced', pushback: 1, steps: ROLE_PRESTIGE[to] - ROLE_PRESTIGE[from] }
  }
  const steps = ROLE_PRESTIGE[to] - ROLE_PRESTIGE[from]
  if (steps > 0) return { reaction: 'pleased', pushback: 0, steps }
  if (steps === 0) return { reaction: 'accepts', pushback: 0, steps }

  const T = ROLE_TALK
  const pers = p.personality
  const parts: Array<[PushReason, number]> = []
  parts.push(['pride', T.perStepDown * -steps])
  if (ratedOverall(p) >= 76) parts.push(['star', T.star])
  if (p.age >= 30) parts.push(['veteran', T.veteran + (p.age >= 33 ? T.oldVeteran : 0)])
  if (p.contract.yearsRemaining <= 1) parts.push(['contractYear', T.contractYear])
  if (pers.professionalism <= 8) parts.push(['unprofessional', T.unprofessional])
  if (roleFit(p, to).score < 46) parts.push(['badFit', T.badFit])
  let push = parts.reduce((s, [, v]) => s + v, 0)
  if (pers.professionalism >= 15) push += T.professional
  if (pers.ambition >= 15) push += T.ambitious
  if (p.age <= 23) push += T.young
  push = Math.max(0, Math.min(0.95, push))
  // The loudest reason, pride only when nothing else is there.
  const named = parts.filter(([k]) => k !== 'pride').sort((a, b) => b[1] - a[1])
  const reason: PushReason = named[0]?.[0] ?? 'pride'

  const r = roll(`${p.id as string}|role|${year}|${to}`)
  // A kid may grumble, but he does not tell the GM no to his face.
  if (r < push * T.refuseShare && p.age > 23) return { reaction: 'refuses', pushback: push, reason, steps }
  if (r < push) return { reaction: 'talk', pushback: push, reason, steps }
  return { reaction: 'accepts', pushback: push, reason, steps }
}

/**
 * The GM's answer in the talk, and what it settles. `explain` lays out why the
 * team needs it (most come round), `insist` makes it an order (he plays it; a
 * low-professionalism man sulks a little), `backOff` leaves him where he is.
 */
export type RoleTalkAnswer = 'explain' | 'insist' | 'backOff'

export interface RoleTalkOutcome {
  applied: boolean
  /** He said no for the season (role stays; asking again forces it). */
  refused: boolean
  moraleDelta: number
}

export function resolveRoleTalk(p: Player, to: SkaterRole, year: number, answer: RoleTalkAnswer, pushback: number): RoleTalkOutcome {
  if (answer === 'backOff') return { applied: false, refused: false, moraleDelta: 1 }
  if (answer === 'insist') {
    const pro = p.personality.professionalism
    return { applied: true, refused: false, moraleDelta: pro >= 14 ? 0 : pro >= 9 ? -2 : -4 }
  }
  const r = roll(`${p.id as string}|roletalk|${year}|${to}`)
  const comesRound = r < 0.85 - pushback * 0.45
  return comesRound ? { applied: true, refused: false, moraleDelta: 0 } : { applied: false, refused: true, moraleDelta: 0 }
}

/* ─────────────────────────── the words ─────────────────────────── */

const pick = (pool: string[], key: string): string => pool[stableSeed(key) % pool.length]!

const lower = (r: SkaterRole): string => ROLE_LABEL[r].toLowerCase()
const withA = (s: string): string => (/^[aeiou]/i.test(s) ? `an ${s}` : `a ${s}`)

/** What he says when he comes to see you about it. First person, short, a bit defensive. */
export function roleTalkMessage(p: Player, to: SkaterRole, reason: PushReason, year: number): string {
  const from = effectiveRole(p)!
  const f = lower(from)
  const t = lower(to)
  const pools: Record<PushReason, string[]> = {
    star: [
      `${withA(t)}? I'm the guy who scores for you. Put me back where I can do that.`,
      `You want me playing ${withA(t)}'s minutes? I've been ${withA(f)} my whole career and it's worked.`,
      `I didn't sign here to be ${withA(t)}. Tell me what changed.`,
    ],
    veteran: [
      `I'm ${p.age}. I know what I am on the ice, and it's not ${withA(t)}.`,
      `I've played ${withA(f)} a long time in this league. Moving me now feels like you're telling me something.`,
      `At ${p.age} I'm not learning a new job. Talk to me first.`,
    ],
    contractYear: [
      `It's my contract year. You know what ${withA(t)}'s numbers look like on a contract.`,
      `I'm playing for my next deal. Moving me off ${withA(f)}'s job now costs me money.`,
      `Last year of my deal and you want me as ${withA(t)}? Come on.`,
    ],
    unprofessional: [
      `${withA(t)}? That's not my game. Find somebody else.`,
      `I'm not doing the dirty work. Get one of the fourth-liners.`,
      `No chance. I'm ${withA(f)}, that's why you've got me.`,
    ],
    badFit: [
      `I can't play ${withA(t)}. You've seen me — I'll hurt the line.`,
      `I'll try it, but I'm not built for ${withA(t)}'s job. Are you sure?`,
      `${withA(t)}? I don't have the tools for that and you know it.`,
    ],
    pride: [
      `${withA(t)}? Can we talk about that before it goes on the board?`,
      `I'd rather stay ${withA(f)}. What's the thinking?`,
      `Moving me to ${withA(t)}... I want to hear why.`,
    ],
  }
  return pick(pools[reason], `${p.id as string}|rtmsg|${year}|${to}`)
}

/** A flat no — the note the GM gets instead of a talk. */
export function roleRefusalLine(p: Player, to: SkaterRole, year: number): string {
  const from = lower(effectiveRole(p)!)
  const t = lower(to)
  return pick([
    `${p.name} won't play ${withA(t)}. He stays ${withA(from)}. You can make it an order, but he'll take it badly.`,
    `${p.name} came straight back: he's ${withA(from)}, not ${withA(t)}. Push it and you'll have an unhappy player.`,
    `"Not happening." ${p.name} stays ${withA(from)} for now. Ordering it later will cost you his mood.`,
  ], `${p.id as string}|rtno|${year}|${to}`)
}

export function rolePleasedLine(p: Player, to: SkaterRole, year: number): string {
  const t = lower(to)
  return pick([
    `${p.name} likes it. He'll play ${withA(t)}.`,
    `${p.name} takes the bigger job: ${withA(t)} from tonight.`,
    `${p.name} was waiting for that. ${withA(t).replace(/^./, (c) => c.toUpperCase())} it is.`,
  ], `${p.id as string}|rtup|${year}|${to}`)
}

export function roleOutcomeLine(p: Player, to: SkaterRole, out: RoleTalkOutcome, answer: RoleTalkAnswer): string {
  const t = lower(to)
  const f = lower(effectiveRole(p)!)
  if (answer === 'backOff') return `You left it. ${p.name} stays ${withA(f)} and appreciates being asked.`
  if (answer === 'insist') {
    return out.moraleDelta < 0
      ? `Your call. ${p.name} plays ${withA(t)}, and he isn't happy about it.`
      : `Your call. ${p.name} plays ${withA(t)} without another word.`
  }
  return out.applied
    ? `He came round. ${p.name} will play ${withA(t)}.`
    : `He heard you out and still said no. ${p.name} stays ${withA(f)} for now.`
}
