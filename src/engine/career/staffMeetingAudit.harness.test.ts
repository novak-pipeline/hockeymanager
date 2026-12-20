/**
 * STAFF MEETING AUDIT HARNESS — sims full seasons on the autopilot and dumps
 * every convened staff meeting (agenda + every line), then measures what the
 * owner asked about: repetition (exact and masked near-duplicate lines, and how
 * much two consecutive meetings share), relevance (how many of the facts that
 * were actually true that week the agenda raised), and padding (items that say
 * nothing the GM needs). Run it before and after a meeting change; the tables
 * compare directly. Self-excluded from the suite (it sims minutes):
 *   SM_RUN=1 SM_SEASONS=2 SM_TAG=before npx vitest run src/engine/career/staffMeetingAudit.harness.test.ts --no-file-parallelism
 * Env: SM_SEASONS (2) · SM_SEED (2031) · SM_TAG (report name) · SM_MODE (onDemand|weekly)
 * Report: docs/autopilot/staff-meetings-<tag>.md
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import type { StaffMeetingView } from '@engine/career/views'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const SEED = Number(process.env.SM_SEED ?? 2031)
const SEASONS = Number(process.env.SM_SEASONS ?? 2)
const TAG = process.env.SM_TAG ?? 'run'
const MODE = (process.env.SM_MODE ?? 'onDemand') as 'onDemand' | 'weekly'
/** SM_MOD=<path to a mod database.json> runs on an imported league (feeder leagues, real scouting). */
const MOD = process.env.SM_MOD

/** Mask the parts that SHOULD differ (numbers, names) to the authored skeleton. */
function skeleton(s: string): string {
  return s
    .replace(/\d[\d,.:%$]*/g, '#')
    .replace(/\b[A-Z][a-zA-Z'’.-]*(?:\s+[A-Z][a-zA-Z'’.-]*)*/g, 'N')
    .replace(/\s+/g, ' ')
    .trim()
}

/** What was really true the day the meeting sat — the yardstick for relevance. */
interface Salient {
  key: string
  /** Agenda item matches (by title/intro text) that count as raising it. */
  hit: RegExp
}

interface Captured {
  day: number
  year: number
  view: StaffMeetingView
  salient: Salient[]
  choices: Record<string, string>
  live: string
}

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any

/** Facts a real hockey-ops room would not let pass, read from live state. */
function salientFacts(c: Any): Salient[] {
  const out: Salient[] = []
  const uid = c.userTeamId
  const res: Array<'W' | 'L' | 'O'> = []
  for (const g of c.data.league.schedule) {
    if (!g.result) continue
    const home = g.homeTeamId === uid
    if (!home && g.awayTeamId !== uid) continue
    const us = home ? g.result.homeGoals : g.result.awayGoals
    const them = home ? g.result.awayGoals : g.result.homeGoals
    res.push(us > them ? 'W' : g.result.decidedBy === 'regulation' ? 'L' : 'O')
  }
  if (res.length > 0) {
    const last = res[res.length - 1]!
    let n = 0
    for (let i = res.length - 1; i >= 0 && res[i] === last; i--) n++
    if (n >= 3 && last === 'W') out.push({ key: 'win streak', hit: /won \d+|streak|straight|rolling|win/i })
    if (n >= 3 && last !== 'W') out.push({ key: 'losing skid', hit: /lost \d+|skid|straight|slide|without a win|losing|in a row/i })
  }
  const team = c.data.teams.get(uid)
  const roster = team.roster.map((id: Any) => c.data.players.get(id)).filter(Boolean)
  const hurt = roster.filter((p: Any) => p.injuryStatus)
  if (hurt.length > 0) out.push({ key: 'injuries', hit: /injur|shelf|out ~|day-to-day|week/i })
  // Starting goalie struggling: most GP among user goalies, sv% under .895 over 8+.
  const goalies = roster.filter((p: Any) => p.position === 'G')
  let starter: Any = null
  for (const g of goalies) if (!starter || (c.gp.get(g.id) ?? 0) > (c.gp.get(starter.id) ?? 0)) starter = g
  if (starter) {
    const t = c.totals.get(starter.id)
    const gp = c.gp.get(starter.id) ?? 0
    if (t && gp >= 8 && t.shotsAgainst > 0 && t.saves / t.shotsAgainst < 0.895) {
      out.push({ key: 'goalie struggling', hit: new RegExp(`${starter.name.split(' ').pop()}|goalie|crease|net`, 'i') })
    }
  }
  const dl = c.deadlineDay as number
  if (dl > 0 && c.currentDay <= dl && dl - c.currentDay <= 21) out.push({ key: 'deadline near', hit: /deadline/i })
  const cap = c.userTeam.finances.salaryCap
  const space = cap - (c.userCapUsed() + c.userDeadCap)
  if (space < 1_000_000) out.push({ key: 'cap squeeze', hit: /cap/i })
  const unhappy = roster.filter((p: Any) => !p.injuryStatus && p.morale < 30)
  if (unhappy.length > 0) out.push({ key: 'unhappy player', hit: /unhappy|role|minutes|ice time|morale|frustrat|upset|wants/i })
  return out
}

