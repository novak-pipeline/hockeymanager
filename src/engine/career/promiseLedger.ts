/**
 * The promise ledger's rows: what each promise is about, when it is due (a real
 * calendar date), how it is kept or broken, and what happened (U, 2026-12-22).
 *
 * Before this, a ledger row was the button the GM clicked and nothing else:
 * "Hear me out fully this time" with no subject, or "Go. Watch the run in
 * person." judged as an ice-time promise and due the following November. Every
 * kind now has a subject, a due date from the calendar and a keep/break rule,
 * and old saves are repaired on load (repairPromises).
 *
 * Pure: no Rng, no Date.now.
 */
import type { PlayerPromise, PromiseKeep, PromiseKind } from '@engine/league/interactions'
import { PROMISE_KINDS } from '@engine/league/interactions'
import { LEAGUE_RULES, ruleMonthDay } from '@data/leagueRules'
import { DECISION_EVENTS } from '@engine/story/decisionEvents'
import { CLUB_SCENES } from '@engine/story/clubScenes'
import { dayToDateISO } from './views'
import { longDate } from './mentor'

/** "Nov 4, 2026" from an ISO date. */
export function ledgerDate(iso: string): string {
  return `${longDate(iso)}, ${iso.slice(0, 4)}`
}

/** Seconds of ice time a night as "17:42". */
export function toiPerGame(totalSec: number, gp: number): string {
  if (gp <= 0) return '0:00'
  const s = Math.round(totalSec / gp)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Day index, in the season that opens in `year`, of a month-day in the following spring/summer. */
export function springDay(year: number, md: string): number {
  const open = ruleMonthDay(LEAGUE_RULES.seasonOpens)
  const at = ruleMonthDay(md)
  const from = Date.UTC(year, open.month - 1, open.day)
  const to = Date.UTC(year + 1, at.month - 1, at.day)
  return Math.round((to - from) / 86_400_000) + 1
}

/** The AHL playoffs end before the entry draft: the day before draft day. */
export function ahlPlayoffsEndDay(year: number): number {
  return springDay(year, LEAGUE_RULES.draftDay) - 1
}

/** The ISO date a promise comes due. Promises with no in-season due day are
 *  settled when the next season opens, so that is their date. */
export function promiseDueISO(pr: PlayerPromise): string {
  if (pr.dueDay !== undefined) return dayToDateISO(pr.year, pr.dueDay)
  return dayToDateISO(pr.year + 1, 1)
}

/** What a role said at the table has to look like on the ice. Set a little under what that slot normally plays, so an
 *  honest try keeps it. Undefined for the small roles: any regular shift is that job. */
export function rolePledge(pitch: string | undefined, position: string): NonNullable<PlayerPromise['pledge']> | undefined {
  if (pitch !== 'star' && pitch !== 'topSix' && pitch !== 'middleSix') return undefined
  if (position === 'G') return { starts: { star: 0.55, topSix: 0.5, middleSix: 0.33 }[pitch] }
  const minutes = position === 'D' ? { star: 21, topSix: 19, middleSix: 15 }[pitch] : { star: 17, topSix: 14, middleSix: 11 }[pitch]
  return { toi: minutes * 60 }
}

export interface PromiseRow {
  /** What it is about, as a label: "More ice time", "A new contract". */
  about: string
  /** How it is kept or broken, one sentence. */
  keepRule: string
  /** What happened (settled promises only). */
  outcome?: string
}

function keepOf(pr: PlayerPromise): PromiseKeep {
  return pr.keep ?? 'minutesUp'
}

/** The ledger row for one promise. `baselineToi` is his minutes a night when promised. */
/** What he was told, short enough to be quoted back. For a promise made by a choice that is a direction ("Give him a specific job") and not speech. */
export function promiseWords(pr: Pick<PlayerPromise, 'kind' | 'keep' | 'pledge'>, by: string): string | undefined {
  if (pr.kind === 'newDeal') return 'you will get a new contract'
  if (pr.kind === 'exploreTrade') return 'I will find you a new club'
  if (pr.kind === 'help') return `we add a real player by ${by}`
  if (pr.kind !== 'iceTime' || pr.pledge) return undefined
  switch (pr.keep ?? 'minutesUp') {
    case 'minutesUp': return `more ice time by ${by}`
    case 'holdMinutes': return `you keep your minutes until ${by}`
    case 'minutesDown': return `lighter nights until ${by}`
    case 'dressed': return `you will be in the lineup most nights until ${by}`
    case 'stays': return `you stay here until ${by}`
    default: return undefined
  }
}

export function describePromise(pr: PlayerPromise): PromiseRow {
  const due = ledgerDate(promiseDueISO(pr))
  const before = (pr.baselineGp ?? 0) > 0 ? toiPerGame(pr.baselineToi ?? 0, pr.baselineGp ?? 0) : null
  let about: string
  let keepRule: string
  switch (pr.kind) {
    case 'iceTime': {
      if (pr.pledge) {
        about = 'The role you promised'
        keepRule = 'toi' in pr.pledge
          ? `Kept if he averages ${toiPerGame(pr.pledge.toi, 1)} a night or more through ${due}.`
          : `Kept if he starts ${pr.pledge.starts > 0.5 ? 'more than half' : pr.pledge.starts === 0.5 ? 'at least half' : 'at least a third'} of the games through ${due}.`
        break
      }
      switch (keepOf(pr)) {
        case 'minutesUp':
          about = 'More ice time'
          keepRule = before
            ? `Kept if he averages more than ${before} a night between now and ${due}.`
            : `Kept if he gets regular shifts by ${due}.`
          break
        case 'holdMinutes':
          about = 'He keeps his minutes'
          keepRule = before
            ? `Kept if he is still close to ${before} a night on ${due}.`
            : `Kept if he gets regular shifts by ${due}.`
          break
        case 'minutesDown':
          about = 'Lighter minutes down the stretch'
          keepRule = before
            ? `Kept if he averages less than ${before} a night, or sits some nights, by ${due}.`
            : `Kept if he sits some nights by ${due}.`
          break
        case 'dressed':
          about = 'A place in the lineup'
          keepRule = `Kept if he dresses for most of the club's games through ${due}.`
          break
        case 'beside':
          about = `A look beside ${pr.mate?.name ?? 'a better line'}`
          keepRule = `Kept once he has played ${pr.need ?? 5} games with ${pr.mate?.name ?? 'him'}, by ${due}. So far: ${pr.count ?? 0}.`
          break
        case 'net':
          about = 'A start in net'
          keepRule = `Kept once he starts a game, by ${due}.`
          break
        case 'stays':
          about = 'He stays with the club'
          keepRule = `Kept if he is still on the roster on ${due}. Trading him or sending him down breaks it.`
          break
      }
      break
    }
    case 'newDeal':
      about = 'A new contract'
      keepRule = `Kept if he signs an extension, or is still in the organization when the season opens on ${due}. Broken if he leaves.`
      break
    case 'exploreTrade':
      about = 'A trade to a new club'
      keepRule = `Kept if he has been moved by ${due}. Broken if he is still here.`
      break
    case 'help':
      about = 'A real addition to the team'
      keepRule = `Kept once you bring in a first-line forward, a top-pair defenceman or a starting goalie from another club, by ${due}.`
      break
    case 'farmTrip':
      about = pr.subject ? `Watching the ${pr.subject} playoff run in person` : 'Watching the farm club\'s playoff run in person'
      keepRule = `Kept by being in the building until the farm's playoffs end, ${due}.`
      break
    case 'elc':
      about = 'A first contract'
      keepRule = `Kept if he has signed with you by ${due}. Broken if he has not, or if you trade his rights.`
      break
    case 'visit':
      about = 'A scout comes to see him'
      keepRule = `Kept once a scout of yours is sent to watch him during the season, by ${due}.`
      break
    case 'camp':
      about = 'A place at development camp'
      keepRule = `Kept if he is on the list when development camp ends, by ${due}.`
      break
  }
  const outcome = pr.status === 'open'
    ? undefined
    : (pr.outcome ?? (pr.status === 'kept' ? 'Kept.' : 'Broken.'))
  return { about, keepRule, ...(outcome !== undefined ? { outcome } : {}) }
}

/* ─────────────────────────── old saves ─────────────────────────── */

/** Button labels that were written into the ledger as promises but promised
 *  nothing anyone could keep. Retired on load. */
export const RETIRED_PROMISE_LABELS: readonly string[] = [
  'Hear him out fully this time',
  '"Play like you have been and we\'ll talk in March."',
  'Promise changes to the lineup',
]

const FARM_TRIP_LABEL = 'Go. Watch the run in person.'

/** Buttons reworded on 2026-12-30: a save from before still has the old words in its ledger. Reword a promise's button, add its old words here. */
const OLD_KEEPS: ReadonlyArray<readonly [string, PromiseKeep]> = [
  ['"You learn more practising up here. You stay."', 'stays'],
  ['Talk to him instead. One more chance.', 'dressed'],
  ['"You keep your spot. Shoot more."', 'holdMinutes'],
  ['"You\'re in my plans. That\'s from me."', 'dressed'],
  ['"Give us one call-up first. Bring him up."', 'dressed'],
]

/** Ledger text → how that promise is judged, from the scenes that make them. */
function keepByLabel(): Map<string, PromiseKeep> {
  const out = new Map<string, PromiseKeep>(OLD_KEEPS)
  for (const ev of [...DECISION_EVENTS, ...CLUB_SCENES]) {
    for (const o of ev.options) {
      if (o.effects.promise === 'iceTime' && o.effects.promiseKeep) out.set(o.label, o.effects.promiseKeep)
    }
  }
  return out
}

/**
 * Repair or retire malformed ledger entries from an older save. Never throws.
 *  - entries with no id, player, known kind or status are dropped;
 *  - the retired non-promises above are dropped;
 *  - the farm trip, once filed as an ice-time promise due the next autumn,
 *    becomes a farmTrip promise due when the AHL playoffs end (kept if that
 *    spring is over);
 *  - scene promises get the keep rule their scene now carries.
 */
export function repairPromises(list: unknown, ctx: { year: number; phase: string }): PlayerPromise[] {
  if (!Array.isArray(list)) return []
  const keeps = keepByLabel()
  const retired = new Set(RETIRED_PROMISE_LABELS)
  const out: PlayerPromise[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const pr = { ...(raw as PlayerPromise) }
    if (typeof pr.id !== 'string' || typeof pr.playerId !== 'string' || !pr.playerId) continue
    if (!(PROMISE_KINDS as readonly string[]).includes(pr.kind as PromiseKind)) continue
    if (pr.status !== 'open' && pr.status !== 'kept' && pr.status !== 'broken') continue
    if (typeof pr.year !== 'number' || !Number.isFinite(pr.year)) continue
    if (typeof pr.day !== 'number' || !Number.isFinite(pr.day)) pr.day = 0
    if (typeof pr.text !== 'string') pr.text = ''
    if (pr.dueDay !== undefined && (typeof pr.dueDay !== 'number' || !Number.isFinite(pr.dueDay))) delete pr.dueDay
    if (retired.has(pr.text.trim())) continue
    if (pr.kind === 'iceTime' && pr.text.trim() === FARM_TRIP_LABEL) {
      // Filed in the spring as an ice-time promise for next season: the season it
      // was made in is one earlier when the date had been pushed a year on.
      const made = pr.madeYear ?? (pr.dueDay !== undefined && pr.dueDay < 100 ? pr.year - 1 : pr.year)
      pr.kind = 'farmTrip'
      pr.year = made
      pr.madeYear = made
      pr.dueDay = ahlPlayoffsEndDay(made)
      delete pr.baselineGp
      delete pr.baselineToi
      delete pr.keep
      if (made < ctx.year || ctx.phase === 'offseason') {
        pr.status = 'kept'
        pr.outcome = 'You were in the building for the run.'
      } else if (pr.status === 'broken') {
        pr.status = 'open'
      }
    }
    if (pr.kind === 'iceTime' && pr.keep === undefined) {
      const k = keeps.get(pr.text)
      if (k) pr.keep = k
    }
    out.push(pr)
  }
  return out
}
