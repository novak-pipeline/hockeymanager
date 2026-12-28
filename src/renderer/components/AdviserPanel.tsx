/** The club adviser on the Staff page: what he is doing, what the GM can give him next, and what came of the last jobs. */
import { useState } from 'react'
import type { AdviserManView, AdviserView } from '../../engine/career/views'
import { t } from '../i18n'
import { useClient } from '../hooks/useSim'
import { askChoice } from './ChoiceDialog'
import { fmtDate, fmtMoney } from './format'
import { PlayerLink } from './NavContext'
import { PlayerFace } from './PlayerFace'
import { bumpRefresh, toast } from './store'
import { Panel } from './ui'

type Kind = AdviserView['jobs'][number]['kind']
const ASK: Record<Kind, 'adviser.kid' | 'adviser.talk' | 'adviser.word'> = { kid: 'adviser.kid', talk: 'adviser.talk', word: 'adviser.word' }
const LIMIT: Record<Kind, 'adviser.kidWhat' | 'adviser.talkWhat' | 'adviser.wordWhat'> = { kid: 'adviser.kidWhat', talk: 'adviser.talkWhat', word: 'adviser.wordWhat' }
const NOBODY: Record<Kind, 'adviser.kidNone' | 'adviser.talkNone' | 'adviser.wordNone'> = { kid: 'adviser.kidNone', talk: 'adviser.talkNone', word: 'adviser.wordNone' }
const NOW: Record<Kind, 'adviser.nowKid' | 'adviser.nowTalk' | 'adviser.nowWord'> = { kid: 'adviser.nowKid', talk: 'adviser.nowTalk', word: 'adviser.nowWord' }
const TIE: Record<NonNullable<AdviserManView['tie']>, 'adviser.mates' | 'adviser.city' | 'adviser.country' | 'adviser.position'> = {
  mates: 'adviser.mates', city: 'adviser.city', country: 'adviser.country', position: 'adviser.position',
}

/** What the GM should know about the man before he sends the adviser to him. */
function why(m: AdviserManView): string {
  return [
    ...(m.sore ? [m.sore] : []),
    ...(m.own !== undefined ? [m.own ? t('adviser.ours') : t('adviser.free')] : []),
    ...(m.tie ? [t(TIE[m.tie])] : []),
    ...(m.mentored ? [t('adviser.mentored')] : []),
  ].join(' · ')
}

export function AdviserPanel({ adviser: a, men }: { adviser: AdviserView | undefined; men: Array<{ playerId: string; name: string }> | undefined }): JSX.Element | null {
  const client = useClient()
  const [open, setOpen] = useState<Kind | null>(null)
  const [busy, setBusy] = useState(false)

  if (!a) {
    if (!men || men.length === 0) return null
    return (
      <Panel title={t('adviser.title')}>
        <div className="small" data-testid="adviser-none">
          {t('adviser.none')}{' '}
          {men.map((m, i) => <span key={m.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={m.playerId} name={m.name} /></span>)}
        </div>
      </Panel>
    )
  }

  const run = async (send: () => ReturnType<typeof client.adviserStay>): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const r = await send()
      if (r.type === 'coachHireResult') { toast(r.message, r.ok ? 'success' : 'info'); setOpen(null); bumpRefresh() }
      else if (r.type === 'error') toast(r.message, 'error')
    } finally { setBusy(false) }
  }
  const letGo = async (): Promise<void> => {
    const ok = await askChoice({ title: t('adviser.goAsk', { name: a.name }), body: t('adviser.goBody', { date: fmtDate(a.untilISO) }), confirmLabel: t('adviser.go'), cancelLabel: t('adviser.keep'), danger: true })
    if (ok) await run(() => client.adviserLetGo())
  }
  const job = a.jobs.find((j) => j.kind === open)

  return (
    <Panel title={t('adviser.title')}>
      <div data-testid="adviser" style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 250px', minWidth: 0, display: 'flex', gap: 'var(--sp-3)' }}>
          <PlayerFace faceId={a.faceId} name={a.name} size={52} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}><PlayerLink playerId={a.playerId} name={a.name} /></div>
            <div className="muted small">{t('adviser.games', { gp: a.forUs.toLocaleString() })}</div>
            <div className="muted small">{t('adviser.deal', { pay: fmtMoney(a.pay), date: fmtDate(a.untilISO) })}</div>
            <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {a.canAsk && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(() => client.adviserStay())}>{t('adviser.stay')}</button>}
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void letGo()}>{t('adviser.go')}</button>
            </div>
          </div>
        </div>

        <div style={{ flex: '2 1 340px', minWidth: 0 }}>
          {a.now ? (
            <div data-testid="adviser-now">{t(NOW[a.now.kind], { name: a.now.name, date: fmtDate(a.now.untilISO) })}</div>
          ) : a.left <= 0 ? (
            <div className="small">{t('adviser.spent')}</div>
          ) : (
            <>
              <div className="small" style={{ marginBottom: 6 }}>{t('adviser.left', { n: a.left })}</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {a.jobs.map((j) => (
                  <button key={j.kind} type="button" className={`chip${open === j.kind ? ' chip-accent' : ''}`} aria-pressed={open === j.kind}
                    style={{ cursor: 'pointer', border: 'none' }} data-testid={`adviser-job-${j.kind}`}
                    onClick={() => setOpen((k) => (k === j.kind ? null : j.kind))}>{t(ASK[j.kind])}</button>
                ))}
              </div>
              {job && (
                <div style={{ marginTop: 8 }}>
                  <div className="muted small">{t(LIMIT[job.kind])}</div>
                  {job.shut ? <div className="small" style={{ marginTop: 6 }}>{job.shut}</div>
                    : job.men.length === 0 ? <div className="small" style={{ marginTop: 6 }}>{t(NOBODY[job.kind])}</div>
                      : (
                        <div style={{ marginTop: 6, maxHeight: 230, overflowY: 'auto' }}>
                          {job.men.map((m) => (
                            <div key={m.playerId} className="row" style={{ gap: 8, alignItems: 'center', padding: '4px 0', borderTop: '1px solid var(--line)' }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <PlayerLink playerId={m.playerId} name={m.name} /> <span className="muted small">{m.position}, {m.age}</span>
                                {why(m) && <div className="muted small">{why(m)}</div>}
                              </div>
                              <button type="button" className="btn btn-sm" disabled={busy} aria-label={t('adviser.sendTo', { name: m.name })}
                                onClick={() => void run(() => client.adviserJob(job.kind, m.playerId))}>{t('adviser.send')}</button>
                            </div>
                          ))}
                        </div>
                      )}
                </div>
              )}
            </>
          )}
        </div>

        {a.done.length > 0 && (
          <div style={{ flex: '2 1 340px', minWidth: 0, maxHeight: 280, overflowY: 'auto' }} data-testid="adviser-done">
            <div className="muted small" style={{ marginBottom: 4 }}>{t('adviser.done')}</div>
            {a.done.map((d) => (
              <div key={`${d.kind}|${d.playerId}|${d.dateISO}`} className="small" style={{ padding: '6px 0', borderTop: '1px solid var(--line)', lineHeight: 1.45 }}>
                <div><PlayerLink playerId={d.playerId} name={d.name} /> <span className="muted">{t(ASK[d.kind])}, {fmtDate(d.dateISO)}</span></div>
                <div>{d.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}
