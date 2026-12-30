/**
 * Your coach on the phone (docs/PHONE.md, "Your coach"): the standing lineup rules you give him, what he says to each,
 * and what he writes when one stops, starts again or has had its games. The career lays the rules over the lines
 * (league/lineupRules.ts) before every game; this keeps the list. Everything is optional, and an empty list does nothing.
 */
import type { Lines, Player } from '@domain'
import { applyLineupRules, isGoalieRule, kidFloor, MAX_LINEUP_RULES, ruleHolds, ruleLive, rulesClash, type LineupRule, type LineupRuleAsk, type RuleCtx, type RulePause } from '@engine/league/lineupRules'
import { unitValue } from '@engine/league/specialUnits'
import { ratedOverall } from '@engine/ratings/composites'
import { noteIn, sayMine, tell, type PhoneHost } from '@engine/phone/desk'
import { pickFresh, plural } from '@engine/story/prose'
import { TRY_OK } from '@engine/phone/coachWhy'
import { askWords, ruleWords, RULE_BACK, RULE_DRAWN, RULE_GONE, RULE_INSIST, RULE_LATER, RULE_LEAVE, RULE_NO, RULE_OFF, RULE_PAUSED, RULE_REASON, RULE_SWAP, RULE_TAKE, RULE_THANKS, RULE_YIELD, type CoachVoice, type RuleRead, type RuleReason, type RuleVerdict } from '@engine/phone/coachRules'
import { addDays, COACH_TRUST, dayGap, type CoachAsk, type CoachBook, type PhoneFacts, type PhoneState } from '@engine/phone/types'
import { numberWord } from '@engine/story/wrapped'

export interface CoachDeskHost {
  st: PhoneState
  phone: PhoneHost
  ctx: RuleCtx
  lines: Lines
  coachId: string
  voice: CoachVoice
  /** The coach's own read of a man, in the points his lineup is built on. */
  score: (p: Player) => number
  tired: (p: Player) => boolean
  bond: (a: string, b: string) => 'friend' | 'feud' | 'mates' | null
  /** His last games: points and how many. */
  lately: (id: string) => { pts: number; games: number }
  base: (ids: string[]) => LineupRule['base']
  inOrg: (id: string) => boolean
  whyOut: (id: string) => RulePause | null
  /** Games are being played and he is with the team. */
  live: boolean
  /** Lay the rules over the lines now. */
  relay: () => void
  /** A one-game try is over: his own lines again, if they are his. */
  revert: () => void
}

/** Points of his own read: about even; plainly worse. */
const CLOSE = 1.5
const BAD = 6
const UNIT_CLOSE = 4
const UNIT_BAD = 16
const JUDGE_GAMES = 10
const THREAD = 'coach'

export const bookOf = (st: PhoneState): CoachBook => (st.coach ??= { rules: [], asks: [], n: 1, trust: COACH_TRUST })
const isD = (p: Player): boolean => p.position === 'D'
const idsOf = (r: LineupRuleAsk): string[] => (r.mateId ? [r.playerId, r.mateId] : [r.playerId])

/** His surname; the whole name when two of them share it. */
export function shortName(ctx: RuleCtx, id: string): string {
  const name = ctx.player(id)?.name ?? ''
  const last = name.split(' ').slice(1).join(' ') || name
  return ctx.roster.some((x) => x !== id && (ctx.player(x)?.name ?? '').split(' ').slice(1).join(' ') === last) ? name : last
}
const namesOf = (h: CoachDeskHost, r: LineupRuleAsk): { last: string; mate?: string; d: boolean } => ({
  last: shortName(h.ctx, r.playerId), ...(r.mateId ? { mate: shortName(h.ctx, r.mateId) } : {}), d: h.ctx.player(r.playerId)?.position === 'D',
})
const words = (h: CoachDeskHost, r: LineupRuleAsk): string => ruleWords(r, namesOf(h, r))

