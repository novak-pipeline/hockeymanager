/**
 * Owner meddling: the owner periodically leans on the GM with a business- or
 * win-now-motivated directive. The GM accepts (currying favour) or pushes back
 * (protecting his plan at a cost to the owner's confidence). Pure + deterministic
 * + JSON-safe; the career layer owns timing, persistence, and the confidence swing.
 */

import type { Rng } from '@engine/shared/rng'
import type { Mandate } from './board'

export type OwnerRequestKind =
  | 'signMarketableStar'
  | 'trimPayroll'
  | 'pushForPlayoffs'
  | 'developYouth'
  | 'extendFanFavourite'

export interface OwnerRequest {
  id: string
  kind: OwnerRequestKind
  year: number
  day: number
  title: string
  /** The owner's ask, with the business/competitive motive spelled out. */
  body: string
  /** The same ask as the owner would SAY it to you, first person, down a phone
   *  line — no narration, no consequence hints. `body` is written for a card and
   *  describes him in the third person; voicing that in his own mouth is how the
   *  living phone ended up making no sense. */
  spoken: string
  /** Board-confidence change if the GM goes along with it. */
  acceptConfidence: number
  /** Board-confidence change if the GM pushes back. */
  declineConfidence: number
  /** Patience change on accept / decline (owner's goodwill). */
  acceptPatience: number
  declinePatience: number
  /** extendFanFavourite: the man the owner named (the ask is about HIM). */
  subjectId?: string
  /**
   * Set when the GM said yes. Saying yes used to bank the confidence and clear
   * the request — nobody ever checked whether he delivered (E3 audit). Now the
   * owner writes it down and judges it on `dueDay`.
   */
  commitment?: OwnerCommitment
}

/** What the GM committed to, with the baselines the owner will judge against. */
export interface OwnerCommitment {
  year: number
  day: number
  /** Match day the owner checks. */
  dueDay: number
  /** NHL roster when he said yes — arrivals are judged against it. */
  rosterAtAccept: string[]
  /** Cap used when he said yes. */
  capAtAccept: number
  /** Games played by the club's under-24s when he said yes. */
  youthGpAtAccept: number
  /** The club's games played when he said yes. */
  clubGpAtAccept: number
}

/** The facts the career layer gathers on the due day. */
export interface CommitmentFacts {
  /** Players on the NHL roster now who were not there at acceptance. */
  arrivals: Array<{ overall: number; age: number }>
  capUsed: number
  salaryCap: number
  youthGp: number
  clubGp: number
  /** extendFanFavourite: is the named man signed beyond this season? */
  subjectSigned: boolean
}

/**
 * Did the GM deliver what he told the owner? Deliberately achievable: one real
 * move that answers the ask, not a transformed roster.
 */
export function judgeOwnerCommitment(req: OwnerRequest, f: CommitmentFacts): { kept: boolean; why: string } {
  const c = req.commitment
  if (!c) return { kept: true, why: '' }
  switch (req.kind) {
    case 'signMarketableStar': {
      const star = f.arrivals.find((a) => a.overall >= 80)
      return star
        ? { kept: true, why: 'a marquee name arrived' }
        : { kept: false, why: 'no marquee name has arrived' }
    }
    case 'pushForPlayoffs': {
      const vet = f.arrivals.find((a) => a.age >= 27 && a.overall >= 74)
      return vet
        ? { kept: true, why: 'a proven veteran was added for the stretch' }
        : { kept: false, why: 'no proven veteran was added before the deadline' }
    }
    case 'trimPayroll': {
      const cut = (c.capAtAccept - f.capUsed) / Math.max(1, f.salaryCap)
      return cut >= 0.02
        ? { kept: true, why: 'the wage bill came down' }
        : { kept: false, why: 'the wage bill is where it was' }
    }
    case 'developYouth': {
      const games = Math.max(1, f.clubGp - c.clubGpAtAccept)
      const youth = f.youthGp - c.youthGpAtAccept
      return youth >= games * 2
        ? { kept: true, why: 'the kids are playing' }
        : { kept: false, why: 'the kids are still watching from the press box' }
    }
    case 'extendFanFavourite':
      return f.subjectSigned
        ? { kept: true, why: 'he has signed on' }
        : { kept: false, why: 'he still has no new deal' }
  }
}

interface Template {
  kind: OwnerRequestKind
  title: string
  body: string
  spoken: string
}

