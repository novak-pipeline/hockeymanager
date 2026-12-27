/**
 * Highlights in the Feed: the clip player. One moment, the week's Top 5 or a prospect's tape, re-rendered live from
 * its event stream (clipStage.ts) from the GM's camera: the 2D rink, any camera the match viewer has, or the replay
 * angles; his pick is remembered (default: 2D unless he watches games in 3D). Looping, with the caption under it
 * and a plain line saying where the picture came from: the game you watched, or re-created from the game sheet
 * (src/engine/highlights/reenact.ts). One overlay for the whole shell (App.tsx mounts the host), opened from a
 * post, a milestone mail, the draft board or the rankings.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { REF_HELMET } from '@render3d'
import type { HighlightClip } from '../../../worker/protocol'
import { useClient } from '../../hooks/useSim'
import { HIGHLIGHT_CAMERAS, readHighlightCamera, writeHighlightCamera, type HighlightCamera } from '../../lib/matchCamera'
import { Icon } from '../primitives'
import { Icons } from '../icons'
import { partsLength } from '@engine/highlights/parts'
import { ClipStage } from './clipStage'
import { HelmetOptions } from './MyReplays'
import { t } from '../../i18n'
import './playback.css'

export interface HighlightAsk {
  title: string
  momentIds: string[]
  /** One line per moment for the list (the Top 5's lines), best first. */
  labels?: string[]
}

export const useHighlights = create<{ ask: HighlightAsk | null; show(a: HighlightAsk): void; hide(): void }>((set) => ({
  ask: null,
  show: (ask) => set({ ask }),
  hide: () => set({ ask: null }),
}))

export function HighlightsHost(): JSX.Element | null {
  const ask = useHighlights((s) => s.ask)
  return ask ? <Highlights key={ask.momentIds.join(',')} ask={ask} onClose={useHighlights.getState().hide} /> : null
}

type Slot = { state: 'loading' } | { state: 'none' } | { state: 'ok'; clip: HighlightClip }

