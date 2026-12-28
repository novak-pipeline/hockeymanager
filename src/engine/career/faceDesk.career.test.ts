/** Portraits in a career: everyone made up gets his own, it is saved with him, old saves catch up, retired men free theirs, and real men are left alone. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { FACE_STAGES, faceBase, isPoolFace, type PoolFace } from '@domain/facePool'
import type { Player } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import type { LegendRecord } from '@engine/story/records'
import { Career } from './career'

const pool = (n: number): PoolFace[] => Array.from({ length: n }, (_, i) => ({ id: `dhm-${String(i + 1).padStart(4, '0')}`, tone: i % 8, stages: [...FACE_STAGES] }))
const start = (seed = 11): Career => {
  const data = generateLeague({ seed })
  return new Career(data, seed, data.league.teams[0]!)
}
const facesOf = (c: Career): Array<[string, string]> => [...c.data.players.values()].filter((p) => p.faceId).map((p) => [p.id as string, p.faceId!])

describe('portraits in a career', () => {
  it('gives every man his own face with his tone, players and staff alike, and the same ones every time', () => {
    const c = start()
    c.handOutFaces(pool(8 * 1200))
    const men = [...c.data.players.values()].filter((p) => p.retiredYear === undefined)
    expect(men.every((p) => isPoolFace(p.faceId))).toBe(true)
    const { ages, staff } = c.getFaceAges()
    expect(Object.keys(staff).length).toBeGreaterThan(200)
    const worn = [...men.map((p) => p.faceId!), ...Object.keys(staff)]
    expect(new Set(worn).size).toBe(worn.length)
    for (const p of men) {
      expect(p.skinTone).toBe((Number(p.faceId!.slice(4)) - 1) % 8)
      expect(ages[p.faceId!]).toBe(p.age)
    }
    expect(Object.keys(staff).every((f) => ages[f]! >= 26 && ages[f]! <= 77)).toBe(true)
    const again = start()
    again.handOutFaces(pool(8 * 1200))
    expect(facesOf(again)).toEqual(facesOf(c))
  })

  it('does not change how the career plays', () => {
    const [plain, faced] = [start(), start()]
    faced.handOutFaces(pool(400))
    plain.advance(3)
    faced.advance(3)
    expect(faced.exportSnapshot('s', 't').standings).toEqual(plain.exportSnapshot('s', 't').standings)
  })

  it("runs dry without leaving anybody out: the GM's own club has faces of its own, the rest share with men they will not meet", () => {
    const c = start()
    c.handOutFaces(pool(8 * 150))
    const men = [...c.data.players.values()].filter((p) => p.retiredYear === undefined)
    expect(men.every((p) => isPoolFace(p.faceId))).toBe(true)
    // nobody's id is another's, or their clubs and ages would be mixed up
    const { staff } = c.getFaceAges(), worn = [...men.map((p) => p.faceId!), ...Object.keys(staff)]
    expect(new Set(worn).size).toBe(worn.length)
    for (const t of c.data.teams.values()) {
      const at = [...t.roster.map((id) => c.data.players.get(id)!.faceId!), ...Object.entries(staff).filter(([, club]) => club === t.id).map(([f]) => f)].map(faceBase)
      expect(new Set(at).size).toBe(at.length)
    }
    const mine = c.data.teams.get(c.userTeamId)!.roster.map((id) => c.data.players.get(id)!.faceId!)
    expect(mine.filter((f) => worn.filter((g) => faceBase(g) === faceBase(f)).length === 1).length).toBeGreaterThan(mine.length * 0.9)
    // and nobody's face changes afterwards (a bigger pack may still part two who look alike)
    const was = facesOf(c)
    ;(c as unknown as { facesSeen: string }).facesSeen = ''
    c.handOutFaces(pool(8 * 150))
    expect(facesOf(c)).toEqual(was)
  })

  it('parts two NHL men who came to look alike: the lesser one, once, and never one the GM has seen', () => {
    const c = start(), p = pool(8 * 400)
    c.handOutFaces(p)
    const [, two, three] = [...c.data.teams.values()].filter((t) => t.tier === 'nhl' || t.tier === undefined)
    const by = (t: typeof two): Player[] => t!.roster.map((id) => c.data.players.get(id)! as Player).sort((a, b) => ratedOverall(b) - ratedOverall(a))
    const star = by(two)[0]!, rest = by(three).slice(-3), later = (n: number): void => { (c as unknown as { facesSeen: string }).facesSeen = String(n); c.handOutFaces(p) }
    const twin = (m: Player): string => { m.skinTone = star.skinTone!; m.faceId = `${faceBase(star.faceId!)}a`; return m.faceId }
    const his = star.faceId!
    twin(rest[0]!)
    later(1)
    expect(star.faceId).toBe(his)
    expect(faceBase(rest[0]!.faceId!)).not.toBe(faceBase(his))
    expect(p[Number(faceBase(rest[0]!.faceId!).slice(4)) - 1]!.tone).toBe(star.skinTone)
    // a second time he stays as he is, and so does the star once the GM has looked at him; one of the two could still change
    const back = Career.fromSnapshot(structuredClone(c.exportSnapshot('s', new Date(0).toISOString())))
    expect((back as unknown as { faceMemory: { moved: Set<string> } }).faceMemory.moved.has(rest[0]!.id as string)).toBe(true)
    c.getPlayer(star.id as string)
    const kept = twin(rest[0]!)
    later(2)
    expect([star.faceId, rest[0]!.faceId]).toEqual([his, kept])
    // seen by the GM: his face is his
    delete rest[0]!.faceId
    c.getPlayer(rest[1]!.id as string)
    const seen = twin(rest[1]!)
    later(3)
    expect([star.faceId, rest[1]!.faceId]).toEqual([his, seen])
  })

  it('sees a trade the moment it is made: the newcomer the GM has never looked at does not walk in with a twin', () => {
    const c = start(), p = pool(8 * 400)
    c.handOutFaces(p)
    const [, two, three] = [...c.data.teams.values()].filter((t) => t.tier === 'nhl' || t.tier === undefined)
    const man = c.data.players.get(three!.roster[0]!)! as Player, twin = c.data.players.get(two!.roster[0]!)! as Player
    man.skinTone = twin.skinTone!
    man.faceId = `${faceBase(twin.faceId!)}a`
    three!.roster = three!.roster.filter((id) => id !== man.id)
    two!.roster = [...two!.roster, man.id]
    c.handOutFaces(p)
    expect(faceBase(man.faceId!)).not.toBe(faceBase(twin.faceId!))
  })

  it('has a face for everyone even from a pool of eight', () => {
    const c = start()
    c.handOutFaces(pool(8))
    expect([...c.data.players.values()].every((p) => p.retiredYear !== undefined || isPoolFace(p.faceId))).toBe(true)
  })

  it('survives a save, and a save from before portraits gets them on load', () => {
    const c = start()
    const old = structuredClone(c.exportSnapshot('old', new Date(0).toISOString()))
    expect(old.staffFaces).toBeUndefined()
    c.handOutFaces(pool(8 * 1200))
    const back = Career.fromSnapshot(structuredClone(c.exportSnapshot('s', new Date(0).toISOString())))
    expect(facesOf(back)).toEqual(facesOf(c))
    back.handOutFaces(pool(8 * 1200))
    expect(facesOf(back)).toEqual(facesOf(c))
    expect(back.getFaceAges()).toEqual(c.getFaceAges())
    const caught = Career.fromSnapshot(old)
    caught.handOutFaces(pool(8 * 1200))
    expect(facesOf(caught).length).toBeGreaterThan(1000)
  })

  it('takes back the face of a man long retired, but not one with a long career, and never a real man’s photo', () => {
    const c = start()
    const all = [...c.data.players.values()]
    const [gone, legend, real, photo] = all as [typeof all[number], typeof all[number], typeof all[number], typeof all[number]]
    real.externalId = 'nhl-1'
    photo.externalId = 'nhl-2'
    photo.faceId = 'nhl-2'
    c.handOutFaces(pool(64))
    for (const p of all) if (p !== photo) delete p.faceId
    gone.faceId = 'dhm-0001'
    legend.faceId = 'dhm-0002'
    for (const p of [gone, legend]) p.retiredYear = c.year - 9
    ;(c as unknown as { recordsState: { retiredLegends: LegendRecord[] } }).recordsState.retiredLegends.push({ playerId: legend.id as string, name: legend.name, retiredYear: c.year - 9, careerPoints: 900, careerGoals: 400, careerGames: 1000, hallOfFame: true })
    c.handOutFaces(pool(65))
    // (his face went back in, and is somebody else's now)
    expect(gone.faceId).toBeUndefined()
    expect(legend.faceId).toBe('dhm-0002')
    expect(all.filter((p) => p.faceId === 'dhm-0002')).toEqual([legend])
    expect(real.faceId).toBeUndefined()
    expect(photo.faceId).toBe('nhl-2')
  })
})

it('a watched game says which men have a photo of their own, and never gives such a man a made-up one\'s head', () => {
  const c = start(), real = [...c.data.players.values()].filter((p) => p.retiredYear === undefined).slice(0, 400)
  for (const p of real) p.faceId = `mod_${p.id}`
  c.handOutFaces(pool(8 * 1200))
  const [a, b] = c.data.league.teams, g = c.devExhibition(a as string, b as string, 3, 'classic')
  const photo = Object.keys(g.playerPhotos!), drawn = Object.keys(g.playerHeads!)
  expect(photo.length).toBeGreaterThan(20)
  for (const id of photo) expect(g.playerPhotos![id]).toBe(`mod_${id}`)
  expect(drawn.filter((id) => g.playerPhotos![id])).toEqual([])
  expect(g.playerLooks).toBeUndefined() // (the app fills it in from the mod's file; a save never has it)
})
