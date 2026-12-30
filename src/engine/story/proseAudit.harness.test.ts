/**
 * PROSE AUDIT HARNESS — sims N seasons and collects EVERY string the game
 * writes to the player (inbox headlines, bodies, feed posts), then measures
 * **repetition**: the most-reused sentences and the most-reused phrases once
 * names and numbers are masked out.
 *
 * It exists so "the writing reads better now" can be replaced with a number.
 * Run it before a prose change and after; the tables are directly comparable.
 *
 * Excluded from the normal suite (it sims minutes) — run it explicitly:
 *   PA_RUN=1 PA_SEASONS=4 PATH="/c/Program Files/nodejs:$PATH" \
 *     npx vitest run src/engine/story/proseAudit.harness.test.ts --no-file-parallelism
 *
 * Config via env: PA_SEASONS (default 4) · PA_SEED (default 2029) · PA_TAG (report name)
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { validateModDatabase, loadModDatabase, modCareerStartYear } from '@data'
import { isBreakingNews } from '@domain'
import { Career } from '../career/career'
import { buildBiography, type BiographyFacts } from './biography'
import { runAutopilot } from '../career/autopilot/autopilot'
import { planLiveStory } from './liveStory'

const SEED = Number(process.env.PA_SEED ?? 2029)
const SEASONS = Number(process.env.PA_SEASONS ?? 4)
/** PA_DB=<database.json> reads an imported league from anywhere (read only); PA_DB=none is the fictional league. PA_OUT=<folder> takes the reports. */
const MOD_DB = process.env.PA_DB ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')
const OUT = process.env.PA_OUT ?? join(process.cwd(), 'docs', 'autopilot')

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED, startYear: modCareerStartYear(db, 'offseason') }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
    } catch {
      /* fall through to vanilla */
    }
  }
  return { data: generateLeague({ seed: SEED }), source: 'vanilla generated league' }
}

/**
 * The skill's banned AI tells (§2) plus the house-style tells the 2026-10
 * audit found once the vocabulary was clean: aphoristic closers, persona tics,
 * vague attribution, football-press voice.
 */
const BANNED_TELLS: Array<[string, RegExp]> = [
  ['AI vocabulary', /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b/i],
  ['stock phrase', /it'?s worth noting|at the end of the day|only time will tell|remains to be seen|a reminder that|speaks volumes|sends? a message|game-changer/i],
  ['vague attribution', /\b(?:are believed to be|is believed to be|many believe|experts say|some have suggested|it is believed)\b/i],
  ['aphoristic closer', /which is how (?:they|these|you)|is how these things start|which is the problem|which is (?:exactly )?the point|the habits underneath|with a sentence\b|the way people do/i],
  ['persona tic', /I'?ll tell you what|make of that what you will|here'?s what we know|on paper, fine|let me tell you something/i],
  ['hedge', /\bif it comes together\b|might be for real|not yet a trend|\barguably\b|\bperhaps\b/i],
  ['negative parallelism', /\b(?:isn'?t|is not) (?:about|just) [^.]{1,50}\. It'?s\b|\bnot just\b[^.]{1,60}\bbut\b/i],
  // "on the table" is ordinary English; "climbing the table" is football press.
  ['football voice', /\b(?:climb\w*|top of|bottom of|middle of)\s+the table\b|surprise package|\bfixture\b|clean sheet|\bthe manager\b|match days/i],
  ['quietly', /\bquietly\b/i],
]

/** Mask the parts that SHOULD differ every time, leaving the authored skeleton. */
function skeleton(s: string): string {
  return s
    .replace(/\d[\d,.:%$]*/g, '#')
    // Proper nouns (and any Capitalised run) collapse to one token so
    // "Sidney Crosby is heating up" and "Jake Guentzel is heating up" match.
    .replace(/\b[A-Z][a-zA-Z'’-]*(?:\s+[A-Z][a-zA-Z'’-]*)*/g, 'N')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * DATA, not prose: a line whose LAYOUT is fixed because it is a table row, a
 * score or a ledger entry, and which nobody would want reworded. Named one by
 * one and matched on the whole raw line, so nothing becomes data by being short
 * ("Slow start for Kirill Marchenko." is prose). Until 2026-12-21 the rule was
 * "fewer than three lower-case words", which hid short repeated headlines.
 */
const DATA_LAYOUTS: Array<[string, RegExp]> = [
  ['result headline', /^(?:[A-Z][a-z]+: )?[A-Z][a-z]{2} \d{1,2}: (?:Win|Loss|OT [Ll]oss|SO [Ll]oss|OTL|SOL)\b.*\d[-–]\d/],
  ['score line', /^[^.!?,]{2,40} \d{1,2} @ [^.!?,]{2,40} \d{1,2}(?: \((?:OT|SO|\d?OT)\))?\.?$/],
  ['score line', /^[\p{Lu}][^.!?,:]{1,40} \d{1,2}[,–-] ?(?:[\p{Lu}][^.!?,:]{1,40} \d{1,2}|\d{1,2} [\p{Lu}][^.!?,:]{1,40}?)(?: \((?:OT|SO|\d?OT)\)| in (?:overtime|a shootout|double overtime|triple overtime))?\.?$/u],
  ['standings row', /^(?:\d{1,2}\. )?.{3,40} \(\d+[–-]\d+[–-]\d+(?:, \d+ pts)?\)$/],
  ['list row', /^(?:•|\d{1,2}\.) .{2,60}(?: \(.{1,60}\))?$/],
  ['wire line', /^(?:Waivers: .{3,40} \([A-Z]{2,3}\)|[A-Z]{2,3} (?:extend|sign|waive|recall|assign) [^.]{3,40})\.?$/],
  ['box score', /^(?:Goals|Yours|Shots|Saves|Three stars): .+$/],
  ['fixture list', /^Next up: (?:(?:home to|at) .{3,40} \([A-Z][a-z]{2} \d{1,2}\)(?:, )?)+\.?$/],
  // Rows of a list the piece prints one per line: a nation and its two names, a
  // roster swap, a club's draft grade, a pick and where the board had him.
  ['roster row', /^[\p{Lu}][\p{L} ]{2,30}: [\p{Lu}][^.:]{2,40}(?: \([^)]{2,5}\))?(?: and [\p{Lu}][^.:]{2,40}(?: \([^)]{2,5}\))?| in, [^.:]{2,40} out hurt)\.$/u],
  ['draft row', /^(?:[\p{Lu}][^.:]{2,40}: [A-F][+-]?\.?|Round \d, No\.|\d{1,3}: [^.:]{2,40} \([CWDG], [^)]{1,30}\), board .{1,12})$/u],
  ['series state', /^[\p{Lu}][^.!?,:]{1,40} (?:lead the series|go up|lead|win the series) \d-\d\.$/u],
]
// "St. Louis" reads as one word to the layouts, as it does to the splitter.
const isDataLine = (raw: string): boolean => DATA_LAYOUTS.some(([, re]) => re.test(raw.trim().replace(/\bSt\./g, 'St')))

function sentences(s: string): string[] {
  return s
    // "St. Louis 3" is not the end of a sentence (prose.ts feedPostHeadline does the same).
    .split(/(?<=[.!?])(?<!\bSt\.)\s+|\n+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 12)
}

function ngrams(words: string[], n: number): string[] {
  const out: string[] = []
  for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '))
  return out
}

