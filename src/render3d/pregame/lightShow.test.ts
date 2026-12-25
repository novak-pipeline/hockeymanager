import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { LightShow } from './lightShow'

afterEach(() => { vi.unstubAllGlobals() })
it('the crest goes on the ice whole when it loads after the show has begun; the letter is only for a club without one', () => {
  const drawn: unknown[] = [], words: string[] = []
  const x = new Proxy({ measureText: () => ({ width: 10 }), drawImage: (a: unknown) => { drawn.push(a) }, fillText: (t: string) => { words.push(t) } } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (() => ({ addColorStop: () => {} })) , set: () => true })
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => x }) })
  const show = new LightShow({ banks: [], house: () => {} } as unknown as ConstructorParameters<typeof LightShow>[0], 0x111111, 0xffc020, null, 'Pine City', 5)
  expect(words).toContain('P')
  expect(drawn).toEqual([])
  const crest = Object.assign(new THREE.Object3D(), { width: 200, height: 160 }) as never
  words.length = 0
  show.setCrest(crest); show.setCrest(crest)
  expect(drawn).toEqual([crest])
  expect(words).toEqual([])
})
