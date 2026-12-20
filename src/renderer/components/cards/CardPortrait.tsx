/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the face image a player already has in a mod, else a drawn player in his club's colours. A
 * face/jersey compositor can replace the body of <CardPortrait> later without touching the card.
 */
import { useEffect, useState } from 'react'
import { getFace } from '../../lib/mods'
import { DrawnPlayer, type PortraitProps } from './DrawnPlayer'

/** Face images already fetched this session (null = this player has none). */
const faces = new Map<string, string | null>()

function useFace(faceId: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(faceId ? faces.get(faceId) ?? null : null)
  useEffect(() => {
    if (!faceId) { setUrl(null); return }
    const hit = faces.get(faceId)
    if (hit !== undefined) { setUrl(hit); return }
    let live = true
    void getFace(faceId).then((u) => { faces.set(faceId, u); if (live) setUrl(u) })
    return () => { live = false }
  }, [faceId])
  return url
}

/** The whole portrait slot. It fills its parent; the parent clips it. */
export function CardPortrait(props: PortraitProps): JSX.Element {
  const face = useFace(props.card.faceId)
  if (face) return <img className="gc-face" src={face} alt="" draggable={false} />
  return <DrawnPlayer {...props} />
}
