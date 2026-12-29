import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ManLighting } from './manLight'
import { wholeGear, type WholeTex } from './wholeSkater'
import { facesOffCard, FACES_KEPT, FACE_CORNERS, faceUniforms, facesHeld, headStart, loadManFace, putFace, readFacesAhead, setHeadSource, shapeTexture, type FaceUniforms, type ManFace } from './manFace'

const wearer = (from = 0): THREE.Material => { const m = new THREE.MeshStandardMaterial(); m.userData.face = faceUniforms(from); return m }
const table = (): Uint16Array => Uint16Array.from({ length: FACE_CORNERS * 6 }, (_, i) => i % 60000)
const face = (): ManFace => ({ tone: 2, skin: [0.5, 0.3, 0.2], iris: [0.1, 0.2, 0.3], hair: { colour: [0.4, 0.2, 0.1], long: 0.7, back: 0.25 }, shape: shapeTexture(table().buffer as ArrayBuffer), picture: new THREE.Texture() })
const of = (m: THREE.Material): FaceUniforms => m.userData.face as FaceUniforms

describe('a face of his own on the whole skater', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps every corner\'s move and turn where the shader reads them', () => {
    const from = table(), to = shapeTexture(from.buffer as ArrayBuffer).image.data as unknown as Uint16Array
    for (const i of [0, 1, 63, 64, 5000, FACE_CORNERS - 1]) {
      expect([...to.slice(i * 8, i * 8 + 3)]).toEqual([...from.slice(i * 6, i * 6 + 3)])
      expect([...to.slice(i * 8 + 4, i * 8 + 7)]).toEqual([...from.slice(i * 6 + 3, i * 6 + 6)])
    }
  })

  it('refuses a table made for another head', () => {
    expect(() => shapeTexture(new ArrayBuffer(12))).toThrow()
  })

  it('goes on one wearer only, and comes off without a trace', () => {
    const a = wearer(), b = wearer()
    putFace(a, face())
    expect(of(a).uManOn.value).toBe(1)
    expect(of(a).uManGrow.value.toArray()).toEqual([0.7, 0.25])
    expect(of(b).uManOn.value).toBe(0)
    putFace(a, null)
    expect(of(a).uManOn.value).toBe(0)
    expect(of(a).tManShape.value).toBe(of(b).tManShape.value)
    expect(() => putFace(undefined, null)).not.toThrow()
    expect(() => putFace(new THREE.MeshBasicMaterial(), null)).not.toThrow()
  })

  it('names nothing twice in the shader of the TV look, where the building lights him too', () => {
    // (two declarations of one name and the card refuses the whole man: no head, no gloves, no skates, and no error but in the console)
    const t = new THREE.Texture(), gear = wholeGear({ cloth: t, clothN: t, gearD: t, gearN: t, gearR: t, gearM: t } as unknown as WholeTex, 0, 0, 0, ['head'])
    new ManLighting().patch(gear)
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> }
    gear.onBeforeCompile(shader as never, null as never)
    for (const code of [shader.vertexShader, shader.fragmentShader]) {
      const names = [...code.matchAll(/\b(?:uniform|varying|attribute)\s+(?:(?:lowp|mediump|highp)\s+)?\w+\s+(\w+)/g)].map((m) => m[1]!)
      expect(names).toContain('uManOn')
      if (code === shader.fragmentShader) expect(names).toContain('uLookBeard')
      expect(names.filter((n, k) => names.indexOf(n) !== k)).toEqual([])
    }
  })

  it('finds the head behind the cloth in the corner list', () => {
    expect(headStart({ groups: [{ start: 0, group: 'cloth' }, { start: 900, group: 'gear' }] })).toBe(900)
    expect(headStart(null)).toBe(0)
  })

  it('a man without files plays with the general head', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('none')))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await loadManFace('nobody')).toBeNull()
  })

  it('sends the heads of the evening to the card one at a time, each man once, and stops when another game opens', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 1, height: 1 }))
    const { shape: _s, picture: _p, ...info } = face()
    setHeadSource(async (key) => (key === 'dhm-9002@28' ? null : { shape: table().buffer as ArrayBuffer, info, picture: new Blob([]) }))
    const sent: THREE.Texture[] = [], heads = ['dhm-9001@28', 'dhm-9002@28', 'dhm-9001@28', 'dhm-9003@28', 'dhm-9004@28']
    await readFacesAhead(heads, (t) => { sent.push(t) }, () => sent.length < 4)
    setHeadSource(null)
    const [a, b] = await Promise.all([loadManFace('dhm-9001@28'), loadManFace('dhm-9003@28')])
    expect(sent).toEqual([a!.shape, a!.picture, b!.shape, b!.picture])
    // (and a closed game holds none of them, though they stay read)
    let off = 0
    for (const t of sent) t.addEventListener('dispose', () => { off++ })
    facesOffCard()
    await Promise.resolve()
    expect(off).toBe(4)
    expect(await loadManFace('dhm-9001@28')).toBe(a)
  })

  it('does not hold a whole career of faces', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('none')))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (let i = 0; i < FACES_KEPT * 3; i++) await loadManFace(`man-${i}`)
    expect(facesHeld()).toBe(FACES_KEPT)
  })
})
