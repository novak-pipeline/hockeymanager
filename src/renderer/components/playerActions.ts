/**
 * One list of player actions, shared by the right-click player menu and the
 * Actions button on the player profile. Pure: it reads the profile view (and
 * the engine's `actionFacts`) and says which moves apply to this man today,
 * which are shut and why. The React side (PlayerActionList) runs them.
 *
 * Gating mirrors the engine's own rules (the facts come from the same checks
 * the worker enforces), so the menu never offers a move the sim would refuse
 * without saying why first.
 */
import type { PlayerProfileView } from '../../worker/protocol'
import type { SquadStatus, TradeStatus } from '../../domain/player'

export type PlayerActionGroup = 'view' | 'contract' | 'trade' | 'roster' | 'scouting' | 'staff'
export type PlayerSubmenu = 'squad' | 'trade' | 'focus' | 'meeting' | 'scout' | 'staffJob' | 'list'

export type PlayerActionId =
  | 'viewProfile'
  | 'viewContract'
  | 'compare'
  | 'contract'
  | 'elcLeave'
  | 'buyout'
  | 'campInvite'
  | 'shopTrade'
  | 'makeOffer'
  | 'askAbout'
  | 'shopAround'
  | 'tradeStatus'
  | 'askNtcWaive'
  | 'recall'
  | 'sendDown'
  | 'sendLower'
  | 'recallLower'
  | 'squadRole'
  | 'captain'
  | 'alternate'
  | 'trainingFocus'
  | 'watch'
  | 'pin'
  | 'shortlist'
  | 'list'
  | 'scout'
  | 'interview'
  | 'meeting'
  | 'staffJob'
  | 'callOldPlayer'
  | 'phoneHim'

export interface PlayerAction {
  id: PlayerActionId
  label: string
  group: PlayerActionGroup
  /** Set when the move is shut today: the item shows disabled with this as its tooltip. */
  disabledReason?: string
  /** Tooltip for an enabled item. */
  hint?: string
  /** Current setting, shown as a small badge (role, trade status, focus). */
  value?: string
  /** Opens a submenu instead of acting. */
  submenu?: PlayerSubmenu
  /** Cannot be undone, or can cost him: confirm first. */
  destructive?: boolean
}

/** The slice of the profile the actions read. */
export type PlayerActionSubject = Pick<
  PlayerProfileView,
  | 'playerId'
  | 'name'
  | 'position'
  | 'teamId'
  | 'isOwn'
  | 'unsignedPick'
  | 'watched'
  | 'onWatching'
  | 'captaincy'
  | 'squadStatus'
  | 'squadStatusLabel'
  | 'tradeStatus'
  | 'hasNtc'
  | 'ntcWaived'
  | 'interview'
  | 'interviewScheduled'
  | 'actionFacts'
  | 'profileContract'
  | 'retiree'
>

export interface PlayerActionHost {
  /** Rendered on the player's own profile (tabs and compare are on hand). */
  onProfile: boolean
}

export const SQUAD_OPTIONS: { value: SquadStatus; label: string; hint: string }[] = [
  { value: 'keyPlayer',   label: 'Key Player',     hint: 'Franchise piece. Star minutes every night' },
  { value: 'coreStarter', label: 'Core Starter',   hint: 'Top-six forward or top-four D, every night' },
  { value: 'rotation',    label: 'Rotation',       hint: 'Depth. Dresses most nights in a smaller role' },
  { value: 'topProspect', label: 'Hot Prospect',   hint: 'Protected future piece on a fast track' },
  { value: 'prospect',    label: 'Young Prospect', hint: 'Still developing. The farm is fine' },
  { value: 'surplus',     label: 'Surplus',        hint: 'No promise. Free to move on' },
]

export const TRADE_OPTIONS: { value: TradeStatus; label: string }[] = [
  { value: 'untouchable', label: 'Untouchable' },
  { value: 'available',   label: 'Available' },
  { value: 'listed',      label: 'On the block' },
]

