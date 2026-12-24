/**
 * Watching: the stash-and-check list (docs/LISTS-DESIGN.md, Max 2026-12-21:
 * "I just stash a ton of people on my watch list then check it every now and
 * then").
 *
 * The GM stashes names for free (no cap, no scout time). Each entry keeps what
 * he saw the last time he looked (`WatchSnapshot`), so opening the list can lead
 * with what CHANGED since: points since you looked, injuries, moves, new deals,
 * a club putting him on the block, a new scout report, our read moving. Names
 * that are gone (retired, signed or drafted elsewhere, now ours) fold away.
 *
 * Pure and deterministic: the career gathers each man's current facts
 * (`WatchFacts`, public facts plus our own fogged read) and this module diffs
 * them against the stored look. Nothing here reads a hidden number into text.
 */
import { injuryOut, injurySpell } from '@engine/story/injuryTime'
import type { WatchSnapshot, WatchingEntry } from '@domain/scouting'
import type { WatchChangeView, WatchingRow, WatchingGoneRow, WatchingView } from './views'

/** Everything the list needs to know about one watched man today. */
export interface WatchFacts {
  playerId: string
  name: string
  position: string
  age: number
  nationality?: string
  faceId?: string
  teamId: string
  teamAbbr: string
  leagueAbbr?: string
  /** League tier of his club. */
  level: 'nhl' | 'ahl' | 'other' | 'none'
  /** The NHL organisation his club belongs to ('' = none: junior, Europe, FA). */
  orgId: string
  rightsTeamId: string
  own: boolean
  gp: number
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  injuryGames: number
  injuryText?: string
  salary: number
  yearsRemaining: number
  expiryYear: number
  contractLabel: string
  /** Off every roster and old enough to sign: a free agent. */
  freeAgent: boolean
  onBlock: boolean
  knowledge: number
  readLabel: string
  cur: number | null
  pot: number | null
  eyes: number
  /** Newest scout report on him. */
  report?: { date: string; grade: string; scout: string }
  valueTier: number
  valueLabel?: string
  /** Where he went in the draft, once he has. */
  draftOverall?: number
  retired: boolean
  pinned: boolean
}

/** Name lookups the change lines need. */
export interface WatchCtx {
  year: number
  todayISO: string
  /** Club abbreviation for an id ('' → "no club"). */
  teamAbbr: (teamId: string) => string
  /** The NHL organisation a club belongs to ('' = none). */
  orgOf: (teamId: string) => string
  /** Value tier label by index (for "was X" in value lines). */
  valueLabelOf: (tier: number) => string
}

/** Snapshot of what the GM sees today. */
export function snapshotOf(f: WatchFacts, ctx: Pick<WatchCtx, 'year' | 'todayISO'>): WatchSnapshot {
  return {
    date: ctx.todayISO,
    year: ctx.year,
    teamId: f.teamId,
    rightsTeamId: f.rightsTeamId,
    own: f.own,
    gp: f.gp,
    goals: f.goals,
    assists: f.assists,
    saves: f.saves,
    shotsAgainst: f.shotsAgainst,
    injuryGames: f.injuryGames,
    salary: f.salary,
    yearsRemaining: f.yearsRemaining,
    expiryYear: f.expiryYear,
    onBlock: f.onBlock,
    knowledge: Math.round(f.knowledge),
    cur: f.cur,
    curV: 2,
    pot: f.pot,
    eyes: f.eyes,
    report: f.report?.date ?? '',
    valueTier: f.valueTier,
    retired: f.retired,
  }
}

const NUMBER_WORDS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']

/** Games out before an injury is news (a one-game knock is not). */
const MINOR_INJURY = 3

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** "$6.5 million" / "$850,000": money in prose. */
export function moneyProse(amount: number): string {
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000
    const txt = m >= 10 ? m.toFixed(1) : m.toFixed(2)
    return `$${txt.replace(/\.?0+$/, '')} million`
  }
  return `$${(Math.round(amount / 1000) * 1000).toLocaleString('en-US')}`
}

