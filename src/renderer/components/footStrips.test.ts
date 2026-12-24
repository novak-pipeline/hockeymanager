import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** Calls, texts and toasts used to float over the lower right corner, where every screen keeps its buttons. */
const css = readFileSync('src/renderer/index.css', 'utf8').replace(/\r/g, '')
const rule = (selector: string): string => css.split(`\n${selector} {`)[1]?.split('}')[0] ?? ''

describe('nothing sits on top of a button', () => {
  it('a call or a text is a strip in the layout, so the screen above it makes room', () => {
    expect(rule('.phone-strip')).toContain('flex-shrink: 0')
    expect(rule('.phone-strip')).not.toMatch(/position:\s*(fixed|absolute)/)
    for (const f of ['PhoneCallOverlay', 'PhoneTextOverlay']) {
      const src = readFileSync(`src/renderer/components/${f}.tsx`, 'utf8')
      expect(src, f).toContain('phone-strip')
      expect(src, f).not.toMatch(/position:\s*['"]fixed['"]/)
    }
  })

  it('the shell keeps a row free while a toast is up', () => {
    expect(rule('body:has(.toast-stack) .app-right') || css).toMatch(/padding-bottom:\s*\d+px/)
    expect(css).toContain('body:has(.toast-stack) .app-right { padding-bottom: 42px; }')
  })
})