export const FOCUS_OPTIONS: { value: string; label: string; goalie?: boolean; skater?: boolean }[] = [
  { value: 'balanced',    label: 'Balanced' },
  { value: 'offense',     label: 'Offence', skater: true },
  { value: 'defense',     label: 'Defence', skater: true },
  { value: 'skating',     label: 'Skating', skater: true },
  { value: 'physical',    label: 'Physical' },
  { value: 'goaltending', label: 'Goaltending', goalie: true },
  { value: 'recovery',    label: 'Recovery' },
]

export const MEETING_TOPICS: { id: string; label: string }[] = [
  { id: 'form',        label: 'His recent form' },
  { id: 'iceTime',     label: 'His ice time' },
  { id: 'role',        label: 'His best role' },
  { id: 'development', label: 'His development' },
  { id: 'tradeValue',  label: 'His trade value' },
]

export function tradeStatusLabel(s: TradeStatus | undefined): string | undefined {
  return s ? TRADE_OPTIONS.find((o) => o.value === s)?.label : undefined
}

export function focusLabel(f: string | undefined): string | undefined {
  return f ? FOCUS_OPTIONS.find((o) => o.value === f)?.label : undefined
}

function fmtShortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** Every player move that applies here, in menu order. Moves that don't apply
 *  to this kind of player are left out; moves that apply but are shut today
 *  carry a `disabledReason`. */
