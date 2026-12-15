/** Save a replay: what it is called, how much of it, and the camera it opens on. The yellow handles on the bar are the same range. */
import type { CameraPreset } from '@render3d'
import type { WatchedGame } from '../../../worker/protocol'
import { clipRange, type ClipCamera } from '../../../render2d/playback/clip'
import { clockLabel, type PlaybackMark } from '../../../render2d/playback/marks'
import { markText } from './markText'
import { CLIP_CAMERAS, HelmetOptions, type HelmetMan } from './MyReplays'

export interface ClipDraft {
  name: string
  from: number
  to: number
  /** The moment it is about. */
  at: number | null
  camera: ClipCamera
  /** Where the picture was, and the furthest point watched, when the panel opened. */
  now: number
  far: number
  /** The seconds the bar shows while this is open (never past `far`). */
  zoom: { from: number; to: number }
}

/** Around the last thing that happened (a goal: from the build-up to the celebration), else the last ten seconds. */
export function clipDraftOf(m: PlaybackMark | null, now: number, far: number, preset: CameraPreset, helmet: string, game: WatchedGame): ClipDraft {
  const r = m
    ? clipRange(m.t - (m.kind === 'goal' ? 7 : 5), Math.min(far, m.t + (m.kind === 'goal' ? 4 : m.kind === 'fight' ? 20 : 3)), far)
    : clipRange(now - 10, now, far)
  const t = m ? markText(m, game.playerNames, { home: game.homeAbbr, away: game.awayAbbr }) : null
  const camera: ClipCamera = preset === 'helmet' && helmet ? { preset, helmet } : m?.kind === 'goal' || m?.kind === 'bigSave' ? { preset: 'replay' } : { preset: preset === 'helmet' ? 'broadcast' : preset }
  const zoom = { from: Math.max(0, Math.min(r.from - 12, now - 22)), to: Math.min(far, Math.max(now, r.to) + 12) }
  return { name: t ? `${t.title}, ${t.when}` : `${game.awayAbbr} at ${game.homeAbbr}`, ...r, at: m?.t ?? null, camera, now, far, zoom }
}

export function ClipPanel({ draft, onChange, men, span, onSave, canSave }: {
  draft: ClipDraft
  onChange(d: ClipDraft): void
  men: ReadonlyArray<{ team: string; men: HelmetMan[] }>
  /** Playback second to game clock. */
  span(t: number): number
  onSave(d: ClipDraft): void
  canSave: boolean
}): JSX.Element {
  const last = (s: number): void => onChange({ ...draft, ...clipRange(draft.now - s, draft.now, draft.far), at: draft.at !== null && draft.at >= draft.now - s ? draft.at : null })
  const nudge = (from: number, to: number): void => onChange({ ...draft, ...clipRange(draft.from + from, Math.min(draft.far, draft.to + to), draft.far) })
  return (
    <form style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); onSave(draft) }}>
      <h4>Save a replay</h4>
      <label className="pb-field"><span>Name</span>
        <input value={draft.name} maxLength={80} onChange={(e) => onChange({ ...draft, name: e.target.value })} />
      </label>
      <div className="pb-choice">
        <span>{clockLabel(span(draft.from))} to {clockLabel(span(draft.to))}, {(draft.to - draft.from).toFixed(1)} s. Drag the yellow handles on the bar, or:</span>
        <div>
          {[5, 10, 20].map((s) => <button key={s} type="button" onClick={() => last(s)}>Last {s} s</button>)}
          <button type="button" onClick={() => nudge(-2, 0)}>Start 2 s earlier</button>
          <button type="button" onClick={() => nudge(0, 2)} disabled={draft.to >= draft.far - 0.05}>End 2 s later</button>
        </div>
      </div>
      <label className="pb-field"><span>Camera</span>
        <select value={draft.camera.preset} onChange={(e) => onChange({ ...draft, camera: e.target.value === 'helmet' ? { preset: 'helmet', helmet: men[0]?.men[0]?.id ?? 'referee' } : { preset: e.target.value } })}>
          {CLIP_CAMERAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      {draft.camera.preset === 'helmet' && (
        <label className="pb-field"><span>Whose helmet</span>
          <select value={draft.camera.helmet} onChange={(e) => onChange({ ...draft, camera: { preset: 'helmet', helmet: e.target.value } })}><HelmetOptions men={men} /></select>
        </label>
      )}
      <button type="submit" className="btn btn-primary" disabled={!canSave || !draft.name.trim()} title={canSave ? undefined : 'Replays can only be saved in the app'}>Save replay</button>
    </form>
  )
}
