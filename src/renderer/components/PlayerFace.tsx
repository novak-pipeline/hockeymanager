/**
 * Renders a player face image (a generated portrait wears the sweater of the club he plays for today), falling back to a coloured-initials avatar when
 * no faceId is provided or the image cannot be loaded.
 *
 * Face images are fetched as data URLs through the mod bridge (main process).
 * data: URLs are already in the app's CSP so no header changes are required.
 */
import { inkOn } from './ThemeScope'
import { useState, useEffect, useRef } from 'react'
import { getPortrait, type Portrait } from '../lib/mods'
import { PortraitImage, useFaceSweater } from './FaceClubs'

/* ── avatar fallback ── */

function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return (parts[0][0] ?? '?').toUpperCase()
  return ((parts[0][0] ?? '') + (parts[parts.length - 1][0] ?? '')).toUpperCase()
}

/** Convert a 0xRRGGBB integer to a CSS hex string. */
function hexColor(color: number | undefined): string {
  if (color === undefined) return '#4c1d95'
  return `#${color.toString(16).padStart(6, '0')}`
}

function Avatar({
  name,
  teamColor,
  size,
}: {
  name: string
  teamColor?: number | undefined
  size: number
}): JSX.Element {
  const bg = hexColor(teamColor)
  const fontSize = Math.round(size * 0.38)
  return (
    <div
      aria-label={name}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: bg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize,
        fontWeight: 700,
        color: teamColor === undefined ? '#fff' : inkOn(teamColor),
        flexShrink: 0,
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {initials(name)}
    </div>
  )
}

/* ── main component ── */

interface PlayerFaceProps {
  // Explicit `| undefined` on each optional: under exactOptionalPropertyTypes a
  // bare `?:` means "absent, or a string — never explicitly undefined", but the
  // idiomatic React call site is `faceId={player.faceId}` where the value is
  // often undefined. Passing undefined is equivalent to omitting it here (faceId
  // is null-checked, size defaults), so accept it rather than force every caller
  // into a conditional spread.
  faceId?: string | undefined
  name: string
  teamColor?: number | undefined
  size?: number | undefined
}

/**
 * Shows the player's face image if a faceId is present and the image loads,
 * otherwise shows an initials avatar on the team's primary colour.
 */
export function PlayerFace({ faceId, name, teamColor, size = 40 }: PlayerFaceProps): JSX.Element {
  const [portrait, setPortrait] = useState<Portrait | null>(null)
  const [failed, setFailed] = useState(false)
  // Track the faceId this effect was last called for so stale responses are dropped.
  const lastFaceId = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!faceId) {
      setPortrait(null)
      setFailed(false)
      return
    }
    lastFaceId.current = faceId
    let cancelled = false
    void getPortrait(faceId).then((p) => {
      if (cancelled || lastFaceId.current !== faceId) return
      if (p) {
        setPortrait(p)
        setFailed(false)
      } else {
        setFailed(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [faceId])

  const sweater = useFaceSweater(faceId, !!portrait?.mask)

  if (!faceId || failed || !portrait) {
    return <Avatar name={name} teamColor={teamColor} size={size} />
  }

  return (
    <PortraitImage
      portrait={portrait}
      sweater={sweater}
      size={size}
      alt={name}
      style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  )
}
