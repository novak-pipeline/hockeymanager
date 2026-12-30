/** You ring one of your men (docs/PHONE.md): what he says is so, what you ask of him happens, and a second call brings nothing new. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { MAN_STORIES, MAN_STORY_IDS } from '@engine/phone/manCalls'
import { Career } from './career'
import { manAsk } from './manDesk'

const make = (seed = 77): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
const strip = (x: any): string => JSON.stringify({ ...x.exportSnapshot('a', 'b'), phone: null })
const run = (c: any, days: number): void => { const to = c.currentDay + days; for (let i = 0; i < 200 && c.currentDay < to; i++) c.step() }
const men = (c: any): any[] => c.userTeam.roster.map((id: string) => c.data.players.get(id))
const thread = (c: any, id: string): any => c.getPhoneThread(`player:${id}`)
const lastSaid = (c: any, id: string): string => c.phone.threads.find((t: any) => t.id === `player:${id}`).msgs.filter((m: any) => m.by === '' && !m.note && !m.call).at(-1).text

describe('ringing your own men', () => {
  it('reaches everybody here, on the farm and signed, with whole sentences', () => {
    const c = make(); run(c, 20)
    const ids = [...c.userTeam.roster, ...c.phoneFarmIds()] as string[]
    const said = new Set<string>()
    const book = c.getPhoneBook()
    for (const id of ids) expect(book.find((r: any) => r.threadId === `player:${id}`)?.topics.length, id).toBeGreaterThan(0)
    for (const id of ids) {
      const topics = thread(c, id).topics.filter((t: any) => MAN_STORY_IDS.has(t.story))
      expect(topics.length, id).toBeGreaterThan(0)
      for (const t of topics) {
        const r = c.phoneStart(`player:${id}`, t.story)
        expect(r, t.story).toBeTruthy()
        said.add(t.story)
        // One option of each, so the replies are read too, and the call is over.
        const o = r.options[said.size % Math.max(1, r.options.length)]
        if (o) c.phoneAnswer(r.talkId, o.id)
      }
      for (const m of c.phone.threads.find((t: any) => t.id === `player:${id}`).msgs) {
        expect(m.text, m.text).not.toMatch(/[{}]|undefined|null|NaN|true|false/)
        expect(m.text).not.toContain('—')
      }
    }
    expect(said.size).toBeGreaterThanOrEqual(8)
  })

  it('he names the thing that weighs on him, once, and hearing him out eases it a little', () => {
    const c = make(); run(c, 10)
    const p = men(c).find((x) => x.position === 'W')
    p.moraleMemory = [{ kind: 'brokenPromise', weight: -4, note: 'x', year: c.year, day: c.currentDay }]
    p.personality.loyalty = 14
    const a = manAsk(c.manHost(), p.id)!
    expect(a.f).toMatchObject({ why: 'word', sore: true })
    const r = c.phoneStart(`player:${p.id}`, 'mcMood')
    expect(lastSaid(c, p.id)).toMatch(/promised|word/)
    c.phoneAnswer(r.talkId, 'hear')
    const w = p.moraleMemory[0].weight, m = p.morale
    expect(w).toBeGreaterThan(-4); expect(w).toBeLessThan(-3)
    expect(c.getPlayer(p.id).toldYou[0].story).toBe('mcMood')
    // Again the same week: nothing new, nothing to win.
    c.phone.lastOf[`mcMood|player:${p.id}`] ??= c.todayISO()
    const again = c.phoneStart(`player:${p.id}`, 'mcMood')
    expect((again?.options ?? []).length).toBe(0)
    expect(p.moraleMemory[0].weight).toBe(w); expect(p.morale).toBe(m)
  })

  it('what you ask of him happens: practice, a kid, a job, a word with a team-mate', () => {
    const c = make(); run(c, 10)
    const p = men(c).find((x) => x.position === 'D' && !x.injuryStatus)
    let r = c.phoneStart(`player:${p.id}`, 'mcWork')
    const o = r.options[0].id
    c.phoneAnswer(r.talkId, o)
    expect(new Map(c.practiceState.perPlayerFocus).get(p.id)).toBe(o)
    r = c.phoneStart(`player:${p.id}`, 'mcJob')
    expect(r.options.length).toBeGreaterThan(0)
    const f = manAsk(c.manHost(), p.id)!.f
    c.phoneAnswer(r.talkId, 'a')
    expect(p.lineRole === f.id_a || c.interactions.some((i: any) => i.playerId === p.id && i.kind === 'roleChange') || /No\.|won't/.test(lastSaid(c, p.id))).toBe(true)
    // A mentor.
    const mentor = men(c).map((x) => ({ x, a: manAsk(c.manHost(), x.id)! })).find(({ a }) => a.f.kidId && a.f.mentorTook)
    if (mentor) { c.phoneStart(`player:${mentor.x.id}`, 'mcMentor'); expect(c.mentorships.get(mentor.a.f.kidId)).toBe(mentor.x.id) }
    // The captain and a man who is down.
    const cap = c.phoneCaptain(), low = men(c).find((x) => x.id !== cap && x.id !== p.id)
    for (const x of men(c)) x.morale = 70
    low.morale = 30; c.data.players.get(cap).injuryStatus = null
    c.lockerRooms.get(c.userTeamId).relationships = []
    c.phoneStart(`player:${cap}`, 'mcLead')
    expect(low.morale).toBe(32)
    expect(manAsk(c.manHost(), cap)!.f.leadTook).toBe('done')
  })

  it('a reminder comes on its day, from the assistant, with a way to the man', () => {
    const c = make(); run(c, 5)
    const id = `player:${c.userTeam.roster[3]}`
    const on = c.phoneRemind(id, 7).remindOn
    run(c, 5)
    expect(c.phone.remind).toHaveLength(1)
    for (let i = 0; i < 12 && c.phone.remind; i++) { for (const t of c.phone.talks) if (t.threadId === 'agm') t.state = 'done'; c.step() }
    expect(c.todayISO() >= on).toBe(true)
    const talk = c.phone.talks.find((t: any) => t.story === 'remind')
    expect(c.phoneAnswer(talk.id, 'now').link).toMatchObject({ screen: 'phone', threadId: id })
  })

  it('a career that never rings anybody is the same day by day, and looking costs nothing', () => {
    const a = make(5), b = make(5)
    for (let i = 0; i < 12; i++) { a.step(); b.step(); b.getPhoneBook(); thread(b, b.userTeam.roster[i]) }
    expect(strip(b)).toBe(strip(a))
  })

  it('every call has wording for each man it can meet, three ways or more', () => {
    for (const s of MAN_STORIES) expect((s.mine!.say as any[]).length, s.id).toBeGreaterThanOrEqual(3)
  })
})