function Highlights({ ask, onClose }: { ask: HighlightAsk; onClose(): void }): JSX.Element {
  const client = useClient()
  // a Top 5 counts down: number 5 first, number 1 last
  const order = ask.momentIds.length > 1 ? ask.momentIds.map((_, i) => i).reverse() : [0]
  const [pos, setPos] = useState(0)
  const idx = order[pos] ?? 0
  const [slots, setSlots] = useState<Record<string, Slot>>({})
  const id = ask.momentIds[idx]!
  useEffect(() => {
    if (slots[id]) return
    let live = true
    setSlots((s) => ({ ...s, [id]: { state: 'loading' } }))
    void client.getHighlightClip(id).then((r) => {
      if (!live) return
      const clip = r.type === 'highlightClip' ? r.clip : null
      setSlots((s) => ({ ...s, [id]: clip ? { state: 'ok', clip } : { state: 'none' } }))
    }).catch(() => { if (live) setSlots((s) => ({ ...s, [id]: { state: 'none' } })) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, client])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      e.stopImmediatePropagation()
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const slot = slots[id]
  const many = ask.momentIds.length > 1
  const next = useCallback(() => setPos((p) => (p + 1) % order.length), [order.length])
  return (
    <div className="rp hl" role="dialog" aria-modal="true" aria-label={ask.title}>
      <header>
        <h2>{ask.title}</h2>
        <button className="btn" onClick={onClose}>{t('highlights.close')}</button>
      </header>
      <div className={many ? 'rp-body' : 'hl-one'}>
        {many && (
          <div className="rp-list">
            {order.map((i, p) => (
              <button key={ask.momentIds[i]} className={`rp-item${p === pos ? ' on' : ''}`} aria-pressed={p === pos}
                aria-label={t('highlights.pick', { n: i + 1 })} onClick={() => setPos(p)}>
                <b>{i + 1}.</b>
                <small>{ask.labels?.[i] ?? ''}</small>
              </button>
            ))}
          </div>
        )}
        <div className="rp-stage">
          {!slot || slot.state === 'loading' ? (
            <div className="rp-view hl-wait"><span>{t('highlights.loading')}</span></div>
          ) : slot.state === 'none' ? (
            <div className="rp-view hl-wait"><span>{t('highlights.noTape')}</span></div>
          ) : (
            <ClipView key={slot.clip.momentId} clip={slot.clip} onLooped={many ? next : undefined} />
          )}
          {slot?.state === 'ok' && (
            <div className="hl-caption">
              <p>{slot.clip.caption}</p>
              <small className="muted">{slot.clip.reenacted ? t('highlights.reenacted') : t('highlights.realTape')}</small>
              {slot.clip.pointShot && <small className="muted" style={{ display: 'block' }}>{t('highlights.pointShot')}</small>}
            </div>
          )}
          {many && (
            <div className="rp-bar">
              <button className="btn btn-sm" onClick={() => setPos((p) => (p - 1 + order.length) % order.length)}>{t('highlights.prev')}</button>
              <button className="btn btn-sm" onClick={next}>{t('highlights.next')}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** One clip from the GM's camera, looping (or on to the next one in a list); the camera switch is remembered. */
function ClipView({ clip, onLooped }: { clip: HighlightClip; onLooped?: (() => void) | undefined }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<ClipStage | null>(null)
  const [cam, setCam] = useState<HighlightCamera>(readHighlightCamera)
  const [helmet, setHelmet] = useState<string>(clip.subjectId ?? REF_HELMET)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [at, setAt] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const looped = useRef(onLooped)
  looped.current = onLooped
  const len = Math.max(0.1, clip.parts?.length ? partsLength(clip.parts) : clip.to - clip.from)
  const camRef = useRef(cam)
  camRef.current = cam

  useEffect(() => {
    const el = host.current
    if (!el) return
    const st = new ClipStage()
    stage.current = st
    st.attach(el)
    st.onTime = setAt
    st.onEnd = () => { if (!looped.current) return false; looped.current(); return true }
    st.show(clip, camRef.current, { helmet: clip.subjectId ?? null }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
    const size = (): void => st.resize()
    window.addEventListener('resize', size)
    return () => { window.removeEventListener('resize', size); st.destroy(); stage.current = null }
  }, [clip])

  const pick = (c: HighlightCamera, who?: string): void => {
    setCam(c)
    writeHighlightCamera(c)
    if (who !== undefined) setHelmet(who)
    stage.current?.setCamera(c, c === 'helmet' ? (who ?? helmet) : null).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
  }
  const home = new Set(clip.homePlayerIds)
  const men = Object.entries(clip.names)
    .map(([id, name]) => ({ id, home: home.has(id), n: clip.numbers[id] ?? 100, label: `${clip.numbers[id] ?? ''}  ${name}`.trim() }))
    .sort((a, b) => a.n - b.n)
  return (
    <>
      <div className={`rp-view${cam === '2d' ? ' r2d' : ''}`} ref={host} />
      {err && <p className="pb-note">{err}</p>}
      <div className="rp-bar">
        <button className="pb-btn pb-play" aria-label={playing ? t('highlights.pause') : t('highlights.play')}
          onClick={() => { const st = stage.current; if (!st) return; if (st.isPlaying) st.pause(); else st.play(); setPlaying(st.isPlaying) }}><Icon size={18}>{playing ? <Icons.Pause /> : <Icons.Play />}</Icon></button>
        <input type="range" aria-label={t('highlights.title')} min={0} max={1000} value={Math.round((at / len) * 1000)} onChange={(e) => stage.current?.seek((Number(e.target.value) / 1000) * len)} />
        <span className="pb-time"><b>{at.toFixed(1)}</b> / {len.toFixed(1)} s</span>
        {[0.25, 0.5, 1].map((s) => (
          <button key={s} className={`pb-btn${speed === s ? ' on' : ''}`} aria-pressed={speed === s}
            onClick={() => { setSpeed(s); stage.current?.setSpeed(s) }}>{s}×</button>
        ))}
        <select aria-label={t('highlights.camera')} value={cam} onChange={(e) => pick(e.target.value as HighlightCamera)}>
          {HIGHLIGHT_CAMERAS.map((c) => <option key={c.id} value={c.id}>{c.id === '2d' ? t('highlights.cam2d') : c.label}</option>)}
        </select>
        {cam === 'helmet' && (
          <select aria-label={t('highlights.whoseHelmet')} value={helmet} onChange={(e) => pick('helmet', e.target.value)}>
            <HelmetOptions men={[{ team: clip.home.abbr, men: men.filter((m) => m.home) }, { team: clip.away.abbr, men: men.filter((m) => !m.home) }]} />
          </select>
        )}
      </div>
    </>
  )
}
