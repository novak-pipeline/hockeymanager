/** The face pool's rules: which stage a man shows, who may get which face, and what a broken index does. */
import { describe, expect, it } from 'vitest'
import { FACE_STAGES, faceBase, faceMirrored, faceStage, farFrom, FreeFaces, isPoolFace, nextShare, OUT_OF_PLACE, outOfPlace, readFacePool, type PoolFace } from './facePool'
import { NATION_POOLS, generateNationName } from '../data/nationNames'
import { familyOf, NAMED } from './roots'
import { resolveSkinTone, toneMix } from './skinTone'

const face = (n: number, tone: number, more: Partial<PoolFace> = {}): PoolFace => ({ id: `dhm-${String(n).padStart(4, '0')}`, tone, stages: [...FACE_STAGES], ...more })

describe('age stages', () => {
  it('moves on two years early and never runs out at either end', () => {
    const at = (age: number): number | undefined => faceStage(FACE_STAGES, age)
    expect([16, 20, 25, 26, 33, 34, 52, 53, 80].map(at)).toEqual([20, 20, 20, 28, 28, 36, 36, 55, 55])
    expect(faceStage([], 30)).toBeUndefined()
    expect(faceStage([36], 20)).toBe(36)
  })
})

describe('the index', () => {
  it('keeps good entries in id order and drops the rest', () => {
    expect(readFacePool({ faces: { 'dhm-0002': { tone: 3, hair: 'red', stages: [36, 20] }, 'dhm-0001': { tone: 0, stages: [20] }, 'dhm-0003': { tone: 9, stages: [20] }, 'dhm-0004': { tone: 1, stages: [] }, '../x': { tone: 1, stages: [20] } } }))
      .toEqual([{ id: 'dhm-0001', tone: 0, stages: [20] }, { id: 'dhm-0002', tone: 3, hair: 'red', stages: [20, 36] }])
    for (const bad of [null, 1, 'x', {}, { faces: [] }]) expect(readFacePool(bad)).toEqual([])
    expect(isPoolFace('nhl-8478402')).toBe(false)
  })
})

describe('sharing', () => {
  it('writes each man who shares a face in his own way, every other one mirrored, and leaves a photo from a mod alone', () => {
    expect(['dhm-0012', 'dhm-0012a', 'dhm-0012b', 'dhm-0012c'].map(faceMirrored)).toEqual([false, true, false, true])
    expect(['dhm-0012', 'dhm-0012b', 'nhl-77a'].map(faceBase)).toEqual(['dhm-0012', 'dhm-0012', 'nhl-77a'])
    expect(nextShare('dhm-0012', new Set(['dhm-0012', 'dhm-0012a']))).toBe('dhm-0012b')
    const letters = new Set(['dhm-0012', ...'abcdefghijklmnopqrstuvwxyz'].map((l) => (l.length > 1 ? l : 'dhm-0012' + l)))
    expect(nextShare('dhm-0012', letters)).toBe('dhm-0012aa')
    expect([isPoolFace('dhm-0012ab'), faceBase('dhm-0012ab'), faceMirrored('dhm-0012ab'), faceMirrored('dhm-0012ba')]).toEqual([true, 'dhm-0012', false, true])
    expect(readFacePool({ faces: { 'dhm-0002a': { tone: 3, stages: [20] } } })).toEqual([])
  })
})

describe('picking', () => {
  it('gives the same man the same face, never one face twice, and his own tone', () => {
    const pool = [1, 2, 3, 4, 5, 6].map((n) => face(n, n % 2))
    const round = (): string[] => {
      const free = new FreeFaces(pool, new Set(['dhm-0002']))
      return ['a', 'b', 'c'].map((key) => free.pick({ key, tone: 1, toneFixed: true, age: 25 })?.id ?? '-')
    }
    expect(round()).toEqual(round())
    expect(new Set(round()).size).toBe(3)
    expect(round().every((id) => ['dhm-0001', 'dhm-0003', 'dhm-0005'].includes(id))).toBe(true)
  })

  it('takes a neighbouring tone only when his own is not on record, and never from the other half', () => {
    const free = (): FreeFaces => new FreeFaces([face(1, 3)], new Set())
    expect(free().pick({ key: 'x', tone: 2, age: 25 })?.id).toBe('dhm-0001')
    expect(free().pick({ key: 'x', tone: 2, toneFixed: true, age: 25 })).toBeUndefined()
    expect(free().pick({ key: 'x', tone: 4, age: 25 })).toBeUndefined()
  })

  it('does not put a face without an old stage on an old man', () => {
    const free = new FreeFaces([face(1, 1, { stages: [20, 28] })], new Set())
    expect(free.pick({ key: 'x', tone: 1, age: 60 })).toBeUndefined()
    expect(free.pick({ key: 'x', tone: 1, age: 22 })?.id).toBe('dhm-0001')
  })

  it('leans to fair hair for the northern countries', () => {
    let fair = 0
    for (let i = 0; i < 200; i++) {
      const free = new FreeFaces([1, 2, 3, 4, 5, 6, 7, 8].map((n) => face(n, 1, { hair: n === 1 ? 'fair' : 'dark' })), new Set())
      if (free.pick({ key: `p${i}`, tone: 1, age: 22, nation: 'Finland' })?.hair === 'fair') fair++
    }
    expect(fair).toBeGreaterThan(100)
    expect(fair).toBeLessThan(160)
  })
})