/** Requests the owner is likely to make, biased by the season mandate. */
const TEMPLATES: Record<OwnerRequestKind, Template> = {
  signMarketableStar: {
    kind: 'signMarketableStar',
    title: 'The owner wants a marquee name',
    body: 'Season-ticket renewals are soft and the owner wants a marketable star brought in to put bums in seats — "Give the fans a reason to show up." A splashy signing would sell jerseys; passing risks the owner souring on you.',
    spoken:
      "Renewals are soft. I've seen the numbers and they are not good enough. I want a name — somebody the fans will buy a jersey for, somebody they'll pay to come and watch. Give them a reason to show up, and do it before the renewal window closes.",
  },
  trimPayroll: {
    kind: 'trimPayroll',
    title: 'The owner wants the payroll trimmed',
    body: 'The owner is looking at the balance sheet and wants the wage bill cut — "We are bleeding money." Moving salary pleases ownership; refusing protects the roster but tests his patience.',
    spoken:
      "I've got the balance sheet in front of me and we are bleeding money. I'm not asking you to gut the team. I am telling you the wage bill comes down. Find me the salary and move it — you know better than I do which contract you'd miss least.",
  },
  pushForPlayoffs: {
    kind: 'pushForPlayoffs',
    title: 'The owner wants a win-now push',
    body: 'The owner thinks this team can make a playoff run and wants you to add a proven veteran before the deadline. "Go for it," he told you. He will like it if you do, and he will be let down if you stand pat.',
    spoken:
      "I watch the standings same as everybody else, and I like what I'm looking at. Go and get me a proven man for the stretch — somebody who's been there. The window is now. I'd rather we swung and missed than sat on our hands and wondered.",
  },
  developYouth: {
    kind: 'developYouth',
    title: 'The owner wants the kids to play',
    body: 'The owner wants to see the prospects get a real look — cheaper, and the fans love a homegrown story. Leaning into youth pleases him; blocking their path frustrates him.',
    spoken:
      "I want to see the kids play. Not a token night here and there — a real look, real minutes. They're cheaper, and this town falls in love with a player it watched grow up. Stop parking them behind men who aren't beating them out.",
  },
  extendFanFavourite: {
    kind: 'extendFanFavourite',
    title: 'The owner wants a fan favourite kept',
    body: 'A beloved veteran is up for a new deal and the owner does not want to read the backlash if he walks — "He stays, figure it out." Keeping him is good PR; letting him go is a fight with the boss.',
    spoken:
      "There's a man in that room this city would riot over, and his deal is up. I am not reading a week of columns about how we let him walk. He stays. Figure out the money — that part is your job, not mine.",
  },
}

/** Which requests fit a given mandate (the owner asks for what suits his plan). */
function poolFor(mandate: Mandate): OwnerRequestKind[] {
  switch (mandate) {
    case 'cupOrBust':
    case 'contend':
      return ['pushForPlayoffs', 'signMarketableStar', 'extendFanFavourite']
    case 'makePlayoffs':
    case 'competeRespectably':
      return ['signMarketableStar', 'pushForPlayoffs', 'extendFanFavourite']
    case 'developYouth':
    case 'rebuild':
      return ['developYouth', 'trimPayroll', 'extendFanFavourite']
    case 'cutCosts':
      return ['trimPayroll', 'developYouth']
  }
}

/**
 * Generate an owner request appropriate to the mandate, or null when the owner
 * stays out of it this cycle. Deterministic given `rng`.
 */
export function generateOwnerRequest(args: {
  mandate: Mandate
  year: number
  day: number
  rng: Rng
  /** ~chance the owner meddles this cycle (default 0.5). */
  chance?: number
}): OwnerRequest | null {
  const { mandate, year, day, rng, chance = 0.5 } = args
  if (!rng.chance(chance)) return null
  const pool = poolFor(mandate)
  const kind = pool[rng.int(pool.length)]!
  const t = TEMPLATES[kind]
  // Deliberately low-stakes so a directive is flavour + a nudge, never a tax you
  // must pay: accepting curries a little favour, declining costs a little — small
  // enough that backing your own plan is always a legitimate choice. Win-now asks
  // carry marginally more weight than housekeeping.
  const heavy = kind === 'pushForPlayoffs' || kind === 'signMarketableStar'
  return {
    id: `owner-${year}-${day}`,
    kind,
    year,
    day,
    title: t.title,
    body: t.body,
    spoken: t.spoken,
    acceptConfidence: heavy ? 5 : 4,
    declineConfidence: heavy ? -4 : -3,
    acceptPatience: 2,
    declinePatience: -1,
  }
}
