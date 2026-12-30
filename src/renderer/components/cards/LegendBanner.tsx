/**
 * A legend there is no photo of (docs/CARD-PACKS.md): his number on a banner in his club's colours, as it would hang from the rafters.
 * No drawn man: the owner, 2026-12-30, "I also dont like the shapes for pictures".
 */
import { useId } from 'react'
import type { PortraitProps } from './DrawnPlayer'

const CLOTH = 'M46 -6 H194 V196 L120 226 L46 196 Z'

/** Black or white, whichever reads on the cloth. */
function inkOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  if (!Number.isFinite(n)) return '#f4f1e6'
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#141a24' : '#f7f4ea'
}

export function LegendBanner({ card, primary, secondary }: PortraitProps): JSX.Element {
  const id = useId().replace(/:/g, '')
  const name = card.name.trim(), last = (name.slice(name.indexOf(' ') + 1) || name).toUpperCase()
  const ink = inkOn(primary), num = card.number !== undefined ? String(card.number) : undefined
  return (
    <svg className="gc-drawn" viewBox="0 0 240 240" preserveAspectRatio="xMidYMax slice" aria-hidden data-pose="banner">
      <defs>
        {/* folds in the cloth: soft light and shade across it, darker towards the hem */}
        <linearGradient id={`${id}f`} x1="0" x2="1" y1="0" y2="0">
          {[[0, 0.38], [0.12, 0], [0.27, 0.2], [0.43, 0], [0.6, 0.18], [0.8, 0], [1, 0.42]].map(([o, a]) => <stop key={o} offset={o} stopColor="#04070c" stopOpacity={a} />)}
        </linearGradient>
        <linearGradient id={`${id}d`} x1="0" x2="0" y1="0" y2="1"><stop offset="0.55" stopColor="#04070c" stopOpacity="0" /><stop offset="1" stopColor="#04070c" stopOpacity="0.45" /></linearGradient>
        <clipPath id={`${id}c`}><path d={CLOTH} /></clipPath>
      </defs>
      <path d={CLOTH} transform="translate(5 6)" fill="#020409" opacity="0.4" />
      <g clipPath={`url(#${id}c)`}>
        <rect x="40" y="-10" width="160" height="240" fill={primary} />
        <path d="M46 -6 V196 L120 226 L194 196 V-6" fill="none" stroke={secondary} strokeWidth="13" />
        <g fill={ink} textAnchor="middle" style={{ fontFamily: 'inherit', fontWeight: 800 }}>
          <text x="120" y="46" fontSize="19" letterSpacing="1.5" {...(last.length > 8 ? { textLength: 116, lengthAdjust: 'spacingAndGlyphs' as const } : {})}>{last}</text>
          {num
            ? <text x="120" y="158" fontSize={num.length > 1 ? 118 : 128} letterSpacing="-3">{num}</text>
            : <path d="M120 68 L132 98 L164 100 L139 120 L148 151 L120 133 L92 151 L101 120 L76 100 L108 98 Z" />}
        </g>
        <rect x="40" y="-10" width="160" height="240" fill={`url(#${id}f)`} />
        <rect x="40" y="-10" width="160" height="240" fill={`url(#${id}d)`} />
      </g>
    </svg>
  )
}
