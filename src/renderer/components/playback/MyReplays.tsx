/** My Replays: every saved replay on this machine, whatever career it came from. Browse, play from any camera, rename, delete, save as a video. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { MatchTimeline, type PlayerLabels } from '@render2d'
import { LINESMAN_HELMET, REF_HELMET, Rink3dRenderer, type CameraPreset } from '@render3d'
import type { ClipCamera, ReplayMeta, SavedReplay } from '../../../render2d/playback/clip'
import { listReplays, readReplay, replayBridge, saveReplay, useMyReplays } from '../../lib/replays'
import { render3dPrefs } from '../../lib/matchGraphics'
import { toast } from '../store'
import { liveIdentity } from '@render2d/clubArt/liveIdentity'
import { dressGame } from '@render2d/clubArt/gameKits'
import { clubLogoUrl } from '../Crest'
import { Icon } from '../primitives'
import { Icons } from '../icons'
import { surname } from './markText'
import { partBefore, partsLength } from '@engine/highlights/parts'
import { PartReel } from './reel'
import { reelWords } from './clipStage'
import './playback.css'

export const CLIP_CAMERAS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'replay', label: 'Replay angles' },
  { id: 'behindNet', label: 'Behind the net' },
  { id: 'director', label: 'Director' },
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'action', label: 'Action' },
  { id: 'helmet', label: 'Helmet' },
  { id: 'follow', label: 'Follow' },
  { id: 'endzone', label: 'Endzone' },
  { id: 'overhead', label: 'Overhead' },
]

export interface HelmetMan { id: string; label: string }
/** The helmets to choose from, officials first. */
export function HelmetOptions({ men }: { men: ReadonlyArray<{ team: string; men: HelmetMan[] }> }): JSX.Element {
  return (
    <>
      <option value={REF_HELMET}>Referee</option>
      <option value={LINESMAN_HELMET}>Linesman</option>
      {men.map((t) => <optgroup key={t.team} label={t.team}>{t.men.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>)}
    </>
  )
}

export function MyReplaysHost(): JSX.Element | null {
  const open = useMyReplays((s) => s.open)
  return open ? <MyReplays onClose={useMyReplays.getState().hide} /> : null
}

function MyReplays({ onClose }: { onClose(): void }): JSX.Element {
  const [list, setList] = useState<ReplayMeta[] | null>(null)
  const [id, setId] = useState<string | null>(null)
  const [replay, setReplay] = useState<SavedReplay | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const refresh = useCallback(async () => {
    const l = await listReplays().catch(() => [])
    setList(l)
    setId((cur) => (cur && l.some((r) => r.id === cur) ? cur : l[0]?.id ?? null))
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    let live = true
    setNaming(null)
    setDropping(false)
    if (!id) { setReplay(null); return }
    void readReplay(id).catch(() => null).then((r) => {
      if (!live) return
      setReplay(r)
      if (!r) toast('That replay could not be read', 'error')
    })
    return () => { live = false }
  }, [id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // (the match behind this page never hears a key meant for it)
      e.stopImmediatePropagation()
      if (e.key === 'Escape' && naming === null) onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, naming])

  const meta = list?.find((r) => r.id === id) ?? null
  const rename = async (): Promise<void> => {
    const name = (naming ?? '').trim()
    setNaming(null)
    if (!id || !name || name === meta?.name) return
    await replayBridge()?.rename(id, name)
    setReplay((r) => (r && r.id === id ? { ...r, name } : r))
    await refresh()
  }
  const remove = async (): Promise<void> => {
    if (!id) return
    await replayBridge()?.delete(id)
    setReplay(null)
    setDropping(false)
    await refresh()
  }

  return (
    <div className="rp" role="dialog" aria-modal="true" aria-label="My Replays">
      <header>
        <h2>My Replays</h2>
        <button className="btn" onClick={onClose}>Close</button>
      </header>
      {list !== null && list.length === 0 ? (
        <p className="rp-empty">No replays yet. In a game, press Clip under the picture to keep the last few seconds.</p>
      ) : (
        <div className="rp-body">
          <div className="rp-list">
            {(list ?? []).map((r) => (
              <button key={r.id} className={`rp-item${r.id === id ? ' on' : ''}`} aria-pressed={r.id === id} onClick={() => setId(r.id)}>
                <b>{r.name}</b>
                <small>{r.away.abbr} {r.score.away}, {r.home.abbr} {r.score.home} · {r.clock} · {Math.round(r.lengthS)} s</small>
                <small>{new Date(r.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</small>
              </button>
            ))}
          </div>
          <div className="rp-stage">
            {replay && <ReplayPlayer key={replay.id} replay={replay} />}
            {meta && (
              <div className="rp-bar">
                {naming === null ? (
                  <>
                    <b style={{ flex: 1 }}>{meta.name}</b>
                    {dropping ? (
                      <>
                        <span className="pb-note">Delete this replay for good?</span>
                        <button className="btn btn-danger btn-sm" onClick={() => void remove()}>Delete</button>
                        <button className="btn btn-sm" onClick={() => setDropping(false)}>Keep it</button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-sm" onClick={() => setNaming(meta.name)}>Rename</button>
                        <button className="btn btn-sm" onClick={() => setDropping(true)}>Delete</button>
                      </>
                    )}
                  </>
                ) : (
                  <form style={{ display: 'flex', gap: 6, flex: 1 }} onSubmit={(e) => { e.preventDefault(); void rename() }}>
                    <input autoFocus aria-label="Replay name" maxLength={80} value={naming} style={{ flex: 1 }}
                      onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null) }} />
                    <button className="btn btn-primary btn-sm" type="submit">Save name</button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** One replay, looping, from the camera it was saved with (or any other: the choice is kept). */
function ReplayPlayer({ replay }: { replay: SavedReplay }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const r3d = useRef<Rink3dRenderer | null>(null)
  const dur = useRef(1)
  const [camera, setCamera] = useState<ClipCamera>(replay.camera)
  const [speed, setSpeed] = useState(0.5)
  const [playing, setPlaying] = useState(true)
  const [at, setAt] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [filming, setFilming] = useState(false)
  const loops = useRef(0)
  const len = replay.parts ? partsLength(replay.parts) : replay.to - replay.from
  /** His three goals and the hats (parts.ts), or null: one tape. */
  const reel = useRef<PartReel | null>(null)
  const putTape = useRef<() => void>(() => undefined)

  const aim = useCallback((c: ClipCamera): void => {
    const r = r3d.current
    if (!r) return
    const angle = c.preset === 'replay' || c.preset === 'behindNet'
    r.setCamera(angle ? 'broadcast' : (c.preset as CameraPreset))
    r.setHelmetPlayer(c.helmet ?? null)
    const part = reel.current?.part
    r.showHats(part?.kind === 'hats')
    r.setReplay(angle && part?.kind !== 'hats' ? (part?.at ?? replay.at ?? replay.to - 1.2) : null, c.preset === 'behindNet' ? { mode: 'behindNet' } : {})
  }, [replay])
  const cam = useRef(camera)
  cam.current = camera
  const toPart = useCallback((i: number, at: number): void => {
    const p = reel.current
    if (!p || !r3d.current) return
    const was = p.index
    if (p.go(i)) putTape.current()
    r3d.current.seekFraction(at / dur.current)
    if (p.index !== was) aim(cam.current)
  }, [aim])
  const cue = useCallback((s: number): void => {
    const p = reel.current
    if (!p) { r3d.current?.seekFraction((replay.from + s) / dur.current); return }
    p.stopCut()
    const to = p.where(s)
    toPart(to.i, to.at)
  }, [replay, toPart])

  useEffect(() => {
    const el = host.current
    if (!el) return
    let dead = false
    let mine: Rink3dRenderer | null = null
    const home = new Set(replay.homePlayerIds)
    const homeIdentity = liveIdentity(replay.home.identity, replay.home.name, replay.home.abbr)
    const awayIdentity = liveIdentity(replay.away.identity, replay.away.name, replay.away.abbr)
    const worn = replay.home.colors && replay.away.colors ? dressGame({ ...replay.home, colors: replay.home.colors }, { ...replay.away, colors: replay.away.colors }, replay.night) : {}
    const kits = {
      home: replay.home.kit,
      away: replay.away.kit,
      homeName: replay.home.name,
      awayName: replay.away.name,
      ...(replay.home.colors ? { homeClub: [replay.home.colors.primary, replay.home.colors.secondary] } : {}),
      ...(replay.away.colors ? { awayClub: [replay.away.colors.primary, replay.away.colors.secondary] } : {}),
      ...(worn.home ? { homeKit: worn.home.art } : {}),
      ...(worn.away ? { awayKit: worn.away.art } : {}),
    }
    const labels: PlayerLabels = {}
    for (const [id, name] of Object.entries(replay.names)) {
      const n = replay.numbers[id]
      const h = replay.hands[id]
      const skinTone = replay.skinTones?.[id]
      const size = replay.sizes?.[id]
      labels[id] = { ...(skinTone !== undefined ? { skinTone } : {}), lastName: surname(name), ...(n !== undefined ? { number: n } : {}), ...(replay.letters?.[id] ? { letter: replay.letters[id] } : {}), ...(h ? { handedness: h } : {}), ...(size ? { heightCm: size[0], weightKg: size[1] } : {}), ...(replay.builds?.[id] ? { build: replay.builds[id] } : {}), ...(replay.heads?.[id] ? { head: replay.heads[id] } : {}), ...(replay.looks?.[id] ? { look: replay.looks[id] } : {}), ...(replay.marks?.[id] ? { marks: replay.marks[id] } : {}) }
    }
    Rink3dRenderer.create(el, kits, render3dPrefs()).then((r) => {
      if (dead) { r.destroy(); return }
      mine = r3d.current = r
      const parts = replay.parts
      if (parts?.length) {
        reel.current = new PartReel(parts, el, { home: replay.home.abbr, away: replay.away.abbr, homeColor: kits.home, awayColor: kits.away, wipe: parts[0]!.homeSide ? kits.home : kits.away }, reelWords)
      }
      putTape.current = () => {
        const p = reel.current
        const tl = new MatchTimeline(p ? p.stream : replay.stream, (id) => home.has(id), p ? partBefore(p.part) : undefined)
        dur.current = tl.duration || 1
        r.setEventStream(p ? p.stream : replay.stream)
        r.load(tl, kits, labels)
        void Promise.all([clubLogoUrl(replay.home.name, homeIdentity), clubLogoUrl(replay.away.name, awayIdentity)]).then(([h, a]) => { if (!dead && (h || a)) void r.setTeamLogos({ home: h ?? null, away: a ?? null }) })
      }
      putTape.current()
      r.onUpdate((v) => {
        const p = reel.current
        if (p) {
          const at = v.progress * dur.current
          p.show(at)
          setAt(p.time(at))
          if (p.cutting || (at < p.part.to && !v.ended)) return
          const next = p.parts[p.index + 1]
          if (next && !next.stream) { p.go(p.index + 1); aim(cam.current); return }
          if (!next) loops.current++
          const i = next ? p.index + 1 : 0
          p.cut(() => { toPart(i, p.parts[i]!.from); r.play() })
          return
        }
        const s = v.progress * dur.current - replay.from
        setAt(Math.max(0, Math.min(len, s)))
        if (s >= len || v.ended) {
          loops.current++
          r.seekFraction(replay.from / dur.current)
          r.play()
        }
      })
      aim(replay.camera)
      r.setSpeed(0.5)
      r.seekFraction((reel.current?.part.from ?? replay.from) / dur.current)
      r.play()
      requestAnimationFrame(() => { if (!dead) r.resize() })
    }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
    const size = (): void => mine?.resize()
    window.addEventListener('resize', size)
    return () => { dead = true; window.removeEventListener('resize', size); reel.current?.destroy(); reel.current = null; mine?.destroy(); r3d.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay])

  const pick = (c: ClipCamera): void => {
    setCamera(c)
    aim(c)
    cue(at)
    void saveReplay({ ...replay, camera: c }).catch(() => undefined)
  }
  const setRate = (s: number): void => { setSpeed(s); r3d.current?.setSpeed(s) }
  const film = async (): Promise<void> => {
    const canvas = host.current?.querySelector('canvas')
    const bridge = replayBridge()
    if (!canvas || !bridge || filming) return
    setFilming(true)
    try {
      const type = ['video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? 'video/webm'
      const rec = new MediaRecorder(canvas.captureStream(60), { mimeType: type, videoBitsPerSecond: 16_000_000 })
      const parts: Blob[] = []
      rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
      const done = new Promise<void>((ok) => { rec.onstop = () => ok() })
      cue(0)
      r3d.current?.play()
      setPlaying(true)
      const was = loops.current
      rec.start(500)
      while (loops.current === was && r3d.current) await new Promise((ok) => setTimeout(ok, 30))
      rec.stop()
      await done
      const path = await bridge.export(`${replay.name}`, new Uint8Array(await new Blob(parts, { type }).arrayBuffer()))
      if (path) toast('Video saved', 'success')
    } catch {
      toast('The video could not be saved', 'error')
    } finally {
      setFilming(false)
    }
  }

  const home = new Set(replay.homePlayerIds)
  const men = Object.entries(replay.names)
    .map(([id, name]) => ({ id, home: home.has(id), n: replay.numbers[id] ?? 100, label: `${replay.numbers[id] ?? ''}  ${name}`.trim() }))
    .sort((a, b) => a.n - b.n)
  return (
    <>
      <div className="rp-view" ref={host} />
      {err && <p className="pb-note">This replay would not play: {err}</p>}
      <div className="rp-bar">
        <button className="pb-btn pb-play" aria-label={playing ? 'Pause' : 'Play'} disabled={filming}
          onClick={() => { r3d.current?.toggle(); setPlaying((p) => !p) }}><Icon size={18}>{playing ? <Icons.Pause /> : <Icons.Play />}</Icon></button>
        <input type="range" aria-label="Place in the replay" min={0} max={1000} disabled={filming} value={Math.round((at / len) * 1000)} onChange={(e) => cue((Number(e.target.value) / 1000) * len)} />
        <span className="pb-time"><b>{at.toFixed(1)}</b> / {len.toFixed(1)} s</span>
        {[0.25, 0.5, 1].map((s) => <button key={s} className={`pb-btn${speed === s ? ' on' : ''}`} aria-pressed={speed === s} disabled={filming} onClick={() => setRate(s)}>{s}×</button>)}
        <select aria-label="Camera" disabled={filming} value={camera.preset} onChange={(e) => pick(e.target.value === 'helmet' ? { preset: 'helmet', helmet: camera.helmet ?? REF_HELMET } : { preset: e.target.value })}>
          {CLIP_CAMERAS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        {camera.preset === 'helmet' && (
          <select aria-label="Whose helmet" disabled={filming} value={camera.helmet ?? REF_HELMET} onChange={(e) => pick({ preset: 'helmet', helmet: e.target.value })}>
            <HelmetOptions men={[{ team: replay.home.abbr, men: men.filter((m) => m.home) }, { team: replay.away.abbr, men: men.filter((m) => !m.home) }]} />
          </select>
        )}
        <button className="btn btn-sm" disabled={filming || !replayBridge()} onClick={() => void film()}>{filming ? 'Filming…' : 'Save as video'}</button>
      </div>
    </>
  )
}
