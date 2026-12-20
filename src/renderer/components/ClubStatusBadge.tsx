/**
 * ClubStatusBadge — a player's earned standing at a club (Fan Favourite,
 * Key Player, Club Icon, Club Legend). Two looks:
 *  - glyph: a small coloured mark for dense lists (squad table), label in the tooltip;
 *  - pill:  mark + label, for profiles and the Club Info wall.
 */
import type { ClubTierView } from '../../engine/career/views'
import './clubPages.css'

export const CLUB_TIER_UI: Record<ClubTierView, { label: string; color: string; hint: string }> = {
  legend: { label: 'Club Legend', color: '#e8b64c', hint: 'A franchise great. Permanent.' },
  icon: { label: 'Club Icon', color: '#b9c4d4', hint: 'Long-serving and beloved. Permanent.' },
  keyPlayer: { label: 'Key Player', color: '#38bdf8', hint: 'Central to the club right now.' },
  fanFavourite: { label: 'Fan Favourite', color: '#f47c95', hint: 'The building is on his side. Permanent.' },
}

function Glyph({ tier, size }: { tier: ClubTierView; size: number }): JSX.Element {
  const c = CLUB_TIER_UI[tier].color
  // 16x16 marks: star (legend), diamond (icon), chevron (key), heart (fans).
  const path =
    tier === 'legend' ? 'M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5z'
    : tier === 'icon' ? 'M8 1.5 14.5 8 8 14.5 1.5 8z'
    : tier === 'keyPlayer' ? 'M8 3l5.5 6.2H10.6V13H5.4V9.2H2.5z'
    : 'M8 13.6S2 9.9 2 5.9C2 4 3.4 2.6 5.2 2.6c1.2 0 2.2.6 2.8 1.6.6-1 1.6-1.6 2.8-1.6C12.6 2.6 14 4 14 5.9c0 4-6 7.7-6 7.7z'
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden style={{ display: 'block' }}>
      <path d={path} fill={c} />
    </svg>
  )
}

export function ClubStatusBadge(props: {
  tier: ClubTierView
  variant?: 'glyph' | 'pill'
  /** Extra tooltip line (e.g. the story, or "earned 2031"). */
  note?: string
}): JSX.Element {
  const ui = CLUB_TIER_UI[props.tier]
  const title = `${ui.label}: ${ui.hint}${props.note ? `\n${props.note}` : ''}`
  if (props.variant === 'pill') {
    return (
      <span className={`club-tier-pill club-tier-${props.tier}`} title={title}>
        <Glyph tier={props.tier} size={11} />
        {ui.label}
      </span>
    )
  }
  return (
    <span className={`club-tier-glyph club-tier-${props.tier}`} title={title} aria-label={ui.label}>
      <Glyph tier={props.tier} size={10} />
    </span>
  )
}
