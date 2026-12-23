/** Sim speed: the button beside the sim controls with its panel, and the strip that shows a run of days going by. */
import { useEffect, useRef, useState } from 'react'
import type { SimStop, SimStops } from '../../engine/career/simStops'
import { PACES, useSimSpeed, writeSimSpeed, type SimPace } from '../lib/simSpeed'
import { useT, type MessageKey } from '../i18n'
import { fmtDate } from './format'
import { useNav, type ScreenId } from './NavContext'
import { Icons } from './icons'
import { Icon } from './primitives'
import './simSpeed.css'

const PACE_LABEL: Record<SimPace, MessageKey> = { slow: 'sim.slow', steady: 'sim.steady', full: 'sim.full' }
const STOP_LABEL: Array<[keyof SimStops, MessageKey]> = [
  ['offers', 'sim.stop.offers'], ['injuries', 'sim.stop.injuries'], ['mail', 'sim.stop.mail'], ['gameDay', 'sim.stop.gameDay'],
]

export function SimSpeedButton({ disabled }: { disabled?: boolean }): JSX.Element {
  const t = useT()
  const prefs = useSimSpeed()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="simspeed" ref={box}>
      <button
        className={`topnav-util-btn simspeed-btn${open ? ' is-open' : ''}`} disabled={disabled} aria-expanded={open}
        title={`${t('sim.title')}: ${t(PACE_LABEL[prefs.pace])}`} aria-label={t('sim.title')} onClick={() => setOpen(!open)}
      >
        <Icon size={14}><Icons.FastForward /></Icon>
      </button>
      {open && (
        <div className="simspeed-pop" role="dialog" aria-label={t('sim.title')}>
          <h4>{t('sim.title')}</h4>
          <div className="seg">
            {PACES.map((p) => (
              <button key={p} type="button" aria-pressed={prefs.pace === p} className={`seg-btn${prefs.pace === p ? ' active' : ''}`} onClick={() => writeSimSpeed({ ...prefs, pace: p })}>{t(PACE_LABEL[p])}</button>
            ))}
          </div>
          <h4>{t('sim.stopFor')}</h4>
          {STOP_LABEL.map(([k, label]) => (
            <label key={k}>
              <input type="checkbox" checked={prefs.stops[k]} onChange={(e) => writeSimSpeed({ ...prefs, stops: { ...prefs.stops, [k]: e.target.checked } })} />
              <span>{t(label)}</span>
            </label>
          ))}
          <p>{t('sim.note')}</p>
        </div>
      )}
    </div>
  )
}

/** A run of simmed days: under way, or stopped by something. */
export interface SimRun { date: string; day: number; of?: number; running: boolean; stop?: SimStop }

const GATE: Partial<Record<string, MessageKey>> = { trades: 'sim.gate.counter', offseason: 'sim.gate.summer', teamPlanner: 'sim.gate.roles', deadlineDay: 'top.deadlineDay' }

export function stopLine(s: SimStop, t: ReturnType<typeof useT>): string {
  switch (s.kind) {
    case 'offer': return t('sim.said.offer', { club: s.who ?? '' })
    case 'injury': return t('sim.said.injury', { name: s.who ?? '', injury: s.what ?? '' })
    case 'talk': return t('sim.said.talk', { name: s.who ?? '' })
    case 'meeting': return t('sim.said.meeting')
    case 'gameDay': return t('sim.said.gameDay')
    case 'gate': return t(GATE[s.screen] ?? 'sim.said.meeting')
  }
}

export function SimRunStrip({ run, onStop, onClose }: { run: SimRun; onStop: () => void; onClose: () => void }): JSX.Element {
  const t = useT()
  const nav = useNav()
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') (run.running ? onStop : onClose)() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [run.running, onStop, onClose])
  const stop = run.stop
  return (
    <div className="simrun" role="status">
      <b>{fmtDate(run.date)}</b>
      {run.running ? (
        <>
          <span>{run.of ? t('sim.dayOf', { n: run.day, of: run.of }) : t('sim.toGame')}</span>
          <button className="btn btn-sm" onClick={onStop}>{t('sim.stop')}</button>
        </>
      ) : (
        <>
          <span>{stop ? stopLine(stop, t) : ''}</span>
          {stop && stop.kind !== 'gameDay' && <button className="btn btn-sm btn-primary" onClick={() => { onClose(); nav.navigate(stop.screen as ScreenId, stop.params ?? {}) }}>{t('sim.go')}</button>}
          <button className="btn btn-sm btn-ghost" onClick={onClose}>{t('common.close')}</button>
        </>
      )}
    </div>
  )
}