/** What this order does to tonight's lines, and what he thinks of that. Only from the club's own numbers. */
export function readRule(h: CoachDeskHost, ask: LineupRuleAsk, others: readonly LineupRuleAsk[]): RuleRead {
  const p = h.ctx.player(ask.playerId)!
  const rows = (l: Lines): string[][] => (isD(p) ? l.defensePairs : l.forwards) as unknown as string[][]
  const at = (l: Lines, id: string): number => rows(l).findIndex((r) => r.includes(id))
  const next = structuredClone(h.lines)
  applyLineupRules(next, others, h.ctx)
  const now = structuredClone(next)
  applyLineupRules(next, [...others, ask], h.ctx)
  const slots: Record<string, string> = {}
  const out = (verdict: RuleVerdict, reason: RuleReason, more: Record<string, string> = {}): RuleRead => ({ verdict, reason, slots: { ...slots, ...more } })
  const name = (q: Player): string => shortName(h.ctx, q.id as string)
  const bad = bookOf(h.st).trust < 40 ? BAD - 2 : BAD
  const best = (ids: string[], by: (q: Player) => number): Player | undefined => ids.map((x) => h.ctx.player(x)).filter((x): x is Player => !!x).sort((a, b) => by(b) - by(a) || (a.id < b.id ? -1 : 1))[0]
  const points = (n: number): string => (n === 0 ? 'no points' : plural(n, 'point').replace(/^\d+/, (d) => numberWord(Number(d))))
  const span = (n: number): string => numberWord(n)

  if (p.position === 'G') {
    const other = h.ctx.roster.map((x) => h.ctx.player(x)).find((q) => q && q.position === 'G' && q.id !== p.id && h.ctx.can(q.id as string))
    if (!other) return out('warn', 'nobody')
    slots.other = name(other)
    const gap = other.composites.goaltending - p.composites.goaltending
    const first = h.lines.goalies[0] === p.id
    if (ask.kind === 'b2b') return first ? out('warn', 'load') : out('agree', 'rest')
    if (ask.kind === 'sit') return first && gap < -CLOSE ? out(gap < -bad ? 'push' : 'warn', 'netSelf') : gap > CLOSE ? out('agree', 'none') : out('agree', 'close')
    const share = (ask.n ?? 1) / (ask.of ?? 2)
    if (first) return share <= 0.5 && gap < -CLOSE ? out(gap < -bad ? 'push' : 'warn', 'netSelf') : out('agree', 'none')
    if (share < 0.5) return out('agree', 'rest')
    return gap <= CLOSE ? out('agree', 'close') : out(gap > bad ? 'push' : 'warn', 'net')
  }

  if (ask.kind === 'pp' || ask.kind === 'pk' || ask.kind === 'noPp' || ask.kind === 'noPk') {
    const kind = ask.kind === 'pp' || ask.kind === 'noPp' ? 'pp' as const : 'pk' as const
    const key = kind === 'pp' ? 'powerPlayUnits' as const : 'penaltyKillUnits' as const
    const val = (q: Player): number => unitValue(kind, q)
    if (ask.kind === 'pp' || ask.kind === 'pk') {
      const u = ask.n ?? 0
      if (now[key][u]?.includes(p.id)) return out('agree', 'already')
      const gone = (now[key][u] ?? []).map(String).filter((x) => !(next[key][u] ?? []).map(String).includes(x))
      const off = best(gone, val)
      if (!off) return out('agree', 'none')
      slots.other = name(off)
      const gap = val(off) - val(p)
      return gap <= -UNIT_CLOSE ? out('agree', 'better') : gap <= UNIT_CLOSE ? out('agree', 'close') : out(gap > UNIT_BAD ? 'push' : 'warn', 'unit')
    }
    if (!now[key].flat().includes(p.id)) return out('agree', 'already')
    const was = new Set(now[key].flat() as string[])
    const inn = best((next[key].flat() as string[]).filter((x) => !was.has(x)), val)
    if (!inn) return out('agree', 'none')
    slots.other = name(inn)
    const gap = val(p) - val(inn)
    return gap <= UNIT_CLOSE ? out('agree', 'close') : out(gap > UNIT_BAD ? 'push' : 'warn', 'unitLoss')
  }

  const from = at(now, ask.playerId), to = at(next, ask.playerId)
  if (ask.mateId) {
    const bond = h.bond(ask.playerId, ask.mateId)
    if (ask.kind === 'apart') {
      if (from < 0 || from !== at(now, ask.mateId)) return out('agree', bond === 'feud' ? 'feudApart' : 'already')
      if (bond === 'feud') return out('agree', 'feudApart')
      const a = h.lately(ask.playerId), b = h.lately(ask.mateId)
      const games = Math.min(a.games, b.games)
      if (!isD(p) && games >= 4 && a.pts + b.pts >= games * 1.4) return out('warn', 'hotPair', { mine: points(a.pts + b.pts), span: span(games) })
      return bond === 'mates' ? out('warn', 'mates') : bond === 'friend' ? out('warn', 'friends') : out('agree', 'none')
    }
    if (bond === 'feud') return out('push', 'feudTogether')
    if (from >= 0 && from === at(now, ask.mateId)) return out('agree', 'already')
    // The man who moves up for it, against the one who makes way.
    const mover = [ask.playerId, ask.mateId].map((x) => ({ x, by: (at(now, x) < 0 ? 9 : at(now, x)) - (at(next, x) < 0 ? 9 : at(next, x)) })).sort((a, b) => b.by - a.by)[0]!
    const row = at(next, mover.x)
    const off = mover.by > 0 && row >= 0 ? best((rows(now)[row] ?? []).filter((x) => !rows(next)[row]!.includes(x)), h.score) : undefined
    const gap = off ? h.score(off) - h.score(h.ctx.player(mover.x)!) : 0
    if (off) { slots.other = name(off); slots.mover = shortName(h.ctx, mover.x) }
    if (off && gap > CLOSE + (bond ? CLOSE : 0)) return out(gap > bad ? 'push' : 'warn', 'far')
    return bond ? out('agree', bond === 'friend' ? 'friends' : 'mates') : out('agree', 'none')
  }

  if (ask.kind === 'sit') {
    if (from < 0) return out('agree', 'already')
    const inn = best((rows(next).flat()).filter((x) => !rows(now).flat().includes(x)), h.score)
    if (!inn || to >= 0) return out('warn', 'nobody')
    slots.other = name(inn)
    const gap = h.score(p) - h.score(inn)
    if (gap <= CLOSE) return out('agree', 'close')
    if (h.tired(p)) return out('agree', 'tiredSit')
    return out(gap > bad ? 'push' : 'warn', 'hide', rankWords(h, p))
  }

  const done = ask.kind === 'line' ? from === (ask.n ?? 0) : ask.kind === 'dress' ? from >= 0 : from >= 0 && from <= kidFloor(p)
  if (done) return out('agree', 'already')
  if (to < 0) return out('warn', 'nobody')
  const up = from < 0 || to < from
  if (!up) {
    const inn = best((rows(next)[from] ?? []).filter((x) => !rows(now)[from]!.includes(x)), h.score)
    const mine = h.lately(ask.playerId)
    if (!isD(p) && mine.games >= 4 && mine.pts >= mine.games) return out('warn', 'hot', { mine: points(mine.pts), span: span(mine.games) })
    if (!inn) return out('agree', 'none')
    slots.other = name(inn)
    const gap = h.score(p) - h.score(inn)
    return gap <= CLOSE ? out('agree', 'close') : out(gap > bad ? 'push' : 'warn', 'hide', rankWords(h, p))
  }
  const off = best((rows(now)[to] ?? []).filter((x) => !rows(next)[to]!.includes(x)), h.score)
  if (!off) return out('agree', 'none')
  slots.other = name(off)
  const gap = h.score(off) - h.score(p)
  if (ask.kind === 'minutes' && p.age <= 23 && gap <= bad) return out('agree', 'kid', { age: String(p.age) })
  if (h.tired(p) && gap > -CLOSE) return out('warn', 'tired')
  if (gap < -CLOSE) return out('agree', 'better')
  if (gap <= CLOSE) return out('agree', 'close')
  const mine = h.lately(ask.playerId), theirs = h.lately(off.id as string)
  if (!isD(p) && mine.games >= 4 && theirs.games === mine.games && theirs.pts >= mine.pts + 3) return out(gap > bad ? 'push' : 'warn', 'cold', { mine: points(mine.pts), theirs: points(theirs.pts), span: span(mine.games) })
  return out(gap > bad ? 'push' : 'warn', 'rank')
}