describe('where a made-up man is from', () => {
  const swede = face(1, 1, { from: ['Sweden'] }), finn = face(2, 1, { from: ['Finland'] }), czech = face(3, 1, { from: ['Czechia'] }), kyiv = face(4, 1, { from: ['Canada', 'Ukraine'] }), chen = face(5, 2, { from: ['Canada', 'China'] })
  it('takes a face of his country, then one of a neighbour, and never one of a stranger while one of those can be shared', () => {
    const order: string[] = [], free = new FreeFaces([czech, finn, swede], new Set())
    for (let i = 0; i < 3; i++) order.push(free.pick({ key: `s${i}`, tone: 1, age: 25, nation: 'Sweden' })?.id ?? 'shares')
    // (nobody else's: he shares a countryman's with a man he never meets, career/faceDesk.ts)
    expect(order).toEqual([swede.id, finn.id, 'shares'])
    expect(farFrom(czech, 'Sweden')).toBeLessThan(farFrom(face(8, 1, { from: ['Canada', 'Greece'] }), 'Sweden'))
    expect(farFrom(face(9, 1, { from: ['Canada', 'Sweden'] }), 'Norway')).toBeLessThan(farFrom(czech, 'Norway'))
    // (his own country a shade off beats a neighbour of his very tone)
    expect(new FreeFaces([finn, { ...swede, tone: 2 }], new Set()).pick({ key: 'x', tone: 1, age: 25, nation: 'Sweden' })?.id).toBe(swede.id)
  })
  it('goes by the surname within a country, and leaves a family that says it in the name to men of that name', () => {
    expect(familyOf({ name: 'Cole Kowalchuk' })).toBe('Ukraine')
    expect(familyOf({ name: 'Tommy Van Horne' })).toBe('Netherlands')
    expect(familyOf({ name: 'Félix Gagnon', birthplace: 'Laval, QC' })).toBe('France')
    expect(farFrom(kyiv, 'Canada', 'Ukraine')).toBe(0)
    expect(farFrom(kyiv, 'Canada', 'China')).toBeGreaterThan(farFrom(chen, 'Canada', 'China'))
    expect(farFrom(chen, 'Canada')).toBe(OUT_OF_PLACE)
    expect(new FreeFaces([chen], new Set()).pick({ key: 'x', tone: 2, age: 25, nation: 'Canada' })).toBeUndefined()
  })
  it('keeps every kind of man in Canada and the USA, and a few with parents from elsewhere in Sweden, Finland, Germany, Switzerland and France', () => {
    for (const nationality of ['Canada', 'United States', 'Sweden', 'Finland', 'Germany', 'Switzerland', 'France']) {
      const tones = Array.from({ length: 4000 }, (_, i) => resolveSkinTone(`p${i}`, { nationality })), dark = tones.filter((t) => t > 3).length / 4000
      expect(dark, nationality).toBeGreaterThan(0.02)
      expect(dark, nationality).toBeLessThan(0.15)
    }
    for (const nationality of Object.keys(NATION_POOLS).map((k) => NATION_POOLS[k]!.nation)) {
      expect(toneMix(nationality).reduce((a, b) => a + b, 0), nationality).toBe(100)
      expect(toneMix(nationality).filter((n) => n > 0).length, nationality).toBeGreaterThan(3)
    }
  })
  it('a face on record goes only when it is plainly from the wrong part of the world', () => {
    const black = face(6, 6, { from: ['Canada'] })
    expect(outOfPlace(black, { nationality: 'Russia', name: 'Ivan Gromov' })).toBe(true)
    expect(outOfPlace(chen, { nationality: 'Finland', name: 'Aapo Koskinen' })).toBe(true)
    expect(outOfPlace(black, { nationality: 'Sweden', name: 'Axel Holmqvist' })).toBe(false)
    expect(outOfPlace(chen, { nationality: 'Canada', name: 'Cole MacLeod' })).toBe(false)
    expect(outOfPlace(czech, { nationality: 'Sweden', name: 'Axel Holmqvist' })).toBe(false)
    expect(outOfPlace(face(7, 6), { nationality: 'Russia', name: 'Ivan Gromov' })).toBe(false)
    expect(outOfPlace(black, { name: 'Sven Berg' })).toBe(false)
  })
  it('reads the countries from the index, and only sensible ones', () => {
    expect(readFacePool({ faces: { 'dhm-0001': { tone: 1, stages: [20], from: ['Sweden', 3, 'x'] }, 'dhm-0002': { tone: 1, stages: [20], from: 'Sweden' } } }).map((f) => f.from)).toEqual([['Sweden'], undefined])
  })
  it('a few Canadians and Americans in a hundred have a surname of a family from elsewhere, one the face can go by', () => {
    let s = 7
    const r = { next: () => (s = (s * 16807) % 2147483647) / 2147483647 }
    for (const [key, least] of [['Canada', 0.03], ['United States', 0.015]] as const) {
      const named = Array.from({ length: 4000 }, () => familyOf(generateNationName(r, key))).filter((f) => f && NAMED.has(f)).length / 4000
      expect(named, key).toBeGreaterThan(least)
      expect(named, key).toBeLessThan(0.08)
    }
    expect(Array.from({ length: 500 }, () => familyOf(generateNationName(r, 'Sweden'))).some((f) => f && NAMED.has(f))).toBe(false)
  })
})
