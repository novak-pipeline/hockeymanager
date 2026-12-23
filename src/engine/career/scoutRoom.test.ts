/** The scouts' arguments and the war room's: what is asked, what an answer does, who was right (scoutRoom.ts, warRoomAsk.ts). */
import { describe, expect, it } from 'vitest'
import { buildLookAsk, buildProAsk, buildSplitAsk, scoutCallRecord, settlePro, splitEnds, splitVerdict, type ScoutCall, type ScoutKid, type ScoutPro, type ScoutSeat, type ScoutView } from './scoutRoom'
import { SCOUT_ROOM_POOLS } from './scoutRoomLines'
import { warRoomAsks } from './warRoomAsk'
import type { PreDraftItem } from './preDraftMeeting'

const seat = (id: string, name: string, title = 'Area Scout', demeanor = 'calm'): ScoutSeat => ({ id, name, title, role: 'areaScout', seat: 'sc', demeanor }) as ScoutSeat
const lind = seat('s1', 'Mats Lind', 'Head Scout', 'fiery')
const elkin = seat('s2', 'Paul Elkin')
const roy = seat('s3', 'Luc Roy')
const man = (id: string, name: string): ScoutKid['man'] => ({ playerId: id, name, position: 'C', age: 18, role: '', rows: [] })
const view = (scout: ScoutSeat, rank: number, lean: number): ScoutView => ({ scout, rank, lean, ev: { name: 'Al Moreau', goalie: false }, reason: lean > 0 ? 'He wins every race to the puck.' : 'He disappears when it gets heavy.' })
const kid = (id: string, name: string, views: ScoutView[]): ScoutKid => ({ id, name, man: man(id, name), ours: 25, book: 31, eyes: views.length, views })
const pro = (id: string, name: string, over: Partial<ScoutPro> = {}): ScoutPro => ({ id, name, man: man(id, name), age: 28, pts: 40, gp: 50, min: 20, goalie: false, thin: true, role: 'a top-six forward', mid: 78, ufa: true, ...over })

describe('two scouts, one kid', () => {
  it('is only a split when they are far apart and on opposite sides of the room', () => {
    expect(splitEnds(kid('k', 'Al Moreau', [view(lind, 12, 2), view(elkin, 40, -2)]))).not.toBeNull()
    expect(splitEnds(kid('k', 'Al Moreau', [view(lind, 20, 2), view(elkin, 22, -2)]))).toBeNull()
    expect(splitEnds(kid('k', 'Al Moreau', [view(lind, 12, 2), view(elkin, 40, 1)]))).toBeNull()
  })
  it('each answer does something different, and somebody speaks for both sides', () => {
    const b = buildSplitAsk(kid('k', 'Al Moreau', [view(lind, 12, 2), view(elkin, 40, -2)]), roy, 'x', new Set())!
    expect(new Set(b.options.map((o) => JSON.stringify(o.action))).size).toBe(3)
    expect(new Set(b.ask.takes.map((t) => t.stance)).size).toBe(2)
    expect(JSON.stringify(b)).not.toMatch(/[{][a-zA-Z]+[}]/)
    expect(b).toEqual(buildSplitAsk(kid('k', 'Al Moreau', [view(lind, 12, 2), view(elkin, 40, -2)]), roy, 'x', new Set()))
    for (const o of b.options) expect(b.ask.after[o.id]!.length).toBeGreaterThan(0)
  })
  it('draft day says who was nearer, both ways, and an undrafted kid counts against the man who was high', () => {
    expect(splitVerdict(12, 40, 14)).toBe('for')
    expect(splitVerdict(12, 40, 38)).toBe('against')
    expect(splitVerdict(12, 40, 26)).toBe('mixed')
    expect(splitVerdict(38, 73, undefined)).toBe('against')
  })
  it('one traveller, two kids: each on one man\'s word', () => {
    const b = buildLookAsk(kid('a', 'Al Moreau', [view(elkin, 20, 1)]), kid("b", "Bo Ek", [{ ...view(roy, 30, 1), ev: { name: "Bo Ek", goalie: false } }]), seat('s4', 'Tom Hale'), lind, 'x', new Set())!
    expect(b.options.map((o) => (o.action.type === 'errand' ? o.action.jobs[0]!.playerId : ''))).toEqual(['a', 'b'])
    for (const t of b.ask.takes) expect(t.text).toMatch(/Moreau|Ek/)
  })
})

