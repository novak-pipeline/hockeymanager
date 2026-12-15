/**
 * The portrait slot on a card (docs/CARD-PACKS.md). One function decides what stands in the window:
 * the face image a player already has in a mod, else a drawn player in his club's colours. A
 * face/jersey compositor can replace the body of <CardPortrait> later without touching the card.
 */
import { useEffect, useId, useState } from 'react'
import type { CardView } from '../../../worker/protocol'
import { getFace } from '../../lib/mods'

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

export interface PortraitProps {
  card: Pick<CardView, 'playerId' | 'pos' | 'print' | 'faceId'>
  primary: string
  secondary: string
}

/** The whole portrait slot. It fills its parent; the parent clips it. */
export function CardPortrait(props: PortraitProps): JSX.Element {
  const face = useFace(props.card.faceId)
  if (face) return <img className="gc-face" src={face} alt="" draggable={false} />
  return <DrawnPlayer {...props} />
}

function faces2(seed: string): boolean {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return (h & 1) === 1
}

const BODY = 'M4 244 C 8 190 34 168 84 150 L 96 138 C 108 152 134 152 146 138 L 158 150 C 208 168 232 190 236 244 Z'

/** A player with no photo: a shoulders-up drawing in shadow, lit from behind in his club's colours. */
function DrawnPlayer({ card, primary, secondary }: PortraitProps): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const goalie = card.pos === 'G'
  const legend = card.print === 'legend' || card.print === 'auto'
  const flip = faces2(card.playerId)
  const u = (n: string): string => `url(#${uid}${n})`
  return (
    <svg className="gc-drawn" viewBox="0 0 240 240" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id={`${uid}j`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={primary} />
          <stop offset="1" stopColor="#05080e" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id={`${uid}h`} x1="0" y1="0" x2="1" y2="0.7">
          <stop offset="0" stopColor="#46536a" />
          <stop offset="0.5" stopColor="#1b2433" />
          <stop offset="1" stopColor="#080c14" />
        </linearGradient>
        <linearGradient id={`${uid}f`} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor="#39445a" />
          <stop offset="1" stopColor="#0a0f18" />
        </linearGradient>
        <linearGradient id={`${uid}v`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#eaf5ff" stopOpacity="0.85" />
          <stop offset="0.45" stopColor="#9fc4dd" stopOpacity="0.3" />
          <stop offset="1" stopColor="#9fc4dd" stopOpacity="0.1" />
        </linearGradient>
        <clipPath id={`${uid}c`}><path d={BODY} /></clipPath>
      </defs>
      <g transform={flip ? 'translate(240 0) scale(-1 1)' : undefined}>
        {/* shoulders and sweater */}
        <path d={BODY} fill={u('j')} />
        <g clipPath={u('c')}>
          <path d="M-10 196 C 60 176 180 176 250 196 L 250 214 C 180 194 60 194 -10 214 Z" fill={secondary} opacity="0.9" />
          <path d="M-10 221 C 60 201 180 201 250 221 L 250 228 C 180 208 60 208 -10 228 Z" fill={secondary} opacity="0.6" />
          <path d="M72 148 L120 190 L168 148 L168 136 L72 136 Z" fill="#070b12" opacity="0.5" />
          <path d="M86 146 L120 176 L154 146" fill="none" stroke={secondary} strokeWidth="7" />
        </g>
        <path d={BODY} fill="none" stroke="#e9f2f8" strokeOpacity="0.45" strokeWidth="1.6" />
        {/* neck and face, in shadow */}
        <path d="M96 118 L96 152 L120 172 L146 152 L146 118 Z" fill="#0b111b" />
        {legend && !goalie && <path d="M84 80 C 82 50 100 34 122 34 C 146 34 158 52 157 80 Z" fill={u('f')} />}
        <path d="M84 76 C 82 112 92 142 118 146 C 146 144 158 112 157 76 Z" fill={u('f')} />
        {goalie ? (
          <>
            <path d="M70 84 C 66 34 96 14 121 14 C 148 14 176 34 172 84 C 170 122 150 156 121 160 C 92 156 73 122 70 84 Z" fill={u('h')} />
            <path d="M121 14 C 148 14 176 34 172 84 L 148 70 C 140 50 102 50 94 70 L 70 84 C 66 34 96 14 121 14 Z" fill={primary} opacity="0.9" />
            <path d="M112 15 L130 15 L127 54 L115 54 Z" fill={secondary} opacity="0.95" />
            <path d="M90 78 C 102 62 140 62 152 78 L 150 116 C 142 132 100 132 92 116 Z" fill="#05080e" />
            <g stroke="#cfdbe6" strokeWidth="2.6" fill="none" strokeLinecap="round">
              <path d="M91 88 C 106 80 136 80 151 88" /><path d="M91 101 C 106 95 136 95 151 101" /><path d="M94 115 C 108 111 134 111 148 115" />
              <path d="M105 69 L104 126" /><path d="M121 66 L121 130" /><path d="M137 69 L138 126" />
            </g>
            <path d="M74 70 C 78 38 98 22 116 20" fill="none" stroke="#f6fbff" strokeOpacity="0.75" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : legend ? (
          <>
            <path d="M80 84 C 74 40 98 22 122 22 C 150 22 166 44 160 86 C 156 66 148 56 132 56 C 112 58 92 56 86 66 Z" fill="#0b111b" />
            <path d="M84 60 C 90 38 106 28 124 28" fill="none" stroke="#f6fbff" strokeOpacity="0.6" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M84 78 C 83 104 90 128 108 140" fill="none" stroke="#e9f2f8" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : (
          <>
            {/* helmet, visor, strap */}
            <path d="M72 82 C 66 36 94 16 124 16 C 156 16 176 40 169 84 L 160 88 C 158 72 152 66 140 66 L 92 66 C 84 70 82 80 81 92 Z" fill={u('h')} />
            <path d="M124 16 C 156 16 176 40 169 84 L 162 86 C 162 52 146 34 106 20 C 112 17 118 16 124 16 Z" fill={primary} opacity="0.75" />
            <path d="M92 34 C 104 24 134 22 150 34" fill="none" stroke="#05080e" strokeWidth="3" opacity="0.6" />
            <path d="M84 70 C 104 62 142 62 160 72 L 158 96 C 140 106 104 106 86 96 Z" fill={u('v')} stroke="#e9f2f8" strokeOpacity="0.5" strokeWidth="1.2" />
            <path d="M83 94 C 84 120 94 142 116 150" fill="none" stroke="#05080e" strokeWidth="4.5" />
            <path d="M74 72 C 76 40 96 24 118 21" fill="none" stroke="#f6fbff" strokeOpacity="0.8" strokeWidth="3" strokeLinecap="round" />
          </>
        )}
        <path d="M18 204 C 24 176 48 162 82 152" fill="none" stroke="#f6fbff" strokeOpacity="0.7" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    </svg>
  )
}
