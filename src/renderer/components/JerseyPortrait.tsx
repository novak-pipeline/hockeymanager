/**
 * JerseyPortrait — a generated portrait wearing the player's current club's home sweater. The portrait ships in one
 * plain base shirt with a shirt mask beside it (docs/FACES-AND-CRESTS.md); this paints the shirt in the club's body
 * colour with the collar and (when the kit has one) the shoulder yoke in its trim, on a canvas, from the club's
 * identity kit. Colours are props, so a trade re-renders it in the new club's colours at once. Without a kit it
 * uses the palette (primary body, secondary trim).
 */
import { useEffect, useRef } from 'react'
import type { KitSpec } from '@domain/clubIdentity'
import type { ClubPalette } from '@render2d/clubArt/colour'
import { resolveKit } from '@render2d/clubArt/kit'
import { shirtKey, tintShirt, type JerseyColours } from '@render2d/faces/jerseyTint'

/** The colours a portrait's shirt takes for a club (home kit when given). */
export function jerseyColours(palette: ClubPalette, kit?: KitSpec): JerseyColours {
  if (!kit) return { body: palette.primary, collar: palette.secondary, shoulders: null }
  const k = resolveKit(kit, palette)
  return { body: k.body, collar: k.collar.hex === k.body ? palette.secondary : k.collar.hex, shoulders: k.shoulders.style === 'none' ? null : k.shoulders.hex }
}

interface Loaded { img: HTMLImageElement; mask: HTMLImageElement }
const cache = new Map<string, Promise<Loaded>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`portrait image failed: ${src.slice(0, 80)}`))
    img.src = src
  })
}

function load(src: string, mask: string): Promise<Loaded> {
  const key = `${src}|${mask}`
  let p = cache.get(key)
  if (!p) {
    p = Promise.all([loadImage(src), loadImage(mask)]).then(([img, m]) => ({ img, mask: m }))
    cache.set(key, p)
  }
  return p
}

export function JerseyPortrait(props: {
  /** Portrait image URL (base shirt). */
  src: string
  /** Its shirt mask URL (R shirt, G collar, B shoulders). */
  mask: string
  palette: ClubPalette
  /** The club's home kit spec (identity.kits.home); omit for palette colours. */
  kit?: KitSpec | undefined
  size: number
  alt?: string
  className?: string
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const { body, collar, shoulders } = jerseyColours(props.palette, props.kit)
  useEffect(() => {
    let live = true
    void load(props.src, props.mask).then(({ img, mask }) => {
      const cv = ref.current
      if (!live || !cv) return
      const n = Math.round(props.size * (window.devicePixelRatio || 1))
      cv.width = n
      cv.height = n
      const ctx = cv.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(mask, 0, 0, n, n)
      const m = ctx.getImageData(0, 0, n, n).data
      ctx.clearRect(0, 0, n, n)
      ctx.drawImage(img, 0, 0, n, n)
      const data = ctx.getImageData(0, 0, n, n)
      tintShirt(data.data, m, { body, collar, shoulders }, shirtKey(data.data, m))
      ctx.putImageData(data, 0, 0)
    }).catch(() => {})
    return () => { live = false }
  }, [props.src, props.mask, props.size, body, collar, shoulders])
  return <canvas ref={ref} role="img" aria-label={props.alt ?? 'portrait'} className={props.className} style={{ width: props.size, height: props.size, display: 'block' }} />
}