/** "our second best centre": where he stands among his kind in the coach's own read. */
function rankWords(h: CoachDeskHost, p: Player): Record<string, string> {
  const kin = h.ctx.roster.map((x) => h.ctx.player(x)).filter((q): q is Player => !!q && q.position === p.position && h.ctx.can(q.id as string)).sort((a, b) => h.score(b) - h.score(a) || (a.id < b.id ? -1 : 1))
  const n = kin.findIndex((q) => q.id === p.id)
  const ORD = ['', 'second ', 'third ', 'fourth ', 'fifth ', 'sixth ']
  return n >= 0 && n < (p.position === 'W' ? 6 : 4) ? { rank: ORD[n]!, kind: p.position === 'D' ? 'defenceman' : p.position === 'C' ? 'centre' : 'winger' } : {}
}

const say = (h: CoachDeskHost, pool: Parameters<typeof tell>[2], f: PhoneFacts, key: string): void => tell(h.st, h.phone, pool, { voice: h.voice, ...f }, key, THREAD)
const mine = (h: CoachDeskHost, pool: typeof RULE_INSIST, key: string): string => pickFresh(pool, {}, key, {}, { ledger: h.st.ledger, year: 0, day: h.phone.day })?.text ?? pool[0]!.text
const trust = (b: CoachBook, d: number): void => { b.trust = Math.max(0, Math.min(100, b.trust + d)) }

