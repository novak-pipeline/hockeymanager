import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** At 1440 px, and at 1920 with the interface at 1.5, the draft board pushed the whole room past the window: stars and Draft buttons were cut off. */
const read = (f: string): string => readFileSync(f, 'utf8').replace(/\r/g, '')
const css = read('src/renderer/index.css'), draft = read('src/renderer/screens/DraftScreen.tsx'), combine = read('src/renderer/screens/CombineScreen.tsx')
const block = (px: number): string => css.split(`@media (max-width: ${px}px) {`).slice(1).map((b) => b.split('\n}')[0]!).find((b) => b.includes('.draft-room')) ?? ''

describe('the draft room on a narrow window', () => {
  it('never grows past the window, whatever the board needs', () => {
    expect(css).toMatch(/\.draft-room > \.stack \{ grid-template-columns: minmax\(0, 1fr\)/)
    expect(draft).toContain('<section className="draft-room">')
  })

  it('folds as many cells as headers, and says the same facts under the name', () => {
    expect(block(1600)).toMatch(/\.db-wide \{ display: none/)
    expect(block(1600)).toMatch(/\.db-under \{ display: block/)
    expect(draft.match(/className: 'db-wide'/g)).toHaveLength(5)
    expect(draft.match(/<td className="(small )?db-wide"/g)).toHaveLength(5)
    const under = draft.split('className="db-under')[1]!.split('</div>')[0]!
    for (const fact of ['leagueAbbr', 'p.age', 'p.shoots', 'heightCm', 'weightKg', 'collegeClass']) expect(under).toContain(fact)
  })

  it('gives a combine card room for a whole name', () => {
    expect(css).toMatch(/\.combine-cards \{[^}]*auto-fill, minmax\(min\(100%, 310px\), 1fr\)/)
    expect(combine).toContain('className="combine-cards"')
  })
})