/**
 * The watched game's live story layer (liveStory.ts): lower-thirds, bench-cam
 * vignettes and the intermission room, planned on real streams of real games
 * against real facts. Same gates as the inbox audit. PA_LIVE_GAMES (default 24).
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — live story layer', () => {
  it('measures the live pools on watched games', () => {
    const { data, source } = loadLeague()
    const teamIdx = Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    // Into the season, so streaks, series and contract years exist.
    career.advance(40)
    const { user, others } = career.devClubIds()
    const games = Number(process.env.PA_LIVE_GAMES ?? 24)
    const lines: Array<{ kind: string; text: string }> = []
    for (let i = 0; i < games; i++) {
      const opp = others[(i * 7) % others.length]!
      const home = i % 2 === 0 ? user : opp
      const away = i % 2 === 0 ? opp : user
      const game = career.devExhibition(home, away, 5000 + i, i % 3 === 0 ? 'agent' : 'classic')
      const f = career.getBroadcastContext()?.liveStory
      if (!f) continue
      const plan = planLiveStory(game.stream, f)
      for (const b of plan.beats) lines.push({ kind: `${b.channel}:${b.kind}`, text: b.text })
      for (const beats of Object.values(plan.room)) for (const r of beats) lines.push({ kind: `room:${r.kind}`, text: r.text })
    }
    const texts = lines.map((l) => l.text)
    const words = texts.reduce((n, t) => n + (t.match(/\S+/g)?.length ?? 0), 0)
    const dashes = texts.reduce((n, t) => n + (t.match(/—/g)?.length ?? 0), 0)
    const countRe = (re: RegExp): number => texts.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: a/an before 8, 11, 18, A', countRe(/\b[Aa] (?:8\d*|11|18|A[+-]?)(?=[\s\-.,])/)],
      ['bug: "1 points"-style plural', countRe(/(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks)\b/)],
    ]
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const s of sentences(t)) {
      const k = skeleton(s)
      const prev = sent.get(k)
      if (prev) prev.n++
      else sent.set(k, { n: 1, sample: s })
    }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const byKind = new Map<string, number>()
    for (const l of lines) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + 1)

    const L: string[] = []
    L.push(`# Prose audit (live story layer) — ${source} · seed ${SEED} · ${games} watched games`, '')
    L.push(`- lines: **${lines.length}** (${(lines.length / Math.max(1, games)).toFixed(1)}/game), sentences **${total}**, distinct skeletons **${sent.size}**`)
    L.push(`- repetition index: **${(total / Math.max(1, sent.size)).toFixed(2)}**`)
    L.push(`- em-dashes: **${dashes}** in ${words} words`, '')
    L.push('| kind | n |', '|---|---:|')
    for (const [k, n] of [...byKind].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${n} |`)
    L.push('', '| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    L.push('', '## Most repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const [, v] of [...sent].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    L.push('', '## Every line', '')
    for (const l of lines) L.push(`- \`${l.kind}\` ${l.text}`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-live-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 40).join('\n'))
    for (const [g, n] of gates) expect(n, g).toBe(0)
  }, 3_600_000)
})

/**
 * Postgame truth (gameWhy.ts, docs/COUNTERS.md): the coach's quote, the match
 * report and the assistant coach's read on every user game of a season, as the
 * postgame receipt shows them. Receipts are view text, so the inbox audit only
 * sees the nights that also made the mail; this block reads all of them.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts \
 *     --no-file-parallelism -t "postgame truth"      (PA_TRUTH_DAYS, default 260)
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — postgame truth', () => {
  it('measures the postgame read across a season', () => {
    const { data, source } = loadLeague()
    const team = data.league.teams[Math.min(3, data.league.teams.length - 1)]!
    const career = new Career(data, SEED, team)
    const days = Number(process.env.PA_TRUTH_DAYS ?? 260)
    const lines: Array<{ kind: string; text: string }> = []
    const examples: string[] = []
    let last = ''
    let games = 0
    for (let i = 0; i < days && career.seasonPhase !== 'offseason'; i++) {
      career.step()
      const r = career.getPostgameReceipt()
      if (!r || `${r.gameId}|${r.day}` === last) continue
      last = `${r.gameId}|${r.day}`
      games++
      if (r.matchReport) lines.push({ kind: 'report', text: r.matchReport })
      if (r.quote) lines.push({ kind: 'quote', text: r.quote.text })
      for (const x of r.why?.read ?? []) lines.push({ kind: 'read', text: x })
      if (examples.length < 12 && r.why) {
        examples.push(`### ${r.awayAbbr} ${r.awayGoals} @ ${r.homeAbbr} ${r.homeGoals} (${r.decidedBy})`, '',
          `- facts: shots ${r.why.us.shots}-${r.why.them.shots}, xG ${r.why.us.xg}-${r.why.them.xg}, good chances ${r.why.us.goodChances}-${r.why.them.goodChances}, PP ${r.why.us.ppGoals}/${r.why.us.ppChances} vs ${r.why.them.ppGoals}/${r.why.them.ppChances}; systems ${r.why.userSystem ?? '?'} vs ${r.why.oppSystem ?? '?'}; decisive ${r.why.decisive ?? 'none'} (${r.why.favours ?? '-'})`,
          `- read: ${r.why.read.join(' / ')}`,
          `- quote: "${r.quote?.text ?? ''}"`,
          `- report: ${r.matchReport}`, '')
      }
    }
    const texts = lines.map((l) => l.text)
    const words = texts.reduce((n, t) => n + (t.match(/\S+/g)?.length ?? 0), 0)
    const dashes = texts.reduce((n, t) => n + (t.match(/—/g)?.length ?? 0), 0)
    const countRe = (re: RegExp): number => texts.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: "1 goals"-style plural', countRe(/(?<![\d.,])\b1 (?:points|goals|games|assists|shots|saves|chances|penalties|minors|takeaways)\b/)],
    ]
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const x of sentences(t)) {
      const k = skeleton(x)
      const prev = sent.get(k)
      if (prev) prev.n++
      else sent.set(k, { n: 1, sample: x })
    }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const L: string[] = []
    L.push(`# Prose audit (postgame truth) — ${source} · seed ${SEED} · ${games} user games`, '')
    L.push(`- lines: **${lines.length}**, sentences **${total}**, distinct skeletons **${sent.size}**`)
    L.push(`- repetition index: **${(total / Math.max(1, sent.size)).toFixed(2)}**`)
    L.push(`- em-dashes: **${dashes}** in ${words} words`, '')
    L.push('| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    L.push('', '## Most repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const [, v] of [...sent].sort((a, b) => b[1].n - a[1].n).slice(0, 25)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    L.push('', '## Examples (facts next to the words)', '', ...examples)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-postgame-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 30).join('\n'))
    for (const [g, n] of gates) expect(n, g).toBe(0)
  }, 3_600_000)
})

/**
 * THE WIRE (wire.ts, WORK-QUEUE O): what the AI front offices are doing. Sims
 * one regular season and reads every Wire post the GM could have read, with the
 * facts each was written from (career.getWireLog). Measures the writing gates,
 * repetition, posts per week, and how many insider calls came true.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts \
 *     --no-file-parallelism -t "the Wire"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — the Wire', () => {
  it('measures the Wire across a season', async () => {
    const { WIRE_POOLS } = await import('./wire')
    const { GM_DEADLINE_POOL } = await import('./voices')
    const { data, source } = loadLeague()
    const team = data.league.teams[Math.min(3, data.league.teams.length - 1)]!
    const career = new Career(data, SEED, team)
    const self = career as unknown as {
      feedPosts: Array<{ id: string; day: number; year: number; body: string; channel?: string; authorId?: string }>
      deadlineDay: number
    }
    const posts = new Map<string, { day: number; text: string; authorId: string }>()
    const logs = new Map<string, { day: number; kind: string; authorId: string; text: string; facts: Record<string, string | number | boolean> }>()
    let firstDay = Infinity
    let lastDay = 0
    for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) {
      career.step()
      for (const p of self.feedPosts) {
        if (p.channel !== 'wire' || posts.has(p.id)) continue
        posts.set(p.id, { day: p.day, text: p.body, authorId: p.authorId ?? '' })
      }
      for (const l of career.getWireLog()) if (!logs.has(l.key)) logs.set(l.key, l)
      const d = career.getDay()
      firstDay = Math.min(firstDay, d)
      lastDay = Math.max(lastDay, d)
    }
    const deadline = self.deadlineDay
    const texts = [...posts.values()].map((p) => p.text)
    // Pool coverage: every variant with its slots filled, through the same gates.
    const fill: Record<string, string> = {
      Seller: 'The Detroit Red Wings', seller: 'the Detroit Red Wings', Buyer: 'The Boston Bruins', buyer: 'the Boston Bruins',
      Club: 'The Detroit Red Wings', club: 'the Detroit Red Wings', city: 'Detroit', abbr: 'DET',
      name: 'Moritz Seider', last: 'Seider', age: '25', pos: 'defenceman', posPlural: 'defencemen', cap: '$8.6 million',
      term: 'four years left', ask: 'a first-round pick', back: 'Mason Lohrei', backPos: 'defenceman', sellerRoom: '$1.2 million',
      ago: 'two days ago', right: '4', wrong: '1', total: '5', count: 'three', group: 'right-shot defencemen',
      list: 'Moritz Seider (DET), Charlie McAvoy (BOS) and Adam Fox (NYR)', need: 'a top-four defenceman',
      room: '$1.4 million', over: '$600,000', used: '$94.2 million', committed: '$81.5 million', days: '14 days',
      standing: 'six points clear of the playoff line', out: 'nine points out of a playoff spot', gamesLeft: '22', chip: 'Moritz Seider',
    }
    const poolLines = [...Object.values(WIRE_POOLS).flat(), ...GM_DEADLINE_POOL].map((v) => v.text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => fill[k] ?? `{${k}}`))
    const countRe = (xs: string[], re: RegExp): number => xs.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gateList = (xs: string[]): Array<[string, number]> => [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(xs, re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(xs, /\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(xs, /\bundefined\b|\bNaN\b|\[object/)],
      ['bug: a/an before 8, 11, 18, A', countRe(xs, /\b[Aa] (?:8\d*|11|18|A[+-]?)(?=[\s\-.,])/)],
      ['bug: "1 points"-style plural', countRe(xs, /(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks|years)\b/)],
      ['bug: club name without "the" mid-sentence', countRe(xs, /\b(?:to|from|and|with|on|about|for) (?!the\b)[A-Z][a-z]+ (?:[A-Z][a-z]+ )?(?:Bruins|Wings|Leafs|Canadiens|Senators|Sabres|Lightning|Panthers|Rangers|Islanders|Devils|Flyers|Penguins|Capitals|Hurricanes|Blue Jackets|Blackhawks|Avalanche|Stars|Wild|Predators|Blues|Jets|Flames|Oilers|Canucks|Kraken|Kings|Ducks|Sharks|Knights|Mammoth|Coyotes)\b/)],
      ['fog: raw rating in text', countRe(xs, /\boverall\b|\(\d{2}\)|\brated \d|\bOVR\b/i)],
    ]
    const gates = gateList(texts)
    const poolGates = gateList(poolLines)
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const x of sentences(t)) {
      const k = skeleton(x)
      const prev = sent.get(k)
      if (prev) prev.n++
      else sent.set(k, { n: 1, sample: x })
    }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const byKind = new Map<string, number>()
    for (const l of logs.values()) byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + 1)
    const byAuthor = new Map<string, number>()
    for (const p of posts.values()) byAuthor.set(p.authorId, (byAuthor.get(p.authorId) ?? 0) + 1)
    const weeks = Math.max(1, (lastDay - firstDay + 1) / 7)
    const preWeeks = Math.max(1, (Math.min(deadline, lastDay) - firstDay + 1) / 7)
    const pre = [...posts.values()].filter((p) => p.day <= deadline).length
    const runUp = [...posts.values()].filter((p) => p.day <= deadline && p.day > deadline - 21).length
    const recs = career.getWireRecords()
    const right = recs.reduce((n, r) => n + r.right, 0)
    const wrong = recs.reduce((n, r) => n + r.wrong, 0)
    const reportedRumours = [...logs.values()].filter((l) => l.kind === 'rumour').length

    const L: string[] = []
    L.push(`# Prose audit (the Wire) — ${source} · seed ${SEED} · one regular season (days ${firstDay}–${lastDay}, deadline day ${deadline})`, '')
    L.push(`- Wire posts: **${posts.size}** — **${(posts.size / weeks).toFixed(1)} per week** over the season, ${(pre / preWeeks).toFixed(1)} per week up to the deadline, ${(runUp / 3).toFixed(1)} per week in the last three weeks before it`)
    L.push(`- insider rumour calls resolved: **${right + wrong}** of ${reportedRumours} reported — **${right} came true, ${wrong} wrong (${(100 * right / Math.max(1, right + wrong)).toFixed(0)}% true)**`)
    for (const r of recs) L.push(`  - ${r.insiderId} ${r.year}: ${r.right} right, ${r.wrong} wrong`)
    L.push(`- sentences **${total}**, distinct skeletons **${sent.size}**, repetition index **${(total / Math.max(1, sent.size)).toFixed(2)}**`)
    L.push(`- pool variants covered: **${poolLines.length}**`, '')
    L.push('| kind (logged) | n |', '|---|---:|')
    for (const [k, n] of [...byKind].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${n} |`)
    L.push('', '| author | posts |', '|---|---:|')
    for (const [k, n] of [...byAuthor].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${n} |`)
    L.push('', '| gate | season posts | every pool variant |', '|---|---:|---:|')
    gates.forEach(([g, n], i) => L.push(`| ${g} | ${n} | ${poolGates[i]![1]} |`))
    L.push('', '## Most repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const [, v] of [...sent].sort((a, b) => b[1].n - a[1].n).slice(0, 20)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    // Fifteen posts with their facts: a spread over every kind, in date order.
    const all = [...logs.values()].sort((a, b) => a.day - b.day)
    const kinds = [...new Set(all.map((l) => l.kind))]
    const picked: typeof all = []
    for (let round = 0; picked.length < 15 && round < 20; round++) {
      for (const k of kinds) {
        const xs = all.filter((l) => l.kind === k)
        const x = xs[Math.floor((round * xs.length) / 4)]
        if (x && !picked.includes(x) && picked.length < 15) picked.push(x)
      }
    }
    L.push('', '## Fifteen Wire posts and the facts behind them', '')
    for (const l of picked.sort((a, b) => a.day - b.day)) {
      L.push(`- **day ${l.day} · ${l.kind} · @${l.authorId}**: ${l.text.replace(/\n/g, ' / ')}`)
      L.push(`  - facts: ${Object.entries(l.facts).map(([k, v]) => `${k}=${v}`).join(', ')}`)
    }
    L.push('', '## Every Wire post', '')
    for (const p of [...posts.values()].sort((a, b) => a.day - b.day)) L.push(`- day ${p.day} @${p.authorId}: ${p.text.replace(/\n/g, ' / ')}`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-wire-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 40).join('\n'))
    for (const [g, n] of gates) expect(n, g).toBe(0)
    for (const [g, n] of poolGates) expect(n, `pool ${g}`).toBe(0)
  }, 3_600_000)
})

/**
 * The draft war room (career.draftAdvice): what the head scout, the AGM, the
 * coach and the regional scouts say while the GM is on the clock. It is view
 * text, so it never reaches the inbox audit above; this block walks whole
 * seven-round drafts and reads every card the GM would have read.
 *
 * Owner, 2026-12-06: "they keep saying 'we're thin in goal'", on a card
 * recommending a defenceman. Two numbers answer that: how often one advisor
 * opens two picks running with the same sentence, and how often a card that
 * argues need names a position the man it recommends does not play.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts \
 *     --no-file-parallelism -t "draft war room"      (PA_DRAFTS, default 4)
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — draft war room', () => {
  it('measures the advice across whole drafts', () => {
    const drafts = Number(process.env.PA_DRAFTS ?? 4)
    type Card = { draft: number; pick: number; step: number; staffId: string; role: string; kind: string; pos: string; player: string; text: string }
    const cards: Card[] = []
    let source = ''
    for (let d = 0; d < drafts; d++) {
      const loaded = loadLeague()
      source = loaded.source
      const { data } = loaded
      const team = data.league.teams[(3 + d * 7) % data.league.teams.length]!
      const career = new Career(data, SEED + d, team)
      // A career that starts in the summer has already held that year's draft,
      // so the season is played first: the prospects' lines are live ones.
      for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) career.step()
      for (let i = 0; i < 200 && career.seasonPhase === 'playoffs'; i++) career.step()
      for (let i = 0; i < 12 && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
      if (!career.draftPending()) continue
      let step = 0
      for (let guard = 0; guard < 400; guard++) {
        career.advanceDraft()
        const view = career.getDraft()
        if (!view || view.complete || !view.userIsOnClock) break
        const advice = view.advice ?? []
        for (const a of advice) {
          cards.push({ draft: d, pick: view.onClockIndex + 1, step, staffId: a.staffId, role: a.role, kind: a.kind, pos: a.position, player: a.playerName, text: a.reason })
        }
        // Take a different advisor's man each time, so the board the room
        // argues over changes the way a GM's own picks would change it.
        const choice = advice[step % Math.max(1, advice.length)]?.playerId ?? view.prospects.find((p) => !p.drafted)?.playerId
        if (!choice) break
        career.draftPlayer(choice)
        step++
      }
    }
    const grpOf = (pos: string): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')
    const groupNamed = (s: string): 'F' | 'D' | 'G' | null => {
      const hits: Array<['F' | 'D' | 'G', number]> = [
        ['G', s.search(/\bin goal\b|\bgoal(?:ie|tender)s?\b|\bthe crease\b/i)],
        ['D', s.search(/\bblue line\b|\bdefence(?:man|men)?\b|\bback end\b/i)],
        ['F', s.search(/\bup front\b|\bforwards?\b|\bwing(?:er)?s?\b|\bcentres?\b/i)],
      ]
      const found = hits.filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])
      return found[0]?.[0] ?? null
    }
    const opener = (s: string): string => skeleton(sentences(s)[0] ?? s)
    const needCards = cards.filter((c) => c.kind === 'need')
    const needWrong = needCards.filter((c) => { const g = groupNamed(sentences(c.text)[0] ?? c.text); return g !== null && g !== grpOf(c.pos) })
    // The same advisor opening consecutive picks of one draft with one sentence.
    let backToBack = 0
    let pairs = 0
    const byAdvisor = new Map<string, Card[]>()
    for (const c of cards) { const k = `${c.draft}|${c.staffId}`; byAdvisor.set(k, [...(byAdvisor.get(k) ?? []), c]) }
    for (const list of byAdvisor.values()) {
      for (let i = 1; i < list.length; i++) { pairs++; if (opener(list[i]!.text) === opener(list[i - 1]!.text)) backToBack++ }
    }
    const openers = new Map<string, { n: number; sample: string }>()
    for (const c of cards) {
      const k = opener(c.text)
      const prev = openers.get(k)
      if (prev) prev.n++
      else openers.set(k, { n: 1, sample: sentences(c.text)[0] ?? c.text })
    }
    const sent = new Map<string, { n: number; sample: string }>()
    for (const c of cards) for (const s of sentences(c.text)) {
      const k = skeleton(s)
      const prev = sent.get(k)
      if (prev) prev.n++
      else sent.set(k, { n: 1, sample: s })
    }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const texts = cards.map((c) => c.text)
    const words = texts.reduce((n, t) => n + (t.match(/\S+/g)?.length ?? 0), 0)
    const dashes = texts.reduce((n, t) => n + (t.match(/—/g)?.length ?? 0), 0)
    const countRe = (re: RegExp): number => texts.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: a/an before 8, 11, 18, A', countRe(/\b[Aa] (?:8\d*|11|18|A[+-]?)(?=[\s\-.,])/)],
      ['bug: "1 points"-style plural', countRe(/(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks)\b/)],
      ['need cited for a position the man does not play', needWrong.length],
    ]
    const byKind = new Map<string, number>()
    for (const c of cards) byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + 1)
    const topOpener = [...openers.values()].sort((a, b) => b.n - a.n)[0]

    const L: string[] = []
    L.push(`# Prose audit (draft war room) — ${source} · seed ${SEED} · ${drafts} draft(s)`, '')
    L.push(`- cards read: **${cards.length}** over **${new Set(cards.map((c) => `${c.draft}|${c.pick}`)).size}** GM picks`)
    L.push(`- sentences **${total}**, distinct skeletons **${sent.size}**, repetition index **${(total / Math.max(1, sent.size)).toFixed(2)}**`)
    L.push(`- opening sentences: **${openers.size}** distinct in ${cards.length} cards; the commonest opens **${topOpener?.n ?? 0}** cards (${((100 * (topOpener?.n ?? 0)) / Math.max(1, cards.length)).toFixed(0)}%)`)
    L.push(`- same advisor, same opener, two picks running: **${backToBack}** of ${pairs} consecutive pairs (${((100 * backToBack) / Math.max(1, pairs)).toFixed(0)}%)`)
    L.push(`- cards arguing need: **${needCards.length}**; naming a position the recommended man does not play: **${needWrong.length}**`)
    L.push(`- em-dashes: **${dashes}** in ${words} words (${((100 * dashes) / Math.max(1, words)).toFixed(2)} per 100)`, '')
    L.push('| reason on the chip | n |', '|---|---:|')
    for (const [k, n] of [...byKind].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${n} |`)
    L.push('', '| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    L.push('', '## Most repeated opening sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const v of [...openers.values()].sort((a, b) => b.n - a.n).slice(0, 15)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    L.push('', '## Most repeated sentences', '', '| n | sentence |', '|---:|---|')
    for (const v of [...sent.values()].sort((a, b) => b.n - a.n).slice(0, 20)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    if (needWrong.length > 0) {
      L.push('', '## Need cited for the wrong position', '')
      for (const c of needWrong.slice(0, 20)) L.push(`- pick ${c.pick}, ${c.role}, ${c.player} (${c.pos}): ${c.text}`)
    }
    L.push('', '## Every card', '')
    for (const c of cards) L.push(`- \`d${c.draft} #${c.pick} ${c.role} · ${c.kind}\` **${c.player}** (${c.pos}): ${c.text}`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-draft-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 48).join('\n'))
    expect(cards.length).toBeGreaterThan(0)
    if (process.env.PA_STRICT) {
      for (const [g, n] of gates) expect(n, g).toBe(0)
      expect(backToBack).toBe(0)
    }
  }, 3_600_000)
})

/**
 * The scouting desk (detective scouting): each scout's one-line reasons on the
 * board, the splits, the war room's "Where we split" lines, the trip reports
 * from the World Juniors and the U18s, and the "Two years on" mail. Read from a
 * real class: every scout has watched the top 150, three scouts are sent to
 * tournaments, and the reveal is rendered for every pick of a real old class.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts \
 *     --no-file-parallelism -t "scouting desk"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — scouting desk', () => {
  it('measures the scouts\' words', async () => {
    const { buildPreDraftScene } = await import('../career/preDraftMeeting')
    const { revealMail } = await import('../career/scoutReveal')
    const { intlCalendar } = await import('../world/intlCalendar')
    const { data, source } = loadLeague()
    const c = new Career(data, SEED, data.league.teams[3]!) as any
    type T = { kind: string; text: string }
    const out: T[] = []
    // 1. Board reasons and splits: every scout has seen the top 150.
    const first = c.getDraftRankings()
    const pool: string[] = first.rankings.slice(0, 64).map((r: any) => r.playerId)
    const extra = Object.entries(first.fullRankById as Record<string, number>).filter(([, k]) => k <= 150).map(([id]) => id)
    const seen = [...new Set([...pool, ...extra])]
    c.scouting.scoutHistory = first.scoutBoards.map((b: any, i: number) => [b.scoutId, seen.filter((_, k) => (k + i) % 4 !== 0)])
    c.draftRankCache = null
    const ranks = c.getDraftRankings()
    // What one man's board reads like: the most times one line appears in it.
    let worstBoardRepeat = 0, boardRows = 0, worstBoardLine = ''
    for (const b of ranks.scoutBoards) {
      const n = new Map<string, number>()
      for (const r of b.rows) { if (!r.note) continue; out.push({ kind: 'board reason', text: r.note }); n.set(r.note, (n.get(r.note) ?? 0) + 1); boardRows++ }
      for (const [line, k] of n) if (k > worstBoardRepeat) { worstBoardRepeat = k; worstBoardLine = line }
    }
    const splitRows = ranks.scoutBoard.filter((r: any) => r.split)
    for (const r of splitRows) out.push({ kind: 'split line', text: `${r.split}.` })
    // 2. The war room argues every split (one scene per split, so each one is heard).
    for (const [i, r] of splitRows.entries()) {
      const hi = r.splits[0], lo = r.splits[r.splits.length - 1]
      const prospect = (k: number, over: any = {}) => ({ playerId: `x${k}`, name: `Kid Number${k}`, position: 'C', group: 'F', age: 18, club: 'London (OHL)', ourRank: k, consensusRank: k, seen: true, watchedBy: [], ...over })
      const board = Array.from({ length: 12 }, (_, k) => prospect(k + 1, k === 6 ? { playerId: r.playerId, name: r.name, ourRank: 7, consensusRank: r.consensusRank, split: { hi: { speakerId: 'as0', name: hi.scoutName, rank: hi.rank, reason: hi.reason || 'I like him.' }, lo: { speakerId: 'as1', name: lo.scoutName, rank: lo.rank, reason: lo.reason || 'Not for me.' }, readers: r.splits.length } } : {}))
      const scene = buildPreDraftScene({
        draftYear: 2026 + i, year: 2025 + i, day: 200,
        headScout: { id: 'hs', name: 'Hank Head', title: 'Head Scout' },
        areaScouts: [{ id: 'as0', name: hi.scoutName, title: 'Scout' }, { id: 'as1', name: lo.scoutName, title: 'Scout' }],
        agm: { id: 'agm', name: 'Andy Agm', title: 'AGM' }, coach: { id: 'hc', name: 'Carl Coach', title: 'Coach' },
        picks: [{ overall: 8, round: 1 }], lottery: null, board: board as any,
        depth: { F: 9, D: 6, G: 2 }, deficit: { F: 0, D: 0, G: 0 }, coachLean: 'F', slotValues: Array.from({ length: 96 }, (_, k) => 100 - k),
      })
      const item = scene.items.find((x: any) => x.title.startsWith('Where we split'))
      if (item) for (const l of [...item.intro, ...(item.replies ?? [])]) out.push({ kind: 'war room split', text: l.text })
    }
    // 3. Trips: two scouts to the World Juniors and one to the U18 Worlds.
    c.syncScoutRoster?.()
    const staff = c.userScoutStaff()
    if (staff[0]) c.bookScoutTrip(staff[0].id, 'worldJuniors')
    if (staff[1]) c.bookScoutTrip(staff[1].id, 'worldJuniors')
    if (staff[2]) c.bookScoutTrip(staff[2].id, 'u18Worlds')
    const before = c.news.length
    for (const e of intlCalendar(c.year).filter((x: any) => x.kind === 'worldJuniors' || x.kind === 'u18Worlds')) {
      c.tickInternational(e.selectionDay); c.tickInternational(e.startDay); c.tickInternational(e.finalDay)
    }
    for (const n of c.news.slice(0, c.news.length - before)) if (n.category === 'scouting') out.push({ kind: 'trip report', text: `${n.headline}. ${n.body}` })
    // 4. The reveal, for a real old class: our picks are every tenth pick.
    const year = c.year - 2
    const drafted = [...c.data.players.values()].filter((p: any) => p.draftYear === year && p.draftOverall !== undefined)
    const outcome: Map<string, number> = c.classOutcome(year)
    for (let k = 0; k < 8 && drafted.length > 0; k++) {
      const picks = drafted.filter((_: any, i: number) => i % 10 === k).slice(0, 3).map((p: any) => ({ name: p.name, overall: p.draftOverall, truthRank: outcome.get(p.id) ?? 1, classSize: outcome.size, takes: staff.slice(0, 2).map((m: any, j: number) => ({ scout: m.name, rank: Math.max(1, p.draftOverall + (j ? 9 : -6)) })) }))
      const m = revealMail({ year, key: `pa:${k}`, picks: k % 4 === 0 ? [] : picks, scouts: staff.slice(0, 3).map((m: any, j: number) => ({ scout: m.name, edge: [2.1, -1.4, 0.3][j] ?? null, n: 20 })) })
      out.push({ kind: 'reveal mail', text: `${m.headline}. ${m.body}` })
    }
    // Gates and repetition.
    const texts = out.map((t) => t.text)
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const x of sentences(t)) { const k = skeleton(x); const prev = sent.get(k); if (prev) prev.n++; else sent.set(k, { n: 1, sample: x }) }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const countRe = (re: RegExp): number => texts.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const words = texts.reduce((n, t) => n + (t.match(/\S+/g)?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: "the hands is"', countRe(/\b(?:hands|reads|blocker) (?:is|isn't|gets|gives)\b/)],
      ['em-dash', countRe(/—/)],
    ]
    const byKind = new Map<string, number>()
    for (const t of out) byKind.set(t.kind, (byKind.get(t.kind) ?? 0) + 1)
    const L: string[] = []
    L.push(`# Prose audit (scouting desk) — ${source} · seed ${SEED}`, '')
    L.push(`- texts read: **${out.length}**, words **${words}**`)
    L.push(`- sentences **${total}**, distinct skeletons **${sent.size}**, repetition index **${(total / Math.max(1, sent.size)).toFixed(2)}**`)
    L.push(`- one scout's board: the same line at most **${worstBoardRepeat}** times (${boardRows} rows with a line, over ${ranks.scoutBoards.length} boards of up to 64): "${worstBoardLine}"`, '')
    L.push('| kind | n |', '|---|---:|')
    for (const [k, n] of byKind) L.push(`| ${k} | ${n} |`)
    L.push('', '| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    L.push('', '## Most repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const v of [...sent.values()].sort((a, b) => b.n - a.n).slice(0, 20)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    L.push('', '## Samples', '')
    for (const k of byKind.keys()) for (const t of out.filter((x) => x.kind === k).slice(0, 6)) L.push(`- \`${k}\` ${t.text.replace(/\n+/g, ' ')}`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-scouting-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 30).join('\n'))
    expect(out.length).toBeGreaterThan(0)
    if (process.env.PA_STRICT) for (const [g, n] of gates) expect(n, g).toBe(0)
  }, 1_800_000)
})

/**
 * Meeting takes (docs/MEETINGS-VOICES.md): every pool rendered, a season of
 * the same dilemmas spoken with the room's rolling ledger, and, when the
 * sample harness has run, every line it built from a real career
 * (docs/autopilot/meetings-sample-all.json). Pure, seconds.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts --no-file-parallelism -t "meeting takes"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — meeting takes', () => {
  it('measures the staff takes', async () => {
    const { TAKE_POOLS } = await import('../career/meetingTakeLines')
    const { speakExchange } = await import('../career/meetingTakes')
    type T = { kind: string; text: string }
    const out: T[] = []
    // 1. Every variant, slots filled (coverage: tells, slots, dashes).
    const fill: Record<string, string> = { kid: 'Ogilvie', name: 'Kask', vet: 'Kask', to: 'Mats', only: 'Mats', tool: 'skating', gtool: 'his movement', goals: '34', games: 'nine', points: 'seven', Points: 'Seven', pub: '126th', pick: '118th', test: 'sprint', top: 'top 4', Top: 'Top 4', region: 'Sweden', group: 'defencemen', one: 'defenceman', count: 'three', Count: 'Three', value: '41', Value: '41', age: '20', pm: 'seven', callee: 'the Moreau kid', stat: 'one point in nine games', Stat: 'One point in nine games', where: 'the World Juniors in January', Where: 'The World Juniors in January', last: '31 points in 60 games', Last: '31 points in 60 games', now: '52 points in 58 games', Now: '52 points in 58 games', mins: '21', Mins: '21', team: 'London', league: 'OHL', mate: 'Petrie', other: 'Moreau', line: '31 points in 40 AHL games', Line: '31 points in 40 AHL games' }
    for (const [pool, vs] of Object.entries(TAKE_POOLS)) for (const v of vs) if (v.text) out.push({ kind: `pool ${pool}`, text: v.text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => fill[k] ?? `{${k}}`) })
    // The deadline-day room and desk (their own slots win over the shared ones above).
    const { DEADLINE_ROOM_POOLS } = await import('../career/deadlineRoomLines')
    const dl: Record<string, string> = { last: 'Kask', name: 'Oskar Kask', age: '31', Age: '31', value: 'three', Value: 'Three', pts: '42', Pts: '42', gp: '56', need: 'a top-four defenceman', Need: 'A top-four defenceman', gap: 'three points', Gap: 'Three points', left: '24', Left: '24', price: 'our 2027 first', Price: 'Our 2027 first', kid: 'Ogilvie', man: 'Moreau', years: 'four', Years: 'Four', cap: '$6.3 million', Cap: '$6.3 million', room: '$900,000', Room: '$900,000', points: '39', Points: '39', games: '58', ret: 'a 2026 first', Ret: 'A 2026 first', club: 'the Boston Ironsides', Club: 'The Boston Ironsides', rival: 'the Utah Canyoneers', Rival: 'The Utah Canyoneers', got: 'a 2027 second-round pick', Got: 'A 2027 second-round pick', gotPlain: '2027 second-round pick', offers: 'two offers', Offers: 'Two offers', stat: '7 points in 10 games', city: 'Boston', seller: 'the Boston Ironsides', Seller: 'The Boston Ironsides', buyer: 'the Utah Canyoneers', Buyer: 'The Utah Canyoneers', at: '9:30', ask: 'a first-round pick', Ask: 'A first-round pick', pos: 'winger', term: 'two years left', hurt: 'Leo Doyle', slot: 'on the third pair', have: 'five healthy defencemen', Have: 'Five healthy defencemen', lost: 'Mattson', n: 'eight', N: 'Eight', posn: 'defencemen', back: 'Jakob Holm', nth: 'third', Nth: 'Third', prices: 'a 2027 sixth and a 2028 fifth', Prices: 'A 2027 sixth and a 2028 fifth', add: 'a 2028 seventh-round pick', because: 'They want to get younger.', over: '$1.2 million', Over: '$1.2 million' }
    for (const [pool, vs] of Object.entries(DEADLINE_ROOM_POOLS)) for (const v of vs) out.push({ kind: `deadline ${pool}`, text: v.text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => dl[k] ?? fill[k] ?? `{${k}}`) })
    // Players on what you did, to your face and in the room (moodDesk.ts).
    const { COACH_ROOM_POOL, MOOD_TALK_POOL, ROOM_TRUST_POOL, ROOM_WORD_POOL, WORD_POOL } = await import('@engine/league/moodReactions')
    const md: Record<string, string> = { friend: 'Doyle', captain: 'Zorin', letter: 'A', coach: 'Virtanen', line: 'third line', mate: 'Rautio', date: 'Nov 17', who: 'Pavel Jaatinen', teller: 'Mason Whitaker', old: 'Sunnegård', up: 'Samu Grönvall', down: 'Finn Garrity', one: 'Pavel Jaatinen', two: 'Finn Garrity' }
    for (const [pool, vs] of Object.entries({ talk: MOOD_TALK_POOL, word: WORD_POOL, room: ROOM_WORD_POOL, trust: ROOM_TRUST_POOL, coach: COACH_ROOM_POOL })) for (const v of vs) for (const text of [v.text, v.text2]) if (text) out.push({ kind: `mood ${pool}`, text: text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => md[k] ?? `{${k}}`) })
    // The regular staff meeting.
    const { STAFF_ROOM_POOLS } = await import('../career/staffRoomLines')
    const sr: Record<string, string> = { last: 'Kask', man: 'Moss', spot: 'the second line', age: '21', n: 'seven', N: 'Seven', g: 'ten', m: 'forty', w: 'three', W: 'Three', x: '3.2', y: '2.1', Y: '2.1', d: 'fourteen', sv: 'eight eighty', Sv: 'Eight eighty', fix: 'his skating', build: 'his scoring', Build: 'His scoring', gap: 'three points', Gap: 'Three points', group: 'forwards', value: 'two', Value: 'Two', stat: '8 points in 10 games' }
    for (const [pool, vs] of Object.entries(STAFF_ROOM_POOLS)) for (const v of vs) out.push({ kind: `staff room ${pool}`, text: v.text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => sr[k] ?? `{${k}}`) })
    // The playoff meeting.
    const { PLAYOFF_ROOM_POOLS } = await import('../career/playoffRoomLines')
    const pr: Record<string, string> = { ...sr, opp: 'Dallas', to: 'the third line', hits: 'forty hits', g2: 'sixty games', value: 'eight points', g: '3', w: 'eight', two: 'Moss', star: 'Lind', chk: 'Berg, Kane and Holt', injury: 'a sprained ankle', min: '21 minutes', pts: '60 points', pts2: '51 points', spts: '58 points', fill: 'Moss', fpts: 'no points', fg: 'three games', k: '4', games: 'two more games', score: 'down 0-2', when: 'last round', When: 'Last round', did: 'keep Moss in net', want: 'keep Moss in net', Got: 'Moss stopped 86 of 93 shots', saves: '61 of 69 shots', since: 'April 2', gf: '46', tries: '311', from: 'the third line', x: '.921', y: '.904' }
    for (const [pool, vs] of Object.entries(PLAYOFF_ROOM_POOLS)) for (const v of vs) out.push({ kind: `playoff room ${pool}`, text: v.text.replace(/\{([a-zA-Z0-9]+)\}/g, (_m, k: string) => pr[k] ?? fill[k] ?? `{${k}}`) })
    // The scouts' room and the owner's.
    const { SCOUT_ROOM_POOLS } = await import('../career/scoutRoomLines')
    const { BOARD_ROOM_POOLS } = await import('../career/boardRoomLines')
    const rm: Record<string, string> = { ...sr, was: '40th', Was: '40th', now: '31st', last: 'Ogilvie', only: 'Mats', ours: '14th', Ours: '14th', book: '31st', Book: '31st', other: 'Moreau', money: '$8.2 million', Money: '$8.2 million', club: 'Boston', seller: 'Boston', group: 'defencemen', Group: 'Defencemen', hi: 'Lind', lo: 'Elkin', hr: '9th', lr: '30th', at: '16th overall', who: 'Mats Lind', wasRole: 'a third-line forward', nowRole: 'a second-line forward', NowRole: 'A second-line forward', to: 'Mats',
      rank: '9th', Rank: '9th', asked: '14th', Asked: '14th', before: '14th', paper: '17th', Paper: '17th', kid: 'Ogilvie', vet: 'Kask', name1: 'Dale', line: '40 points in 70 games', room: '$6.4M', over: '$3.0M', hit: '$7.0M', bar: '9th or better', when: 'October 7, 2026', When: 'October 7, 2026', said: 'the playoffs', Said: 'The playoffs' }
    for (const [pool, vs] of Object.entries({ ...SCOUT_ROOM_POOLS, ...BOARD_ROOM_POOLS })) for (const v of vs) out.push({ kind: `${pool.startsWith('BR_') ? 'board' : 'scout'} room ${pool}`, text: v.text.replace(/\{([a-zA-Z0-9]+)\}/g, (_m, k: string) => rm[k] ?? fill[k] ?? `{${k}}`) })
    // Scouts' clues, backing a kid, rivals on draft night, the payoff (docs/SCOUTING-FUN.md).
    const { CLUE_SAW_SKATER, CLUE_SAW_GOALIE, CLUE_SETTING, CLUE_UNSEEN } = await import('../career/scoutClues')
    const { BACK_POOL, GUY_GONE_POOL, RIVAL_POOL, PAYOFF_POOL } = await import('../career/myGuy')
    const { GM_VISIT_POOL } = await import('../career/gmVisits')
    const sf: Record<string, string> = { age: '18', league: 'SHL', ht: '6\'2"', wt: '176', n: 'three', N: 'Three', month: 'November', last: 'Ogilvie', name: 'Drew Ogilvie', his: '14th', His: '14th', book: '31st', club: 'the Boston Ironsides', at: '27th', At: '27th', when: 'Our next pick is the 41st.', scout: 'Mats Lind', have: '7', group: 'defencemen', year: '2027', now: 'He has 152 games in the league now, with Boston.', ours: 'Ivo Berg', oursAt: '22nd', round: 'the third round', night: 'Jan 10, 4–2 over Sudbury at home: 1 goal, 1 assist, 17 minutes', saw: 'He finishes his checks in the third the same as he does in the first.', gap: 'I haven\'t seen him on the road.' }
    for (const [pool, vs] of Object.entries({ saw: CLUE_SAW_SKATER, goalie: CLUE_SAW_GOALIE, setting: CLUE_SETTING, unseen: CLUE_UNSEEN, back: BACK_POOL, gone: GUY_GONE_POOL, rival: RIVAL_POOL, payoff: PAYOFF_POOL, visit: GM_VISIT_POOL })) for (const v of vs) for (const text of [v.text, v.text2]) if (text) out.push({ kind: `scouting ${pool}`, text: text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => sf[k] ?? `{${k}}`) })
    // Staff deals (docs/STAFF-CONTRACTS.md): his answers, the assistant GM's view, the two mails.
    const { STAFF_DEAL_POOLS } = await import('../career/staffDealLines')
    const sd: Record<string, string> = { ask: '$165,000', years: 'two years', Years: 'Two years', offered: 'one', N: 'Three', n: 'three', names: 'Mats Lind, Joel Pyke and Ana Ng', own: " You'll have to do mine yourself.", wanted: ' Boston called about Mats Lind.', left: 'Mats Lind', lines: 'Joel Pyke signs for two years at $425,000.', name: 'Mats Lind', club: 'Boston', job: 'scout', by: 'June 12, 2027' }
    for (const [pool, vs] of Object.entries(STAFF_DEAL_POOLS)) for (const v of vs) for (const text of [v.text, v.text2]) if (text) out.push({ kind: `staff deals ${pool}`, text: text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => sd[k] ?? `{${k}}`) })
    // 2. A season of meetings: 30 weekly huddles (call-up, cold forward, payoff) and a 10-item war room, one ledger.
    const sp = (id: string, name: string, role: any, demeanor: string) => ({ id, name, role, demeanor })
    const agm = sp('agm', 'Sue Hart', 'agm', 'pragmatic'), hc = sp('hc', 'Dale Ruck', 'headCoach', 'fiery'), ac = sp('ac', 'Joel Pyke', 'devCoach', 'motivator'), an = sp('an', 'Ana Ng', 'analytics', 'analytical')
    const hs = sp('hs', 'Paul Elkin', 'headScout', 'calm'), lind = sp('as0', 'Mats Lind', 'areaScout', 'fiery'), vay = sp('as1', 'Ilya Vaysfeld', 'areaScout', 'motivator')
    const avoid: string[] = []
    const season: T[] = []
    const say = (takes: any[], key: string, kind: string) => {
      const lines = speakExchange(takes, { key, avoid: new Set(avoid.slice(-48)) })
      avoid.push(...lines.flatMap((l) => l.ids))
      for (const l of lines) season.push({ kind, text: l.text })
    }
    const lenses = ['skating', 'compete', 'sense', 'size', 'skill'] as const
    for (let w = 0; w < 30; w++) {
      const kid = ['Rautanen', 'Ogilvie', 'Lind', 'Moreau', 'Kask'][w % 5]!
      say([
        { speaker: agm, stance: 'for', fact: { kind: 'farm', kid, points: 14 + w, games: 12 + w } },
        { speaker: hc, stance: 'against', fact: { kind: 'vetRole', vet: 'Nyberg', what: (['pk', 'blocks', 'hits'] as const)[w % 3], value: w % 3 === 0 ? 2.5 : 20 + w }, bias: { kind: 'vets' }, replyTo: 'agm', ...(w % 4 === 3 ? { callback: { callerId: 'agm', name: 'Luc Moreau', young: true, right: false, stat: '1 point in 9 games' } } : {}) },
        w % 2 ? { speaker: an, stance: 'for', fact: { kind: 'onIce', name: 'Nyberg', plusMinus: -(3 + (w % 6)), games: 20 + w }, bias: { kind: 'numbers' }, replyTo: 'hc' } : { speaker: ac, stance: 'for', fact: { kind: 'youth', kid, age: 19 + (w % 3) }, bias: { kind: 'kids' }, replyTo: 'hc' },
      ], `wk${w}:a`, 'huddle call-up')
      say([
        { speaker: an, stance: 'against', fact: { kind: 'onIce', name: 'Varga', plusMinus: -(2 + (w % 7)), games: 20 + w }, bias: { kind: 'numbers' } },
        { speaker: hc, stance: 'for', fact: { kind: 'form', name: 'Varga', points: 2 + (w % 4), games: 12 + w }, replyTo: 'an', bias: { kind: 'vets' } },
        { speaker: ac, stance: 'against', fact: { kind: 'form', name: 'Varga', points: 2 + (w % 4), games: 12 + w }, replyTo: 'hc' },
      ], `wk${w}:b`, 'huddle cold forward')
      if (w % 3 === 0) say([
        { speaker: agm, stance: 'for', fact: { kind: 'payoff', name: 'Owen Beck', young: false, stat: `${3 + w} points in ${6 + w} games`, callerId: 'agm', right: w % 2 === 0, backed: w % 4 < 2 } },
        { speaker: hc, stance: 'for', fact: { kind: 'payoff', name: 'Owen Beck', young: false, stat: `${3 + w} points in ${6 + w} games`, callerId: 'agm', right: w % 2 === 0, backed: w % 4 < 2 }, replyTo: 'agm' },
      ], `wk${w}:c`, 'payoff')
    }
    for (let i = 0; i < 10; i++) {
      const lens = lenses[i % 5]!
      say([
        { speaker: lind, stance: 'for', fact: { kind: 'eye', kid: `Kid${i}`, lens, read: 'love+', goalie: i === 7 }, bias: { kind: 'eye', lens } },
        { speaker: vay, stance: 'against', fact: { kind: 'eye', kid: `Kid${i}`, lens: lenses[(i + 2) % 5]!, read: i % 2 ? 'doubt+' : 'love-', goalie: i === 7 }, replyTo: 'as0' },
        i % 2 ? { speaker: hs, stance: 'against', fact: { kind: 'thin', kid: `Kid${i}`, onlyScout: 'Mats Lind' }, replyTo: 'as0' } : { speaker: hs, stance: 'for', fact: { kind: 'lists', kid: `Kid${i}`, publicRank: 90 + i, pick: 80 + i }, replyTo: 'as1' },
      ], `wr${i}`, 'war room')
    }
    out.push(...season)
    // 3. The real career's lines, when the sample harness has run.
    const realPath = join(process.cwd(), 'docs', 'autopilot', 'meetings-sample-all.json')
    const real: T[] = existsSync(realPath) ? (JSON.parse(readFileSync(realPath, 'utf8')) as Array<{ kind: string; lines: Array<{ text: string }> }>).flatMap((e) => e.lines.map((l) => ({ kind: `career: ${e.kind}`, text: l.text }))) : []
    out.push(...real)
    const measure = (xs: T[]) => {
      const sent = new Map<string, { n: number; sample: string }>()
      for (const t of xs) for (const x of sentences(t.text)) { const k = skeleton(x); const prev = sent.get(k); if (prev) prev.n++; else sent.set(k, { n: 1, sample: x }) }
      const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
      return { sent, total }
    }
    const texts = out.map((t) => t.text)
    const countRe = (xs: string[], re: RegExp): number => xs.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(texts, re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(texts, /\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(texts, /\bundefined\b|\bNaN\b|\[object/)],
      ['bug: plural ("one games")', countRe(texts, /\b(?:one|a|1) (?:games|points|goals|minutes)\b/)],
      ['raw rating / percentage', countRe(texts, /\boverall\b|\brating\b|%/)],
      ['cut-off (em-dash)', countRe(texts, /—/)],
    ]
    const ms = measure(season), mr = measure(real)
    const L: string[] = []
    L.push(`# Prose audit (meeting takes)`, '')
    L.push(`- pool variants rendered: **${out.length - season.length - real.length}**`)
    L.push(`- a synthetic season (30 huddles x 2 dilemmas, 10 payoffs, a 10-item war room, one rolling ledger): **${season.length}** lines, sentences **${ms.total}**, distinct skeletons **${ms.sent.size}**, repetition index **${(ms.total / Math.max(1, ms.sent.size)).toFixed(2)}**`)
    L.push(`- the real career (meetings-sample-all.json): **${real.length}** lines, sentences **${mr.total}**, distinct skeletons **${mr.sent.size}**, repetition index **${(mr.total / Math.max(1, mr.sent.size)).toFixed(2)}**`, '')
    L.push('| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    // Lines the room flagged as too frequent (cap ~4 a season).
    const watched = ["I'm telling you, he—", "That's crazy."]
    L.push('', `- watched lines, synthetic season: ${watched.map((w) => `"${w}" ${season.filter((t) => t.text.includes(w)).length}`).join(', ')}`)
    L.push('', '## Most repeated sentences, synthetic season (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const v of [...ms.sent.values()].sort((a, b) => b.n - a.n).slice(0, 15)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    L.push('', '## Most repeated sentences, real career', '', '| n | sentence |', '|---:|---|')
    for (const v of [...mr.sent.values()].sort((a, b) => b.n - a.n).slice(0, 15)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-meetings-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.join('\n'))
    expect(season.length).toBeGreaterThan(0)
    if (process.env.PA_STRICT) for (const [g, n] of gates) if (!g.startsWith('cut-off')) expect(n, g).toBe(0)
  }, 600_000)
})

/**
 * Stories in the numbers (docs/STORIES-IN-NUMBERS-DESIGN.md): every variant with its slots filled, and what a real career
 * said, off the desk the measuring tape writes (PA_NUMBERS=<...-desk.json>). Pure, seconds.
 *
 *   PA_RUN=1 PA_NUMBERS=<desk.json> npx vitest run src/engine/story/proseAudit.harness.test.ts -t "numbers"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — numbers', () => {
  it('measures the column, the reports and the Wrapped lines', async () => {
    const w = await import('./numbers/words')
    const r = await import('./numbers/reportWords')
    const fill = (t: string): string => t.replace(/\{([a-zA-Z0-9]+)\}/g, (_m, k: string) => (/^(name|last|best|w|l|a|b|other|man)$/.test(k) ? 'Kask' : /^(role)$/.test(k) ? 'forward' : /^(club|clubShort|city|winner|loser|part)/i.test(k) ? 'Boston' : '12'))
    const both = (kind: string, vs: ReadonlyArray<{ text: string; text2?: string }>): Array<{ kind: string; text: string }> => vs.flatMap((v) => [v.text, v.text2 ?? ''].filter(Boolean).map((t) => ({ kind, text: fill(t) })))
    const pools = Object.entries({ public: w.NUMBERS_PUBLIC, staff: w.NUMBERS_STAFF, wrapped: w.NUMBERS_WRAPPED, report: r.REPORT_POOLS, open: { ...r.REPORT_OPEN, goalie: r.REPORT_OPEN_GOALIE, thin: r.REPORT_THIN }, verdict: r.REPORT_VERDICT, call: r.REPORT_CALL })
      .flatMap(([k, p]) => Object.entries(p as unknown as Record<string, ReadonlyArray<{ text: string; text2?: string }>>).flatMap(([key, vs]) => both(`${k} ${key}`, vs)))
    const said: Array<{ kind: string; text: string }> = []
    if (process.env.PA_NUMBERS) {
      type F = { headline: string; body: string }
      const d = JSON.parse(readFileSync(process.env.PA_NUMBERS, 'utf8')) as { posts: Array<{ body: string }>; hubs: Array<{ live: F[] }>; desk: { reports: Array<{ opener: string; sections: F[]; call?: { text: string } }> }; wraps: F[][] }
      for (const p of d.posts) said.push({ kind: 'column', text: p.body })
      for (const x of d.desk.reports) said.push({ kind: 'reports', text: [x.opener, ...x.sections.map((q) => `${q.headline.replace(/[.!?]?$/, '.')} ${q.body}`), x.call?.text ?? ''].join(' ') })
      // A finding stays up while it holds: count each once, as he reads it.
      for (const t of new Set(d.hubs.flatMap((h) => h.live.map((f) => `${f.headline.replace(/[.!?]?$/, '.')} ${f.body}`)))) said.push({ kind: 'findings', text: t })
      for (const f of d.wraps.flat()) said.push({ kind: 'wrapped', text: `${f.headline.replace(/[.!?]?$/, '.')} ${f.body}` })
    }
    const all = [...pools, ...said].map((x) => x.text)
    const hit = (re: RegExp): string[] => all.filter((t) => re.test(t))
    const gates: Array<[string, string[]]> = [
      ...BANNED_TELLS.map(([l, re]) => [`tell: ${l}`, hit(re)] as [string, string[]]),
      ['unfilled slot, undefined or NaN', hit(/\{[a-zA-Z.]+\}|\bundefined\b|\bNaN\b/)], ['em dash', hit(/\u2014/)], ['hidden scale', hit(/\boverall\b|\brating\b|\bpotential\b/i)],
      ['"1 goals"', hit(/(?<![\d.,-])1 (?:games|points|goals)\b/)],
    ]
    const L = ['# Prose audit (stories in the numbers)', '']
    for (const [g, xs] of gates) L.push(`- ${g}: ${xs.length}${xs.length ? `  e.g. ${xs[0]}` : ''}`)
    L.push(`- variants ${pools.length}`)
    for (const kind of new Set(said.map((x) => x.kind))) {
      const sent = new Map<string, { n: number; sample: string }>()
      const mine = said.filter((x) => x.kind === kind)
      for (const t of mine) for (const x of sentences(t.text)) { const k = skeleton(x); const e = sent.get(k); if (e) e.n++; else sent.set(k, { n: 1, sample: x }) }
      const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
      L.push(`- ${kind}: ${mine.length} pieces, ${total} sentences, repetition index ${(total / Math.max(1, sent.size)).toFixed(2)}; most: ${[...sent.values()].sort((a, b) => b.n - a.n).slice(0, 4).map((v) => `${v.n}x "${v.sample}"`).join(' | ')}`)
    }
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-numbers-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    for (const [g, xs] of gates) expect(xs, g).toEqual([])
  })
})

describe.skipIf(!process.env.PA_RUN)('prose audit', () => {
  it(`measures repetition across ${SEASONS} season(s)`, () => {
    const { data, source } = loadLeague()
    const teamIdx = Math.min(3, data.league.teams.length - 1)
    const career = new Career(data, SEED, data.league.teams[teamIdx]!)
    career.startAtOffseason()

    type Beat = {
      cat: string; head: string; body: string; year: number; day: number; phase: string
      channel?: string; salience?: number; rare?: boolean
      reach?: string; src?: string
    }
    const beats: Beat[] = []
    const self = career as unknown as {
      pushNews: (...a: unknown[]) => unknown
      curatedInboxNews: () => Array<{ id: string; headline: string; body: string; category: string; salience?: number; rare?: boolean; channel?: string; reach?: string }>
      year: number
      currentDay: number
      phase: string
      standings: Map<unknown, { gamesPlayed: number }>
    }
    const orig = self.pushNews.bind(career)
    self.pushNews = (...a: unknown[]) => {
      const refs = (a[3] ?? {}) as { channel?: string; salience?: number; rare?: boolean; reach?: string }
      beats.push({
        cat: String(a[0] ?? ''),
        head: String(a[1] ?? ''),
        body: String(a[2] ?? ''),
        year: self.year,
        day: self.currentDay,
        phase: self.phase,
        ...(refs.channel !== undefined ? { channel: refs.channel } : {}),
        ...(refs.salience !== undefined ? { salience: refs.salience } : {}),
        ...(refs.rare !== undefined ? { rare: refs.rare } : {}),
        ...(refs.reach !== undefined ? { reach: refs.reach } : {}),
        // Which line of the engine wrote it (only when the dump is asked for).
        ...(process.env.PA_DUMP ? { src: (new Error().stack ?? '').split('\n').slice(2, 7).map((l) => l.match(/([\w.]+\.ts:\d+)/)?.[1] ?? '').filter(Boolean).join(' < ') } : {}),
      })
      return orig(...a)
    }

    // What actually reaches the GM's desk: the same curated list the Inbox
    // screen draws. Sampled as the run goes (the raw list is capped and
    // evicts), unioned by id.
    const inbox = new Map<string, { headline: string; body: string; category: string; salience?: number; rare?: boolean; channel?: string; reach?: string }>()
    /** Every scene put on the desk, answered or not (the gap rule is about raising). */
    const raisedScenes = new Map<string, { id: string; year: number; day: number }>()
    const sampleInbox = (): void => {
      for (const n of self.curatedInboxNews()) {
        if (!inbox.has(n.id)) inbox.set(n.id, n)
      }
      for (const i of (career as unknown as { interactions: Array<{ id: string; scene?: boolean; year: number; day: number }> }).interactions) {
        if (i.scene) raisedScenes.set(i.id, { id: i.id, year: i.year, day: i.day })
      }
    }

    // Anything written BEFORE a single game is played can only be asserting
    // facts the save does not have. Capture that window separately (A2).
    const preGame = new Set<number>()
    let gamesSeen = 0
    const markPreGame = () => {
      gamesSeen = [...self.standings.values()].reduce((n, s) => n + s.gamesPlayed, 0)
      if (gamesSeen === 0) for (let i = 0; i < beats.length; i++) preGame.add(i)
    }
    markPreGame()

    const trace = runAutopilot(career, {
      seasons: SEASONS,
      source,
      onEvent: () => {
        if (gamesSeen === 0) markPreGame()
        sampleInbox()
      },
    })
    const played = Math.max(1, trace.meta.seasonsPlayed)

    // The public numbers column goes to the Feed without pushNews. PA_NO_NUMBERS=1 leaves it out, for the comparison.
    if (!process.env.PA_NO_NUMBERS) {
      for (const n of (career as unknown as { feedPosts: Array<{ body: string; numbersId?: string; year: number; day: number }> }).feedPosts) {
        if (n.numbersId) beats.push({ cat: 'league', head: '', body: n.body, year: n.year, day: n.day, phase: 'regularSeason', channel: 'feed' })
      }
    }

    /* -- repetition tables -- */
    const sentCount = new Map<string, { n: number; sample: string; data: boolean; byYear: Map<number, number> }>()
    const gramCount = new Map<string, number>()
    let totalSentences = 0
    for (const b of beats) {
      for (const raw of sentences(`${b.head}. ${b.body}`)) {
        totalSentences++
        const k = skeleton(raw)
        const prev = sentCount.get(k)
        if (prev) prev.n++
        else sentCount.set(k, { n: 1, sample: raw, data: isDataLine(raw), byYear: new Map() })
        const e = sentCount.get(k)!
        e.byYear.set(b.year, (e.byYear.get(b.year) ?? 0) + 1)
        const words = k.split(' ').filter(Boolean)
        for (const g of ngrams(words, 5)) gramCount.set(g, (gramCount.get(g) ?? 0) + 1)
      }
    }
    const distinct = sentCount.size
    const topSent = [...sentCount].sort((a, b) => b[1].n - a[1].n).slice(0, 30)
    const topGram = [...gramCount].sort((a, b) => b[1] - a[1]).slice(0, 30)

    // Frequency of the phrases the playtest called out by name.
    const WATCH = ['the board', 'BREAKING', 'intrigue', 'closing in on', 'the room', 'road map']
    const watchCounts = WATCH.map((w) => {
      const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
      let n = 0
      for (const b of beats) n += (`${b.head} ${b.body}`.match(re) ?? []).length
      return [w, n] as const
    })

    sampleInbox()
    // PA_DUMP=<file>: every beat and every inbox item as JSON, to read the way a
    // player would and to trace a repeated line to the code that wrote it.
    if (process.env.PA_DUMP) writeFileSync(process.env.PA_DUMP, JSON.stringify({ beats, inbox: [...inbox.values()] }))
    const byCat = new Map<string, number>()
    for (const b of beats) byCat.set(b.cat, (byCat.get(b.cat) ?? 0) + 1)

    // A7/A8: how loud is the inbox, and how often does BREAKING mean anything?
    const inboxItems = [...inbox.values()]
    // Measured with the SHIPPED predicate, not a copy of it — the point of the
    // number is to track what the player actually sees.
    const breaking = inboxItems.filter((n) => isBreakingNews(n as Parameters<typeof isBreakingNews>[0]))
    const inboxSent = new Map<string, number>()
    for (const n of inboxItems) {
      for (const raw of sentences(`${n.headline}. ${n.body}`)) {
        const k = skeleton(raw)
        inboxSent.set(k, (inboxSent.get(k) ?? 0) + 1)
      }
    }
    const topInbox = [...inboxSent].sort((a, b) => b[1] - a[1]).slice(0, 20)
    const inboxByCat = new Map<string, number>()
    for (const n of inboxItems) inboxByCat.set(n.category, (inboxByCat.get(n.category) ?? 0) + 1)

    const L: string[] = []
    L.push(`# Prose audit — ${source} · seed ${SEED} · ${played} season(s)`, '')
    L.push(`- beats written: **${beats.length}** (${(beats.length / played).toFixed(0)}/season)`)
    L.push(`- sentences: **${totalSentences}**, distinct skeletons: **${distinct}**`)
    L.push(
      `- **repetition index** (sentences per distinct skeleton): **${(totalSentences / Math.max(1, distinct)).toFixed(2)}**`
    )
    L.push(`- beats written before a single game was played: **${preGame.size}**`, '')

    L.push('## The inbox itself (what reaches the GM)', '')
    L.push(`- items delivered: **${inboxItems.length}** (${(inboxItems.length / played).toFixed(0)}/season, ~${(inboxItems.length / played / 200).toFixed(1)}/day)`)
    L.push(`- tagged BREAKING: **${breaking.length}** (${((100 * breaking.length) / Math.max(1, inboxItems.length)).toFixed(1)}% of the inbox, ${(breaking.length / played).toFixed(0)}/season)`)
    L.push(`- BREAKING that are social posts: **${breaking.filter((n) => n.channel === 'feed').length}**`)
    L.push(`- inbox items tagged ambient (should be 0 — they never reach the desk): **${inboxItems.filter((n) => n.reach === 'ambient').length}**`, '')
    L.push('| inbox category | n |', '|---|---:|')
    for (const [c, n] of [...inboxByCat].sort((a, b) => b[1] - a[1])) L.push(`| ${c} | ${n} |`)
    L.push('', '### Most repeated sentences IN THE INBOX', '', '| n | sentence |', '|---:|---|')
    for (const [k, n] of topInbox) L.push(`| ${n} | ${k.replace(/\|/g, '\|').slice(0, 150)} |`)
    L.push('', '### A sample of what carries the BREAKING tag', '')
    for (const n of breaking.slice(0, 25)) L.push(`- (${n.salience ?? '—'}${n.rare ? ', rare' : ''}) **${n.headline}**`)

    L.push('', '## Beats by category', '', '| category | n |', '|---|---:|')
    for (const [c, n] of [...byCat].sort((a, b) => b[1] - a[1])) L.push(`| ${c} | ${n} |`)

    L.push('', '## Watchwords', '', '| phrase | uses |', '|---|---:|')
    for (const [w, n] of watchCounts) L.push(`| \`${w}\` | ${n} |`)

    // The game-writing skill's gates (§2, §4): banned AI tells, the house-style
    // tells the 2026-10 audit found, mechanical bugs, and em-dash density.
    const allText = beats.map((b) => `${b.head}\n${b.body}`)
    const words = allText.reduce((n, t) => n + (t.match(/\S+/g)?.length ?? 0), 0)
    const dashes = allText.reduce((n, t) => n + (t.match(/—/g)?.length ?? 0), 0)
    const dashDensity = (100 * dashes) / Math.max(1, words)
    const countRe = (re: RegExp): number => allText.reduce((n, t) => n + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: doubled word (Omsk Omsk)', countRe(/\b([A-Z][a-z]{2,}) \1\b/)],
      ['bug: a/an before 8, 11, 18, A', countRe(/\b[Aa] (?:8\d*|11|18|A[+-]?)(?=[\s\-.,])/)],
      ['bug: "1 points"-style plural', countRe(/(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks)\b/)],
      ['bug: "@handle" headline', beats.filter((b) => /^@\w+$/.test(b.head.trim())).length],
    ]
    L.push('', '## Writing gates (game-writing skill)', '')
    L.push(`- words: **${words}**, em-dashes: **${dashes}**, **${dashDensity.toFixed(2)} per 100 words** (target < 0.3)`, '')
    L.push('| gate | hits |', '|---|---:|')
    for (const [g, n] of gates) L.push(`| ${g} | ${n} |`)
    // The first offending line per non-zero gate, so a hit can be traced.
    const sampleOf = (re: RegExp): string | undefined => allText.map((t) => t.match(new RegExp(`.{0,60}(?:${re.source}).{0,40}`, re.flags.replace('g', '')))?.[0]).find(Boolean)
    for (const [label, re] of [...BANNED_TELLS, ['bug: plural', /(?<![\d.,])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks)\b/] as [string, RegExp]]) {
      const hit = sampleOf(re)
      if (hit) L.push(`- ${label}: \`${hit.replace(/\s+/g, ' ')}\``)
    }

    // Per-season counts (the story design's gate: no prose shape above 8 a
    // season). Data is what DATA_LAYOUTS names; everything else is prose.
    const years = [...new Set(beats.map((b) => b.year))].sort((a, b) => a - b)
    const isData = (k: string): boolean => sentCount.get(k)?.data === true
    // The rule before 2026-12-21, kept so the old number stays comparable.
    const wasData = (k: string): boolean => (k.match(/[a-z]{3,}/g) ?? []).length < 3
    const maxPerSeason = (v: { byYear: Map<number, number> }): number => Math.max(0, ...v.byYear.values())
    const proseOver8 = [...sentCount].filter(([k, v]) => !isData(k) && maxPerSeason(v) > 8)
    const split = (data: boolean): string => {
      const xs = [...sentCount.values()].filter((v) => v.data === data)
      const n = xs.reduce((a, v) => a + v.n, 0)
      return `${n} sentences, ${xs.length} distinct, index ${(n / Math.max(1, xs.length)).toFixed(2)}`
    }
    L.push('', `- prose shapes above 8 in any one season: **${proseOver8.length}** (by the rule before 2026-12-21, "under three words is data": ${[...sentCount].filter(([k, v]) => !wasData(k) && maxPerSeason(v) > 8).length})`)
    L.push(`- prose only: **${split(false)}**`, `- data only (scores, standings rows, ledger lines): ${split(true)}`)
    L.push('', '## Top repeated sentences (names/numbers masked)', '', `| n | per season (${years.join(', ')}) | kind | sentence |`, '|---:|---|---|---|')
    for (const [k, v] of topSent) L.push(`| ${v.n} | ${years.map((y) => v.byYear.get(y) ?? 0).join(' / ')} | ${isData(k) ? 'data' : 'prose'} | ${v.sample.replace(/\|/g, '\\|').slice(0, 160)} |`)
    const topProse = [...sentCount].filter(([k]) => !isData(k)).sort((a, b) => maxPerSeason(b[1]) - maxPerSeason(a[1])).slice(0, 60)
    L.push('', '## Top prose shapes by worst season', '', `| max/season | total | sentence |`, '|---:|---:|---|')
    for (const [, v] of topProse) L.push(`| ${maxPerSeason(v)} | ${v.n} | ${v.sample.replace(/\|/g, '\\|').slice(0, 160)} |`)

    // Decision scenes (docs/STORY-ALIVE-DESIGN.md pillar 2): how often, how
    // varied, and how far apart. Read from the save's own records.
    const decMem = (career as unknown as { decisionMemory?: Array<{ eventId: string; optionId: string; year: number; day: number; raisedDay?: number }> }).decisionMemory ?? []
    const dec = decMem.map((m) => ({ variantId: m.eventId, year: m.year, day: m.raisedDay ?? m.day }))
    const byEv = new Map<string, number>()
    for (const u of dec) byEv.set(u.variantId, (byEv.get(u.variantId) ?? 0) + 1)
    const perYear = new Map<number, number[]>()
    for (const u of dec) perYear.set(u.year, [...(perYear.get(u.year) ?? []), u.day])
    L.push('', '## Decision scenes', '', `- scenes answered: **${dec.length}** (${(dec.length / played).toFixed(1)}/season), distinct: **${byEv.size}**, answered by the AGM: **${decMem.filter((m) => m.optionId === 'agm').length}**`)
    for (const [y, days] of [...perYear].sort((a, b) => a[0] - b[0])) {
      const ds = [...days].sort((a, b) => a - b)
      const gaps = ds.slice(1).map((d, i) => d - ds[i]!)
      L.push(`- ${y}: ${ds.length} scenes, shortest gap ${gaps.length ? Math.min(...gaps) : '—'} days`)
    }
    // The rematch, arrival and elimination scenes are raised at one moment and
    // skip the ten-day clock; they still owe a week to whatever came before.
    const raisedByYear = new Map<number, number[]>()
    for (const r of raisedScenes.values()) raisedByYear.set(r.year, [...(raisedByYear.get(r.year) ?? []), r.day])
    L.push('', `- scenes raised: **${raisedScenes.size}**`)
    for (const [y, days] of [...raisedByYear].sort((a, b) => a[0] - b[0])) {
      const ds = [...days].sort((a, b) => a - b)
      L.push(`- ${y} raised on days ${ds.join(', ')}: shortest gap ${ds.length > 1 ? Math.min(...ds.slice(1).map((d, i) => d - ds[i]!)) : '—'} days`)
    }
    L.push('', '| event | n |', '|---|---:|')
    for (const [id, n] of [...byEv].sort((a, b) => b[1] - a[1])) L.push(`| ${id} | ${n} |`)

    L.push('', '## Top repeated 5-grams', '', '| n | phrase |', '|---:|---|')
    for (const [g, n] of topGram) L.push(`| ${n} | ${g.replace(/\|/g, '\\|')} |`)

    if (preGame.size > 0) {
      L.push('', '## Written before any game was played (suspect by construction)', '')
      for (const i of [...preGame].slice(0, 60)) {
        const b = beats[i]!
        L.push(`- \`${b.cat}\` **${b.head}** — ${b.body.replace(/\n/g, ' ').slice(0, 220)}`)
      }
    }

    const report = L.join('\n') + '\n'
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-${process.env.PA_TAG ?? 'latest'}.md`), report)
    console.log('\n' + L.slice(0, 90).join('\n'))

    expect(beats.length).toBeGreaterThan(0)
    // PA_STRICT=1 turns the writing gates into a pass/fail: no mechanical bug,
    // no banned tell, and em-dash density under the skill's 0.3 per 100 words.
    if (process.env.PA_STRICT) {
      for (const [g, n] of gates) expect(n, g).toBe(0)
      expect(dashDensity).toBeLessThan(0.3)
    }
  }, 3_600_000)
})

/**
 * EVERY SCREEN, one season: the autopilot plays the year and this reads the words the screens are handed as it goes (Home,
 * meetings, calls, scenes, deadline day, the playoff room, lists, scouting, the draft room, staff deals, prospects' choices,
 * GM visits, delegation, the soul layer, player profiles). The inbox audit above only sees what goes through pushNews; most
 * of the newer writing is view text and never does. Every distinct line is written to a file to be READ, with where and when
 * it stood, and the same gates run over it.
 *
 *   PA_RUN=1 PA_TAG=x PA_OUT=<folder> PA_DB=<database.json|none> npx vitest run src/engine/story/proseAudit.harness.test.ts -t "every screen"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — every screen', () => {
  it('collects what the screens say across a season', () => {
    const { data, source } = loadLeague()
    const career = new Career(data, SEED, data.league.teams[Math.min(3, data.league.teams.length - 1)]!)
    career.startAtOffseason()
    type Line = { view: string; path: string; text: string; year: number; day: number; n: number }
    const lines = new Map<string, Line>()
    const failed = new Map<string, string>()
    const c = career as unknown as Record<string, (...a: unknown[]) => unknown> & { year: number; currentDay: number }
    const walk = (view: string, path: string, x: unknown, depth: number): void => {
      if (depth > 9 || x === null || x === undefined) return
      if (typeof x === 'string') {
        // Words a person reads, not ids, dates or chips: three lower-case words or more.
        if (x.length < 18 || (x.match(/(?:^|[\s"'(])[a-z][a-z'’]+/g)?.length ?? 0) < 3) return
        const key = `${view}|${path}|${x}`
        const had = lines.get(key)
        if (had) had.n++
        else lines.set(key, { view, path, text: x, year: c.year, day: c.currentDay, n: 1 })
        return
      }
      if (Array.isArray(x)) { for (const v of x) walk(view, `${path}[]`, v, depth + 1); return }
      if (x instanceof Map) { for (const v of x.values()) walk(view, `${path}{}`, v, depth + 1); return }
      if (typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(view, path ? `${path}.${k}` : k, v, depth + 1)
    }
    const read = (view: string, ...args: unknown[]): void => {
      if (typeof c[view] !== 'function') { failed.set(view, 'no such view'); return }
      try { walk(view, '', c[view]!(...args), 0) } catch (e) { failed.set(view, (e as Error).message) }
    }
    const DAILY = ['getDashboard', 'getStaffMeeting', 'getBoardMeeting', 'getPreDraftMeeting', 'getScoutMeeting', 'getDeadlineDay', 'getInbox', 'getFeed', 'getPostgameReceipt',
      'getPressConference', 'getOpeningNight', 'getOffseason', 'getSeasonReview', 'getOwnerRequest', 'getAgenda', 'getMedical', 'getWrappedPending', 'getMatchDayPreview']
    const WEEKLY = ['getBeat', 'getStorylines', 'getScouting', 'getStaffDeals', 'getStaffMarket', 'getDelegation', 'getWatching', 'getProspectSystem', 'getDevelopment', 'getLockerRoom',
      'getClubInfo', 'getBoard', 'getClubDirection', 'getMentorships', 'getGMProfile', 'getNumbersHub', 'getDataAnalyst', 'getReport', 'getRoleBoard', 'getLeadership', 'getFanbase',
      'getSponsors', 'getStaffMeetingSummary', 'getRivalries', 'getTentpoles', 'getPractice', 'getTactics', 'getRosterPlan', 'getFaHub', 'getCombine', 'getDevCamp', 'getTrainingCamp',
      'getGMRelationships', 'getMediaCircuit', 'getLeagueWire', 'getOfficeView', 'getHistory', 'getLeagueTalks', 'getWarRoom', 'getPlayoffs', 'getInternational', 'getSquad', 'getSquadPlanner', 'getRfaBoard']
    let step = 0
    let seen = ''
    runAutopilot(career, {
      seasons: SEASONS,
      source,
      onStep: () => {
        step++
        for (const v of DAILY) read(v)
        const week = `${c.year}|${career.seasonPhase}|${Math.floor(c.currentDay / 7)}|${career.seasonPhase === 'offseason' ? Math.floor(step / 7) : ''}`
        if (week === seen) return
        seen = week
        for (const v of WEEKLY) read(v)
        const squad = career.getSquad().rows
        // Our men in turn, a few of theirs, and kids off the draft board: profiles carry the biography and the scouts' words.
        const others = [...data.players.values()].filter((p) => p.retiredYear === undefined)
        const kids = others.filter((p) => p.age <= 18)
        const pick = <T,>(xs: readonly T[], k: number): T[] => xs.length ? Array.from({ length: Math.min(k, xs.length) }, (_, i) => xs[(step * 7 + i * 131) % xs.length]!) : []
        for (const p of pick(squad, 6)) read('getPlayer', p.playerId)
        for (const p of [...pick(others, 4), ...pick(kids, 4)]) read('getPlayer', p.id as string)
        for (const s of pick(career.getScouting().scouts as unknown as Array<{ id: string }>, 1)) read('getScoutProfile', s.id)
      },
    })
    const all = [...lines.values()]
    const texts = all.map((l) => l.text)
    const hits = (re: RegExp): Line[] => all.filter((l) => new RegExp(re.source, re.flags.replace('g', '')).test(l.text))
    const gates: Array<[string, Line[]]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, hits(re)] as [string, Line[]]),
      ['bug: unfilled {slot}', hits(/\{[a-zA-Z.]+\}/)],
      ['bug: undefined / NaN', hits(/\bundefined\b|\bNaN\b|\[object/)],
      ['bug: a/an before 8, 11, 18, A', hits(/\b[Aa] (?:8\d*|11|18|A[+-]?)(?=[\s\-.,])/)],
      ['bug: "1 points"-style plural', hits(/(?<![\d.,–-])\b1 (?:points|goals|games|assists|wins|seasons|days|weeks|years|picks|men)\b/)],
      ['raw rating in words', hits(/\bhe is an? \d{2}\b|\boverall \d{2}\b|\b\d{2} overall\b|\b\d{2} OVR\b/i)],
    ]
    const byView = new Map<string, number>()
    for (const l of all) byView.set(l.view, (byView.get(l.view) ?? 0) + 1)
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const x of sentences(t)) { const k = skeleton(x); const p = sent.get(k); if (p) p.n++; else sent.set(k, { n: 1, sample: x }) }
    const total = [...sent.values()].reduce((n, v) => n + v.n, 0)
    const L = [`# Prose audit (every screen) — ${source} · seed ${SEED} · ${SEASONS} season(s)`, '',
      `- distinct lines: **${all.length}**, sentences **${total}**, distinct skeletons **${sent.size}**, repetition index **${(total / Math.max(1, sent.size)).toFixed(2)}**`,
      ...(failed.size ? [`- views that threw: ${[...failed].map(([v, m]) => `${v} (${m})`).join(', ')}`] : []), '', '| gate | hits | first |', '|---|---:|---|']
    for (const [g, xs] of gates) L.push(`| ${g} | ${xs.length} | ${xs[0] ? `${xs[0].view} ${xs[0].path}: ${xs[0].text.slice(0, 160).replace(/[|\n]/g, ' ')}` : ''} |`)
    L.push('', '| view | lines |', '|---|---:|')
    for (const [v, n] of [...byView].sort((a, b) => b[1] - a[1])) L.push(`| ${v} | ${n} |`)
    L.push('', '## Most repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const v of [...sent.values()].sort((a, b) => b.n - a.n).slice(0, 40)) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-screens-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    writeFileSync(join(OUT, `prose-audit-screens-${process.env.PA_TAG ?? 'latest'}.json`), JSON.stringify(all))
    console.log('\n' + L.slice(0, 70).join('\n'))
    expect(all.length).toBeGreaterThan(0)
  }, 3_600_000)
})

