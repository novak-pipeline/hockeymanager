/**
 * Club sweaters on the 3D athletes (procedural + Blender rigs): paints one player's atlas slot from
 * a club identity's kit spec (render2d/clubArt) — body, hem bands, sleeve bands from the cuff,
 * shoulder yoke / contrast shoulders / cape yoke, collar, number in the kit's font and fill, the
 * club crest on the chest, sock bands. Same slot layout as textures.ts paintJerseySlot (torso u
 * wraps the body: 0/1 = chest, 0.5 = back, 0.25/0.75 = shoulders).
 */
import type { TeamKitArt } from '@render2d/rendererContract'
import type { SewnLogo } from './sewnLogo'
import { drawSewnCrest } from '@render2d/clubArt/crest'
import { crestKeyline, numberFontCss, NUMBER_FONTS, shoulderNumber, type ResolvedBand } from '@render2d/clubArt/kit'
import { CHECK_CM, paintBody, sleeveCloth } from '@render2d/clubArt/pattern'
import { ATLAS_REGIONS, ATLAS_GRID, ATLAS_SLOT_PX } from './textures'

const css = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`

/** Torso fractions: where the visible hem starts above the breezers, and cm per torso height. */
const HEM_BASE = 0.17
const TORSO_CM = 58
/** Sleeve: bands start this far up from the cuff; cm per sleeve length. */
const SLEEVE_BASE = 0.1
const SLEEVE_CM = 52
/** Socks: bands start this far down from the top (the breezers cover the top); cm per sock. */
const SOCK_TOP = 0.8
const SOCK_CM = 48

export function paintArtSlot(atlas: HTMLCanvasElement, slot: number, art: TeamKitArt, num: number, goalie: boolean, numberScale = 1, logo?: SewnLogo): void {
  const k = art.kit
  const ctx = atlas.getContext('2d')!
  const S = atlas.width / ATLAS_GRID || ATLAS_SLOT_PX
  const ox = (slot % ATLAS_GRID) * S
  const oy = Math.floor(slot / ATLAS_GRID) * S
  const y = (v: number): number => oy + (1 - v) * S
  ctx.save()
  ctx.beginPath()
  ctx.rect(ox, oy, S, S)
  ctx.clip()
  ctx.fillStyle = css(k.body)
  ctx.fillRect(ox, oy, S, S)

  const [t0, t1] = ATLAS_REGIONS.torso
  const tv = (f: number): number => t0 + f * (t1 - t0)
  const tH = (t1 - t0) * S
  const bandsUp = (bands: ResolvedBand[], v0: number, pxPerCm: number): void => {
    let yy = y(v0)
    for (const b of bands) {
      const h = b.width * pxPerCm
      ctx.fillStyle = css(b.hex)
      ctx.fillRect(ox, yy - h, S, h + 0.5)
      yy -= h
    }
  }

  // ── torso: pattern and hem bands (the chest wraps the seam at u 0/1, the back is centred on 0.5), then the shoulders ──
  const bodyH = 1 - HEM_BASE
  const cmH = TORSO_CM * bodyH
  for (const [view, cu] of [['front', 0], ['front', 1], ['back', 0.5]] as const) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(ox + (cu - 0.25) * S, y(t1), S * 0.5, tH)
    ctx.clip()
    paintBody(ctx, k, view, cmH, (bx, by) => [ox + (cu + bx * 0.25) * S, y(tv(HEM_BASE + by * bodyH))])
    ctx.restore()
  }
  const sh = k.shoulders
  if (sh.style !== 'none') {
    ctx.fillStyle = css(sh.hex)
    if (sh.style === 'yoke') ctx.fillRect(ox, y(t1), S, y(tv(0.8)) - y(t1))
    else if (sh.style === 'contrastShoulders') {
      // shoulder caps only: around u = 0.25 / 0.75, fading to nothing at chest and back
      for (const u of [0.25, 0.75]) {
        ctx.beginPath()
        ctx.moveTo(ox + (u - 0.2) * S, y(t1))
        ctx.lineTo(ox + (u + 0.2) * S, y(t1))
        ctx.lineTo(ox + (u + 0.1) * S, y(tv(0.86)))
        ctx.lineTo(ox + (u - 0.1) * S, y(tv(0.86)))
        ctx.closePath()
        ctx.fill()
      }
    } else {
      // cape yoke: dips to a V at the chest (u 0/1) and the back (u 0.5)
      ctx.beginPath()
      ctx.moveTo(ox, y(t1))
      ctx.lineTo(ox + S, y(t1))
      for (const [u, f] of [[1, 0.7], [0.75, 0.86], [0.5, 0.7], [0.25, 0.86], [0, 0.7]] as const) ctx.lineTo(ox + u * S, y(tv(f)))
      ctx.closePath()
      ctx.fill()
    }
  }
  // collar: a band round the neck, and a V at the chest for the open styles
  ctx.fillStyle = css(k.collar.hex)
  ctx.fillRect(ox, y(t1), S, tH * 0.03)
  if (k.collar.style !== 'crew') {
    for (const cx of [ox, ox + S]) {
      ctx.fillStyle = css(k.collar.hex)
      ctx.beginPath()
      ctx.moveTo(cx - S * 0.07, y(t1))
      ctx.lineTo(cx + S * 0.07, y(t1))
      ctx.lineTo(cx, y(tv(0.86)))
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = k.collar.style === 'vNeckInsert' ? css(k.body) : '#1d2027'
      ctx.beginPath()
      ctx.moveTo(cx - S * 0.045, y(t1))
      ctx.lineTo(cx + S * 0.045, y(t1))
      ctx.lineTo(cx, y(tv(0.9)))
      ctx.closePath()
      ctx.fill()
      if (k.collar.style === 'laceUp') {
        ctx.strokeStyle = '#f2efe6'
        ctx.lineWidth = Math.max(1, S * 0.006)
        for (const f of [0.955, 0.93]) {
          ctx.beginPath()
          ctx.moveTo(cx - S * 0.02, y(tv(f)))
          ctx.lineTo(cx + S * 0.02, y(tv(f - 0.02)))
          ctx.moveTo(cx + S * 0.02, y(tv(f)))
          ctx.lineTo(cx - S * 0.02, y(tv(f - 0.02)))
          ctx.stroke()
        }
      }
    }
  }

  // ── number: big on the back, small on both shoulders ──
  const font = NUMBER_FONTS[k.numbers.font]
  const numStr = String(num)
  const drawNum = (x: number, yy: number, px: number, maxW: number, ink: { fill: number; outline?: number } = k.numbers): void => {
    ctx.save()
    ctx.translate(x, yy)
    ctx.scale(font.squeeze, 1)
    ctx.font = numberFontCss(k.numbers.font, px)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    if (ink.outline !== undefined) {
      ctx.lineWidth = Math.max(2, px * 0.12)
      ctx.strokeStyle = css(ink.outline)
      ctx.strokeText(numStr, 0, 0, maxW / font.squeeze)
    }
    ctx.fillStyle = css(ink.fill)
    ctx.fillText(numStr, 0, 0, maxW / font.squeeze)
    ctx.restore()
  }
  const big = Math.round(tH * (goalie ? 0.36 : 0.42) * numberScale)
  drawNum(ox + S * 0.5, y(tv(0.6)), big, S * 0.3 * numberScale)
  for (const u of [0.25, 0.75]) drawNum(ox + S * u, y(tv(0.7)), tH * 0.12, S * 0.12, shoulderNumber(k, k.shoulders.style === 'capeYoke'))

  // ── crest on the chest (u = 0 / 1 wraps the seam: draw it at both edges) ──
  const cs = tH * 0.36
  for (const cx of [ox, ox + S]) if (logo) ctx.drawImage(logo.canvas, cx - cs / 2, y(tv(0.6)) - cs / 2, cs, cs)
  else drawSewnCrest(ctx, art.crest, cx - cs / 2, y(tv(0.6)) - cs / 2, cs, crestKeyline(k))

  // ── sleeves ──
  const [f0, f1] = ATLAS_REGIONS.sleeve
  const cloth = sleeveCloth(k)
  ctx.fillStyle = css(cloth.hex)
  ctx.fillRect(ox, y(f1), S, (f1 - f0) * S)
  if (cloth.check !== undefined) {
    const q = (CHECK_CM * ((f1 - f0) * S)) / SLEEVE_CM
    ctx.fillStyle = css(cloth.check)
    ctx.globalAlpha = 0.55
    for (let yy = y(f1); yy < y(f0); yy += q * 2) ctx.fillRect(ox, yy, S, q)
    const across = S / 8
    for (let i = 0; i < 4; i++) ctx.fillRect(ox + i * across * 2, y(f1), across, (f1 - f0) * S)
    ctx.globalAlpha = 1
  }
  bandsUp(k.sleeve, f0 + SLEEVE_BASE * (f1 - f0), ((f1 - f0) * S) / SLEEVE_CM)
  if (k.cuffs !== undefined) bandsUp([{ hex: k.cuffs, width: SLEEVE_BASE * SLEEVE_CM }], f0, ((f1 - f0) * S) / SLEEVE_CM)
  if (sh.style === 'yoke' || sh.style === 'contrastShoulders') {
    ctx.fillStyle = css(sh.hex)
    const f = sh.style === 'yoke' ? 0.82 : 0.86
    ctx.fillRect(ox, y(f1), S, y(f0 + f * (f1 - f0)) - y(f1))
  }

  // ── socks: base, bands from the top down ──
  const [s0, s1] = ATLAS_REGIONS.sock
  ctx.fillStyle = css(k.socks.base)
  ctx.fillRect(ox, y(s1), S, (s1 - s0) * S)
  let sy = y(s0 + SOCK_TOP * (s1 - s0))
  const spx = ((s1 - s0) * S) / SOCK_CM
  for (const b of k.socks.stripes) {
    const h = b.width * spx
    ctx.fillStyle = css(b.hex)
    ctx.fillRect(ox, sy, S, h + 0.5)
    sy += h
  }

  // ── knit texture over all cloth ──
  ctx.globalAlpha = 0.05
  ctx.fillStyle = '#000000'
  for (let x = 0; x < S; x += 3) ctx.fillRect(ox + x, y(1), 1, (1 - s0) * S)
  ctx.globalAlpha = 1

  // ── white strip for vertex-coloured parts ──
  const [w0, w1] = ATLAS_REGIONS.white
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(ox, y(w1), S, (w1 - w0) * S)
  ctx.restore()
}
