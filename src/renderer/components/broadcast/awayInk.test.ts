import { describe, expect, it } from 'vitest'
import { awayInk, teamInk } from './BroadcastOverlays'

const black = 0x000000, gold = 0xfcb514, blue = 0x1f4fbf, white = 0xffffff
describe('the visitors on the graphics', () => {
  it('two gold clubs: the visitors show their second colour, with the gold as its edge', () => {
    const home = teamInk({ primary: black, secondary: gold }), away = awayInk({ primary: black, secondary: gold }, { primary: gold, secondary: black })
    expect(home.main).toBe('#fcb514')
    expect(away.main).not.toBe(home.main)
    expect(away.edge).toBe('#fcb514')
    expect(away.on).toBe('#ffffff')
  })
  it('clubs that can be told apart keep their own', () => {
    expect(awayInk({ primary: black, secondary: gold }, { primary: blue, secondary: white })).toEqual(teamInk({ primary: blue, secondary: white }))
  })
})