/** 1 → "1st". */
export function ordinal(n: number): string {
  const t = n % 100
  return `${n}${t >= 11 && t <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

function svPct(saves: number, shots: number): string {
  return (saves / shots).toFixed(3).replace(/^0/, '')
}

/**
 * Why a watched man has left the live list, or null if he is still on the
 * board. A trade between two other clubs is a change, not an exit; a free
 * agent signing somewhere else, a prospect drafted by another club, a
 * retirement, or the man joining our own organisation is.
 */
export function goneReason(prev: WatchSnapshot, f: WatchFacts | undefined, ctx: WatchCtx): string | null {
  const at = f?.draftOverall !== undefined ? `, ${ordinal(f.draftOverall)} overall` : ''
  if (!f) return 'No longer in the game'
  if (f.retired) return 'Retired'
  if (f.own && !prev.own) {
    if (!prev.rightsTeamId && f.rightsTeamId && !f.teamId) return `Drafted by us${at}`
    return prev.teamId ? 'Now ours: came over from ' + (ctx.teamAbbr(prev.teamId) || 'another club') : 'Now ours: signed with us'
  }
  if (f.own) return null
  if (!prev.rightsTeamId && f.rightsTeamId && f.rightsTeamId !== prev.rightsTeamId) {
    return `Drafted by ${ctx.teamAbbr(f.rightsTeamId) || 'another club'}${at}`
  }
  if (!prev.teamId && f.teamId && f.orgId) {
    return `Signed with ${f.teamAbbr}${f.yearsRemaining > 0 ? `, ${plural(f.yearsRemaining, 'year')}` : ''}`
  }
  return null
}

/** Every change since the look, biggest first. */
export function watchChanges(prev: WatchSnapshot, f: WatchFacts, ctx: WatchCtx): WatchChangeView[] {
  const out: WatchChangeView[] = []
  const add = (kind: WatchChangeView['kind'], text: string, tone: WatchChangeView['tone'], weight: number): void => {
    out.push({ kind, text, tone, weight })
  }
  const prevAbbr = prev.teamId ? ctx.teamAbbr(prev.teamId) : ''

  /* ── club ── */
  let moved = false
  if (prev.teamId !== f.teamId) {
    moved = true
    if (!f.teamId) {
      add('team', prevAbbr ? `Off the ${prevAbbr} roster: a free agent now` : 'A free agent now', 'good', 7)
    } else if (!prev.teamId) {
      add('team', `Signed with ${f.teamAbbr}`, 'neutral', 5)
    } else if (f.orgId && ctx.orgOf(prev.teamId) === f.orgId) {
      if (f.level === 'nhl') add('level', `Called up to ${f.teamAbbr}`, 'good', 5)
      else if (f.level === 'ahl') add('level', `Sent down to ${f.teamAbbr}`, 'neutral', 4)
      else add('team', `Moved from ${prevAbbr} to ${f.teamAbbr}`, 'neutral', 4)
    } else {
      add('team', `Moved from ${prevAbbr || 'his old club'} to ${f.teamAbbr}`, 'neutral', 6)
    }
  }

  /* ── injury (a day-to-day knock is not news) ── */
  if (prev.injuryGames < MINOR_INJURY && f.injuryGames >= MINOR_INJURY) {
    const what = f.injuryText ? `${f.injuryText.toLowerCase()}, ` : ''
    add('injury', `Hurt: ${what}out ${injurySpell(f.injuryGames)}`, 'bad', f.injuryGames >= 15 ? 8 : 6)
  } else if (prev.injuryGames >= MINOR_INJURY && f.injuryGames === 0) {
    add('injury', 'Back from injury', 'good', 3)
  } else if (prev.injuryGames >= MINOR_INJURY && f.injuryGames > prev.injuryGames + 3) {
    add('injury', `Setback: now out ${injurySpell(f.injuryGames)}`, 'bad', 5)
  }

  /* ── the scoresheet since the look ── */
  const sameSeason = prev.year === ctx.year
  const dgp = f.gp - (sameSeason ? prev.gp : 0)
  if (dgp > 0) {
    if (f.position === 'G') {
      const dsv = f.saves - (sameSeason ? prev.saves : 0)
      const dsa = f.shotsAgainst - (sameSeason ? prev.shotsAgainst : 0)
      // Only a run worth reading about: a hot or a cold stretch.
      if (dsa > 0 && dgp >= 3) {
        const pct = dsv / dsa
        if (pct >= 0.925) add('stats', `${plural(dgp, 'game')} since you looked, a ${svPct(dsv, dsa)} save percentage`, 'good', Math.min(5, 2 + Math.floor(dgp / 2)))
        else if (pct < 0.885) add('stats', `${plural(dgp, 'game')} since you looked, a ${svPct(dsv, dsa)} save percentage`, 'bad', 3)
      }
    } else {
      const dg = f.goals - (sameSeason ? prev.goals : 0)
      const da = f.assists - (sameSeason ? prev.assists : 0)
      const dp = dg + da
      const ppg = dp / dgp
      // Ordinary production is not news (the season line shows it); a heater
      // or a long dry spell is.
      if (dp === 0 && dgp >= 6) {
        add('stats', `No points in ${plural(dgp, 'game')} since you looked`, 'bad', 2)
      } else if (dgp >= 3 && ppg >= 1) {
        add('stats', `${dg}G ${da}A in ${plural(dgp, 'game')} since you looked`, 'good', Math.min(6, 3 + Math.floor(dp / 4)))
      } else if (dgp >= 3 && dg >= Math.max(3, Math.ceil(dgp * 0.6))) {
        add('stats', `${plural(dg, 'goal')} in ${plural(dgp, 'game')} since you looked`, 'good', 3)
      }
    }
  }

  /* ── contract (same club: a new deal or the last year) ── */
  if (!moved && f.teamId) {
    if (f.expiryYear !== prev.expiryYear && f.expiryYear > prev.expiryYear) {
      add('contract', `Signed a new deal: ${plural(f.yearsRemaining, 'year')} at ${moneyProse(f.salary)}`, 'neutral', 5)
    } else if (prev.yearsRemaining > 1 && f.yearsRemaining <= 1) {
      add('contract', 'Into the last year of his deal', 'good', 3)
    }
  }

  /* ── the block ── */
  if (!prev.onBlock && f.onBlock) add('block', `${f.teamAbbr} put him on the trade block`, 'good', 7)
  else if (prev.onBlock && !f.onBlock && !moved) add('block', 'Off the trade block', 'neutral', 2)

  /* ── our scouts ── */
  if (f.report && f.report.date > prev.report) {
    const who = f.report.scout && f.report.scout !== 'Your scouts' ? `New report from ${f.report.scout}` : 'New scout report'
    add('scouts', `${who}: grade ${f.report.grade}`, f.report.grade.startsWith('A') ? 'good' : 'neutral', 4)
  }
  // A half-star wobble is the read settling as the file fills; a full star is
  // the scouts changing their minds.
  if (prev.pot !== null && f.pot !== null && Math.abs(f.pot - prev.pot) >= 1) {
    add('read', f.pot > prev.pot ? 'Our scouts raised his ceiling' : 'Our scouts lowered his ceiling',
      f.pot > prev.pot ? 'good' : 'bad', 5)
  } else if (prev.pot === null && f.pot !== null) {
    add('read', 'We have a real read on him now', 'good', 3)
  }
  // `cur` is the scouts' read too, so it is their view that moved, and only by
  // a full star. A look from before reads were stored has nothing to compare.
  const comparable = prev.curV === 2
  if (comparable && prev.cur !== null && f.cur !== null && Math.abs(f.cur - prev.cur) >= 1) {
    add('read', f.cur > prev.cur ? 'Our scouts think more of him today than when you looked' : 'Our scouts think less of him today than when you looked',
      f.cur > prev.cur ? 'good' : 'bad', 3)
  }
  if (prev.eyes === 0 && f.eyes > 0 && !(f.report && f.report.date > prev.report)) {
    const n = NUMBER_WORDS[f.eyes] ?? String(f.eyes)
    add('scouts', f.eyes === 1 ? 'One of your scouts has seen him now' : `${n} of your scouts have seen him now`, 'neutral', 2)
  }

  /* ── market value (only with a read: a value on an unread man is a leak) ── */
  if (comparable && prev.valueTier >= 0 && f.valueTier >= 0 && f.valueTier !== prev.valueTier) {
    const up = f.valueTier > prev.valueTier
    add('value', `Value ${up ? 'up' : 'down'}: ${ctx.valueLabelOf(prev.valueTier)} to ${f.valueLabel ?? ctx.valueLabelOf(f.valueTier)}`,
      up ? 'good' : 'bad', 2)
  }

  return out.sort((a, b) => b.weight - a.weight)
}


/** Triage: what the GM should do about this name. */
export function triageOf(f: WatchFacts, changes: readonly WatchChangeView[]): { triage: WatchingRow['triage']; why: string } {
  const gettable = f.onBlock ? 'on the block' : f.freeAgent ? 'a free agent' : f.teamId && f.yearsRemaining <= 1 && !f.own ? 'near the end of his deal' : ''
  // Worth a look = something moved in OUR favour: he got gettable, or our
  // scouts like him more. A hot streak makes him dearer, not closer.
  const opening = changes.find((c) => c.tone === 'good' && (c.kind === 'block' || c.kind === 'team' || c.kind === 'contract' || c.kind === 'read' || c.kind === 'scouts'))
  if (opening) return { triage: 'look', why: opening.text }
  if (gettable && changes.length > 0) return { triage: 'look', why: `Gettable: ${gettable}` }
  const lowered = changes.find((c) => c.kind === 'read' && c.tone === 'bad')
  if (lowered) return { triage: 'drop', why: lowered.text }
  const longDeal = changes.find((c) => c.kind === 'contract' && c.text.startsWith('Signed a new deal'))
  if (longDeal && f.yearsRemaining >= 4 && !f.onBlock) return { triage: 'drop', why: `Locked up: ${plural(f.yearsRemaining, 'year')} with ${f.teamAbbr}` }
  if (gettable) return { triage: 'watch', why: `Gettable: ${gettable}` }
  return { triage: 'watch', why: changes[0]?.text ?? 'Nothing new' }
}

/** Build the whole list. `factsOf` returns undefined for a man no longer in the game. */
export function buildWatchingView(args: {
  entries: readonly WatchingEntry[]
  factsOf: (playerId: string) => WatchFacts | undefined
  ctx: WatchCtx
  lastLookedDate?: string
  pinCount: number
  pinCap: number
  weeklyMail: boolean
  /** A list's own way of leaving it (a free agent who re-signed at home). */
  alsoGone?: (prev: WatchSnapshot, f: WatchFacts) => string | null
  /** News that is not a change in the man (a live search's new match). */
  extraNews?: (playerId: string) => WatchChangeView | null
}): WatchingView {
  const rows: WatchingRow[] = []
  const gone: WatchingGoneRow[] = []
  const { ctx } = args
  for (const e of args.entries) {
    const f = args.factsOf(e.playerId)
    if (e.gone) {
      gone.push({
        playerId: e.playerId, name: f?.name ?? 'Unknown', position: f?.position ?? '', age: f?.age ?? 0,
        why: e.gone.why, folded: true, canRestore: !!f && !f.retired,
      })
      continue
    }
    const why = goneReason(e.seen, f, ctx) ?? (f && args.alsoGone ? args.alsoGone(e.seen, f) : null)
    if (why || !f) {
      gone.push({
        playerId: e.playerId, name: f?.name ?? 'Unknown', position: f?.position ?? '', age: f?.age ?? 0,
        why: why ?? 'No longer in the game', folded: false, canRestore: !!f && !f.retired,
      })
      continue
    }
    const changes = watchChanges(e.seen, f, ctx)
    const news = args.extraNews?.(e.playerId)
    if (news) changes.unshift(news)
    const t = triageOf(f, changes)
    const changeScore = changes.reduce((s, c) => s + c.weight, 0)
    // Relevance breaks ties: gettable men and better reads first.
    const relevance = (f.onBlock ? 3 : 0) + (f.freeAgent ? 3 : 0) + (f.teamId && f.yearsRemaining <= 1 && !f.own ? 1 : 0)
      + ((f.pot ?? 0) + (f.cur ?? 0)) / 10
    const score = changeScore * 10 + relevance
    const sv = f.position === 'G' ? (f.shotsAgainst > 0 ? f.saves / f.shotsAgainst : null) : undefined
    rows.push({
      playerId: f.playerId,
      name: f.name,
      position: f.position,
      age: f.age,
      teamAbbr: f.teamAbbr || 'FA',
      ...(f.leagueAbbr ? { leagueAbbr: f.leagueAbbr } : {}),
      ...(f.nationality ? { nationality: f.nationality } : {}),
      ...(f.faceId ? { faceId: f.faceId } : {}),
      currentStars: f.cur,
      potentialStars: f.pot,
      readLabel: f.readLabel,
      knowledge: Math.round(f.knowledge),
      gp: f.gp,
      goals: f.goals,
      assists: f.assists,
      points: f.goals + f.assists,
      ...(sv !== undefined ? { savePct: sv } : {}),
      contractLabel: f.contractLabel,
      salary: f.salary,
      ...(f.injuryGames > 0 ? { injury: injuryOut(f.injuryGames) } : {}),
      onBlock: f.onBlock,
      pinned: f.pinned,
      addedDate: e.addedDate,
      seenDate: e.seen.date,
      changes,
      triage: t.triage,
      triageWhy: t.why,
      score,
    })
  }
  const triRank = { look: 0, watch: 1, drop: 2 } as const
  rows.sort((a, b) =>
    (b.changes.length > 0 ? 1 : 0) - (a.changes.length > 0 ? 1 : 0)
    || triRank[a.triage] - triRank[b.triage]
    || b.score - a.score
    || a.name.localeCompare(b.name))
  gone.sort((a, b) => Number(a.folded) - Number(b.folded) || a.name.localeCompare(b.name))

  const summary: WatchingView['summary'] = []
  const top = rows
    .filter((r) => r.changes.length > 0 && r.changes[0]!.weight >= 3)
    .sort((a, b) => b.changes[0]!.weight - a.changes[0]!.weight || b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, 6)
  for (const r of top) summary.push({ playerId: r.playerId, name: r.name, text: r.changes[0]!.text, tone: r.changes[0]!.tone })
  for (const g of gone) {
    if (g.folded || summary.length >= 8) continue
    summary.push({ playerId: g.playerId, name: g.name, text: g.why, tone: 'neutral' })
  }

  return {
    rows,
    gone,
    changedCount: rows.filter((r) => r.changes.length > 0).length + gone.filter((g) => !g.folded).length,
    summary,
    ...(args.lastLookedDate ? { lastLookedDate: args.lastLookedDate } : {}),
    pinCount: args.pinCount,
    pinCap: args.pinCap,
    weeklyMail: args.weeklyMail,
  }
}

/** The big changes the weekly inbox line reports, as a stable signature + lines. */
export function bigChanges(view: WatchingView): { sig: string; lines: Array<{ name: string; text: string }> } {
  const lines: Array<{ name: string; text: string; key: string }> = []
  for (const r of view.rows) {
    const c = r.changes.find((x) => x.weight >= 5)
    // Keyed by the kind of news and the look it is measured from, not the
    // wording: "out about 57 games" next week is the same injury.
    if (c) lines.push({ name: r.name, text: c.text, key: `${r.playerId}:${c.kind}:${r.seenDate}` })
  }
  for (const g of view.gone) if (!g.folded) lines.push({ name: g.name, text: g.why, key: `${g.playerId}:gone` })
  return { sig: lines.map((l) => l.key).sort().join('|'), lines: lines.map(({ name, text }) => ({ name, text })) }
}
