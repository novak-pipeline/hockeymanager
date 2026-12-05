/**
 * The soundtrack's transport at the foot of the sidebar: what is playing, previous / pause /
 * next, and volume. Hidden when no soundtrack audio is installed (src/main/musicArt.ts).
 */
import { useSyncExternalStore } from 'react'
import { music, type MusicState } from '../lib/musicPlayer'
import { Icon } from './primitives'
import { Icons } from './icons'

export function useMusic(): MusicState {
  return useSyncExternalStore(music.subscribe, music.getState)
}

export function MusicMini(): JSX.Element | null {
  const m = useMusic()
  if (m.count === 0) return null
  const live = m.on && !m.paused
  const title = !m.on ? 'Music off' : m.track?.title ?? 'Soundtrack'
  return (
    <div className="sidebar-music" role="group" aria-label="Soundtrack">
      <div className={live ? 'sidebar-music-title' : 'sidebar-music-title idle'} title={m.track ? `${m.track.title} · ${m.track.mood}` : undefined}>
        <Icon size={14}><Icons.Music /></Icon>
        <span className="sidebar-music-name">{title}</span>
      </div>
      <div className="sidebar-music-row">
        <button className="sidebar-music-btn" onClick={() => music.prev()} disabled={!m.on} title="Previous song" aria-label="Previous song">
          <Icon size={14}><Icons.SkipBack /></Icon>
        </button>
        <button className="sidebar-music-btn" onClick={() => music.toggle()} title={live ? 'Pause' : 'Play'} aria-label={live ? 'Pause music' : 'Play music'}>
          <Icon size={14}>{live ? <Icons.Pause /> : <Icons.Play />}</Icon>
        </button>
        <button className="sidebar-music-btn" onClick={() => music.next()} disabled={!m.on} title="Next song" aria-label="Next song">
          <Icon size={14}><Icons.SkipForward /></Icon>
        </button>
        <input
          className="sidebar-music-vol"
          type="range" min={0} max={100} step={1}
          value={Math.round(m.volume * 100)}
          onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
          title={`Music volume ${Math.round(m.volume * 100)}%`}
          aria-label="Music volume"
        />
      </div>
    </div>
  )
}
