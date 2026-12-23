/**
 * Save maker for the Lists photo walk (scripts/dev/lists-snap.mjs) and a timing
 * check in both worlds: a career three weeks in with ~300 names stashed, looked
 * at, sorted onto lists, then three more weeks played. Runs only when asked,
 * and writes into the folder it is given:
 *
 *   LISTS_SNAP_SAVES=<dir> npx vitest run src/engine/career/listsSnapSave.harness.test.ts --no-file-parallelism
 *   LISTS_WORLD=real also builds the imported roster world (needs mods/nhl-ehm on disk; timings only, no save).
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { loadModDatabase, validateModDatabase } from '@data/modSchema'
import type { Player, PlayerId, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { proposeSort } from './playerLists'
import { ALL_ATTRIBUTE_KEYS } from './profileAttributes'

const OUT = process.env.LISTS_SNAP_SAVES ?? ''
const REAL = process.env.LISTS_WORLD === 'real'
const MOD = process.env.LISTS_MOD ?? 'mods/nhl-ehm/database.json'

describe.skipIf(!OUT)('save maker for the lists', () => {
  it(`${REAL ? 'real' : 'fictional'} world: ~300 stashed, lists built, three more weeks`, () => {
    const seed = 5150
    if (REAL && !existsSync(MOD)) return
    const data = REAL ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf-8'))), { seed }) : generateFictionalWorld({ seed })
    const userTeam = data.league.teams[3]!
    const c = new Career(data, seed, userTeam)
    const i = c as unknown as { faPool: PlayerId[]; allDraftProspectIds(): Set<string>; inComingDraft(p: Player): boolean }
    c.advance(21)
    const nhl = new Set(data.league.teams.map((t) => t as string))
    const clubOf = new Map<string, TeamId>()
    for (const t of data.teams.values()) for (const id of t.roster) clubOf.set(id as string, t.id)
    const byOvr = (a: Player, b: Player): number => ratedOverall(b) - ratedOverall(a)
    const all = [...data.players.values()].filter((p) => p.retiredYear === undefined && clubOf.get(p.id as string) !== userTeam)
    const nhlMen = all.filter((p) => nhl.has(clubOf.get(p.id as string) as string)).sort(byOvr).slice(20, 190)
    const elig = i.allDraftProspectIds()
    const ranks = c.getDraftRankings().fullRankById
    const kids = all.filter((p) => elig.has(p.id as string) && i.inComingDraft(p)).sort((a, b) => (ranks[a.id as string] ?? 999) - (ranks[b.id as string] ?? 999)).slice(0, 100)
    const pool = new Set(i.faPool.map((x) => x as string))
    const fa = all.filter((p) => pool.has(p.id as string)).sort(byOvr).slice(0, 30)
    const ids = [...nhlMen, ...kids, ...fa].map((p) => p.id as string)
    c.listAct({ do: 'add', listId: 'watching', playerIds: ids })
    c.listAct({ do: 'pin', playerIds: ids.slice(0, 10), on: true })
    c.listAct({ do: 'create', purpose: 'trade', playerIds: nhlMen.slice(0, 24).map((p) => p.id as string) })
    const custom = c.listAct({ do: 'create', purpose: 'custom', name: 'Goalies to ask about', playerIds: all.filter((p) => p.position === 'G' && nhl.has(clubOf.get(p.id as string) as string)).slice(0, 8).map((p) => p.id as string) })
    const live = c.listAct({ do: 'createLive', name: 'Left D under 24, 3 stars up', query: { positions: ['D'], handedness: 'L', ageMax: 23, minPotentialStars: 3, excludeOwn: true } })
    c.listAct({ do: 'tag', playerIds: ids.slice(0, 6), tag: 'right side', on: true })
    c.listAct({ do: 'tag', playerIds: ids.slice(4, 9), tag: 'deadline', on: true })
    c.listAct({ do: 'note', playerId: ids[1]!, note: 'Ask again when his club falls out of it' })
    c.markWatchingSeen()
    c.advance(21)
    const time = (f: () => unknown): number => { f(); const t = performance.now(); f(); return Math.round(performance.now() - t) }
    const watch = c.getPlayerLists({ listId: 'watching' })
    const big = c.listAct({ do: 'create', purpose: 'draft', playerIds: kids.map((p) => p.id as string) })
    const draft = c.getPlayerLists({ listId: big.listId! })
    const trade = c.getPlayerLists({ listId: 'trade' })
    const timings = {
      players: data.players.size,
      watching: time(() => c.getPlayerLists({ listId: 'watching' })),
      watchingEveryColumn: time(() => c.getPlayerLists({ listId: 'watching', attrs: [...ALL_ATTRIBUTE_KEYS], groups: ['draft', 'trade', 'fa', 'trend'] })),
      draft: time(() => c.getPlayerLists({ listId: big.listId! })),
      live: time(() => c.getPlayerLists({ listId: live.listId! })),
      compare: time(() => c.getListCompare(ids.slice(0, 4))),
    }
    const text = {
      timings, live: live.message, custom: custom.message,
      changed: watch.open.changedCount, rows: watch.open.rows.length, offers: watch.open.offers.map((o) => `${o.name}: ${o.text}`),
      rail: draft.lists.map((l) => `${l.name} ${l.count}/${l.changed}`),
      draftSort: proposeSort(draft.open.rows, 'draft').moves.slice(0, 25).map((m) => `${m.name} -> ${m.to}: ${m.reason}`),
      lasts: draft.open.rows.slice(0, 12).map((r) => `${r.name} our ${r.draft?.ourRank} public ${r.draft?.publicRank} spread ${r.draft?.spread} ${r.draft?.lastsTo}`),
      draftSuggestions: draft.open.suggestions,
      tradeSort: proposeSort(trade.open.rows, 'trade').moves.map((m) => `${m.name} -> ${m.to}: ${m.reason}`),
      tradeSuggestions: trade.open.suggestions,
      trade: trade.open.rows.slice(0, 5).map((r) => r.trade),
    }
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    writeFileSync(join(OUT, `lists.${REAL ? 'real' : 'fictional'}.meta.json`), JSON.stringify(text, null, 2))
    if (!REAL) {
      // The save opens before the draft list exists, so the offer is there to photograph.
      c.listAct({ do: 'delete', listId: big.listId! })
      writeFileSync(join(OUT, 'saves', 'lists.json'), JSON.stringify(c.exportSnapshot('lists', new Date(0).toISOString())))
    }
    expect(watch.open.rows.length).toBeGreaterThan(100)
    expect(draft.open.rows.length).toBeGreaterThan(20)
  }, 600_000)
})
