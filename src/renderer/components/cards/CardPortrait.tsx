/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the portrait a player has in a mod, in the sweater of the club printed on the card when it can wear one
 * (a card keeps the club it was printed for), else a drawn player in that club's colours. A studio photo is
 * cut off its backdrop first, so he stands on the card's own ice in front of his number and the foil.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { cutBackdrop } from '@render2d/faces/backdrop'
import { getPortrait, type Portrait } from '../../lib/mods'
import { sweaterOf, useSweater, type Sweater } from '../FaceClubs'
import { portraitCanvas } from '../JerseyPortrait'
import { DrawnPlayer, type PortraitProps } from './DrawnPlayer'

/** Portraits already fetched this session (null = this player has none). */
const faces = new Map<string, Portrait | null>()

function usePortrait(faceId: string | undefined): Portrait | null {
  const [portrait, setPortrait] = useState<Portrait | null>(faceId ? faces.get(faceId) ?? null : null)
  useEffect(() => {
    if (!faceId) { setPortrait(null); return }
    const hit = faces.get(faceId)
    if (hit !== undefined) { setPortrait(hit); return }
    let live = true
    void getPortrait(faceId).then((p) => { faces.set(faceId, p); if (live) setPortrait(p) })
    return () => { live = false }
  }, [faceId])
  return portrait
}

/** The printed club's sweater: its full kit when the card's club is one of this career's, else the card's colours. */
function useCardSweater(card: PortraitProps['card']): Sweater | undefined {
  const known = useSweater(card.teamId)
  const { colors } = card
  return useMemo(() => {
    if (!colors) return known
    return known && known.palette.primary === colors.primary && known.palette.secondary === colors.secondary ? known : sweaterOf(colors)
  }, [known, colors])
}

/** The whole portrait slot. It fills its parent; the parent clips it. */
export function CardPortrait(props: PortraitProps): JSX.Element {
  const portrait = usePortrait(props.card.faceId)
  const sweater = useCardSweater(props.card)
  if (portrait) return <CardPhoto portrait={portrait} sweater={sweater} />
  return <DrawnPlayer {...props} />
}

/** Widths a photo is painted at: the first one that covers the window in real pixels. */
const SIZES = [192, 320, 512, 768] as const
/** The window in card ems (cards.css, .gc-window), and how it is filled. */
const WINDOW_W = 22
const WINDOW_H = 23.4
/** Air over the highest hair, and how far the picture's lower edge may rise: the blue line still covers it. */
const HEADROOM = 1.2
const LIFT = 1.4

const byPortrait = new WeakMap<Portrait, number>()
const painted = new Map<string, Promise<HTMLCanvasElement>>()
let count = 0

async function paint(p: Portrait, sweater: Sweater | undefined, w: number): Promise<HTMLCanvasElement> {
  const src = await portraitCanvas({ url: p.url, mask: sweater ? p.mask : null }, sweater ?? { palette: { primary: 0, secondary: 0 } }, w)
  const g = src.getContext('2d', { willReadFrequently: true })!
  const data = g.getImageData(0, 0, src.width, src.height)
  let shirt: Uint8ClampedArray | undefined
  if (p.mask) shirt = (await portraitCanvas({ url: p.mask, mask: null }, { palette: { primary: 0, secondary: 0 } }, w)).getContext('2d')!.getImageData(0, 0, src.width, src.height).data
  const cut = cutBackdrop(data.data, src.width, src.height, shirt)
  if (cut) g.putImageData(data, 0, 0)
  const opaque = !cut && data.data[3]! > 250 && data.data[(src.width - 1) * 4 + 3]! > 250

  const out = document.createElement('canvas')
  out.width = w
  out.height = Math.round((w * WINDOW_H) / WINDOW_W)
  const o = out.getContext('2d')!
  o.imageSmoothingQuality = 'high'
  // a photo with its own background fills the window; anything cut out stands in it
  const room = out.height * (opaque ? 1 : 0.94)
  const k = opaque ? Math.max(w / src.width, room / src.height) : Math.min(w / src.width, room / src.height)
  const dw = src.width * k, dh = src.height * k, em = w / WINDOW_W
  const lift = cut ? Math.min(LIFT * em, Math.max(0, out.height - dh + cut.top * dh - HEADROOM * em)) : 0
  o.drawImage(src, (w - dw) / 2, out.height - dh - lift, dw, dh)
  return out
}

/** The painted photo, kept for the next card and the next look at the page. */
function photo(p: Portrait, sweater: Sweater | undefined, w: number): Promise<HTMLCanvasElement> {
  let id = byPortrait.get(p)
  if (id === undefined) byPortrait.set(p, (id = ++count))
  const key = `${id}|${w}|${sweater ? JSON.stringify([sweater.palette, sweater.kit ?? 0, sweater.crest?.image ?? sweater.crest?.layers.length ?? 0]) : ''}`
  const hit = painted.get(key)
  if (hit) painted.delete(key)
  const made = hit ?? paint(p, sweater, w)
  painted.set(key, made)
  if (painted.size > 90) painted.delete(painted.keys().next().value!)
  return made
}

function CardPhoto({ portrait, sweater }: { portrait: Portrait; sweater: Sweater | undefined }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    const need = (ref.current?.clientWidth || 256) * (window.devicePixelRatio || 1)
    void photo(portrait, sweater, SIZES.find((s) => s >= need) ?? SIZES[SIZES.length - 1]!).then((c) => {
      const el = ref.current
      if (!live || !el) return
      el.width = c.width
      el.height = c.height
      el.getContext('2d')?.drawImage(c, 0, 0)
    }).catch(() => {})
    return () => { live = false }
  }, [portrait, sweater])
  return <canvas ref={ref} className="gc-face" aria-hidden />
}
