/** A portrait wears the club's sweater when it can, and stays the plain picture when it cannot. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FRANCHISES } from '../../data/clubs'
import { PortraitImage, sweaterOf } from './FaceClubs'
import { jerseyColours } from './JerseyPortrait'

const club = (abbr: string) => {
  const c = FRANCHISES.find((f) => f.abbreviation === abbr)!
  return { palette: { primary: c.primary, secondary: c.secondary, tertiary: c.tertiary }, identity: c.identity! }
}
const html = (mask: string | null, sweater: ReturnType<typeof sweaterOf> | undefined): string =>
  renderToStaticMarkup(createElement(PortraitImage, { portrait: { url: 'face.png', mask }, sweater, size: 40, alt: 'Jon Doe' }))

describe('portraits in the club sweater', () => {
  const bos = club('BOS')

  it('a portrait with a mask is painted in the sweater; a photo, or a man without a club, is shown as it is', () => {
    expect(html('mask.png', sweaterOf(bos.palette, bos.identity))).toMatch(/^<canvas[^>]*aria-label="Jon Doe"/)
    expect(html(null, sweaterOf(bos.palette, bos.identity))).toMatch(/^<img src="face.png"/)
    expect(html('mask.png', undefined)).toMatch(/^<img src="face.png"/)
  })

  it('a trade changes body, collar and crest', () => {
    const det = club('DET')
    const before = sweaterOf(bos.palette, bos.identity), after = sweaterOf(det.palette, det.identity)
    expect(jerseyColours(before.palette, before.kit).body).toBe(bos.palette.primary)
    expect(jerseyColours(after.palette, after.kit).body).toBe(det.palette.primary)
    expect(after.crest).not.toEqual(before.crest)
  })

  it('a club without an identity (an old card, a mod club) still gives its colours', () => {
    expect(jerseyColours(sweaterOf({ primary: 0x112233, secondary: 0xffcc00 }).palette)).toEqual({ body: 0x112233, collar: 0xffcc00, shoulders: null })
  })
})
