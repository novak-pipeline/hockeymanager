/** The tidy phone (docs/PHONE.md): who is on top, what is put away and what brings it back, and a date said once. */
import { describe, expect, it } from 'vitest'
import { keepPhone, sayMine, tell, threadOf, type PhoneHost } from './desk'
import { hydratePhone, emptyPhone } from './types'
import { phoneView, pinsOf, previewOf, type PhoneSource } from './view'

const host = (today: string): PhoneHost => ({ today, year: 2030, day: 1, hand: () => undefined, apply: () => undefined })
const src: PhoneSource = { contact: (id) => ({ name: id, role: 'player', sub: 'Centre' }), extras: () => [], pending: (id) => (id === 'player:w' ? { talkId: 'pi:1', state: 'mine', options: [], at: '2030-10-02T18:00', until: 'Oct 9' } : undefined) }
const one = [{ id: 'x', text: 'All good.' }]

describe('the thread list', () => {
  it('has who waits for you first, then the pinned, then the rest by date', () => {
    const st = emptyPhone()
    tell(st, host('2030-10-01'), one, {}, 'a', 'player:c7')
    tell(st, host('2030-10-05'), one, {}, 'b', 'player:late')
    tell(st, host('2030-10-03'), one, {}, 'c', 'player:mid')
    expect(phoneView(st, src, ['player:w'], 'c7').rows.map((r) => r.threadId)).toEqual(['player:w', 'player:c7', 'player:late', 'player:mid'])
  })
  it('puts a thread away without losing a word, and a new message brings it back', () => {
    const st = emptyPhone()
    tell(st, host('2030-10-01'), one, {}, 'a', 'gm:t1')
    keepPhone(st, 'archive', ['gm:t1'], '2030-11-20', [])
    const row = (): any => phoneView(st, src, []).rows[0]
    expect(row()).toMatchObject({ archived: true, unread: 0 })
    expect(threadOf(st, 'gm:t1').msgs).toHaveLength(1)
    tell(st, host('2030-11-20'), one, {}, 'b', 'gm:t1')
    expect(row().archived).toBeUndefined()
    expect(row().unread).toBe(1)
    keepPhone(st, 'archive', ['gm:t1'], '2030-11-20', [])
    keepPhone(st, 'restore', ['gm:t1'], '2030-11-20', [])
    expect(row().archived).toBeUndefined()
  })
  it('marks everything read, and remembers pins', () => {
    const st = emptyPhone()
    tell(st, host('2030-10-01'), one, {}, 'a', 'gm:t1')
    sayMine(st, host('2030-10-01'), 'coach', 'Hello.')
    keepPhone(st, 'readAll', [], '2030-10-01', [])
    expect(phoneView(st, src, []).unread).toBe(0)
    expect(pinsOf(st, 'c7')).toEqual(['coach', 'player:c7', 'agm'])
    keepPhone(st, 'unpin', ['agm'], '2030-10-01', pinsOf(st, 'c7'))
    keepPhone(st, 'pin', ['gm:t1'], '2030-10-01', pinsOf(st, 'c7'))
    expect(pinsOf(hydratePhone(JSON.parse(JSON.stringify(st))), 'other')).toEqual(['coach', 'player:c7', 'gm:t1'])
  })
  it('does not say the date twice', () => {
    expect(previewOf('On Nov 13 Vane took his place.', '2030-11-13T18:00')).toBe('Vane took his place.')
    expect(previewOf('On Nov 12 Vane took his place.', '2030-11-13T18:00')).toBe('On Nov 12 Vane took his place.')
  })
})
