import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { FRANCHISES } from '@data/clubs'
import { lum } from './colour'
import { resolveKit } from './kit'
import { dressGame, isThirdNight, sweatersClash } from './gameKits'
import { setMadeUniforms, wearMade } from './customUniforms'
import { draftOf, History, inOwnColours, setOf, warningsOf } from './uniformEdit'
import { isPicturePath, overKit, plainKits, readUniformSet } from '@domain/uniform'

const club = FRANCHISES.find((c) => c.identity)!, pal = { primary: club.primary, secondary: club.secondary, tertiary: club.tertiary }, name = `${club.city} ${club.nickname}`
const none = (): Promise<null> => Promise.resolve(null)

describe('a uniform file', () => {
  it('reads the example mod with nothing to say about it', () => {
    const teams = JSON.parse(readFileSync('examples/mod-examples/lakeland-kits/kits.json', 'utf8')).teams
    for (const t of Object.values(teams) as Array<{ uniforms: unknown }>) expect(readUniformSet(t.uniforms).problems).toEqual([])
  })
  it('leaves out what does not fit and says where', () => {
    const { set, problems } = readUniformSet({
      home: { base: 'javascript:alert(1)', pants: '#12345G', helmet: '#112233', hem: [{ colour: 'white', width: 1e9 }, { colour: 'white', width: 3 }, 7], collar: { style: '<b>' }, evil: 1 },
      away: [], third: { sheet: '../../x.png', patchImage: 'a/b.svg', numbers: { font: 'block' } }, thirdNights: 'always', fourth: {},
    })
    expect(set).toEqual({ home: { helmet: '#112233', hem: [{ colour: 'white', width: 3 }] } })
    expect(problems.map((p) => p.where)).toEqual(['fourth', 'home.evil', 'home.base', 'home.pants', 'home.hem[1].width', 'home.hem[3]', 'home.collar.style', 'away', 'third.numbers.fill', 'third.patchImage', 'third.sheet', 'thirdNights'])
  })
  it('takes no path that leaves the folder', () => {
    for (const p of ['../a.png', '/a.png', 'C:/a.png', 'a\\b.png', 'a//b.png', '.hidden.png', 'a/../b.png', 'a.png\0', 'a.PNG.exe', 'http://x/a.png']) expect(isPicturePath(p), p).toBe(false)
    expect(isPicturePath('sheets/north-third.png')).toBe(true)
  })
  it('never throws, whatever is in it', () => {
    for (const x of [null, 1, 'x', [], { home: null }, { home: { hem: {}, socks: 4, pattern: [] } }, { home: { numbers: { fill: { a: 1 } } } }]) expect(() => readUniformSet(x)).not.toThrow()
  })
})

describe('worn', () => {
  it('a club nobody made anything for is the very same object', () => {
    setMadeUniforms([], {}, none)
    expect(wearMade(club.identity, name)).toBe(club.identity)
    setMadeUniforms([{ club: 'Somebody Else', set: { home: { base: 'black' } }, mod: 'm' }], {}, none)
    expect(wearMade(club.identity, name)).toBe(club.identity)
  })
  it('the made parts go over the club\'s own, by name or tag, and a missing picture is not worn', () => {
    setMadeUniforms([{ club: club.abbreviation, set: { home: { base: '#102030', sheet: 'gone.png' } }, mod: 'm' }], {}, none)
    const k = wearMade(club.identity, name, club.abbreviation)!.kits
    expect(k.home).toEqual({ ...club.identity!.kits.home, base: '#102030' })
    expect(k.away).toEqual(club.identity!.kits.away)
    expect(resolveKit(k.home, pal).body).toBe(0x102030)
    setMadeUniforms([], {}, none)
  })
  it('numbers and names always read, however they were coloured', () => {
    for (const base of ['#000000', '#7f7f7f', '#ffffff', '#c03020', '#f0e040'] as const) for (const fill of ['base', '#808080', '#ffffff', '#000000'] as const) {
      const k = resolveKit(overKit(plainKits().home, { base, numbers: { font: 'block', fill }, name: { fill } }), pal)
      const out = k.numbers.outline !== undefined && Math.abs(lum(k.numbers.outline) - lum(k.body)) >= 0.3
      expect(out || Math.abs(lum(k.numbers.fill) - lum(k.body)) >= 0.3, `${base} ${fill}`).toBe(true)
    }
  })
})