/** You ask for a rule. He does it, does it with a warning, or argues once. */
export function askRule(h: CoachDeskHost, ask: LineupRuleAsk): void {
  const b = bookOf(h.st)
  const p = h.ctx.player(ask.playerId), mate = ask.mateId ? h.ctx.player(ask.mateId) : undefined
  if (!p || (ask.mateId !== undefined && (!mate || ask.mateId === ask.playerId))) return
  if (isGoalieRule(ask.kind) !== (p.position === 'G') && !(p.position === 'G' && ask.kind === 'sit')) return
  // (a question that was still open is answered by the new order)
  b.asks = b.asks.filter((a) => a.kind !== 'push')
  sayMine(h.st, h.phone, THREAD, askWords(ask, namesOf(h, ask)))
  const key = `rule|${b.n}`
  const no = (why: string): void => say(h, RULE_NO, { no: why }, key)
  const same = (r: LineupRuleAsk): boolean => r.kind === ask.kind && idsOf(r).sort().join() === idsOf(ask).sort().join() && (r.n ?? 0) === (ask.n ?? 0) && (r.of ?? 0) === (ask.of ?? 0)
  if (b.rules.some(same)) return no('have')
  if (idsOf(ask).some((id) => !h.ctx.roster.includes(id))) return no('farm')
  if (mate && (mate.position === 'G' || isD(mate) !== isD(p))) return no('kind')
  const off = b.rules.filter((r) => rulesClash(r, ask) || (r.kind === 'sit' && ask.kind === 'sit' && p.position === 'G' && h.ctx.player(r.playerId)?.position === 'G'))
  const keep = b.rules.filter((r) => !off.includes(r))
  if (keep.length >= MAX_LINEUP_RULES) return no('full')
  // Can it be done beside the others? Tried on a copy of the board.
  const board = structuredClone(h.lines)
  applyLineupRules(board, keep, h.ctx)
  const held = keep.filter((r) => ruleLive(r, h.ctx) && ruleHolds(board, r, h.ctx))
  applyLineupRules(board, [...keep, ask], h.ctx)
  const fits = ruleHolds(board, ask, h.ctx)
  if (held.some((r) => !ruleHolds(board, r, h.ctx)) || (!fits && ruleLive(ask, h.ctx) && ask.kind !== 'sit' && keep.length > 0)) return no('room')
  const read = readRule(h, ask, keep)
  const rule: LineupRule = { ...ask, id: `lr${b.n++}`, on: h.phone.today, coachId: h.coachId, said: read.verdict, base: h.base(idsOf(ask)) }
  say(h, RULE_TAKE, { verdict: read.verdict }, key)
  const pool = RULE_REASON[read.reason].filter((v) => [...v.text.matchAll(/\{(\w+)\}/g)].every((m) => read.slots[m[1]!.charAt(0).toLowerCase() + m[1]!.slice(1)] !== undefined))
  if (pool.length > 0) say(h, pool, read.slots, `${key}|why`)
  if (read.verdict === 'push') {
    b.asks.unshift({ id: `cr:${rule.id}`, kind: 'push', rule, on: h.phone.today, options: [
      { id: 'insist', tone: 'push', text: mine(h, RULE_INSIST, `${key}|i`) }, { id: 'leave', tone: 'warm', text: mine(h, RULE_LEAVE, `${key}|l`) },
    ] })
    return
  }
  put(h, rule)
}

