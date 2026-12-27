import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** At 1280 wide the market table ran past its panel: the clock and the offer buttons were cut off. */
const css = readFileSync('src/renderer/index.css', 'utf8').replace(/\r/g, '')
const narrow = css.split('@media (max-width: 1400px) {').slice(1).map((b) => b.split('\n}')[0]).find((b) => b.includes('.fa-layout')) ?? ''
const screen = readFileSync('src/renderer/screens/FreeAgentMarketScreen.tsx', 'utf8')

describe('the free agent market on a narrow window', () => {
  it('gives the table the whole width, with the cap and the needs in a row above', () => {
    expect(narrow).toMatch(/\.fa-layout \{ grid-template-columns: minmax\(0, 1fr\) !important/)
    expect(narrow).toMatch(/\.fa-side \{ order: -1/)
    expect(screen).toContain('fa-side')
  })
  it('drops the Role column and says the role under our read, so the Market column has room', () => {
    expect(narrow).toMatch(/td:nth-child\(6\) \{ display: none/)
    expect(narrow).toMatch(/td:nth-child\(8\) \{ min-width: 190px/)
    expect(screen).toContain('fa-role-under')
  })
})