/**
 * EVERY CAREER: the biography of every man in the league, and the Hall plaque text of the big careers. Same gates, plus
 * the ones a life story breaks: a boast about nothing, a season count across a missing year, one sentence on everybody.
 *
 *   PA_RUN=1 PA_TAG=x PA_OUT=<folder> PA_DB=<database.json|none> [PA_SAVE=<save.json>] npx vitest run src/engine/story/proseAudit.harness.test.ts -t "every career"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — every career', () => {
  it('reads the biographies', async () => {
    let career: Career
    let source: string
    if (process.env.PA_SAVE) {
      const { gunzipSync } = await import('node:zlib')
      const raw = JSON.parse(gunzipSync(readFileSync(process.env.PA_SAVE)).toString()) as { snapshot?: unknown }
      career = Career.fromSnapshot((raw.snapshot ?? raw) as Parameters<typeof Career.fromSnapshot>[0])
      source = 'save'
    } else {
      const league = loadLeague()
      career = new Career(league.data, SEED, league.data.league.teams[0]!)
      source = league.source
    }
    const c = career as unknown as { data: LeagueData; playerBiographyFacts(id: string): BiographyFacts | null; hallPlaqueOf(m: object): { why: string } | undefined }
    const men: Array<{ id: string; text: string }> = []
    const used = new Map<string, number>()
    const plaques: string[] = []
    for (const p of c.data.players.values()) {
      const facts = c.playerBiographyFacts(p.id as string)
      const bio = facts ? buildBiography(facts) : null
      if (!bio) continue
      men.push({ id: p.id as string, text: bio.paragraphs.join(' ') })
      for (const v of new Set(bio.variantIds)) used.set(v, (used.get(v) ?? 0) + 1)
      if (facts!.seasons.filter((s) => s.top).reduce((n, s) => n + s.gamesPlayed, 0) >= 900) {
        const plaque = c.hallPlaqueOf({ id: p.id, name: p.name, category: 'player', classYear: 2030, playerId: p.id, yearsOnBallot: 1 })
        if (plaque) plaques.push(plaque.why)
      }
    }
    const gates: Array<[string, RegExp]> = [
      ...BANNED_TELLS,
      ['bug: unfilled {slot}', /\{[a-zA-Z.]+\}/], ['bug: undefined / NaN', /\bundefined\b|\bNaN\b|\[object/],
      ['bug: "1 points"', /(?<![\d.,–-])\b(?:1|one) (?:points|goals|games|assists|wins|seasons|clubs|years|shutouts)\b/],
      ['bug: a/an', /\b[Aa] (?:8\d*|11|18)(?=[\s\-.,])/], ['bug: for United States', /\b(?:with|for|from) United States\b/i],
      ['bug: club code', /\bthe [A-Z]{3}(?= (?:took|used|made|called|drafted|did))/i], ['boast of nothing', /(?<![\d.,])\b0 (?:points|goals|wins|shutouts)(?! \()/],
      ['raw rating in words', /\bhe is an? \d{2}\b|\b\d{2} OVR\b/i],
    ]
    const all = [...men, ...plaques.map((text) => ({ id: 'plaque', text }))]
    const words = men.map((m) => m.text.split(/\s+/).length).sort((a, b) => a - b)
    const L = [`# Prose audit (every career) — ${source}`, '', `- biographies **${men.length}**, words median **${words[words.length >> 1]}**, longest **${words[words.length - 1]}**, distinct texts **${new Set(men.map((m) => m.text)).size}**, plaques **${plaques.length}**`, '', '| gate | hits | first |', '|---|---:|---|']
    for (const [g, re] of gates) { const xs = all.filter((m) => re.test(m.text)); L.push(`| ${g} | ${xs.length} | ${xs[0] ? `${xs[0].id}: ${xs[0].text.slice(0, 220)}` : ''} |`) }
    L.push('', '## Sentences most men share', '', '| share | variant |', '|---:|---|')
    for (const [v, n] of [...used].sort((a, b) => b[1] - a[1]).slice(0, 15)) L.push(`| ${((100 * n) / men.length).toFixed(1)}% | ${v} |`)
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-careers-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.join('\n'))
    expect(men.length).toBeGreaterThan(0)
  }, 3_600_000)
})

/**
 * The phone (docs/PHONE.md): one regular season day by day, every ring taken or
 * let go in turn, texts answered with a rotating choice, and the GM writing
 * first now and then. Volume per week, repeats, and the gates.
 *
 *   PA_RUN=1 PA_TAG=x npx vitest run src/engine/story/proseAudit.harness.test.ts --no-file-parallelism -t "the phone"
 */