describe.skipIf(!process.env.SM_RUN)('staff meeting audit', () => {
  it('dumps and measures every convened staff meeting', () => {
    const data = MOD && existsSync(MOD)
      ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf8'))), { seed: SEED })
      : generateLeague({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[4]!)
    career.setStaffMeetingMode(MODE)
    const meetings: Captured[] = []
    let k = 0
    const c = career as Any
    // Intercept the autopilot's delegate: read the meeting as the GM would see
    // it, then make real GM calls (alternate: back the staff, or leave it) so
    // consequences and follow-ups get exercised.
    const DELEGATE = !!process.env.SM_DELEGATE
    const origDelegate = career.delegateStaffMeeting.bind(career)
    const applied: Array<{ year: number; text: string }> = []
    career.delegateStaffMeeting = () => {
      const view = career.getStaffMeeting()
      if (!view) return { applied: [], summary: 'none' }
      if (DELEGATE) {
        // SM_DELEGATE=1: the AGM takes every meeting (the autopilot's own path).
        const st0 = c.standings.get(c.userTeamId)
        meetings.push({ day: view.day, year: view.year, view, salient: salientFacts(c), choices: {}, live: `live day ${c.currentDay}, ${st0?.wins}-${st0?.losses}-${st0?.overtimeLosses}` })
        const r = origDelegate()
        for (const t of r.applied) applied.push({ year: view.year, text: t })
        return r
      }
      const choices: Record<string, string> = {}
      for (const p of view.proposals) {
        if (p.options.length === 0) continue
        const pick = k++ % 2 === 0 ? p.options[0]!.id : p.defaultOptionId
        choices[p.id] = pick
      }
      const st = c.standings.get(c.userTeamId)
      const live = `live day ${c.currentDay}, ${st?.wins}-${st?.losses}-${st?.overtimeLosses} in ${st?.gamesPlayed} GP`
      meetings.push({ day: view.day, year: view.year, view, salient: salientFacts(c), choices, live })
      const r = career.submitStaffMeeting(choices)
      for (const t of r.applied) applied.push({ year: view.year, text: t })
      return r
    }
    // The pre-draft war room: the engine hands a walked-past room to the head
    // scout; read it first so the report shows what the GM would have seen.
    const warRooms: Array<NonNullable<ReturnType<Career['getPreDraftMeeting']>>> = []
    if (typeof (career as Any).delegatePreDraftMeeting === 'function') {
      const orig = (career as Any).delegatePreDraftMeeting.bind(career)
      ;(career as Any).delegatePreDraftMeeting = () => {
        const v = (career as Any).getPreDraftMeeting()
        if (v) warRooms.push(v)
        return orig()
      }
    }
    // Round 2: what else repeats season over season — the coach's postgame
    // quote on every game, and the board's mail.
    const quotes: Array<{ year: number; text: string }> = []
    let lastReceipt: unknown = null
    const boardMail: Array<{ year: number; text: string }> = []
    const coachHeads: Array<{ year: number; text: string }> = []
    const origPush = c.pushNews.bind(career)
    c.pushNews = (cat: string, headline: string, body: string, opts?: unknown) => {
      if (/board/i.test(headline)) boardMail.push({ year: c.year, text: `${headline} || ${body}` })
      if ((opts as { speaker?: string } | undefined)?.speaker && cat === 'result') coachHeads.push({ year: c.year, text: headline })
      return origPush(cat, headline, body, opts)
    }
    runAutopilot(career, {
      seasons: SEASONS,
      source: 'staff-audit',
      onStep: () => {
        const r = c.lastReceipt
        if (r && r !== lastReceipt) {
          lastReceipt = r
          if (r.quote?.text) quotes.push({ year: c.year, text: r.quote.text })
        }
      },
    })

    /* ── metrics ── */
    const lines: Array<{ m: number; text: string; spoken: boolean }> = []
    let items = 0, infos = 0, decisions = 0, padded = 0, empty = 0, followUps = 0
    let salientTotal = 0, salientHit = 0
    const missedBy = new Map<string, [number, number]>()
    const perMeetingSkel: Array<Set<string>> = []
    meetings.forEach((mt, mi) => {
      const v = mt.view
      const skel = new Set<string>()
      const add = (t: string, spoken = true): void => { lines.push({ m: mi, text: t, spoken }); skel.add(skeleton(t)) }
      if (v.opening) add(v.opening)
      if (v.proposals.length === 0) empty++
      for (const p of v.proposals) {
        items++
        if (p.info) infos++
        else decisions++
        add(p.title, false)
        for (const t of p.intro) add(t)
        for (const r of p.replies ?? []) add(r.text)
        for (const f of p.facts ?? []) add(f, false)
        if (/, since$|^Since the last change/.test(p.title) || /(two weeks ago|last meeting|since we|since you|since the|we moved|we sat|we rested|we called|you backed|you left|you kept|you sent)/i.test(p.intro.join(' '))) followUps++
        // Padding: a briefing whose lead says there is nothing to act on.
        if (p.info && /flexibility\. Here's the cap|Steady as she goes|Good news — the room's healthy/i.test(p.intro.join(' '))) padded++
      }
      perMeetingSkel.push(skel)
      const blob = v.proposals.map((p) => `${p.title} ${p.intro.join(' ')} ${(p.facts ?? []).join(' ')}`).join(' ') + ' ' + v.opening
      for (const s of mt.salient) {
        salientTotal++
        const got = s.hit.test(blob)
        if (got) salientHit++
        const cur = missedBy.get(s.key) ?? [0, 0]
        missedBy.set(s.key, [cur[0] + 1, cur[1] + (got ? 1 : 0)])
      }
    })
    const exact = new Map<string, number>()
    const near = new Map<string, { n: number; sample: string }>()
    for (const l of lines) {
      exact.set(l.text, (exact.get(l.text) ?? 0) + 1)
      const k2 = skeleton(l.text)
      const prev = near.get(k2)
      if (prev) prev.n++
      else near.set(k2, { n: 1, sample: l.text })
    }
    const exactRepeats = [...exact.values()].reduce((n, v) => n + (v - 1), 0)
    // Spoken lines only (opening, pitches, replies): titles and fact rows are
    // labels and data, which SHOULD keep their shape from meeting to meeting.
    const spoken = lines.filter((l) => l.spoken)
    const sExact = new Map<string, number>()
    const sNear = new Map<string, { n: number; sample: string }>()
    for (const l of spoken) {
      sExact.set(l.text, (sExact.get(l.text) ?? 0) + 1)
      const k2 = skeleton(l.text)
      const prev = sNear.get(k2)
      if (prev) prev.n++
      else sNear.set(k2, { n: 1, sample: l.text })
    }
    const sExactRep = [...sExact.values()].reduce((n, v) => n + (v - 1), 0)
    const sNearRep = [...sNear.values()].reduce((n, v) => n + (v.n - 1), 0)
    const replies = meetings.reduce((n, mt) => n + mt.view.proposals.reduce((k, p) => k + (p.replies?.length ?? 0), 0), 0)
    const nearRepeats = [...near.values()].reduce((n, v) => n + (v.n - 1), 0)
    let overlapSum = 0
    for (let i = 1; i < perMeetingSkel.length; i++) {
      const a = perMeetingSkel[i - 1]!, b = perMeetingSkel[i]!
      const inter = [...b].filter((x) => a.has(x)).length
      overlapSum += inter / Math.max(1, b.size)
    }
    const overlap = perMeetingSkel.length > 1 ? overlapSum / (perMeetingSkel.length - 1) : 0

    const L: string[] = []
    L.push(`# Staff meeting audit — ${TAG} · seed ${SEED} · ${SEASONS} seasons · mode ${MODE} · ${MOD ? 'imported league' : 'vanilla league'}`, '')
    L.push(`- meetings convened: **${meetings.length}** (empty: ${empty})`)
    L.push(`- agenda items: **${items}** (${(items / Math.max(1, meetings.length)).toFixed(1)}/meeting; info ${infos}, decisions ${decisions})`)
    L.push(`- lines: **${lines.length}**; exact repeats **${exactRepeats}** (${pct(exactRepeats, lines.length)}); near-duplicate repeats **${nearRepeats}** (${pct(nearRepeats, lines.length)}); distinct skeletons ${near.size}`)
    L.push(`- spoken lines (opening, pitches, replies): **${spoken.length}**; exact repeats **${sExactRep}** (${pct(sExactRep, spoken.length)}); near-duplicate repeats **${sNearRep}** (${pct(sNearRep, spoken.length)})`)
    L.push(`- second-voice replies (staff answering each other): **${replies}**`)
    L.push(`- consecutive-meeting overlap (share of a meeting's line skeletons already in the previous one): **${pct(overlap * 100, 100)}**`)
    L.push(`- relevance: **${salientHit}/${salientTotal}** salient facts raised (${pct(salientHit, salientTotal)})`)
    L.push(`- padded briefings (nothing to act on): **${padded}**`)
    L.push(`- follow-ups on earlier decisions: **${followUps}**`)
    // The game-writing gates (same tells as the prose-audit harness), over every line incl. the war rooms.
    const warText = warRooms.flatMap((w) => [w.opening, ...w.board.map((r) => r.evidence), ...w.items.flatMap((p) => [p.title, ...p.intro, ...(p.replies ?? []).map((r) => r.text), ...(p.facts ?? [])])])
    const allText = [...lines.map((l) => l.text), ...warText]
    const gate = (re: RegExp): number => allText.filter((t) => re.test(t)).length
    L.push(`- gates over ${allText.length} lines: AI vocabulary **${gate(/\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b/i)}**, stock phrases **${gate(/it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message/i)}**, unfilled slots **${gate(/\{[a-zA-Z.]+\}|\bundefined\b|\bNaN\b/)}**, "1 points" plurals **${gate(/(?<![\d.,])\b1 (?:points|goals|games|weeks|days)\b/)}**, raw "/100" ratings **${gate(/\d+\/100/)}**`, '')
    // Round 2 measures.
    const maxRepeat = (xs: Array<{ year: number; text: string }>): { max: number; repeats: number; n: number; sample: string } => {
      const m = new Map<string, number>()
      for (const x of xs) m.set(`${x.year}|${x.text}`, (m.get(`${x.year}|${x.text}`) ?? 0) + 1)
      let max = 0, sample = '', repeats = 0
      for (const [k, v] of m) { repeats += v - 1; if (v > max) { max = v; sample = k.split('|').slice(1).join('|') } }
      return { max, repeats, n: xs.length, sample }
    }
    const q = maxRepeat(quotes)
    L.push(`- coach postgame quotes: **${q.n}**; same quote twice in a season: **${q.repeats}** repeats; most-used quote in one season: **${q.max}×** ("${q.sample.slice(0, 90)}")`)
    const h = maxRepeat(coachHeads)
    L.push(`- coach podium headlines (big wins/losses, to the inbox): **${h.n}**; repeated within a season: **${h.repeats}**; most-used in one season: **${h.max}×**`)
    const restOf = new Map<string, number>()
    for (const a of applied) {
      const m = /^(.+?) is being rested\./.exec(a.text)
      if (m) restOf.set(`${a.year}|${m[1]}`, (restOf.get(`${a.year}|${m[1]}`) ?? 0) + 1)
    }
    const restMax = Math.max(0, ...restOf.values())
    L.push(`- rests ordered through meetings: **${[...restOf.values()].reduce((a, b) => a + b, 0)}**; most rests of one player in one season: **${restMax}**`)
    const boardText = new Map<string, number>()
    for (const b of boardMail) boardText.set(b.text.replace(/\d+/g, '#'), (boardText.get(b.text.replace(/\d+/g, '#')) ?? 0) + 1)
    const boardRepeats = [...boardText.values()].reduce((n, v) => n + (v - 1), 0)
    L.push(`- board mails: **${boardMail.length}**; repeated word for word (numbers masked): **${boardRepeats}**`, '')
    L.push('| salient fact | true at a meeting | raised |', '|---|---:|---:|')
    for (const [key, [n, h]] of [...missedBy].sort((a, b) => b[1][0] - a[1][0])) L.push(`| ${key} | ${n} | ${h} |`)
    L.push('', '## Most repeated spoken lines', '', '| n | sample |', '|---:|---|')
    for (const [, v] of [...sNear].sort((a, b) => b[1].n - a[1].n).slice(0, 15)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '/')} |`)
    L.push('', '## Most repeated skeletons (all lines)', '', '| n | sample |', '|---:|---|')
    for (const [, v] of [...near].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '/')} |`)
    L.push('', '## Every meeting', '')
    for (const mt of meetings) {
      L.push(`### ${mt.year} day ${mt.day} (${mt.live}) — true that day: ${mt.salient.map((s) => s.key).join(', ') || 'nothing notable'}`, '')
      L.push(`> ${mt.view.opening}`, '')
      for (const p of mt.view.proposals) {
        L.push(`- **${p.title}** (${p.speaker.title}${p.info ? ', briefing' : ''}) — ${p.intro.join(' ')}`)
        for (const r of p.replies ?? []) L.push(`  - > ${r.speaker.title}: ${r.text}`)
        for (const f of p.facts ?? []) L.push(`  - ${f}`)
        if (p.options.length) L.push(`  - options: ${p.options.map((o) => `${o.id === mt.choices[p.id] ? '[x] ' : ''}${o.label}`).join(' / ')}`)
      }
      L.push('')
    }
    for (const w of warRooms) {
      L.push(`## Pre-draft war room — ${w.draftYear}`, '', `> ${w.host.name} (${w.host.title}): ${w.opening}`, '', `Picks: ${w.picksLine}  `, `${w.needsLine}`, '')
      L.push('| ours | public | prospect | what we have | at our pick | flag |', '|---:|---:|---|---|---|---|')
      for (const r of w.board) L.push(`| ${r.ourRank} | ${r.consensusRank} | ${r.name} (${r.position}, ${r.club}) | ${r.evidence} | ${r.availability} | ${r.flag ?? ''} |`)
      L.push('')
      for (const p of w.items) {
        L.push(`- **${p.title}** (${p.speaker.name}, ${p.speaker.title}) — ${p.intro.join(' ')}`)
        for (const r of p.replies ?? []) L.push(`  - > ${r.speaker.title}: ${r.text}`)
        for (const f of p.facts ?? []) L.push(`  - ${f}`)
        if (p.options.length) L.push(`  - options: ${p.options.map((o) => (o.id === p.defaultOptionId ? `[default] ${o.label}` : o.label)).join(' / ')}`)
      }
      L.push('')
    }
    const dir = join(process.cwd(), 'docs', 'autopilot')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `staff-meetings-${TAG}.md`), L.join('\n'))
    console.log(L.slice(0, 12 + missedBy.size + 3).join('\n'))
    expect(meetings.length).toBeGreaterThan(0)
  }, 1_800_000)
})

function pct(a: number, b: number): string {
  return b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—'
}
