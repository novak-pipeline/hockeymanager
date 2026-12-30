/**
 * Dev harness (skipped unless CARD_COUNTS is set): how many packs a GM earns a season, what is in them
 * and what the collection is worth, over several careers on autopilot.
 *   CARD_COUNTS=<out.txt> [CARD_SEASONS=4] [CARD_CLUBS=0,7,15] [MODDB=<database.json>|none] [CARD_SAVE=<dir>]
 *   npx vitest run src/engine/career/cardPacks.harness.test.ts
 * CARD_OPEN=1 opens every pack each summer and prints how far every curated set is; CARD_CHASE=1 also chases one
 * set at a time, the way a GM would. CARD_SAVE also writes <dir>/saves/autosave.json (the last career, half its packs opened) for the
 * real-app capture (scripts/dev/cards-snap.mjs).
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { loadModDatabase, validateModDatabase } from '@data/modSchema'
import { generateLeague, type LeagueData } from '@data/generate'
import type { Player, PlayoffsState, Team } from '@domain'
import { quickSimGame } from '../quick/quickSim'
import { grantPack, openPack } from './cardPacks'
import { type CardDesk, settleMissions, stampPacks } from './cardDesk'
import { clubGoals, goalPool } from './cardGoals'
import { albumPages } from './cardAlbum'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

// Controlled comparison. Same schedule, rosters and seven ordinary packs on both sides.
it.skipIf(!process.env.CARD_PAIR)('measures ten seasons of club missions and standing pages', () => {
  for (const seed of [4242,4249,4257]) {
    const data = generateLeague({seed})
    const team = data.teams.get(data.league.teams[seed-4242]!)!
    const roster = team.roster.map(id => ({id,pos:data.players.get(id)!.position}))
    const opponents = data.league.teams.filter(id => id !== team.id)
    const games = Array.from({length:820},(_,i) => {
      const opp = data.teams.get(opponents[i%opponents.length]!)!
      const outcome = quickSimGame(team,opp,id => data.players.get(id)!,{seed:seed*1000+i})
      return {day:Math.floor((i%82)*2.3),seed,club:team.id,roster,rival:opp.divisionId === team.divisionId,outcome}
    })
    for (const after of [false,true]) {
      const c = new Career(data,seed,team.id)
      const inner = c as unknown as {cardDesk():CardDesk}
      const d = inner.cardDesk(), s = d.state
      const start = d.world.year
      if (!after) delete d.world.albumFacts
      let weeks = 0, total = 0, ms = 0, completions = 0
      const counts: number[] = []
      for (let y=0;y<10;y++) {
        d.world.year = start+y
        const initial = total
        const finished = new Set<number>()
        for (const game of games.slice(y*82,y*82+82)) {
          const t = performance.now()
          const week = Math.floor(game.day/7)
          if (after) {
            clubGoals(s,{...game,year:d.world.year})
            stampPacks(d)
          }
          ms += performance.now()-t
          if ([0,27,55,82,110,138,165].includes(game.day))
            grantPack(s,d.world,{key:'fixed'+y+'-'+game.day,theme:'mission',reason:{kind:'mission',name:'Test'}})
          const before = Object.keys(s.missions).length + Object.keys(s.album ?? {}).length
          while (s.packs.length) {
            const pack = openPack(s,s.packs[0]!.id)!
            expect(pack.cards.length).toBe(5)
            total++
            if (!after) s.credit = 0
            settleMissions(d)
          }
          if (Object.keys(s.missions).length + Object.keys(s.album ?? {}).length > before) finished.add(week)
        }
        for (const w of s.board?.weeks ?? []) finished.add(w)
        weeks += finished.size
        completions += s.board?.completed ?? 0
        counts.push(total-initial)
      }
      const pages = albumPages(d)
      const chapters: Record<string,number> = {}
      for (const p of pages) chapters[p.chapter] = (chapters[p.chapter] ?? 0)+1
      const cards = s.cards.length, distinct = new Set(s.cards.map(c => c.pid)).size
      const finishes = s.cards.filter(c => c.fin).length
      while (s.cards.length < 1500) s.cards.push({...s.cards[s.cards.length%cards]!,id:'extra'+s.cards.length})
      const timings = Array.from({length:7},() => {
        const t = performance.now()
        c.getCardsView()
        return performance.now()-t
      }).sort((a,b)=>a-b)
      writeFileSync(process.env.CARD_PAIR!,JSON.stringify({seed,after,counts,total,weeks,completions,cards,distinct,finishes,ms:ms/820,binder:timings[3],done:pages.filter(p=>p.have===p.need).length,pages:pages.length,chapters,pool:goalPool.length})+'\n',{flag:'a'})
    }
  }
},900000)

const OUT = process.env.CARD_COUNTS
const MODDB = process.env.MODDB ?? 'K:/Hockey Game/mods/nhl-ehm/database.json'
const SEASONS = Number(process.env.CARD_SEASONS ?? 4)
const CLUBS = (process.env.CARD_CLUBS ?? '0,7,15').split(',').map(Number)

describe.skipIf(!OUT)('card pack counts', () => {
  it('counts packs per season', () => {
    const lines: string[] = []
    const sources = process.env.CARD_SOURCES?.split(',') ?? (existsSync(MODDB) ? ['fictional', 'mod'] : ['fictional'])
    const perSeason: number[] = [], cupYears: number[] = []
    for (const src of sources) for (const ti of CLUBS) {
      const data = src === 'mod'
        ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MODDB, 'utf8')) as unknown), { seed: 4242 + ti, startYear: 2026 })
        : generateLeague({ seed: 4242 + ti })
      const career = new Career(data, 4242 + ti, data.league.teams[ti]!)
      const rows: string[] = []
      const seen = new Set<string>()
      if (process.env.CARD_STACK) strengthenForSpring(career, Number(process.env.CARD_STACK))
      for (let y = 0; y < SEASONS; y++) {
        runAutopilot(career, { seasons: 1, source: 'card counts' })
        // CARD_OPEN=1: play it like a GM does and open everything each summer, so missions pay out too
        let got = career.getCardsView().packs.filter((p) => !seen.has(p.id))
        if (process.env.CARD_OPEN) {
          got = []
          if (process.env.CARD_CHASE) {
            const open = career.getCardsView().missions.filter((m) => m.slots && !m.done).sort((a, b) => (a.need - a.have) - (b.need - b.have))[0]
            career.chaseCardSet(open?.id ?? null)
          }
          for (let left = career.getCardsView().packs; left.length > 0; left = career.getCardsView().packs) for (const p of left) { got.push(p); career.openCardPack(p.id) }
        }
        for (const p of got) seen.add(p.id)
        const cup = got.some((p) => p.theme === 'cup')
        ;(cup ? cupYears : perSeason).push(got.length)
        rows.push(`  ${got[0]?.seasonLabel} ${cup ? 'CUP ' : ''}${got.length}: ${got.map((p) => `${p.theme} (${p.reason})`).join(' | ')}`)
        if (process.env.CARD_OPEN) rows.push(`    sets: ${career.getCardsView().missions.filter((m) => m.slots).map((m) => `${m.name} ${m.have}/${m.need}${m.done ? ` done ${m.doneLabel}` : ''}${m.owed ? ' (pack owed)' : ''}${m.slots!.some((x) => x.gone) ? ' gone' : ''}`).join(' | ')}`)
        writeFileSync(`${OUT}.part`, [...lines, ...rows].join('\n'))
      }
      const snap = career.exportSnapshot('Cards', '2026-01-01')
      const { cards: _cards, ...rest } = snap
      void _cards
      const size = gzipSync(JSON.stringify(snap)).length - gzipSync(JSON.stringify(rest)).length
      const sealed = career.getCardsView().packs
      const tiers = [0, 0, 0, 0]
      let dull = 0
      const prints: Record<string, number> = {}
      const samples: string[] = []
      for (const p of sealed) {
        const r = career.openCardPack(p.id)!
        if (!r.opened.some((c) => c.tier > 0)) dull++
        for (const c of r.opened) { tiers[c.tier]!++; prints[c.print] = (prints[c.print] ?? 0) + 1 }
        samples.push(`    [${p.theme}] ${r.opened.map((c) => `${c.name} ${c.pos} ${c.teamAbbr ?? '-'} ${c.tierName}${c.printLabel ? `/${c.printLabel}` : ''} ${c.value} "${c.note}"`).join(' ; ')}`)
      }
      const v = career.getCardsView()
      lines.push(`${src} club#${ti} ${v.clubName}`, ...rows,
        `  cards B/S/G/D ${tiers.join('/')}; packs with nothing above Bronze ${dull}; prints ${JSON.stringify(prints)}`,
        `  collection worth ${v.totalValue}, trend ${v.totalTrend}; save cost ${Math.round(size / 1024)} KB gzipped for ${v.cards.length} cards`,
        `  missions: ${v.missions.map((m) => `${m.name} ${m.have}/${m.need}${m.done ? ' done' : ''}`).join(' | ')}`,
        `  mail: ${career.getInbox().items.filter((n) => n.id.startsWith('card')).slice(0, 8).map((n) => `${n.headline} :: ${n.body}`).join(' || ')}`,
        ...samples)
      writeFileSync(OUT!, lines.join('\n'))
      if (process.env.CARD_SAVE) {
        const fresh = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
        for (const p of sealed.slice(0, -2).filter((x) => x.theme !== 'cup')) fresh.openCardPack(p.id)
        mkdirSync(join(process.env.CARD_SAVE, 'saves'), { recursive: true })
        writeFileSync(join(process.env.CARD_SAVE, 'saves', 'autosave.json'), gzipSync(JSON.stringify(fresh.exportSnapshot('Card binder', new Date().toISOString()))))
      }
    }
    const avg = (a: number[]): string => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-')
    lines.push(`AVERAGE packs a season: ${avg(perSeason)} over ${perSeason.length} seasons without a Cup; ${avg(cupYears)} over ${cupYears.length} Cup years; range ${Math.min(...perSeason, ...cupYears)}–${Math.max(...perSeason, ...cupYears)}`)
    writeFileSync(OUT!, lines.join('\n'))
    expect(lines.length).toBeGreaterThan(0)
  }, 3_600_000)
})

/** CARD_STACK=12: the club plays that much better in the playoffs only, to see a Cup year. */
function strengthenForSpring(career: Career, by: number): void {
  const c = career as unknown as { cardsDay: (d: number, o: unknown, playoff: boolean) => void; userTeam: Team; data: LeagueData; playoffs: PlayoffsState | null }
  const day = c.cardsDay.bind(career)
  const was = new Map<Player, Player['composites']>()
  c.cardsDay = (d, o, playoff) => {
    day(d, o, playoff)
    if (!playoff) return
    if (c.playoffs?.championTeamId) { for (const [p, r] of was) p.composites = r; was.clear(); return }
    for (const id of c.userTeam.roster) {
      const p = c.data.players.get(id)
      if (!p || was.has(p)) continue
      was.set(p, p.composites)
      p.composites = Object.fromEntries(Object.entries(p.composites).map(([k, v]) => [k, Math.min(99, v + by)])) as unknown as Player['composites']
    }
  }
}

