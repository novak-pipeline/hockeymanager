/** Sound from inside a watched game: mute and master on the bar, crowd and effects a click away. The same settings as Settings > Sound (lib/matchAudio.ts), so a slider moves the live mix. */
import { useEffect, useState } from 'react'
import { MATCH_AUDIO_EVENT, readMatchAudio, writeMatchAudio, type MatchAudioPrefs } from '../../lib/matchAudio'
import { Icons } from '../icons'
import { BarButton, BarMenu } from './PlaybackBar'

const ROWS: ReadonlyArray<{ key: keyof MatchAudioPrefs; label: string }> = [
  { key: 'master', label: 'Master' },
  { key: 'crowd', label: 'Crowd' },
  { key: 'effects', label: 'Effects' },
]

export function VolumeControl({ on, onMute, open, onOpen }: { on: boolean; onMute(): void; open: boolean; onOpen(o: boolean): void }): JSX.Element {
  const [p, setP] = useState<MatchAudioPrefs>(readMatchAudio)
  useEffect(() => {
    const read = (): void => setP(readMatchAudio())
    window.addEventListener(MATCH_AUDIO_EVENT, read)
    return () => window.removeEventListener(MATCH_AUDIO_EVENT, read)
  }, [])
  const set = (key: keyof MatchAudioPrefs, v: number): void => {
    const next = { ...p, [key]: v }
    setP(next)
    writeMatchAudio(next)
    // (a slider moved up is asking to hear it)
    if (!on && v > 0) onMute()
  }
  const silent = !on || p.master === 0
  return (
    <div className="pb-volume">
      <BarButton icon={silent ? Icons.VolumeOff : Icons.Volume} title={silent ? 'Sound on (M)' : 'Mute (M)'} active={false} onClick={onMute} />
      <input type="range" aria-label="Match volume" min={0} max={100} value={on ? Math.round(p.master * 100) : 0} onChange={(e) => set('master', Number(e.target.value) / 100)} />
      <BarMenu icon={Icons.ChevronUp} title="Crowd and effects volume" open={open} onOpen={onOpen}>
        <h4>Sound</h4>
        {ROWS.map((r) => (
          <label key={r.key} className="pb-slider">
            <span>{r.label}</span>
            <input type="range" min={0} max={100} value={Math.round(p[r.key] * 100)} onChange={(e) => set(r.key, Number(e.target.value) / 100)} aria-label={`${r.label} volume`} />
            <output>{Math.round(p[r.key] * 100)}</output>
          </label>
        ))}
      </BarMenu>
    </div>
  )
}
