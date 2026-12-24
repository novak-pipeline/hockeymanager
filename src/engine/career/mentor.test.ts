import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import {
  MENTOR_TIPS, MENTOR_TIP_IDS, afterFirstYear, dismissMentorTip, freshMentorState, hydrateMentorState, inFirstYear,
  mentorView, setMentorEnabled, tickMentor, type MentorFacts,
} from './mentor'
import { Career } from './career'

/** A first-summer day with nothing pending. */
type Over = { [K in keyof MentorFacts]?: MentorFacts[K] | undefined }
function facts(over: Over = {}): MentorFacts {
  const f: Record<string, unknown> = {
    year: 2026, phase: 'offseason', offseasonStage: 'resign', gamesPlayed: 0, seasonGames: 82,
    teamName: 'Halifax Admirals', agmName: 'Dale Kerr', coachName: 'Marc Bissonnette',
    mandateText: 'Make the playoffs.', summerDecisions: 3, capSpace: '$4.2 million',
    rosterCount: 27, rosterMax: 23, campPending: false, staffMeetingDue: false, waiverClaims: 0,
    openConversations: 0, tradeOffers: 0, daysToDeadline: null, inPlayoffs: false, outOfPlayoffs: false,
    storylineLive: false,
    ...over,
  }
  for (const k of Object.keys(f)) if (f[k] === undefined) delete f[k]
  return f as unknown as MentorFacts
}

/** Read every note on the desk, oldest first, like a GM pressing "Got it". */
function readAll(st: ReturnType<typeof freshMentorState>): string[] {
  const read: string[] = []
  while (st.active.length > 0) { read.push(st.active[0]!); dismissMentorTip(st, st.active[0]!) }
  return read
}

