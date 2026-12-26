/** A caption is only ever up over its own man or the wide shot. */
import { describe, expect, it } from 'vitest'
import { CaptionDesk, captionFits, overlayOwner, WIDE, type ShotOn } from './captions'

const man = (who: string, untilS = 5): ShotOn => ({ kind: 'man', who, untilS })
const replay: ShotOn = { kind: 'replay', untilS: 0 }
const run = (d: CaptionDesk, s: number, shot: ShotOn): Array<string | null> => Array.from({ length: Math.round(s * 10) }, () => d.step(0.1, shot))

describe('captions', () => {
  it('fits its own man, the wide shot, and nothing else', () => {
    const o = { players: ['rautio'] }
    expect(captionFits(o, WIDE)).toBe(true)
    expect(captionFits(o, man('rautio'))).toBe(true)
    expect(captionFits(o, man('mattson'))).toBe(false)
    expect(captionFits(o, man('referee'))).toBe(false)
    expect(captionFits(o, replay)).toBe(false)
    expect(captionFits(o, { kind: 'other', untilS: 5 })).toBe(false)
    // a story about the clubs has no man: only the wide shot
    expect(captionFits({ players: [] }, man('mattson'))).toBe(false)
  })

  it('the shutout caption waits out another man\'s close-up and the replay, then goes up on the wide shot', () => {
    const d = new CaptionDesk()
    d.add('shutout', { players: ['rautio'] }, 7)
    expect(run(d, 2, man('mattson')).every((q) => q === null)).toBe(true)
    expect(run(d, 7, replay).every((q) => q === null)).toBe(true)
    expect(run(d, 2, { kind: 'wide', untilS: 1 }).every((q) => q === null)).toBe(true)
    expect(run(d, 7, WIDE).every((q) => q === 'shutout')).toBe(true)
    run(d, 0.3, WIDE)
    expect(d.waiting).toBe(0)
  })

  it('a penalty call: up over the referee, off for the replay, back over the man who got it, before any story', () => {
    const d = new CaptionDesk()
    d.add('story', { players: ['reilly'] }, 7)
    d.add('call', overlayOwner({ kind: 'penaltyCall', playerId: 'virtanen', infraction: 'Elbowing', minutes: 2 })!, 7.5, true)
    // (the foul is still in the wide picture: what it was is said there, though the cut to the referee is near)
    expect(run(d, 1, { kind: 'wide', untilS: 1.2 }).every((q) => q === 'call')).toBe(true)
    expect(run(d, 1.6, man('referee', 1.6)).every((q) => q === 'call')).toBe(true)
    expect(run(d, 6, replay).every((q) => q === null)).toBe(true)
    expect(run(d, 3, man('virtanen')).every((q) => q === 'call')).toBe(true)
    expect(run(d, 4, { kind: 'other', untilS: 4 }).every((q) => q === null)).toBe(true)
    expect(new Set(run(d, 5, WIDE))).toEqual(new Set(['story']))
  })

  it('over any run of shots, what is up always belongs to the picture', () => {
    let r = 7
    const rnd = (): number => ((r = (r * 16807) % 2147483647) / 2147483647)
    const ids = ['a', 'b', 'c', 'referee']
    const d = new CaptionDesk()
    const owner = new Map<string, { players: string[]; call?: boolean }>()
    for (let i = 0; i < 400; i++) {
      if (rnd() < 0.3) {
        const o = { players: rnd() < 0.2 ? [] : [ids[Math.floor(rnd() * 3)]!], call: rnd() < 0.3 }
        owner.set(`c${i}`, o)
        d.add(`c${i}`, o, 7, o.call)
      }
      const k = rnd()
      const shot: ShotOn = k < 0.4 ? { kind: 'wide', untilS: rnd() * 8 } : k < 0.8 ? man(ids[Math.floor(rnd() * 4)]!) : k < 0.9 ? replay : { kind: 'other', untilS: 3 }
      for (const id of run(d, 0.5 + rnd() * 3, shot)) if (id) expect(captionFits(owner.get(id)!, shot)).toBe(true)
    }
  })
})