it.skipIf(!process.env.CARD_COST)('times daily card work and opening a 1500-card binder', () => {
  const seed = 4242
  const data = generateLeague({seed})
  const team = data.teams.get(data.league.teams[0]!)!
  const opp = data.teams.get(data.league.teams[1]!)!
  const c = new Career(data,seed,team.id)
  const inner = c as unknown as {
    cardDesk():CardDesk
    trackClub(day:number,outcome:ReturnType<typeof quickSimGame>):void
  }
  const d = inner.cardDesk(), s = d.state
  for (let i=0;i<15;i++) {
    const p = grantPack(s,d.world,{key:'bench'+i,theme:'mission',reason:{kind:'mission',name:'Bench'}})!
    openPack(s,p.id)
  }
  const originals = [...s.cards]
  while (s.cards.length < 1500) s.cards.push({...originals[s.cards.length%originals.length]!,id:'extra'+s.cards.length})
  const games = Array.from({length:82},(_,i) => quickSimGame(team,opp,id => data.players.get(id)!,{seed:seed+i}))
  const sample = (fn:()=>void, divisor:number):number[] => {
    const times = Array.from({length:9},() => {
      const start = performance.now(), cpu = process.cpuUsage()
      fn()
      const used = process.cpuUsage(cpu)
      return [(performance.now()-start)/divisor,(used.user+used.system)/1000/divisor]
    })
    return [0,1].map(i => times.map(t=>t[i]!).sort((a,b)=>a-b)[4]!)
  }
  const day = (enabled:boolean):number[] => sample(() => {
    delete s.board
    s.credit = 0
    games.forEach((game,i) => {
      const ours = [game].find(o => o.homeTeamId === team.id || o.awayTeamId === team.id)
      if (enabled && ours) {
        inner.trackClub(i*2,ours)
        if ((s.credit ?? 0) >= 24) stampPacks(inner.cardDesk())
      }
    })
    s.packs.length = 0
  },games.length)
  const before = day(false), after = day(true)
  const binder = sample(()=>{c.getCardsView()},1)
  writeFileSync(process.env.CARD_COST!,JSON.stringify({before,after,binder}))
},120000)
