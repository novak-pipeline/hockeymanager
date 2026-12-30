import { describe, expect, it } from 'vitest'
import { findNames } from './findNames'

const index = new Map([['emil stroud', 'p1'], ['ola van berg', 'p2'], ['ty marsh jr.', 'p3'], ['harbor kings', 'team:t1'], ["pat o'dell", 'p4']])
const found = (t: string): string[] => findNames(t, index).map((f) => { expect(t.slice(f.start, f.end)).toBe(f.name); return f.id })

describe('names in free text', () => {
  it('at the end of a sentence, with the next one starting on a capital', () => {
    expect(found("Emil Stroud. I'd go back tomorrow to see him again.")).toEqual(['p1'])
    expect(found('We signed Emil Stroud.')).toEqual(['p1'])
  })
  it('after a capitalized word, in a possessive, with a suffix, two in one run', () => {
    expect(found('When Emil Stroud skates')).toEqual(['p1'])
    expect(found("Emil Stroud's deal, Pat O'Dell’s too")).toEqual(['p1', 'p4'])
    expect(found('Ty Marsh Jr. scored')).toEqual(['p3'])
    expect(found('Ola Van Berg Harbor Kings')).toEqual(['p2', 'team:t1'])
  })
  it('leaves other words alone', () => expect(found('Good Morning Harbor. Emil said no.')).toEqual([]))
})
