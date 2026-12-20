import { useEffect, useRef, useState } from 'react'
import type { PlayerProfileView } from '../../worker/protocol'
import { useClient } from '../hooks/useSim'
import { usePlayerMenu } from './playerMenuStore'
import { PlayerActionList } from './PlayerActionList'

/**
 * #187: EHM-style right-click action menu for any player name. Opens at the
 * cursor (driven by `playerMenuStore`), fetches the player's profile to learn
 * which actions apply, and renders the shared action list (playerActions.ts):
 * the same moves, with the same gating, as the profile's Actions button.
 *
 * Mounted once at the app root, inside NavContext, so every `<PlayerLink>` in
 * the app is menu-enabled without prop-threading.
 */
export function PlayerActionMenu(): JSX.Element | null {
  const { open, playerId, name, x, y, close } = usePlayerMenu()
  const client = useClient()
  const ref = useRef<HTMLDivElement>(null)
  const [profile, setProfile] = useState<PlayerProfileView | null>(null)

  // Fetch the player's profile when the menu opens (fresh each time).
  useEffect(() => {
    if (!open) { setProfile(null); return }
    let live = true
    void client.getPlayer(playerId).then((r) => {
      if (live && r.type === 'player') setProfile(r.player)
    })
    return () => { live = false }
  }, [open, playerId, client])

  // Dismiss on outside click / Escape (Escape inside the list is handled there).
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close() }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, close])

  // Keep the menu on screen once its real height is known.
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y })
  useEffect(() => {
    if (!open) return
    const el = ref.current
    const w = el?.offsetWidth ?? 248
    const h = el?.offsetHeight ?? 320
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - h - 8)),
    })
  }, [open, x, y, profile])

  if (!open) return null

  return (
    <div
      ref={ref}
      className="pa-floating"
      style={{ position: 'fixed', left: pos.left, top: pos.top, zIndex: 200 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="pa-title">{name}</div>
      {profile
        ? <PlayerActionList subject={profile} onProfile={false} onClose={close} />
        : <div className="pa-reason" style={{ padding: '8px 12px' }}>Loading…</div>}
    </div>
  )
}
