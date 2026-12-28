/**
 * The club one level under the farm, on the Roster page's Farm tab: its record, the GM's men there with their numbers
 * and who is running hot, and what the assistant GM would do, one click each. A place to put men, not a roster to run:
 * the rules live in engine/league/lowerFarm.ts.
 */
import { useState } from 'react'
import type { LowerFarmView } from '../../worker/protocol'
import { useClient } from '../hooks/useSim'
import { useT } from '../i18n'
import { PlayerLink } from './NavContext'
import { PlayerFace } from './PlayerFace'
import { toast, useUiStore } from './store'
import { Panel } from './ui'

const pct = (v: number): string => v.toFixed(3).replace(/^0/, '')

/** Send a man down a level or bring him up, with the sim's own answer in the toast. */
export function useLowerMove(): { busy: boolean; move: (playerId: string, dir: 'down' | 'up') => Promise<void> } {
  const client = useClient()
  const bump = useUiStore((s) => s.bump)
  const [busy, setBusy] = useState(false)
  return {
    busy,
    move: async (playerId, dir) => {
      if (busy) return
      setBusy(true)
      try {
        const res = await (dir === 'down' ? client.sendLower(playerId) : client.recallLower(playerId))
        if (res.type === 'error') toast(res.message, 'error')
        else { if (res.type === 'ok' && res.note) toast(res.note, 'success'); bump() }
      } finally { setBusy(false) }
    },
  }
}

export function LowerFarmPanel({ view }: { view: LowerFarmView }): JSX.Element | null {
  const t = useT()
  const { busy, move } = useLowerMove()
  if (!view.hasClub) return null
  const r = view.record
  return (
    <Panel title={view.name}>
      <div data-testid="lower-farm">
        <p className="muted small" style={{ margin: '0 0 var(--sp-2)' }}>
          {view.league}
          {r && r.wins + r.losses + r.otl > 0 && <> · {t('lower.record', { record: `${r.wins}-${r.losses}-${r.otl}`, rank: r.rank, of: r.of })}</>}
          {view.sharedWith.length > 0 && <> · {t('lower.shared', { clubs: view.sharedWith.join(', ') })}</>}
          {' · '}{t('lower.spots', { n: view.rows.length, max: view.max })}
        </p>
        {view.ideas.length > 0 && (
          <div style={{ display: 'grid', gap: 6, marginBottom: 'var(--sp-3)' }}>
            {view.ideas.map((i) => (
              <div key={i.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', background: 'var(--bg2)', borderRadius: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span className="muted small">{t('lower.agm')} </span>
                  <PlayerLink playerId={i.playerId} name={i.name} /> <span className="muted small">{i.position}, {i.age}</span>
                  <div className="small">{i.why}.</div>
                </div>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void move(i.playerId, i.move)}>
                  {i.move === 'down' ? t('lower.send', { club: view.name }) : t('lower.up')}
                </button>
              </div>
            ))}
          </div>
        )}
        {view.rows.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>{view.seasonOver ? t('lower.closed') : t('lower.none', { club: view.name })}</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('lower.col.name')}</th><th className="num">{t('lower.col.age')}</th><th>{t('lower.col.pos')}</th>
                  <th className="num">{t('lower.col.gp')}</th><th>{t('lower.col.line')}</th><th style={{ width: 110 }} />
                </tr>
              </thead>
              <tbody>
                {view.rows.map((m) => (
                  <tr key={m.playerId} className={m.injury ? 'is-out' : undefined}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <PlayerFace faceId={m.faceId} name={m.name} size={24} />
                        <PlayerLink playerId={m.playerId} name={m.name} />
                        {m.hot && <span className="small" style={{ color: 'var(--success)', fontWeight: 700 }} title={t('lower.hot.tip')}>{t('lower.hot')}</span>}
                        {m.injury && <span className="small" style={{ color: 'var(--danger)' }}>{m.injury}</span>}
                      </div>
                    </td>
                    <td className="num muted">{m.age}</td>
                    <td className="muted">{m.position}</td>
                    <td className="num">{m.gp}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {m.gp === 0 ? <span className="muted">—</span>
                        : m.position === 'G' ? t('lower.line.goalie', { wins: m.wins ?? 0, pct: pct(m.savePct ?? 0) })
                          : t('lower.line.skater', { g: m.goals, a: m.assists, p: m.goals + m.assists })}
                    </td>
                    <td>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} style={{ fontSize: 11, padding: '2px 6px', color: 'var(--success)' }}
                        onClick={() => void move(m.playerId, 'up')}>
                        {t('lower.up')} ↑
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  )
}