describe('a week on a pro', () => {
  const call = (): ScoutCall => ({
    id: 'c', year: 2026, day: 90, kind: 'pro', title: 'A week', playerId: 'a', name: 'Al Moreau', otherId: 'b', otherName: 'Bo Ek', sided: 'for', did: 'a', status: 'open',
    was: { a: { role: 'a top-six forward', mid: 78 }, b: { role: 'a top-six forward', mid: 78 } }, takes: [{ speakerId: 's1', name: 'Mats Lind', title: 'Head Scout', stance: 'for', line: 'x' }, { speakerId: 's2', name: 'Paul Elkin', title: 'Area Scout', stance: 'against', line: 'y' }],
  }) as unknown as ScoutCall
  it('splitting the week buys a shorter look than both men on one player', () => {
    const b = buildProAsk(pro('a', 'Al Moreau'), pro('b', 'Bo Ek'), [lind, elkin], null, 'x', new Set())!
    const days = (id: string): number => { const a = b.options.find((o) => o.id === id)!.action; return a.type === 'errand' ? a.days * a.jobs.length : 0 }
    expect(days('both')).toBeLessThan(days('a'))
  })
  it('the words match the verdict: a read that moved is never reported as unchanged', () => {
    const up = settlePro(call(), [{ playerId: 'a', name: 'Al Moreau', delta: 3, role: 'a top-six forward', who: 'Mats Lind' }], new Set())
    const down = settlePro(call(), [{ playerId: 'a', name: 'Al Moreau', delta: -3, role: 'a top-six forward', who: 'Mats Lind' }], new Set())
    expect([up.verdict, down.verdict]).toEqual(['right', 'wrong'])
    const unmoved = SCOUT_ROOM_POOLS['SC_LATER_POOL']!.filter((v) => v.conditions?.['role'] === 'same').map((v) => v.text.split('{')[0]!.trim()).filter((t) => t.length > 8)
    for (const t of [up.text ?? '', down.text ?? '']) { expect(t).not.toBe(''); for (const u of unmoved) expect(t.startsWith(u)).toBe(false) }
    expect(scoutCallRecord([{ ...call(), status: 'settled', ...down } as ScoutCall], 'Mats Lind')).toEqual({ right: 0, wrong: 1 })
  })
  it('never a rating or a percentage in anything they can say', () => {
    for (const [name, p] of Object.entries(SCOUT_ROOM_POOLS)) for (const v of p) expect(v.text, name).not.toMatch(/%|\brating|overall \d|—/)
  })
})

describe('the war room', () => {
  const k = kid('k', 'Al Moreau', [view(lind, 12, 2), view(elkin, 40, -2)])
  const items: PreDraftItem[] = [
    { id: 'pd1', speakerId: 's1', title: 'Where we split: Al Moreau', intro: [{ speakerId: 's1', text: 'He is mine.' }], defaultOptionId: 'room', options: [
      { id: 'hi', label: 'Lind', detail: '', action: { type: 'boost', id: 'k' } }, { id: 'lo', label: 'Elkin', detail: '', action: { type: 'sink', id: 'k' } }, { id: 'room', label: 'Leave', detail: '', action: { type: 'none' } }] },
    { id: 'pd2', speakerId: 's1', title: 'What we didn\'t see', intro: [], defaultOptionId: '', options: [], info: true },
  ] as unknown as PreDraftItem[]
  it('keeps every id and default, gives each side a voice, and leaves the rest as plain cards', () => {
    const asks = warRoomAsks(items, new Map([['k', k]]), new Map([['s1', lind], ['s2', elkin]]), 'x', new Set())
    expect(asks.map((a) => a.id)).toEqual(['pd1'])
    expect(asks[0]!.options.map((o) => o.id)).toEqual(['hi', 'lo', 'room'])
    expect(asks[0]!.defaultOptionId).toBe('room')
    expect(asks[0]!.ask.takes.map((t) => t.stance).sort()).toEqual(['against', 'for'])
    expect(asks[0]!.title).toBe('How good is Al Moreau?')
  })
})