describe.skipIf(!process.env.PA_RUN)('prose audit — the phone', () => {
  it('measures a season of texts and calls', () => {
    const { data, source } = loadLeague()
    const c = new Career(data, SEED, data.league.teams[3]!) as any
    const opened = new Map<string, { on: string; call: boolean; mine: boolean }>()
    let n = 0
    for (; n < 230 && c.phase === 'regularSeason'; n++) {
      c.step()
      for (const t of c.phone.talks) if (!opened.has(t.id)) opened.set(t.id, { on: c.todayISO(), call: t.medium === 'call', mine: false })
      for (const r of c.getPhone().rings) c.phoneCall(r.talkId, n % 5 === 0 && !r.letGo ? 'letGo' : 'take')
      for (const t of [...c.phone.talks]) for (let k = 0; k < 3 && t.state === 'mine' && n % 9 !== 0; k++) if (!c.phoneAnswer(t.id, t.options[(n + k * 2) % t.options.length].id)) break
      if (n % 9 === 4) {
        const book = c.getPhoneBook(); const row = book[(n * 7) % Math.max(1, book.length)]
        if (row?.topics[0]) { c.phoneStart(row.threadId, row.topics[0].story); for (const t of c.phone.talks) if (!opened.has(t.id)) opened.set(t.id, { on: c.todayISO(), call: false, mine: true }) }
      }
    }
    const theirs = [...opened.values()].filter((o) => !o.mine)
    const msgs = c.phone.threads.flatMap((t: any) => t.msgs.filter((m: any) => m.text && !m.note && !m.call).map((m: any) => ({ who: t.id.split(':')[0], from: m.by, text: m.text as string })))
    const texts: string[] = msgs.map((m: any) => m.text)
    const same = new Map<string, number>()
    for (const t of texts) same.set(t, (same.get(t) ?? 0) + 1)
    const sent = new Map<string, { n: number; sample: string }>()
    for (const t of texts) for (const x of sentences(t)) { const k = skeleton(x); const p = sent.get(k); if (p) p.n++; else sent.set(k, { n: 1, sample: x }) }
    const total = [...sent.values()].reduce((a, v) => a + v.n, 0)
    const countRe = (re: RegExp): number => texts.reduce((a, t) => a + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const gates: Array<[string, number]> = [
      ...BANNED_TELLS.map(([label, re]) => [`tell: ${label}`, countRe(re)] as [string, number]),
      ['bug: unfilled {slot}', countRe(/\{[a-zA-Z.]+\}/)], ['bug: undefined / NaN', countRe(/\bundefined\b|\bNaN\b|\[object/)], ['em-dash', countRe(/—/)],
    ]
    const weeks = Math.max(1, n / 7)
    const L = [`# Prose audit (the phone) — ${source} · seed ${SEED} · ${n} days`, '',
      `- others got in touch **${theirs.length}** times (${(theirs.length / weeks).toFixed(1)} a week), **${theirs.filter((o) => o.call).length}** of them calls; the GM started **${opened.size - theirs.length}**`,
      `- messages **${texts.length}** (${(texts.length / weeks).toFixed(1)} a week, both sides), sentences **${total}**, distinct skeletons **${sent.size}**, repetition index **${(total / Math.max(1, sent.size)).toFixed(2)}**`,
      `- the same message word for word more than twice: **${[...same.values()].filter((v) => v > 2).length}**`, '',
      '| gate | hits |', '|---|---:|', ...gates.map(([g, k]) => `| ${g} | ${k} |`),
      '', '## Most repeated sentences', '', '| n | sentence |', '|---:|---|', ...[...sent.values()].sort((a, b) => b.n - a.n).slice(0, 20).map((v) => `| ${v.n} | ${v.sample.replace(/\|/g, '\\|')} |`),
      '', '## Every message', '', ...msgs.map((m: any) => `- \`${m.who}\` ${m.from === 'me' ? 'GM: ' : ''}${m.text}`)]
    mkdirSync(OUT, { recursive: true })
    writeFileSync(join(OUT, `prose-audit-phone-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 50).join('\n'))
    expect(theirs.length).toBeGreaterThan(0)
    if (process.env.PA_STRICT) for (const [g, k] of gates) expect(k, g).toBe(0)
  }, 3_600_000)
})
