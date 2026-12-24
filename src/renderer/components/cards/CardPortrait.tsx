/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the portrait a player has in a mod, in the sweater of the club printed on the card when it can wear one
 * (a card keeps the club it was printed for), else a drawn player in that club's colours.
 */
import { useMemo } from 'react'
import { PortraitImage, sweaterOf, usePortrait, useSweater, type Sweater } from '../FaceClubs'
import { DrawnPlayer, type PortraitProps } from './DrawnPlayer'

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
  // a card keeps the man as he was the season it was printed
  const portrait = usePortrait(props.card.faceId, props.card.age)
  const sweater = useCardSweater(props.card)
  if (portrait) return <PortraitImage portrait={portrait} sweater={sweater} size={CARD_PX} alt="" className="gc-face" fill />
  return <DrawnPlayer {...props} />
}