function put(h: CoachDeskHost, rule: LineupRule): void {
  const b = bookOf(h.st)
  const isG = (r: LineupRuleAsk): boolean => h.ctx.player(r.playerId)?.position === 'G'
  const off = b.rules.filter((r) => rulesClash(r, rule) || (r.kind === 'sit' && rule.kind === 'sit' && isG(r) && isG(rule)))
  b.rules = [...b.rules.filter((r) => !off.includes(r)), rule].slice(0, MAX_LINEUP_RULES)
  for (const r of off) say(h, RULE_SWAP, { old: words(h, r) }, `swap|${r.id}`)
  const why = idsOf(rule).map(h.whyOut).find((x) => x)
  if (why) { rule.paused = why; rule.pausedOn = h.phone.today; tellPause(h, rule) }
  h.relay()
}

/** Your answer to what he put to you. */
export function answerCoach(h: CoachDeskHost, askId: string, option: string): boolean {
  const b = bookOf(h.st)
  const a = b.asks.find((x) => x.id === askId)
  const o = a?.options.find((x) => x.id === option)
  if (!a || !o) return false
  b.asks = b.asks.filter((x) => x !== a)
  sayMine(h.st, h.phone, THREAD, o.text)
  if (a.kind === 'try') { if (option !== 'no') tryMan(h, a.rule, option === 'once') }
  else if (option === 'insist') { say(h, RULE_YIELD, {}, `yield|${a.id}`); trust(b, -6); put(h, a.rule) }
  else if (option === 'leave' || option === 'keep') { if (option === 'leave') trust(b, 1); say(h, option === 'leave' ? RULE_THANKS : RULE_YIELD, {}, `thanks|${a.id}`) }
  else if (option === 'drop') { b.rules = b.rules.filter((r) => r.id !== a.rule.id); trust(b, 2); say(h, RULE_THANKS_DROP, {}, `drop|${a.id}`) }
  return true
}
const RULE_THANKS_DROP = RULE_OFF

/** "Try the other one": for one game, or as a rule. He said himself that it was close, so he does it. */
export function tryMan(h: CoachDeskHost, ask: LineupRuleAsk, once: boolean): void {
  const b = bookOf(h.st)
  if (b.rules.length >= MAX_LINEUP_RULES) { say(h, RULE_NO, { no: 'full' }, `try|${b.n++}`); return }
  const base = h.base(idsOf(ask))
  const rule: LineupRule = { kind: ask.kind, playerId: ask.playerId, ...(ask.mateId ? { mateId: ask.mateId } : {}), ...(ask.n !== undefined ? { n: ask.n } : {}), ...(ask.of !== undefined ? { of: ask.of } : {}),
    id: `lr${b.n++}`, on: h.phone.today, coachId: h.coachId, said: 'agree', base, ...(once ? { untilGp: base.gp + 1, judged: true as const } : {}) }
  if (once) say(h, TRY_OK, {}, `try|${rule.id}`)
  else say(h, RULE_TAKE, { verdict: 'agree' }, `try|${rule.id}`)
  put(h, rule)
}

