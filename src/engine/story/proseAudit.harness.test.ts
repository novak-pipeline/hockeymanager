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
import { validateModDatabase, loadModDatabase } from '@data'
import { isBreakingNews } from '@domain'
import { Career } from '../career/career'
import { runAutopilot } from '../career/autopilot/autopilot'
import { planLiveStory } from './liveStory'

const SEED = Number(process.env.PA_SEED ?? 2029)
const SEASONS = Number(process.env.PA_SEASONS ?? 4)
const MOD_DB = join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

function loadLeague(): { data: LeagueData; source: string } {
  if (existsSync(MOD_DB)) {
    try {
      const db = validateModDatabase(JSON.parse(readFileSync(MOD_DB, 'utf8')))
      return { data: loadModDatabase(db, { seed: SEED }), source: `imported: ${db.meta?.name ?? 'nhl-ehm'}` }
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

function sentences(s: string): string[] {
  return s
    .split(/(?<=[.!?])\s+|\n+/)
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
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `prose-audit-live-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 40).join('\n'))
    for (const [g, n] of gates) expect(n, g).toBe(0)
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
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `prose-audit-draft-${process.env.PA_TAG ?? 'latest'}.md`), L.join('\n') + '\n')
    console.log('\n' + L.slice(0, 48).join('\n'))
    expect(cards.length).toBeGreaterThan(0)
    if (process.env.PA_STRICT) {
      for (const [g, n] of gates) expect(n, g).toBe(0)
      expect(backToBack).toBe(0)
    }
  }, 3_600_000)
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
      const refs = (a[3] ?? {}) as { channel?: string; salience?: number; rare?: boolean }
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
      })
      return orig(...a)
    }

    // What actually reaches the GM's desk: the same curated list the Inbox
    // screen draws. Sampled as the run goes (the raw list is capped and
    // evicts), unioned by id.
    const inbox = new Map<string, { headline: string; body: string; category: string; salience?: number; rare?: boolean; channel?: string; reach?: string }>()
    const sampleInbox = (): void => {
      for (const n of self.curatedInboxNews()) {
        if (!inbox.has(n.id)) inbox.set(n.id, n)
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

    /* -- repetition tables -- */
    const sentCount = new Map<string, { n: number; sample: string }>()
    const gramCount = new Map<string, number>()
    let totalSentences = 0
    for (const b of beats) {
      for (const raw of sentences(`${b.head}. ${b.body}`)) {
        totalSentences++
        const k = skeleton(raw)
        const prev = sentCount.get(k)
        if (prev) prev.n++
        else sentCount.set(k, { n: 1, sample: raw })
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

    L.push('', '## Top repeated sentences (names/numbers masked)', '', '| n | sentence |', '|---:|---|')
    for (const [, v] of topSent) L.push(`| ${v.n} | ${v.sample.replace(/\|/g, '\\|').slice(0, 160)} |`)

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
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `prose-audit-${process.env.PA_TAG ?? 'latest'}.md`), report)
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
