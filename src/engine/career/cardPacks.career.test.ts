/**
 * Card packs against the real career engine: a full autopilot season earns packs, they cannot be
 * re-rolled, they survive a save, and the season plays out the same with packs on or off.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

function season(cardsOff: boolean): Career {
  const data = generateLeague({ seed: 7171 })
  const career = new Career(data, 7171, data.league.teams[0]!)
  ;(career as unknown as { cardsOff: boolean }).cardsOff = cardsOff
  runAutopilot(career, { seasons: 1, source: 'cards test' })
  return career
}

/** The save without the collection, and without the two kinds of mail the collection sends. */
function simState(c: Career): unknown {
  const s = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))) as Record<string, unknown> & { news: Array<{ id: string }> }
  delete s['cards']
  s.news = s.news.filter((n) => !n.id.startsWith('card'))
  return s
}

describe('card packs over a real season', () => {
  const on = season(false)

  it('changes nothing in the sim: the same seed gives the same save with packs on and off', () => {
    const off = season(true)
    expect(off.getCardsView().packs).toHaveLength(0)
    expect(on.getCardsView().packs.length).toBeGreaterThan(0)
    const a = simState(on) as Record<string, unknown>, b = simState(off) as Record<string, unknown>
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort())
    // the mailbox has a size limit, so card mail can push the oldest letters out: compare the shared head
    const na = a['news'] as unknown[], nb = b['news'] as unknown[]
    const n = Math.min(na.length, nb.length)
    expect(na.slice(0, n)).toEqual(nb.slice(0, n))
    for (const k of Object.keys(a)) if (k !== 'news') expect(a[k], k).toEqual(b[k])
  }, 900_000)

  it('earns the packs every season brings, unopened on autopilot, five clean cards each', () => {
    const v = on.getCardsView()
    expect(v.cards).toHaveLength(0)
    const themes = v.packs.map((p) => p.theme)
    expect(themes).toContain('opening')
    expect(themes).toContain('draft')
    expect(themes).toContain('wrapped')
    for (const p of v.packs) expect(p.reason, p.id).not.toMatch(/\{[a-zA-Z.]+\}|undefined|NaN|null|Stanley|\bNHL\b/)
  })

  it('keeps a sealed pack sealed through a save: the same cards come out however often it is reloaded', () => {
    const json = JSON.stringify(on.exportSnapshot('t', '2026-01-01'))
    const ids = on.getCardsView().packs.map((p) => p.id)
    const open = (): unknown[] => {
      const c = Career.fromSnapshot(JSON.parse(json))
      return ids.map((id) => c.openCardPack(id)!.opened.map((x) => ({ ...x })))
    }
    const first = open()
    expect(open()).toEqual(first)
    const c = Career.fromSnapshot(JSON.parse(json))
    for (const id of ids) {
      const r = c.openCardPack(id)!
      expect(r.opened).toHaveLength(5)
      for (const card of r.opened) {
        expect(JSON.stringify(card), card.name).not.toMatch(/undefined|NaN|\{[a-zA-Z.]+\}/)
        expect(card.note + card.setLabel + card.lines.map((l) => l.league ?? '').join()).not.toMatch(/Stanley|Conn Smythe|\bNHL\b/)
        expect(card.value).toBeGreaterThan(0)
      }
      expect(c.openCardPack(id), 'a pack opens once').toBeNull()
    }
    const seen = c.getCardsView().cards.filter((x) => x.print === 'base').map((x) => `${x.playerId}:${x.year}${x.rc ? ':rc' : ''}`)
    expect(new Set(seen).size).toBe(seen.length)
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))))
    expect(back.getCardsView()).toEqual(c.getCardsView())
  }, 300_000)

  it('loads a save from before packs with an empty collection', () => {
    const snap = JSON.parse(JSON.stringify(on.exportSnapshot('t', '2026-01-01')))
    delete snap.cards
    const v = Career.fromSnapshot(snap).getCardsView()
    expect(v.cards).toHaveLength(0)
    expect(v.packs).toHaveLength(0)
    expect(v.missions.length).toBeGreaterThan(0)
  }, 120_000)
})
