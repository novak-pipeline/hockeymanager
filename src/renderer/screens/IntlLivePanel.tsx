/**
 * The international tournament being played, game by game (World → International):
 * the next day's games with Watch, the group tables, the bracket, every result,
 * the scoring race and the GM's own players' lines. Watch hands the game to the
 * match viewer (the watch engine plays it live); "Sim the next day" quick-sims
 * the day's games without moving the league calendar.
 */
import { useState } from 'react'
import type { IntlFixtureView, IntlLiveView } from '../../engine/career/worldHistoryView'
import type { IntlPlayerLine } from '../../domain'
import { Panel } from '../components/ui'
import { NationLink, PlayerLink } from '../components/NavContext'
import { useShellActions } from '../components/ActionsContext'
import { bumpRefresh } from '../components/store'
import { fmtDate } from '../components/format'
import { useClient } from '../hooks/useSim'
import { t } from '../i18n'
import { col } from '../i18n/columns'

function Swatch({ color }: { color: string }): JSX.Element {
  return <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: color, border: '1px solid var(--line)', marginRight: 5, verticalAlign: 'middle' }} />
}

export function intlStageLabel(f: Pick<IntlFixtureView, 'stage' | 'group'>): string {
  switch (f.stage) {
    case 'group': return f.group ? t('intl.stage.groupNamed', { name: f.group }) : t('intl.stage.roundRobin')
    case 'qual': return t('intl.stage.qual')
    case 'qf': return t('intl.stage.qf')
    case 'sf': return t('intl.stage.sf')
    case 'bronze': return t('intl.stage.bronze')
    case 'final': return t('intl.stage.final')
  }
}

function scoreText(f: IntlFixtureView): string {
  const r = f.result!
  const tail = r.decidedBy === 'shootout' ? ` ${t('intl.so')}` : r.decidedBy === 'overtime' ? ` ${t('intl.ot')}` : ''
  return `${r.homeGoals}–${r.awayGoals}${tail}`
}

/** One game row: who plays, the score or Watch, the GM's men in it. */
function GameRow({ f, onWatch, busy }: { f: IntlFixtureView; onWatch: (id: number) => void; busy: boolean }): JSX.Element {
  return (
    <tr style={f.yours.length > 0 ? { background: 'var(--accent-soft, rgba(120,120,255,0.08))' } : undefined}>
      <td className="muted small" style={{ whiteSpace: 'nowrap' }}>{fmtDate(f.dateISO)}</td>
      <td className="small" style={{ whiteSpace: 'nowrap' }}>
        {intlStageLabel(f)}
        {f.medal && <span className="chip chip-warn" style={{ marginLeft: 6 }}>{t('intl.medalGame')}</span>}
      </td>
      <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>
        <Swatch color={f.homeColor} /><NationLink nation={f.home} />
        <span className="muted" style={{ margin: '0 6px' }}>{t('intl.vs')}</span>
        <Swatch color={f.awayColor} /><NationLink nation={f.away} />
      </td>
      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
        {f.result ? (
          <span style={{ fontWeight: 800 }}>
            {scoreText(f)}
            {f.result.watched && <span className="muted small" style={{ marginLeft: 6 }}>{t('intl.watched')}</span>}
          </span>
        ) : f.watchable ? (
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onWatch(f.id)}>{t('intl.watch')}</button>
        ) : (
          <span className="muted small">—</span>
        )}
      </td>
      <td className="small muted">
        {f.result && f.result.scorers.length > 0 ? f.result.scorers.join(', ') : ''}
        {f.yours.length > 0 && (
          <div style={{ color: 'var(--text)' }}>{t('intl.yoursIn', { names: f.yours.join(', ') })}</div>
        )}
      </td>
    </tr>
  )
}

function lineText(l: IntlPlayerLine): string {
  if (l.gp === 0) return t('intl.notDressed')
  if (l.position === 'G' && l.sa) return `${((l.sv ?? 0) / l.sa).toFixed(3).replace(/^0/, '')} · ${l.gp} ${col('GP')}`
  return `${l.g}G ${l.a}A ${l.g + l.a}P · ${l.gp} ${col('GP')}`
}

