/** Portraits in a career: everyone made up gets his own, it is saved with him, old saves catch up, retired men free theirs, and real men are left alone. */
import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { generateLeague } from '@data/generate'
import { FACE_STAGES, faceBase, headKey, isPoolFace, type PoolFace } from '@domain/facePool'
import type { Player } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import type { LegendRecord } from '@engine/story/records'
import type { TeamStaff } from '@engine/league/staff'
import type { CardDesk } from './cardDesk'
import { Career } from './career'
import { isInventedPast } from './faceDesk'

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

  it('gives every rival GM a face of his own that stays with him, and his successor another', () => {
    const c = start(), own = c.data.league.teams[0]!, rivals = c.data.league.teams.filter((t) => t !== own)
    for (const t of rivals) c.gmPersonaFor(t)
    c.handOutFaces(pool(8 * 1200))
    const faces = rivals.map((t) => c.gmPersonaFor(t).faceId)
    expect(faces.every((f) => isPoolFace(f))).toBe(true)
    expect(new Set(faces).size).toBe(rivals.length)
    const { ages, staff } = c.getFaceAges()
    rivals.forEach((t, i) => { expect(staff[faces[i]!]).toBe(t); expect(ages[faces[i]!]).toBeGreaterThan(36) })
    const back = Career.fromSnapshot(c.exportSnapshot('x', '2026-12-30'))
    back.handOutFaces(pool(8 * 1200))
    expect(rivals.map((t) => back.gmPersonaFor(t).faceId)).toEqual(faces)
    const chair = back as unknown as { hireGmSuccessor(t: string, old: string): void }
    chair.hireGmSuccessor(rivals[0]! as string, back.gmPersonaFor(rivals[0]!).name)
    back.handOutFaces(pool(8 * 1200))
    expect(isPoolFace(back.gmPersonaFor(rivals[0]!).faceId)).toBe(true)
    expect(back.gmPersonaFor(rivals[0]!).faceId).not.toBe(faces[0])
  })

  it('puts a whole old world on a small pack fast, right and the same in pieces as at once', () => {
    const small = pool(350), world = (): Career => { const data = generateFictionalWorld({ seed: 5 }); return new Career(data, 5, data.league.teams[0]!) }
    const [whole, pieces] = [world(), world()]
    const t = performance.now()
    expect(whole.handOutFaces(small)).toBe(false)
    // (a third of a second; it was half a minute, so this fails only when somebody goes back to counting man by man)
    expect(performance.now() - t).toBeLessThan(6000)
    const men = [...whole.data.players.values()]
    expect(men.length).toBeGreaterThan(9000)
    // thirty men and more to a face: still nobody without one, no two under one name, and each of his own tone
    expect(new Set(men.map((p) => p.faceId)).size).toBe(men.length)
    const off = men.filter((p) => p.skinTone !== (Number(faceBase(p.faceId!).slice(4)) - 1) % 8)
    expect(off).toEqual([])
    // the GM's own club is in the first piece
    while (!facesOf(pieces).length) expect(pieces.handOutFaces(small, 0)).toBe(true)
    for (const id of pieces.data.teams.get(pieces.data.league.teams[0]!)!.roster) expect(isPoolFace(pieces.data.players.get(id)!.faceId)).toBe(true)
    expect(facesOf(pieces).length).toBeLessThan(2000)
    let rounds = 1
    while (pieces.handOutFaces(small, 0)) rounds++
    expect(rounds).toBeGreaterThan(50)
    expect(facesOf(pieces)).toEqual(facesOf(whole))
    expect(pieces.handOutFaces(small, 0)).toBe(false)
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

  it('gives men faces of their country, tone and picture together, and swaps an old one only when it is plainly wrong', () => {
    const lands = ['Canada', 'United States', 'Sweden', 'Russia', 'Czechia'], cast: PoolFace[] = pool(8 * 250).map((f, i) => ({ ...f, from: f.tone > 3 ? ['Canada'] : [lands[Math.floor(i / 8) % 5]!] }))
    const c = start(), men = [...c.data.players.values()]
    men.forEach((p, i) => { p.nationality = ['Canada', 'Russia', 'Sweden'][i % 3]! })
    // two Russians from a save of before: one with a face plainly not his, one with a neighbour's
    const [far, near] = [men[1]!, men[4]!], black = cast.find((f) => f.tone === 6)!, czech = cast.find((f) => f.from![0] === 'Czechia' && f.tone === 1)!
    far.faceId = black.id; far.skinTone = 6
    near.faceId = czech.id; near.skinTone = 1
    c.handOutFaces(cast)
    const of = new Map(cast.map((f) => [f.id, f])), worn = (p: Player): PoolFace => of.get(faceBase(p.faceId!))!
    expect(near.faceId).toBe(czech.id)
    expect(faceBase(far.faceId!)).not.toBe(black.id)
    for (const p of men) if (p !== near) expect(p.skinTone, p.name).toBe(worn(p).tone)
    const russians = men.filter((p, i) => i % 3 === 1 && p !== near)
    expect(russians.every((p) => worn(p).tone < 4)).toBe(true)
    expect(russians.filter((p) => worn(p).from![0] === 'Russia').length / russians.length).toBeGreaterThan(0.8)
    const was = facesOf(c)
    c.handOutFaces(cast)
    expect(facesOf(c)).toEqual(was)
  })

  it('gives every made-up great from before the career a face of his own for good, on his card and in the Hall, and an old save catches up', () => {
    type Inner = { cardDesk(): CardDesk; pastFaces: Record<string, string> }
    const of = (c: Career): Record<string, string> => (c as unknown as Inner).pastFaces
    const c = start(), old = structuredClone(c.exportSnapshot('old', new Date(0).toISOString()))
    const p = pool(8 * 1200).map((f) => ({ ...f, from: ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia'] }))
    c.handOutFaces(p)
    const h = c.getHistory(), faces = of(c)
    for (const l of h.legends) expect(isPoolFace(l.faceId), l.name).toBe(true)
    for (const m of h.hall!.members) expect(m.faceId, m.name).toBe(faces[m.name.toLowerCase()])
    // (the goalies are in the wins column)
    for (const e of [...h.career.points, ...h.singleSeason.points, ...h.singleSeason.wins]) expect(faces[e.playerName.toLowerCase()], e.playerName).toBeDefined()
    const all = [...Object.values(faces), ...facesOf(c).map(([, f]) => f)].map(faceBase)
    expect(new Set(all).size).toBe(all.length)
    const cards = (c as unknown as Inner).cardDesk().world.legends()
    expect(cards.length).toBeGreaterThan(5)
    for (const l of cards) expect(l.facts.faceId, l.facts.name).toBe(faces[l.facts.name.toLowerCase()])
    // for good: a save, a load and another round change nothing
    const back = Career.fromSnapshot(structuredClone(c.exportSnapshot('s', new Date(0).toISOString())))
    back.handOutFaces(p)
    expect(of(back)).toEqual(faces)
    const caught = Career.fromSnapshot(old)
    expect(caught.getHistory().legends.some((l) => l.faceId)).toBe(false)
    caught.handOutFaces(p)
    expect(Object.keys(of(caught)).sort()).toEqual(Object.keys(faces).sort())
  })

  it('never invents a face for a great of an imported book', () => {
    const data = generateLeague({ seed: 11 }), club = data.teams.get(data.league.teams[0]!)!.name
    data.importedHistory = { clubRecords: [{ club, type: 'Most career points', year: 1988, value: 1400, player: 'Testman Oldbook' }], competitionHistory: [], hallOfFame: [{ name: 'Testman Oldbook', year: 1992, category: 'player' }] } as unknown as NonNullable<typeof data.importedHistory>
    const c = new Career(data, 11, data.league.teams[0]!)
    c.handOutFaces(pool(8 * 1200))
    const h = c.getHistory()
    expect(h.hall!.members.map((m) => m.name)).toEqual(['Testman Oldbook'])
    // his photo's name in a mod's face pack, never a portrait from the pool
    expect([...h.legends, ...h.hall!.members].map((x) => x.faceId).filter((f) => f && f !== 'legend_testman_oldbook')).toEqual([])
    expect((c as unknown as { pastFaces: object }).pastFaces).toEqual({})
    expect(isInventedPast('hist-legend-Testman Oldbook')).toBe(false)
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

it('a watched game says who stands behind the benches: a former player as himself at the age he is now, a real man with his photo and no made-up head', () => {
  const c = start(), [a, b] = c.data.league.teams as unknown as string[]
  c.handOutFaces(pool(8 * 1200))
  const books = (c as unknown as { teamStaffMap: Map<string, TeamStaff> }).teamStaffMap, home = books.get(a!)!, away = books.get(b!)!
  const old = [...c.data.players.values()].find((p) => p.age === 34 && isPoolFace(p.faceId))!
  c.data.teams.get(a as never)!.roster = c.data.teams.get(a as never)!.roster.filter((id) => id !== old.id)
  old.age = 47
  home.headCoach = { ...home.headCoach, name: old.name, formerPlayerId: old.id as string, faceId: old.faceId! }
  away.headCoach = { ...away.headCoach, faceId: `Some_Man_${c.year - 58}`, born: undefined as never }
  away.assistantCoaches[0] = { ...away.assistantCoaches[0]!, unlisted: true }
  const g = c.devExhibition(a!, b!, 3, 'classic'), [boss, second] = g.coaches!.home!, [guest, nobody] = g.coaches!.away!
  expect(boss).toEqual({ id: old.id, name: old.name, age: 47 })
  expect(g.playerHeads![old.id as string]).toBe(headKey(old.faceId!, 47))
  expect(g.playerSkinTones![old.id as string]).toBe(old.skinTone)
  // (hired before the career began: his own portrait all the same)
  const m = home.assistantCoaches[0]!
  expect(second).toEqual({ id: `staff:${m.id}`, name: m.name, age: c.year - m.born! })
  expect(g.playerHeads![`staff:${m.id}`]).toBe(headKey(m.faceId!, c.year - m.born!))
  expect(guest).toMatchObject({ age: 58, picturedAt: 58 })
  expect(g.playerPhotos![guest!.id]).toBe(`Some_Man_${c.year - 58}`)
  expect(g.playerHeads![guest!.id]).toBeUndefined()
  expect(nobody).toBeNull()
  // nobody behind a bench is listed among the players
  for (const one of [boss, second, guest]) expect(g.playerNames[one!.id]).toBeUndefined()
  expect(c.devExhibition(a!, b!, 3, 'classic').coaches).toEqual(g.coaches)
})
