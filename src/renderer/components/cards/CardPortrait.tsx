/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the portrait a player has in a mod, in the sweater of the club printed on the card when it can wear one
 * (a card keeps the club it was printed for), else a drawn player in that club's colours.
 */
import { useEffect, useMemo, useState } from 'react'
import { getPortrait, type Portrait } from '../../lib/mods'
import { PortraitImage, sweaterOf, useSweater, type Sweater } from '../FaceClubs'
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

/** Pixels a card portrait is painted at; CSS sizes it to the window. */
const CARD_PX = 256

/** The whole portrait slot. It fills its parent; the parent clips it. */
export function CardPortrait(props: PortraitProps): JSX.Element {
  const portrait = usePortrait(props.card.faceId)
  const sweater = useCardSweater(props.card)
  if (portrait) return <PortraitImage portrait={portrait} sweater={sweater} size={CARD_PX} alt="" className="gc-face" fill />
  return <DrawnPlayer {...props} />
}
