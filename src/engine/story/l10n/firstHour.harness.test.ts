/**
 * FIRST-HOUR PROSE HARNESS (localization): plays a new summer-takeover career from the first morning to the first regular-season game and counts every pool variant the game selects, by pool, plus every inbox item the GM receives — the traffic table that orders what gets translated first.
 *
 * Excluded from the suite (it sims a whole preseason). Run:
 *   L10N_RUN=1 [L10N_LANG=fr] [L10N_SEED=2029] npx vitest run src/engine/story/l10n/firstHour.harness.test.ts --no-file-parallelism
 * With L10N_LANG set, the career is written in that language and the report
 * gives the share of selections that came out translated, and the inbox as read.
 * Report: docs/autopilot/l10n-first-hour-<lang>.md
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { Career } from '../../career/career'
import { runAutopilot } from '../../career/autopilot/autopilot'
import { setVariantObserver } from './localize'
import { setProseLanguage } from './lang'
import { englishPools } from './registry'

const SEED = Number(process.env.L10N_SEED ?? 2029)
const LANG = process.env.L10N_LANG ?? 'en'
/** Regular-season games the user club plays before the run stops (the first hour reaches the first few). */
const GAMES = Number(process.env.L10N_GAMES ?? 3)

class Stop extends Error {}

describe.skipIf(!process.env.L10N_RUN)('l10n first-hour traffic', () => {
  it('counts the prose a new GM meets before opening night', () => {
    const poolOf = new Map<string, string>()
    for (const p of englishPools()) for (const v of p.variants) if (!poolOf.has(v.id)) poolOf.set(v.id, p.name)

    setProseLanguage(LANG)
    const uses = new Map<string, { n: number; tr: number }>()
    setVariantObserver((v, _lang, translated) => {
      const u = uses.get(v.id) ?? { n: 0, tr: 0 }
      u.n++
      if (translated) u.tr++
      uses.set(v.id, u)
    })

    const data = generateLeague({ seed: SEED })
    const career = new Career(data, SEED, [...data.teams.keys()][0]!)
    career.startAtOffseason()
    const self = career as unknown as {
      curatedInboxNews(): Array<{ id: string; headline: string; body: string; category: string }>
      news: Array<{ id: string; headline: string; body: string; category: string }>
      standings: Map<string, { gamesPlayed: number }>
      userTeamId: string
      seasonPhase: string
    }
    const inbox = new Map<string, { headline: string; body: string; category: string }>()
    const news = new Map<string, { headline: string; body: string; category: string }>()
    const sample = (): void => {
      for (const n of self.curatedInboxNews()) if (!inbox.has(n.id)) inbox.set(n.id, n)
      for (const n of self.news) if (!news.has(n.id)) news.set(n.id, n)
    }
    sample()
    try {
      runAutopilot(career, {
        seasons: 2, source: 'generated', // the summer start rolls the year over at opening night
        onEvent: () => sample(),
        onStep: () => {
          sample()
          const gp = self.standings.get(self.userTeamId)?.gamesPlayed ?? 0
          if (self.seasonPhase === 'regularSeason' && gp >= GAMES) throw new Stop()
        },
      })
    } catch (e) {
      if (!(e instanceof Stop)) throw e
    }
    sample()
    setVariantObserver(null)
    setProseLanguage('en')

    const byPool = new Map<string, { n: number; tr: number; ids: Set<string> }>()
    for (const [id, u] of uses) {
      const pool = poolOf.get(id) ?? '(unexported pool)'
      const b = byPool.get(pool) ?? { n: 0, tr: 0, ids: new Set<string>() }
      b.n += u.n; b.tr += u.tr; b.ids.add(id)
      byPool.set(pool, b)
    }
    const total = [...uses.values()].reduce((a, u) => a + u.n, 0)
    const tr = [...uses.values()].reduce((a, u) => a + u.tr, 0)
    const L: string[] = []
    L.push(`# First-hour prose traffic — lang ${LANG}, seed ${SEED}`, '')
    L.push(`- pool selections: **${total}** (${uses.size} distinct variants), translated: **${tr}** (${total ? Math.round((100 * tr) / total) : 0}%)`)
    L.push(`- inbox items received: **${inbox.size}**; news items written (all clubs, the Feed included): **${news.size}**`, '')
    L.push('| pool | selections | translated | distinct ids |', '|---|---:|---:|---:|')
    for (const [p, b] of [...byPool].sort((a, b) => b[1].n - a[1].n)) L.push(`| ${p} | ${b.n} | ${b.tr} | ${b.ids.size} |`)
    L.push('', '## Variants by use', '', '| n | id | pool |', '|---:|---|---|')
    for (const [id, u] of [...uses].sort((a, b) => b[1].n - a[1].n)) L.push(`| ${u.n} | ${id} | ${poolOf.get(id) ?? '?'} |`)
    const cats = new Map<string, number>()
    for (const n of inbox.values()) cats.set(n.category, (cats.get(n.category) ?? 0) + 1)
    L.push('', '## Inbox by category', '', '| category | n |', '|---|---:|')
    for (const [c, n] of [...cats].sort((a, b) => b[1] - a[1])) L.push(`| ${c} | ${n} |`)
    L.push('', '## Inbox as read', '')
    for (const n of inbox.values()) L.push(`- [${n.category}] **${n.headline.replace(/\|/g, '/')}** — ${n.body.slice(0, 160).replace(/\n/g, ' ')}`)
    const skel = (h: string): string => h.replace(/\d[\d,.:%$×]*/g, '#').replace(/\b[A-Z][a-zA-Z'’-]*(?:\s+[A-Z][a-zA-Z'’-]*)*/g, 'N')
    const shapes = new Map<string, { n: number; cat: string; sample: string }>()
    for (const n of news.values()) {
      const k = `${n.category}|${skel(n.headline)}`
      const s = shapes.get(k) ?? { n: 0, cat: n.category, sample: n.headline }
      s.n++
      shapes.set(k, s)
    }
    L.push('', '## News headlines by shape (names/numbers masked)', '', '| n | category | sample |', '|---:|---|---|')
    for (const s of [...shapes.values()].sort((a, b) => b.n - a.n).slice(0, 60)) L.push(`| ${s.n} | ${s.cat} | ${s.sample.replace(/\|/g, '/')} |`)
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', `l10n-first-hour-${LANG}.md`), L.join('\n') + '\n')
    console.log(L.slice(0, 40).join('\n'))
    expect(inbox.size).toBeGreaterThan(0)
  }, 1_800_000)
})
