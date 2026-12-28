/**
 * The night the Cup was won, or lost in the final, for a GM who did not see it at the end of a watched 3D game: he simulated it, watched
 * it in 2D, or left early. Played once over the shell, from the career's own record of that night, and then it leads to the mail about it.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { CupNight } from '@engine/story/afterGame'
import { MatchViewer } from '../MatchViewer'
import { useClient } from '../hooks/useSim'
import { withModSkinTones } from '../lib/skinTones'
import { useUiStore } from './store'

export function CupNightHost(props: { suppressed: boolean; onLive?: (live: boolean) => void; theme: CSSProperties | undefined; onDone: (mail?: string) => void }): JSX.Element | null {
  const client = useClient(), version = useUiStore((s) => s.version)
  const [night, setNight] = useState<CupNight | null>(null)
  const seen = useRef(new Set<number>())
  useEffect(() => {
    if (props.suppressed) return
    let live = true
    void client.getCupNight().then(async (r) => {
      if (r.type !== 'cupNight') return
      // (a mod's own skin tones, hair and beards, as in a game he watches)
      const next = r.night && !seen.current.has(r.night.season) ? { ...r.night, game: await withModSkinTones(r.night.game) } : null
      if (live) setNight(next)
    }).catch(() => { /* nothing to show */ })
    return () => { live = false }
  }, [client, version, props.suppressed])
  const { onDone } = props
  const close = useCallback(() => {
    if (!night) return
    seen.current.add(night.season)
    void client.markCupNightSeen().catch(() => { /* asked again after a restart */ })
    setNight(null)
    onDone(night.mail)
  }, [client, night, onDone])
  const { onLive } = props, shown = night !== null && !props.suppressed
  useEffect(() => { onLive?.(shown) }, [onLive, shown])
  if (!night || props.suppressed) return null
  return (
    <div className="match-fullbleed cup-night" style={{ ...props.theme, position: 'fixed', inset: 0, zIndex: 400, overflow: 'auto' }}>
      <MatchViewer game={night.game} broadcast={night.context} onClose={close} cupOnly />
    </div>
  )
}
