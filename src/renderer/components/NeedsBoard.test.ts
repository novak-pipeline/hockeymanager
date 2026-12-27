/** "Your needs" after the deadline: a trade target still shows, for the summer, but with no button that cannot work. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { NeedCandidateView } from '../../engine/career/views'
import { SimClient } from '../../worker/client'
import { SimContext } from '../hooks/useSim'
import { NavContext } from './NavContext'
import { CandidateRow } from './NeedsBoard'

const man = (kind: NeedCandidateView['kind']): NeedCandidateView => ({
  kind, playerId: 'p1', name: 'Anton Berg', position: 'D', age: 27, overall: 74, hand: 'L',
  teamId: 't2', teamAbbr: 'OTT', capHit: 3_000_000, years: 2, cost: 'Signed for 2 more seasons.', fit: 'Second pair',
} as NeedCandidateView)

const client = new SimClient({ postMessage: () => undefined, terminate: () => undefined, onmessage: null })
function row(kind: NeedCandidateView['kind'], tradesOpen: boolean): string {
  return renderToStaticMarkup(createElement(SimContext.Provider, { value: client },
    createElement(NavContext.Provider, { value: { screen: 'trades', params: {}, navigate: () => undefined, goBack: () => undefined, canGoBack: false } },
      createElement(CandidateRow, { c: man(kind), marketOpen: false, tradesOpen, onChanged: () => undefined }))))
}

describe('the needs board while trades are shut', () => {
  it('offers Enquire and Shop him only when a trade can be made', () => {
    expect(row('trade', true)).toContain('Enquire')
    expect(row('move', true)).toContain('Shop him')
    for (const kind of ['trade', 'move'] as const) {
      const html = row(kind, false)
      expect(html).toContain('Anton Berg')
      expect(html).not.toMatch(/Enquire|Shop him/)
    }
  })

  it('leaves free-agent talks and re-signings alone', () => {
    expect(row('fa', false)).toContain('Talks')
    expect(row('resign', false)).toContain('Re-sign')
  })
})
