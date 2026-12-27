import { describe, expect, it } from 'vitest'
import { plateName } from './plateName'

describe('surnames on the plates', () => {
  it('two men with one surname get their initials (one sat in the box while the other lined up for the draw); nobody else does', () => {
    const names = { p208: 'Owen Jaatinen', p242: 'Finn Jaatinen', p1: 'Kai Xiong', x: 'Solo' }
    expect(plateName('p208', names)).toBe('O. Jaatinen')
    expect(plateName('p242', names)).toBe('F. Jaatinen')
    expect(plateName('p1', names)).toBe('Xiong')
    expect(plateName('x', names)).toBe('Solo')
  })
})