describe('which sweaters tonight', () => {
  const clubs = FRANCHISES.filter((c) => c.identity).map((c) => ({ name: `${c.city} ${c.nickname}`, abbr: c.abbreviation, colors: { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }, identity: c.identity }))
  it('home and away on an ordinary night, the third about one home date in six and never in the playoffs', () => {
    expect(dressGame(clubs[0]!, clubs[1]!).home!.which).toBe('home')
    const keys = Array.from({ length: 6000 }, (_, i) => `2027:${i % 180}:t${i % 32}:t${(i * 7) % 31}:${i}`)
    const n = (often: 'never' | 'some' | 'often', playoff = false): number => keys.filter((key) => isThirdNight({ key, playoff }, often)).length / keys.length
    expect(n('never')).toBe(0)
    expect(n('some')).toBeGreaterThan(0.14); expect(n('some')).toBeLessThan(0.19)
    expect(n('often')).toBeGreaterThan(0.3); expect(n('often')).toBeLessThan(0.37)
    expect(n('often', true)).toBe(0)
  })
  it('no two clubs ever meet in sweaters that look alike', () => {
    const bad: string[] = []
    for (const h of clubs) for (const a of clubs) if (h !== a) for (const day of [1, 2, 3, 4, 5, 6]) {
      const g = dressGame(h, a, { key: `2027:${day}:${h.abbr}:${a.abbr}`, playoff: false })
      if (sweatersClash(g.home!.art.kit.body, g.away!.art.kit.body)) bad.push(`${h.abbr} ${a.abbr} ${g.home!.which}`)
    }
    expect(bad).toEqual([])
  })
  it('a visitor made to look like the home side changes', () => {
    const [h, a] = [clubs[0]!, clubs[1]!]
    setMadeUniforms([{ club: a.name, set: { away: { base: `#${resolveKit(h.identity!.kits.home, h.colors).body.toString(16).padStart(6, '0')}` } }, mod: 'm' }], {}, none)
    const g = dressGame(h, a)
    expect(g.away!.which).not.toBe('away')
    setMadeUniforms([], {}, none)
  })
})

describe('the editor', () => {
  const kits = club.identity!.kits
  it('nothing changed is nothing saved, and a change comes back as it was', () => {
    const d = draftOf(kits)
    expect(setOf(kits, d)).toBeNull()
    d.kits.away = { ...d.kits.away, spec: { ...d.kits.away.spec, base: '#abcdef' }, sheet: 'sheets/a.png' }
    const { pattern: _p, ...plain } = d.kits.third.spec
    d.kits.third = { spec: plain }
    d.thirdNights = 'often'
    const set = setOf(kits, d)!
    expect(readUniformSet(set)).toEqual({ set, problems: [] })
    expect(set.away).toEqual({ base: '#abcdef', sheet: 'sheets/a.png' })
    expect(JSON.parse(JSON.stringify(draftOf(kits, set)))).toEqual(JSON.parse(JSON.stringify(d)))
  })
  it('copies another club in its own colours', () => {
    const c = FRANCHISES.filter((x) => x.identity)[5]!, p = { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }
    const flat = (k: ReturnType<typeof resolveKit>): unknown => ({ ...k, shoulders: k.shoulders.style === 'none' ? 'none' : k.shoulders })
    expect(flat(resolveKit(inOwnColours(c.identity!.kits.home, p), pal))).toEqual(flat(resolveKit(c.identity!.kits.home, p)))
  })
  it('warns of numbers nobody can read and of home and away alike', () => {
    const d = draftOf(plainKits())
    const id = (): null => null
    expect(warningsOf(draftOf(kits), pal, id).filter((w) => w.code === 'clash')).toEqual([])
    d.kits.home.spec = { ...d.kits.home.spec, base: '#f4f4f4', numbers: { font: 'block', fill: 'white' } }
    expect(warningsOf(d, pal, id).map((w) => w.code)).toEqual(expect.arrayContaining(['numbers', 'clash']))
  })
  it('undo takes a dragged colour back in one step', () => {
    const h = new History(0)
    h.set(1, 'a', 0); h.set(2, 'a', 100); h.set(3, 'a', 200); h.set(4, 'b', 300)
    h.undo(); expect(h.now).toBe(3)
    h.undo(); expect(h.now).toBe(0)
    h.redo(); h.redo(); expect(h.now).toBe(4)
    expect(h.canRedo).toBe(false)
  })
})