export function dropRule(h: CoachDeskHost, id: string): void {
  const b = bookOf(h.st)
  const r = b.rules.find((x) => x.id === id)
  if (!r) return
  b.rules = b.rules.filter((x) => x !== r)
  b.asks = b.asks.filter((a) => a.rule.id !== id)
  noteIn(h.st, h.phone, THREAD, `You took a rule off: ${words(h, r)}.`)
  say(h, RULE_OFF, {}, `off|${id}`)
}

function tellPause(h: CoachDeskHost, r: LineupRule): void {
  if (!h.live || (r.paused !== 'hurt' && r.paused !== 'away' && r.paused !== 'farm')) return
  // A man on the shuttle or in and out with a knock is not a message every second day.
  if (r.toldOn && dayGap(r.toldOn, h.phone.today) < 6) return
  r.toldOn = h.phone.today
  const who = idsOf(r).find((id) => h.whyOut(id) === r.paused) ?? r.playerId
  say(h, RULE_PAUSED, { why: r.paused, who: shortName(h.ctx, who), rule: words(h, r) }, `pause|${r.id}|${h.phone.today}`)
}

/** Once a day: who can no longer play, who can again, who is gone, and what has had its ten games. */
export function coachDay(h: CoachDeskHost): void {
  const b = h.st.coach
  if (!b || (b.rules.length === 0 && b.asks.length === 0)) return
  const today = h.phone.today
  // He put a question to you and heard nothing: it stays as it was.
  b.asks = b.asks.filter((a) => addDays(a.on, a.kind === 'later' ? 7 : 4) > today && (a.kind !== 'later' || b.rules.some((r) => r.id === a.rule.id)) && idsOf(a.rule).every(h.inOrg))
  for (const r of [...b.rules]) {
    const drop = (): void => { b.rules = b.rules.filter((x) => x !== r) }
    if (r.untilGp !== undefined && (r.base.year !== h.phone.year || h.base(idsOf(r)).gp >= r.untilGp)) { drop(); h.revert(); continue }
    const left = idsOf(r).find((id) => !h.inOrg(id))
    if (left !== undefined) {
      drop()
      say(h, RULE_GONE, { who: shortName(h.ctx, left), rule: words(h, r) }, `gone|${r.id}`)
      continue
    }
    if (b.drawn?.includes(r.id)) { drop(); say(h, RULE_DRAWN, { rule: words(h, r) }, `drawn|${r.id}`); continue }
    const why = idsOf(r).map(h.whyOut).find((x) => x) ?? undefined
    if (why) {
      if (r.paused !== why) { r.paused = why; r.pausedOn = today; tellPause(h, r) }
      continue
    }
    if (r.paused) {
      const told = r.toldOn !== undefined && r.pausedOn !== undefined && r.toldOn >= r.pausedOn
      delete r.paused
      delete r.pausedOn
      // His share and his ten games count from the day he is back.
      r.base = h.base(idsOf(r))
      if (told && h.live) say(h, RULE_BACK, { who: shortName(h.ctx, r.playerId), rule: words(h, r) }, `back|${r.id}|${today}`)
    }
    if (r.base.year !== h.phone.year) r.base = h.base(idsOf(r))
    if (h.live) judge(h, r)
  }
  delete b.drawn
}

