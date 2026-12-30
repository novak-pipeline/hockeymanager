/**
 * What your coach can tell you when you ring him (docs/PHONE.md, "You call your coach"). Counted from the club as it is;
 * changes nothing. The wording is in phone/coachCalls.ts, what an answer does in career.ts (applyPhoneEffect).
 */
import type { Lines, Player } from '@domain'
import { SYSTEM_SAID, type CoachAskView } from '@engine/phone/coachCalls'
import type { PhoneFacts } from '@engine/phone/types'
import { SYSTEM_META } from '@engine/league/coachProfile'
import { lineupBuilt, systemFitMultiplier, systemFitVerdict } from '@engine/league/systemFit'
import { ratedOverall } from '@engine/ratings/composites'
import { plural } from '@engine/story/prose'
import { numberWord } from '@engine/story/wrapped'

export interface CoachTalkHost {
  roster: Player[]
  farm: Player[]
  lines: Lines
  system: string | null
  live: boolean
  /** The board can be changed by him (a man may be called up, a rule given). */
  score: (p: Player) => number
  tired: (p: Player) => boolean
  lately: (id: string) => { pts: number; games: number }
  need?: string
  name: (id: string) => string
}

const mult = (p: Player, sys: string | null, built: number): number => systemFitMultiplier(p, sys) + built
const dressed = (h: CoachTalkHost): Player[] => {
  const on = new Set([...h.lines.forwards, ...h.lines.defensePairs].flat().map(String))
  return h.roster.filter((p) => on.has(p.id as string))
}
/** How the men who dress would play in a system: on average, who gains and who loses. The same numbers both sims use. */
export function readSystem(h: CoachTalkHost, sys: string | null): { mean: number; suit: number; not: number; man?: Player; foe?: Player } {
  const men = dressed(h)
  if (!men.length || !sys) return { mean: 1, suit: 0, not: 0 }
  const m = men.map((p) => ({ p, v: systemFitMultiplier(p, sys) })).sort((a, b) => b.v - a.v || (a.p.id < b.p.id ? -1 : 1))
  const built = 0.06 * lineupBuilt(men, sys)
  return { mean: m.reduce((n, x) => n + x.v, 0) / m.length + built, suit: m.filter((x) => mult(x.p, sys, 0) >= 1.02).length, not: m.filter((x) => x.v <= 0.985).length, man: m[0]!.p, foe: m[m.length - 1]!.p }
}
/** Against the one they play now. */
export function readSwitch(h: CoachTalkHost, sys: string, from: string | null = h.system): PhoneFacts {
  const a = readSystem(h, from), b = readSystem(h, sys)
  const d = b.mean - a.mean
  return {
    read: d >= 0.008 && b.suit > 0 ? 'better' : d <= -0.008 && b.not > 0 ? 'worse' : 'same', sysId: sys, sys: SYSTEM_SAID[sys] ?? sys,
    many: b.suit >= 2, fewer: b.suit >= 2 && a.suit > b.suit, nowSuit: numberWord(a.suit),
    mixed: b.suit > 0 && b.not > 0, suit: numberWord(b.suit), not: numberWord(b.not), men: numberWord(dressed(h).length), man: b.man ? h.name(b.man.id as string) : '', foe: b.foe ? h.name(b.foe.id as string) : '',
  }
}

const points = (n: number): string => (n === 0 ? 'no points' : plural(n, 'point').replace(/^\d+/, (x) => numberWord(Number(x))))
const ORD = ['first', 'second', 'third', 'fourth']