export function buildPlayerActions(p: PlayerActionSubject, host: PlayerActionHost): PlayerAction[] {
  const f = p.actionFacts
  const out: PlayerAction[] = []
  const inOrg = f ? f.onNhlRoster || f.onFarm : p.isOwn
  const isGoalie = p.position === 'G'

  /* ── a retired man: he has no contract or roster spot, only staff routes ── */
  if (p.retiree) {
    const r = p.retiree
    if (!host.onProfile) out.push({ id: 'viewProfile', label: 'View profile', group: 'view' })
    if (host.onProfile) out.push({ id: 'compare', label: 'Compare with…', group: 'view' })
    if (r.status === 'open' && r.roles.length > 0) {
      // He is not looking, so it is a talk on the phone, and he may say no.
      if (r.mayRefuse) out.push({ id: 'callOldPlayer', label: 'Call him about a job', group: 'staff', hint: r.reason })
      else out.push({ id: 'staffJob', label: 'Offer a staff job', group: 'staff', submenu: 'staffJob', hint: r.reason })
    } else {
      out.push({
        id: 'staffJob', label: 'Offer a staff job', group: 'staff',
        disabledReason: r.onYourStaff ? 'He is on your staff' : r.job ? `He works as ${r.job}` : r.said ? 'You called him already this season' : 'He is done with the game',
      })
    }
    return out
  }

  /* ── view ── */
  if (!host.onProfile) out.push({ id: 'viewProfile', label: 'View profile', group: 'view' })
  if (host.onProfile && p.profileContract && (!p.profileContract.amateur || p.profileContract.detail || p.profileContract.prospectRights)) {
    out.push({ id: 'viewContract', label: 'View contract', group: 'view' })
  }
  if (host.onProfile) out.push({ id: 'compare', label: 'Compare with…', group: 'view' })
  if (inOrg) out.push({ id: 'phoneHim', label: 'Call him…', group: 'view', hint: 'Ask how he is, or ask something of him, on your phone' })

  /* ── contract ── */
  if (f) {
    if (f.entryLevel && f.contractTalks !== 'resign') {
      out.push({
        id: 'contract', label: 'Offer entry-level contract…', group: 'contract',
        ...(f.entryLevel.open ? {} : { disabledReason: f.entryLevel.reason ?? 'He is not taking offers right now' }),
      })
      if (f.entryLevel.rightsHeld && !f.entryLevel.signed) {
        out.push({
          id: 'elcLeave', group: 'contract',
          label: f.entryLevel.leftUnsigned ? 'Have the AGM sign him' : 'Tell the AGM to leave him',
          hint: f.entryLevel.leftUnsigned
            ? 'Your AGM closes this man on standard terms before his rights run out, if his camp will sign'
            : 'Back on your desk. Nobody signs him unless you do',
        })
      }
    } else if (f.contractTalks === 'resign') {
      out.push({ id: 'contract', label: 'Re-sign talks…', group: 'contract' })
    } else if (f.contractTalks === 'extension') {
      out.push({ id: 'contract', label: 'Talk extension…', group: 'contract' })
    } else if (f.contractTalks === 'freeAgent') {
      out.push({ id: 'contract', label: 'Offer a contract…', group: 'contract' })
    } else if (inOrg) {
      out.push({
        id: 'contract', label: 'Talk extension…', group: 'contract',
        disabledReason: f.contractTalksReason ?? 'Not eligible for an extension yet',
      })
    } else if (f.freeAgent) {
      out.push({
        id: 'contract', label: 'Offer a contract…', group: 'contract',
        disabledReason: f.contractTalksReason ?? 'He is not taking offers right now',
      })
    }
    // An unsigned free agent nobody holds: bring him to camp on a tryout (a PTO
    // for a pro, an amateur tryout for a kid). He still has to earn a deal.
    if (f.campInvite) {
      const c = f.campInvite
      out.push(c.invited
        ? { id: 'campInvite', label: 'Withdraw camp invite', group: 'contract',
            ...(c.open ? { hint: 'Take him off your training-camp tryout list' } : { disabledReason: c.reason ?? 'The camp list is locked' }) }
        : { id: 'campInvite', label: 'Invite to camp (tryout)', group: 'contract',
            ...(c.open
              ? { hint: c.kind === 'amateur'
                  ? 'An amateur tryout at your training camp. If he earns a spot, he signs an entry-level deal'
                  : 'A professional tryout at your training camp. No contract: he has to earn one' }
              : { disabledReason: c.reason ?? 'He can\'t come to camp right now' }) })
    }
    if (f.onNhlRoster && f.phase === 'offseason') {
      out.push({
        id: 'buyout', label: 'Buy out…', group: 'contract', destructive: true,
        ...(f.buyoutOpen ? {} : { disabledReason: f.buyoutClosedReason ?? 'Buyout window closed' }),
      })
    }
  }

  /* ── trade ── */
  if (f && inOrg) {
    out.push({
      id: 'shopTrade', label: 'Trade him…', group: 'trade',
      hint: 'Opens the trade builder with him on your side',
      ...(f.tradingOpen ? {} : { disabledReason: f.tradeClosedReason ?? 'Trading is closed' }),
    })
  }
  // Any man in the organisation can be shopped: NHL, farm or held rights
  // (docs/VALUE.md §6). The clubs that want young players answer for a prospect.
  if (f && inOrg) {
    out.push({
      id: 'shopAround', label: 'Shop him around', group: 'trade',
      hint: 'Your assistant GM calls round the league and texts you the offers',
      ...(f.tradingOpen ? {} : { disabledReason: f.tradeClosedReason ?? 'Trading is closed' }),
    })
  }
  // An unsigned pick has no roster spot to protect or role to fill: his rights
  // trade through the builder, and the two NHL-roster dials stay off him.
  if (p.isOwn && !p.unsignedPick) {
    const v = tradeStatusLabel(p.tradeStatus)
    out.push({ id: 'tradeStatus', label: 'Trade status', group: 'trade', submenu: 'trade', ...(v ? { value: v } : {}) })
  }
  if (p.isOwn && p.hasNtc && !p.ntcWaived) {
    out.push({ id: 'askNtcWaive', label: 'Ask agent to waive NTC', group: 'trade' })
  }
  if (f?.tradePartnerId) {
    out.push({
      id: 'makeOffer', label: 'Make an offer…', group: 'trade',
      hint: 'Opens the trade builder with him asked for',
      ...(f.tradingOpen ? {} : { disabledReason: f.tradeClosedReason ?? 'Trading is closed' }),
    })
    out.push({
      id: 'askAbout', label: 'Ask about him', group: 'trade',
      hint: 'Text his GM: is he available, and what would it take',
      ...(f.tradingOpen ? {} : { disabledReason: f.tradeClosedReason ?? 'Trading is closed' }),
    })
  }

  /* ── roster ── */
  if (f?.onFarm) out.push({ id: 'recall', label: 'Call up to the big club', group: 'roster' })
  // One level under the farm: down from the farm, and back up to it.
  if (f?.lowerFarm) {
    out.push(f.lowerFarm.there
      ? { id: 'recallLower', label: 'Bring up to the farm', group: 'roster', hint: `He is with ${f.lowerFarm.club}` }
      : {
          id: 'sendLower', label: `Send to ${f.lowerFarm.club}`, group: 'roster',
          ...(f.lowerFarm.open ? { hint: 'One level down, no waivers. He gets his games there and you can bring him back any day' } : { disabledReason: f.lowerFarm.reason ?? 'He can\'t go there today' }),
        })
  }
  if (f?.onNhlRoster) {
    out.push(f.juniorTicket
      // Under twenty and signed out of major junior: the farm is shut to him.
      ? { id: 'sendDown', label: `Return to ${f.juniorTicket.club}`, group: 'roster', destructive: true, hint: 'Too young for the minors. He plays junior for the rest of the season' }
      : f.noMove
      ? { id: 'sendDown', label: 'Send to the farm', group: 'roster', disabledReason: 'He holds a no-move clause' }
      : f.needsWaivers
      ? { id: 'sendDown', label: 'Waive to the farm…', group: 'roster', destructive: true, hint: 'He has to clear waivers. Any club can claim him' }
      : { id: 'sendDown', label: 'Send to the farm', group: 'roster', hint: 'Waiver-exempt' })
  }
  if (p.isOwn && !p.unsignedPick) {
    out.push({
      id: 'squadRole', label: 'Squad role', group: 'roster', submenu: 'squad',
      ...(p.squadStatusLabel ? { value: p.squadStatusLabel } : {}),
    })
  }
  if (f?.onNhlRoster && !isGoalie) {
    if (p.captaincy === 'C') {
      out.push({ id: 'captain', label: 'Take the C off him', group: 'roster' })
    } else {
      out.push({ id: 'captain', label: 'Name him captain', group: 'roster' })
      out.push({ id: 'alternate', label: p.captaincy === 'A' ? 'Take the A off him' : 'Give him an A', group: 'roster' })
    }
  }
  if (p.isOwn) {
    const v = focusLabel(f?.trainingFocus)
    out.push({ id: 'trainingFocus', label: 'Training focus', group: 'roster', submenu: 'focus', value: v ?? 'Team plan' })
  }

  /* ── scouting / people ── */
  // Watching is the free, uncapped stash; a pin (scouts' time) is the capped,
  // deliberate step on top (docs/LISTS-DESIGN.md).
  const watching = p.onWatching ?? p.watched
  out.push({ id: 'watch', label: watching ? 'Stop watching' : 'Watch him', group: 'scouting',
    hint: watching ? 'Off your Watching list' : 'On your Watching list: no limit, costs no scout time' })
  out.push({ id: 'list', label: 'Add to list', group: 'scouting', submenu: 'list', hint: 'Draft class, trade targets, free agents, or a list of your own' })
  if (!p.isOwn) {
    out.push({ id: 'pin', label: p.watched ? 'Unpin for the scouts' : 'Pin for the scouts', group: 'scouting',
      hint: 'Pinned players get the front of every scout\'s day (limited slots)' })
    out.push({ id: 'shortlist', label: f?.shortlisted ? 'Remove from shortlist' : 'Add to shortlist', group: 'scouting' })
    out.push({ id: 'scout', label: 'Send a scout', group: 'scouting', submenu: 'scout' })
  }
  if (p.interview) {
    const exhausted = p.interview.available.length === 0
    out.push({
      id: 'interview', label: 'Request interview', group: 'scouting',
      hint: 'A sit-down in four days. The report lands in your inbox',
      ...(p.interviewScheduled
        ? { disabledReason: `Booked for ${fmtShortDate(p.interviewScheduled)}` }
        : exhausted ? { disabledReason: 'Your staff have already asked him everything' } : {}),
    })
  }
  if (p.isOwn) out.push({ id: 'meeting', label: 'Raise at staff meeting', group: 'scouting', submenu: 'meeting' })

  return out
}