/** Ten games of a rule that put a man somewhere: did it work? Said once, and only when the numbers are plain. */
function judge(h: CoachDeskHost, r: LineupRule): void {
  if (r.judged || !['line', 'minutes', 'dress', 'pp', 'together'].includes(r.kind)) return
  const now = h.base(idsOf(r))
  const games = Math.min(now.gp - r.base.gp, now.men - r.base.men)
  if (games < JUDGE_GAMES) return
  const pts = now.pts - r.base.pts, pm = now.pm - r.base.pm
  const n = idsOf(r).length
  const d = h.ctx.player(r.playerId)?.position === 'D'
  const bad = (d || pts <= n) && pm <= -5 * n
  const good = !d && pts >= 8 * n && pm >= 0
  r.judged = true
  const b = bookOf(h.st)
  const num = (x: number): string => (x === 0 ? 'even' : `${x < 0 ? 'minus' : 'plus'} ${numberWord(Math.abs(x))}`)
  const f = { rule: words(h, r), games: numberWord(games), pts: pts === 0 ? 'no points' : plural(pts, 'point').replace(/^\d+/, (x) => numberWord(Number(x))), pm: num(pm) }
  if (bad) {
    if (r.said === 'push') trust(b, -2)
    say(h, RULE_LATER, { went: 'bad', ...f }, `later|${r.id}`)
    b.asks.push({ id: `cr:${r.id}`, kind: 'later', rule: r, on: h.phone.today, options: [
      { id: 'drop', tone: 'warm', text: 'Okay, take it off.' }, { id: 'keep', tone: 'straight', text: 'Give it more time.' },
    ] })
  } else if (good && r.said !== 'agree' && r.coachId === h.coachId) {
    trust(b, 6)
    say(h, RULE_LATER, { went: 'good', ...f }, `later|${r.id}`)
  }
}

/** The GM saved a board of his own: which rules does it overrule? They end at the next day; put it back and they stay. */
export function boardDrawn(h: CoachDeskHost, before: Lines, after: Lines): void {
  const b = h.st.coach
  if (!b || b.rules.length === 0) return
  const was = new Set(b.drawn ?? [])
  const over = b.rules.filter((r) => ruleLive(r, h.ctx) && !ruleHolds(after, r, h.ctx) && (was.has(r.id) || ruleHolds(before, r, h.ctx))).map((r) => r.id)
  if (over.length > 0) b.drawn = over
  else delete b.drawn
}

export const openCoachAsk = (st: PhoneState): CoachAsk | undefined => st.coach?.asks[0]
/** The rules in force: not the ones your own board has overruled. */
export const rulesInForce = (st: PhoneState): LineupRule[] => (st.coach?.rules ?? []).filter((r) => !st.coach!.drawn?.includes(r.id))

export interface LineupRulesView {
  rules: Array<LineupRuleAsk & { id: string; last: string; mate?: string; d: boolean; paused?: RulePause; drawn?: true; once?: true; since: string }>
  max: number
  /** Everybody a rule can be about: where he plays now (line, pair or net from 1; 0 = out). */
  men: Array<{ id: string; name: string; pos: string; at: number; age: number; hurt?: true }>
}
export function rulesView(h: Pick<CoachDeskHost, 'st' | 'ctx' | 'lines'>): LineupRulesView {
  const row = (p: Player): number => (p.position === 'G' ? h.lines.goalies.indexOf(p.id) : ((isD(p) ? h.lines.defensePairs : h.lines.forwards) as unknown as string[][]).findIndex((r) => r.includes(p.id as string))) + 1
  return {
    max: MAX_LINEUP_RULES,
    rules: (h.st.coach?.rules ?? []).map((r) => ({
      kind: r.kind, playerId: r.playerId, ...(r.mateId ? { mateId: r.mateId, mate: shortName(h.ctx, r.mateId) } : {}), ...(r.n !== undefined ? { n: r.n } : {}), ...(r.of !== undefined ? { of: r.of } : {}),
      id: r.id, last: shortName(h.ctx, r.playerId), d: h.ctx.player(r.playerId)?.position === 'D', since: r.on,
      ...(r.untilGp !== undefined ? { once: true as const } : {}), ...(r.paused ? { paused: r.paused } : {}), ...(h.st.coach!.drawn?.includes(r.id) ? { drawn: true as const } : {}),
    })),
    men: h.ctx.roster.map((id) => h.ctx.player(id)).filter((p): p is Player => !!p)
      .sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))
      .map((p) => ({ id: p.id as string, name: p.name, pos: p.position, at: row(p), age: p.age, ...(p.injuryStatus ? { hurt: true as const } : {}) })),
  }
}
