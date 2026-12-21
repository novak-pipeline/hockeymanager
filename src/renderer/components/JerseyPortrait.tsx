/**
 * JerseyPortrait — a generated portrait wearing the player's current club's home sweater. The portrait ships in one
 * plain base shirt with a shirt mask beside it (docs/FACES-AND-CRESTS.md); this paints the shirt in the club's body
 * colour with the collar and (when the kit has one) the shoulder yoke in its trim, on a canvas, from the club's
 * identity kit. Colours are props, so a trade re-renders it in the new club's colours at once. Without a kit it
 * uses the palette (primary body, secondary trim).
 */
import { useEffect, useRef, type CSSProperties } from 'react'
import type { KitSpec } from '@domain/clubIdentity'
import type { ClubPalette } from '@render2d/clubArt/colour'
import { drawSewnCrest, type CrestArt } from '@render2d/clubArt/crest'
import { crestImageReady } from '@render2d/clubArt/crestImages'
import { crestKeyline, resolveKit, type ResolvedKit } from '@render2d/clubArt/kit'
import { paintBody } from '@render2d/clubArt/pattern'
import { neckline, shirtKey, tintShirt, type JerseyColours, type Neckline } from '@render2d/faces/jerseyTint'

/** The colours a portrait's shirt takes for a club (home kit when given). */
export function jerseyColours(palette: ClubPalette, kit?: KitSpec): JerseyColours {
  if (!kit) return { body: palette.primary, collar: palette.secondary, shoulders: null }
  const k = resolveKit(kit, palette)
  // contrast sleeves run up over the shoulders, so a raglan sweater shows them where a yoke would be
  const shoulders = k.shoulders.style !== 'none' ? k.shoulders.hex : k.pattern?.style === 'raglan' ? k.pattern.hex : null
  return { body: k.body, collar: k.collar.hex === k.body ? palette.secondary : k.collar.hex, shoulders }
}

/** Chest-to-hem height of the sweater and its half width, in portrait frames, for a head-and-shoulders picture. */
const SWEATER_H = 1.05
const SWEATER_HALF_W = 0.44
/** Below this size the pattern and crest would only be noise. */
const DESIGN_MIN_PX = 40

/** The sweater's front drawn flat where the shirt is: the club's pattern, and the top of the crest under the collar. */
function paintDesign(ctx: CanvasRenderingContext2D, n: number, at: Neckline, kit: ResolvedKit, crest: CrestArt | null): void {
  // the collar's lowest point is about a tenth of the way down the chest
  const top = (at.y - 0.1) * n
  const cx = at.x * n
  if (kit.pattern) {
    // the cloth runs on past the drawn sweater's edges: round the sides, and (up-and-down stripes) over the shoulders
    const style = kit.pattern.style
    const wide = style === 'chestBand' || style === 'blanket' || style === 'sidePanels' ? 2 : 1
    const over = style === 'sidePanels' || style === 'pinstripes' ? 0.3 * n : 0
    if (style === 'raglan') {
      ctx.fillStyle = `#${kit.pattern.hex.toString(16).padStart(6, '0')}`
      ctx.fillRect(0, 0, cx - SWEATER_HALF_W * n + 3, n)
      ctx.fillRect(cx + SWEATER_HALF_W * n - 3, 0, n, n)
    }
    paintBody(ctx, kit, 'front', 75, (x, y) => [
      cx + (Math.abs(x) > 0.999 ? x * wide : x) * SWEATER_HALF_W * n,
      top + (1 - y) * SWEATER_H * n - (y > 0.999 ? over : 0),
    ])
  }
  if (crest) {
    const side = 0.3 * n
    drawSewnCrest(ctx, crest, cx - side / 2, (at.y + 0.05) * n, side, crestKeyline(kit))
  }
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
  /** The club's crest for the chest (small level of detail). */
  crest?: CrestArt | undefined
  size: number
  alt?: string
  className?: string
  /** Extra canvas styles; `fill` cards size the canvas by CSS instead of by `size`. */
  style?: CSSProperties
  fill?: boolean
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const { body, collar, shoulders } = jerseyColours(props.palette, props.kit)
  const resolved = props.kit ? resolveKit(props.kit, props.palette) : null
  const design = useRef<{ kit: ResolvedKit | null; crest: CrestArt | null }>({ kit: null, crest: null })
  design.current = { kit: resolved, crest: props.crest ?? null }
  // repaint when the design changes, not on every render
  const designKey = resolved ? `${JSON.stringify(resolved.pattern ?? null)}:${props.crest?.image ?? props.crest?.layers.length ?? ''}` : ''
  useEffect(() => {
    let live = true
    const crestUrl = design.current.crest?.image
    void Promise.all([load(props.src, props.mask), crestUrl ? crestImageReady(crestUrl) : null]).then(([{ img, mask }]) => {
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
      const { kit, crest } = design.current
      const at = kit && n >= DESIGN_MIN_PX ? neckline(m, n) : null
      let flat: Uint8ClampedArray | undefined
      if (kit && at) {
        ctx.clearRect(0, 0, n, n)
        paintDesign(ctx, n, at, kit, crest)
        flat = ctx.getImageData(0, 0, n, n).data
      }
      tintShirt(data.data, m, { body, collar, shoulders }, shirtKey(data.data, m), flat)
      ctx.putImageData(data, 0, 0)
    }).catch(() => {})
    return () => { live = false }
  }, [props.src, props.mask, props.size, body, collar, shoulders, designKey])
  return <canvas ref={ref} role="img" aria-label={props.alt ?? 'portrait'} className={props.className} style={{ ...(props.fill ? {} : { width: props.size, height: props.size }), display: 'block', ...props.style }} />
}