describe('first-season mentor (docs/MENTOR.md)', () => {
  it('opens with the welcome note only, then the desk once the welcome is read', () => {
    const st = freshMentorState(true, 2027)
    tickMentor(st, facts())
    expect(st.active).toEqual(['welcome'])
    dismissMentorTip(st, 'welcome')
    tickMentor(st, facts())
    expect(st.active[0]).toBe('desk')
  })

  it('a summer takeover reaches the re-signing note in the first summer, not before the desk is read', () => {
    const st = freshMentorState(true, 2027)
    tickMentor(st, facts())
    expect(st.active).not.toContain('resign')
    readAll(st)
    tickMentor(st, facts())
    expect(st.active).toEqual(['desk'])
    readAll(st)
    tickMentor(st, facts())
    expect(st.active).toContain('resign')
    expect(st.active).toContain('board')
  })

  it('says nothing about the re-signing window when no deal is running out', () => {
    const st = freshMentorState(true, 2027)
    for (let i = 0; i < 3; i++) { tickMentor(st, facts({ expiringDeals: 0 })); readAll(st) }
    expect(st.fired).not.toContain('resign')
    tickMentor(st, facts({ expiringDeals: 2 }))
    expect(st.active).toContain('resign')
  })

  it('never fires a note twice, and withdraws one whose moment passed unread', () => {
    const st = freshMentorState(true, 2027)
    for (let i = 0; i < 3; i++) { tickMentor(st, facts()); readAll(st) }
    tickMentor(st, facts({ offseasonStage: 'freeAgency' }))
    expect(st.active).toEqual(['freeAgency'])
    // Free agency closes before he reads it: gone, and it never comes back.
    tickMentor(st, facts({ offseasonStage: 'preseason' }))
    expect(st.active).toEqual([])
    tickMentor(st, facts({ offseasonStage: 'freeAgency' }))
    expect(st.active).toEqual([])
  })

  it('walks the whole first year in calendar order and signs off the next summer', () => {
    const st = freshMentorState(true, 2027)
    const seen: string[] = []
    const day = (f: MentorFacts): void => { tickMentor(st, f); seen.push(...readAll(st)) }
    day(facts()); day(facts()); day(facts())
    day(facts({ offseasonStage: 'freeAgency' }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, campPending: true }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 1 }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 4, staffMeetingDue: true, openConversations: 1 }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 9, storylineLive: true, waiverClaims: 1 }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 12, daysToDeadline: 60, deadlineDate: 'March 6' }))
    day(facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 60, daysToDeadline: 10, deadlineDate: 'March 6' }))
    day(facts({ year: 2027, phase: 'playoffs', offseasonStage: undefined, gamesPlayed: 82, inPlayoffs: true, cupWins: 12 }))
    day(facts({ year: 2027, phase: 'offseason', offseasonStage: 'awards', gamesPlayed: 82 }))
    expect(seen).toEqual([
      'welcome', 'desk', 'board', 'resign', 'freeAgency', 'camp', 'lines', 'firstGame',
      'staffMeeting', 'conversations', 'waivers', 'storylines', 'trades', 'deadline', 'playoffs', 'farewell',
    ])
    expect(st.finished).toBe(true)
    // Done is done: nothing more for this career.
    tickMentor(st, facts({ year: 2028, phase: 'regularSeason', offseasonStage: undefined, staffMeetingDue: true }))
    expect(st.active).toEqual([])
  })

  it('missing the playoffs gets its own note instead of the bracket pep talk', () => {
    const st = freshMentorState(true, 2027)
    st.fired = MENTOR_TIP_IDS.filter((id) => id !== 'missedPlayoffs' && id !== 'playoffs' && id !== 'farewell')
    tickMentor(st, facts({ year: 2027, phase: 'playoffs', offseasonStage: undefined, outOfPlayoffs: true }))
    expect(st.active).toEqual(['missedPlayoffs'])
  })

  it('the year boundaries follow the summer-takeover calendar', () => {
    const st = { startedYear: 2027 }
    expect(inFirstYear({ year: 2026, phase: 'offseason' }, st)).toBe(true)
    expect(inFirstYear({ year: 2027, phase: 'regularSeason' }, st)).toBe(true)
    expect(inFirstYear({ year: 2027, phase: 'playoffs' }, st)).toBe(true)
    expect(afterFirstYear({ year: 2027, phase: 'offseason' }, st)).toBe(true)
    expect(afterFirstYear({ year: 2027, phase: 'regularSeason' }, st)).toBe(false)
    expect(afterFirstYear({ year: 2026, phase: 'offseason' }, st)).toBe(false)
  })

  it('off means off: nothing queues, and switching off clears the desk', () => {
    const st = freshMentorState(false, 2027)
    tickMentor(st, facts())
    expect(mentorView(st, facts()).tips).toEqual([])
    setMentorEnabled(st, true)
    tickMentor(st, facts())
    expect(st.active).toEqual(['welcome'])
    setMentorEnabled(st, false)
    expect(mentorView(st, facts()).tips).toEqual([])
  })

  it('an old save (no mentor field) loads with the mentor off', () => {
    const st = hydrateMentorState(undefined, 2031)
    expect(st.enabled).toBe(false)
    tickMentor(st, facts({ year: 2031 }))
    expect(st.active).toEqual([])
    expect(hydrateMentorState({ enabled: true, startedYear: 2030, active: ['desk'], fired: ['welcome', 'desk'] }, 2031).active).toEqual(['desk'])
  })

  it('every note renders true to its facts: no unfilled slot, no AI tells, short', () => {
    const variants: MentorFacts[] = [
      facts(), facts({ summerDecisions: 0, mandateText: undefined }), facts({ summerDecisions: 1 }),
      facts({ year: 2027, phase: 'playoffs', inPlayoffs: true, cupWins: 16 }), facts({ year: 2027, phase: 'playoffs', inPlayoffs: true }),
      facts({ waiverClaims: 1 }), facts({ waiverClaims: 3 }), facts({ deadlineDate: undefined }),
    ]
    const banned = /\b(?:delve|testament|tapestry|journey|navigate|underscor\w*|highlight\w*|showcas\w*|foster\w*|bolster\w*|pivotal|crucial|robust|seamless\w*|elevat\w*)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|\bnot just\b|\bquietly\b/i
    for (const f of variants) {
      for (const t of MENTOR_TIPS) {
        const text = `${t.title(f)} ${t.body(f)}`
        expect(text, t.id).not.toMatch(/\{|\}|undefined|NaN|\[object/)
        expect(text, t.id).not.toMatch(banned)
        expect(text, t.id).not.toMatch(/\b1 (?:contract decisions|players|wins)\b/)
        // Short enough to read beside the game: four sentences at most.
        expect(t.body(f).split(/(?<=[.!?])\s+/).length, t.id).toBeLessThanOrEqual(4)
        expect(t.body(f).length, t.id).toBeLessThan(420)
      }
    }
  })

  it('names the real facts: the mandate, the deadline date, the cap space, the AGM', () => {
    const f = facts({ year: 2027, phase: 'regularSeason', offseasonStage: undefined, daysToDeadline: 9, deadlineDate: 'March 6' })
    const tip = (id: string): string => MENTOR_TIPS.find((t) => t.id === id)!.body(f)
    expect(tip('welcome')).toContain('Dale Kerr')
    expect(tip('board')).toContain('Make the playoffs')
    expect(tip('deadline')).toContain('March 6')
    expect(tip('freeAgency')).toContain('$4.2 million')
    expect(tip('lines')).toContain('Marc Bissonnette')
  })
})

