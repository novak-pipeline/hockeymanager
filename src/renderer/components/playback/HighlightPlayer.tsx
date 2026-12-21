/**
 * Highlights in the Feed: the clip player. One moment, the week's Top 5 or a prospect's tape, played in the match
 * renderer (2D unless the match setting says 3D), looping, with the caption under it and a plain line saying where
 * the picture came from: the game you watched, or re-created from the game sheet (src/engine/highlights/reenact.ts).
 * One overlay for the whole shell (App.tsx mounts the host), opened from a post, the draft board or the rankings.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { MatchTimeline, RinkRenderer, type MatchRenderer, type PlayerLabels, type RinkColors } from '@render2d'
import { teamKitArt } from '@render2d/clubArt/kit'
import { liveIdentity } from '@render2d/clubArt/liveIdentity'
import { Rink3dRenderer } from '@render3d'
import type { HighlightClip } from '../../../worker/protocol'
import { useClient } from '../../hooks/useSim'
import { render3dPrefs } from '../../lib/matchGraphics'
import { clubLogoUrl } from '../Crest'
import { Icon } from '../primitives'
import { Icons } from '../icons'
import { surname } from './markText'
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

/** The match setting: the highlight plays in 3D only when the player picked 3D (owner: 2D by default). */
function highlight3d(): boolean {
  try { return localStorage.getItem('hockeyMatchRenderer') === '3d' } catch { return false }
}

const AWAY_WHITE = 0xf4f5f7
const lum = (rgb: number): number => (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255
const dark = (p: number, s: number): number => (lum(p) <= 0.72 ? p : lum(s) <= 0.72 ? s : 0x1a2a4a)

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

/** One clip in the renderer the player chose, from its window, looping (or on to the next one in a list). */
function ClipView({ clip, onLooped }: { clip: HighlightClip; onLooped?: (() => void) | undefined }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const ren = useRef<MatchRenderer | null>(null)
  const dur = useRef(1)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [at, setAt] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const looped = useRef(onLooped)
  looped.current = onLooped
  const len = Math.max(0.1, clip.to - clip.from)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let dead = false
    let mine: MatchRenderer | null = null
    const home = new Set(clip.homePlayerIds)
    const tl = new MatchTimeline(clip.stream, (id) => home.has(id))
    dur.current = tl.duration || 1
    const labels: PlayerLabels = {}
    for (const [pid, name] of Object.entries(clip.names)) {
      const n = clip.numbers[pid]
      const h = clip.hands[pid]
      const skinTone = clip.skinTones?.[pid]
      labels[pid] = { ...(skinTone !== undefined ? { skinTone } : {}), lastName: surname(name), ...(n !== undefined ? { number: n } : {}), ...(h ? { handedness: h } : {}) }
    }
    const colors: RinkColors = { home: dark(clip.home.colors.primary, clip.home.colors.secondary), away: AWAY_WHITE }
    const use3d = highlight3d()
    const homeIdentity = liveIdentity(clip.home.identity, clip.home.name)
    const awayIdentity = liveIdentity(clip.away.identity, clip.away.name)
    const colors3d: RinkColors = {
      home: colors.home,
      away: dark(clip.away.colors.primary, clip.away.colors.secondary),
      ...(homeIdentity ? { homeKit: teamKitArt(homeIdentity, clip.home.colors, 'home', clip.home.abbr) } : {}),
      ...(awayIdentity ? { awayKit: teamKitArt(awayIdentity, clip.away.colors, 'away', clip.away.abbr) } : {}),
    }
    const made: Promise<MatchRenderer> = use3d ? Rink3dRenderer.create(el, colors3d, render3dPrefs()) : RinkRenderer.create(el, colors)
    made.then((r) => {
      if (dead) { r.destroy(); return }
      mine = ren.current = r
      if (r instanceof Rink3dRenderer) {
        r.setEventStream(clip.stream)
        r.load(tl, colors3d, labels)
        r.setCamera('broadcast')
        void Promise.all([clubLogoUrl(clip.home.name, clip.home.identity), clubLogoUrl(clip.away.name, clip.away.identity)]).then(([h, a]) => { if (!dead && (h || a)) void r.setTeamLogos({ home: h ?? null, away: a ?? null }) })
      } else {
        r.load(tl, colors, labels)
      }
      r.onUpdate((v) => {
        const s = v.progress * dur.current - clip.from
        setAt(Math.max(0, Math.min(len, s)))
        if (s >= len || v.ended) {
          if (looped.current) { looped.current(); return }
          r.seekFraction(clip.from / dur.current)
          r.play()
        }
      })
      r.setSpeed(1)
      r.seekFraction(clip.from / dur.current)
      r.play()
      requestAnimationFrame(() => { if (!dead) r.resize() })
    }).catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
    const size = (): void => mine?.resize()
    window.addEventListener('resize', size)
    return () => { dead = true; window.removeEventListener('resize', size); mine?.destroy(); ren.current = null }
  }, [clip, len])

  const cue = (s: number): void => { ren.current?.seekFraction((clip.from + s) / dur.current) }
  return (
    <>
      <div className={`rp-view${highlight3d() ? '' : ' r2d'}`} ref={host} />
      {err && <p className="pb-note">{err}</p>}
      <div className="rp-bar">
        <button className="pb-btn pb-play" aria-label={playing ? t('highlights.pause') : t('highlights.play')}
          onClick={() => { ren.current?.toggle(); setPlaying((p) => !p) }}><Icon size={18}>{playing ? <Icons.Pause /> : <Icons.Play />}</Icon></button>
        <input type="range" aria-label={t('highlights.title')} min={0} max={1000} value={Math.round((at / len) * 1000)} onChange={(e) => cue((Number(e.target.value) / 1000) * len)} />
        <span className="pb-time"><b>{at.toFixed(1)}</b> / {len.toFixed(1)} s</span>
        {[0.25, 0.5, 1].map((s) => (
          <button key={s} className={`pb-btn${speed === s ? ' on' : ''}`} aria-pressed={speed === s}
            onClick={() => { setSpeed(s); ren.current?.setSpeed(s) }}>{s}×</button>
        ))}
      </div>
    </>
  )
}