export function coachAsk(h: CoachTalkHost, topic?: string): CoachAskView {
  const f: PhoneFacts = { live: h.live }
  const topics: CoachAskView['topics'] = []
  const own = (t: string): boolean => topic === undefined || topic === t

  if (h.system && dressed(h).length >= 12) {
    topics.push('ccSystem')
    if (own('ccSystem')) {
      const now = readSystem(h, h.system)
      const men = dressed(h).length
      Object.assign(f, { now: SYSTEM_SAID[h.system] ?? h.system, nowFit: now.suit >= men / 3 && now.suit > now.not ? 'good' : now.not >= men / 3 ? 'poor' : 'ok', nowSuit: numberWord(now.suit), nowNot: numberWord(now.not), men: numberWord(men) })
      Object.keys(SYSTEM_META).filter((s) => s !== h.system).map((s) => ({ s, v: readSystem(h, s).mean })).sort((a, b) => b.v - a.v || (a.s < b.s ? -1 : 1)).slice(0, 3)
        .forEach(({ s }, i) => { const x = 'abc'[i]!; f[`sys_${x}`] = SYSTEM_SAID[s] ?? s; f[`sysId_${x}`] = s })
    }
  }

  const rows = h.lines.forwards.map((r) => r.map(String))
  const at = (id: string): number => rows.findIndex((r) => r.includes(id))
  const men = dressed(h).filter((p) => p.position !== 'D' && !p.injuryStatus).map((p) => ({ p, at: at(p.id as string), ...h.lately(p.id as string) })).filter((x) => x.games >= 4)
  if (h.live && men.length >= 6) {
    topics.push('ccEarn', 'ccSlump')
    if (topic === 'ccEarn') {
      const pairs = men.filter((x) => x.at >= 1).flatMap((x) => men.filter((y) => y.at === x.at - 1 && y.p.position === x.p.position && y.games === x.games && x.pts >= y.pts + 3 && x.pts >= x.games * 0.8).map((y) => ({ x, y })))
        .sort((a, b) => (b.x.pts - b.y.pts) - (a.x.pts - a.y.pts) || (a.x.p.id < b.x.p.id ? -1 : 1))
      const hit = pairs[0]
      f.who = !!hit
      if (hit) Object.assign(f, { man: h.name(hit.x.p.id as string), manId: hit.x.p.id as string, pts: points(hit.x.pts), span: numberWord(hit.x.games), place: `${ORD[hit.x.at]} line`, other: h.name(hit.y.p.id as string), theirs: points(hit.y.pts), line: hit.x.at - 1 })
    }
    if (topic === 'ccSlump') {
      const cold = men.filter((x) => x.at <= 1 && x.games >= 5 && x.pts <= 1).sort((a, b) => a.pts - b.pts || a.at - b.at || h.score(b.p) - h.score(a.p) || (a.p.id < b.p.id ? -1 : 1))[0]
      f.who = !!cold
      if (cold) {
        const p = cold.p, v = systemFitVerdict(p, h.system)
        Object.assign(f, { man: h.name(p.id as string), manId: p.id as string, pts: points(cold.pts), span: numberWord(cold.games), place: `${ORD[cold.at]} line`,
          why: h.tired(p) ? 'tired' : (p.rustGames ?? 0) > 0 ? 'back' : p.morale < 45 ? 'low' : v?.job === 'miscast' ? 'job' : v?.skills === 'against' ? 'system' : 'unknown' })
      }
    }
  }

  if (h.live) { topics.push('ccNeed'); f.has = h.need !== undefined; if (h.need) f.need = h.need }

  const kid = h.farm.filter((p) => p.position !== 'G' && !p.injuryStatus).sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))[0]
  const last = kid && dressed(h).filter((p) => (p.position === 'D') === (kid.position === 'D')).sort((a, b) => h.score(a) - h.score(b) || (a.id < b.id ? -1 : 1))[0]
  if (h.live && kid && last) {
    topics.push('ccCallUp')
    if (topic === 'ccCallUp') {
      const gap = h.score(kid) - h.score(last)
      Object.assign(f, { man: h.name(kid.id as string), manId: kid.id as string, other: h.name(last.id as string), rank: gap > 1.5 ? 'better' : gap >= -1.5 ? 'close' : 'behind' })
    }
  }
  return { f, topics }
}