describe('mentor in a real career', () => {
  it('a new career with the mentor on greets the GM on the dashboard; dismiss and save round-trip', () => {
    const data = generateLeague({ seed: 11 })
    const career = new Career(data, 11, data.league.teams[2]!)
    career.startAtOffseason()
    career.startMentor(true)
    const d = career.getDashboard()
    expect(d.mentor?.enabled).toBe(true)
    expect(d.mentor?.tips[0]?.id).toBe('welcome')
    expect(d.mentor?.tips[0]?.showMe?.screen).toBe('inbox')
    expect(career.dismissMentorTip('welcome')).toBe(true)
    expect(career.getDashboard().mentor?.tips[0]?.id).toBe('desk')
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01T00:00:00Z')))
    const restored = Career.fromSnapshot(snap)
    expect(restored.getDashboard().mentor?.tips[0]?.id).toBe('desk')
  })

  it('an old save without the field loads with the mentor off and plays on', () => {
    const data = generateLeague({ seed: 12 })
    const career = new Career(data, 12, data.league.teams[1]!)
    career.startAtOffseason()
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01T00:00:00Z'))) as Record<string, unknown>
    delete snap.mentor
    delete snap.storylines
    const restored = Career.fromSnapshot(snap as never)
    const d = restored.getDashboard()
    expect(d.mentor?.enabled).toBe(false)
    expect(d.mentor?.tips ?? []).toEqual([])
    expect(d.storylines).toBeUndefined()
    restored.setMentorEnabled(true)
    expect(restored.getDashboard().mentor?.enabled).toBe(true)
  })

  it('the mentor never changes the sim: same seed, mentor on or off, same day-30 standings', () => {
    const run = (on: boolean): string => {
      const data = generateLeague({ seed: 13 })
      const career = new Career(data, 13, data.league.teams[4]!)
      career.startMentor(on)
      for (let i = 0; i < 30; i++) { career.step(); career.getDashboard() }
      return JSON.stringify(career.getDashboard().divisionStandings.map((r) => [r.teamId, r.points]))
    }
    expect(run(true)).toBe(run(false))
  }, 120_000)
})

describe('the first notes belong to the first morning (4d)', () => {
  it('"First morning" and the desk tour go once he has played a game, read or not', () => {
    const st = freshMentorState(true, 2027)
    tickMentor(st, facts())
    expect(st.active).toEqual(['welcome'])
    // The opener has been played: a note about his first morning is late.
    tickMentor(st, facts({ phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 1 }))
    expect(st.active).not.toContain('welcome')
    // And a mentor switched on in December does not greet him as if he had just walked in.
    const late = freshMentorState(true, 2027)
    tickMentor(late, facts({ phase: 'regularSeason', offseasonStage: undefined, gamesPlayed: 30 }))
    expect(late.active).not.toContain('welcome')
    expect(late.active).not.toContain('desk')
  })
})