export function IntlLivePanel({ live }: { live: IntlLiveView }): JSX.Element {
  const actions = useShellActions()
  const client = useClient()
  const [simming, setSimming] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const busy = actions.busy || simming
  const watch = (id: number): void => actions.watchIntl?.(id)
  const simDay = (): void => {
    setSimming(true)
    void client.simIntlDay().finally(() => { setSimming(false); bumpRefresh() })
  }
  const nextGames = live.nextDayISO ? live.fixtures.filter((f) => !f.result && f.dateISO === live.nextDayISO) : []
  const played = live.fixtures.filter((f) => f.result).reverse()
  const shownPlayed = showAll ? played : played.slice(0, 8)

  return (
    <Panel title={t('intl.live.title', { event: live.label })}>
      <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="muted small">{fmtDate(live.startISO)} – {fmtDate(live.endISO)}</span>
        {live.nextDayISO && (
          <span className="small">
            {live.nextDayPlayable ? t('intl.nextDay', { date: fmtDate(live.nextDayISO) }) : t('intl.nextDayLater', { date: fmtDate(live.nextDayISO) })}
          </span>
        )}
        {live.nextDayPlayable && (
          <button className="btn btn-sm" disabled={busy} onClick={simDay}>{t('intl.simDay')}</button>
        )}
        <span className="muted small" style={{ marginLeft: 'auto' }}>{t('intl.rules')}</span>
      </div>

      {nextGames.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('intl.nextGames')}</div>
          <table className="data-table" style={{ width: '100%' }}>
            <tbody>{nextGames.map((f) => <GameRow key={f.id} f={f} onWatch={watch} busy={busy} />)}</tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 'var(--sp-4)', alignItems: 'start' }}>
        <div className="stack" style={{ gap: 10 }}>
          {live.groups.map((g) => (
            <div key={g.name || 'table'}>
              <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{g.name ? t('intl.stage.groupNamed', { name: g.name }) : t('intl.standings')}</div>
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>{t('intl.nation')}</th>
                    <th>{col('GP')}</th><th>{col('W')}</th><th>{t('intl.col.otw')}</th><th>{t('intl.col.otl')}</th><th>{col('L')}</th>
                    <th>{t('intl.col.goals')}</th><th>{col('PTS')}</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.nation}>
                      <td style={{ fontWeight: 700 }}>
                        <Swatch color={r.color} /><NationLink nation={r.nation} />
                        {r.yours > 0 && <span className="chip chip-info" style={{ marginLeft: 6 }}>{t('intl.yoursCount', { count: r.yours })}</span>}
                      </td>
                      <td style={{ textAlign: 'center' }}>{r.gp}</td>
                      <td style={{ textAlign: 'center' }}>{r.w}</td>
                      <td style={{ textAlign: 'center' }}>{r.otw}</td>
                      <td style={{ textAlign: 'center' }}>{r.otl}</td>
                      <td style={{ textAlign: 'center' }}>{r.l}</td>
                      <td style={{ textAlign: 'center' }} className="muted">{r.gf}–{r.ga}</td>
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>{r.pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        <div className="stack" style={{ gap: 10 }}>
          <div>
            <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('intl.bracket')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, live.rounds.length)}, minmax(0, 1fr))`, gap: 8 }}>
              {live.rounds.map((r) => (
                <div key={r.stage} className="stack" style={{ gap: 6 }}>
                  <div className="muted small" style={{ fontWeight: 700 }}>{intlStageLabel({ stage: r.stage })}</div>
                  {r.fixtures.length === 0 ? (
                    <div className="muted small">{t('intl.tbd')}</div>
                  ) : r.fixtures.map((f) => {
                    const hw = f.result ? f.result.homeGoals > f.result.awayGoals : null
                    return (
                      <div key={f.id} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px', fontSize: 12 }}>
                        <div style={{ fontWeight: hw === true ? 800 : 500 }}><Swatch color={f.homeColor} />{f.homeCode} {f.result ? f.result.homeGoals : ''}</div>
                        <div style={{ fontWeight: hw === false ? 800 : 500 }}><Swatch color={f.awayColor} />{f.awayCode} {f.result ? f.result.awayGoals : ''}</div>
                        {f.result && f.result.decidedBy !== 'regulation' && <div className="muted small">{f.result.decidedBy === 'shootout' ? t('intl.so') : t('intl.ot')}</div>}
                        {!f.result && f.watchable && (
                          <button className="btn btn-primary btn-sm" style={{ marginTop: 3 }} disabled={busy} onClick={() => watch(f.id)}>{t('intl.watch')}</button>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('intl.leaders')}</div>
              {live.leaders.length === 0 ? <div className="muted small">{t('intl.noGoalsYet')}</div> : (
                <table className="data-table" style={{ width: '100%' }}>
                  <tbody>
                    {live.leaders.slice(0, 8).map((l) => (
                      <tr key={l.playerId}>
                        <td><PlayerLink playerId={l.playerId} name={l.name} /> <span className="muted small"><NationLink nation={l.nation} /></span></td>
                        <td className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{l.g}G {l.a}A</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div>
              <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('intl.yourPlayers')}</div>
              {live.yours.length === 0 ? <div className="muted small">{t('intl.noYoursHere')}</div> : (
                <table className="data-table" style={{ width: '100%' }}>
                  <tbody>
                    {live.yours.map((l) => (
                      <tr key={l.playerId}>
                        <td><PlayerLink playerId={l.playerId} name={l.name} /> <span className="muted small"><NationLink nation={l.nation} /></span></td>
                        <td className="small" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{lineText(l)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {played.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="muted small" style={{ marginBottom: 4, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{t('intl.results')}</div>
          <table className="data-table" style={{ width: '100%' }}>
            <tbody>{shownPlayed.map((f) => <GameRow key={f.id} f={f} onWatch={watch} busy={busy} />)}</tbody>
          </table>
          {played.length > 8 && (
            <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
              {showAll ? t('intl.showFewer') : t('intl.showAll', { count: played.length })}
            </button>
          )}
        </div>
      )}
    </Panel>
  )
}
