/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the portrait a player has in a mod, in the sweater of the club printed on the card when it can wear one
 * (a card keeps the club it was printed for), else a drawn player in that club's colours (a legend: his number on a banner). A studio photo is
 * cut off its backdrop first, so he stands on the card's own ice in front of his number and the foil.
 */
import { useEffect, useMemo, useRef } from 'react'
import { cutBackdrop } from '@render2d/faces/backdrop'
import type { Portrait } from '../../lib/mods'
import { sweaterOf, usePortrait, useSweater, type Sweater } from '../FaceClubs'
import { portraitCanvas } from '../JerseyPortrait'
import { DrawnPlayer, type PortraitProps } from './DrawnPlayer'
import { LegendBanner } from './LegendBanner'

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
  // a card keeps the man as he was the season it was printed; a legend's is from his playing days
  const portrait = usePortrait(props.card.faceId, props.card.age ?? (props.card.legend ? 28 : undefined), SIZES[2])
  const sweater = useCardSweater(props.card)
  if (portrait) return <CardPhoto portrait={portrait} sweater={sweater} at={props.card.legend ? ARCH : WINDOW} />
  return props.card.legend ? <LegendBanner {...props} /> : <DrawnPlayer {...props} />
}

/** Widths a photo is painted at: the first one that covers the window in real pixels. */
const SIZES = [192, 320, 512, 768] as const
/** A window in card ems (cards.css) and how a photo stands in it. */
interface Frame {
  w: number
  h: number
  /** Share of the height a cut-out picture may take. */
  fill: number
  /** Air over the highest hair, and how far the picture's lower edge may rise and still be covered by the name. */
  headroom: number
  lift: number
}
const WINDOW: Frame = { w: 22, h: 23.4, fill: 0.94, headroom: 1.2, lift: 1.4 }
/** A legend's arched window. */
const ARCH: Frame = { w: 19.3, h: 21.8, fill: 0.91, headroom: 2, lift: 0.5 }

const byPortrait = new WeakMap<Portrait, number>()
const painted = new Map<string, Promise<HTMLCanvasElement>>()
let count = 0

async function paint(p: Portrait, sweater: Sweater | undefined, w: number, at: Frame): Promise<HTMLCanvasElement> {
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
  out.height = Math.round((w * at.h) / at.w)
  const o = out.getContext('2d')!
  o.imageSmoothingQuality = 'high'
  // a photo with its own background fills the window; anything cut out stands in it
  const room = out.height * (opaque ? 1 : at.fill)
  const k = opaque ? Math.max(w / src.width, room / src.height) : Math.min(w / src.width, room / src.height)
  const dw = src.width * k, dh = src.height * k, em = w / at.w
  const lift = cut ? Math.min(at.lift * em, Math.max(0, out.height - dh + cut.top * dh - at.headroom * em)) : 0
  o.drawImage(src, (w - dw) / 2, out.height - dh - lift, dw, dh)
  return out
}

/** The painted photo, kept for the next card and the next look at the page. */
function photo(p: Portrait, sweater: Sweater | undefined, w: number, at: Frame): Promise<HTMLCanvasElement> {
  let id = byPortrait.get(p)
  if (id === undefined) byPortrait.set(p, (id = ++count))
  const key = `${id}|${w}|${at.w}|${sweater ? JSON.stringify([sweater.palette, sweater.kit ?? 0, sweater.crest?.image ?? sweater.crest?.layers.length ?? 0]) : ''}`
  const hit = painted.get(key)
  if (hit) painted.delete(key)
  const made = hit ?? paint(p, sweater, w, at)
  painted.set(key, made)
  if (painted.size > 90) painted.delete(painted.keys().next().value!)
  return made
}

function CardPhoto({ portrait, sweater, at }: { portrait: Portrait; sweater: Sweater | undefined; at: Frame }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    const need = (ref.current?.clientWidth || 256) * (window.devicePixelRatio || 1)
    void photo(portrait, sweater, SIZES.find((s) => s >= need) ?? SIZES[SIZES.length - 1]!, at).then((c) => {
      const el = ref.current
      if (!live || !el) return
      el.width = c.width
      el.height = c.height
      el.getContext('2d')?.drawImage(c, 0, 0)
    }).catch(() => {})
    return () => { live = false }
  }, [portrait, sweater, at])
  return <canvas ref={ref} className="gc-face" aria-hidden />
}
