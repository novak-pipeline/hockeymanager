/**
 * What a player wants from his next years, where he stands with the club and what could change his mind
 * (docs/PLAYER-WANTS.md). One component for the contract room and his own page, so he never says two things.
 */
import { useState } from 'react'
import type { PlayerMindView } from '@engine/career/views'
import { t } from '../i18n'
import { useClient } from '../hooks/useSim'

const LABEL = { fontSize: 11, fontWeight: 700, opacity: 0.7, letterSpacing: 0.4 } as const

export function MindBody({ mind, playerId, onAsked }: { mind: PlayerMindView; playerId: string; onAsked?: (said: string) => void }): JSX.Element {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  async function ask(): Promise<void> {
    if (busy) return
    setBusy(true)
    const r = await client.askStance(playerId)
    setBusy(false)
    if (r.type === 'ok' && r.note) onAsked?.(r.note)
  }
  const tone = mind.stance?.key === 'stay' ? 'chip-success' : mind.stance?.key === 'gone' || mind.stance?.key === 'holds' ? 'chip-danger' : mind.stance?.key === 'market' || mind.stance?.key === 'home' ? 'chip-warn' : ''
  return (
    <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 300px', minWidth: 0 }}>
        <div style={LABEL}>{mind.sure ? t('mind.wants') : t('mind.guess')}</div>
        <ol style={{ margin: '5px 0 0', paddingLeft: 18, fontSize: 12.5, lineHeight: 1.5 }}>
          {mind.wants.map((w) => <li key={w.key}><b>{w.label}.</b> <span className="muted">{w.why}</span></li>)}
        </ol>
      </div>
      {(mind.stance || mind.canAsk) && (
        <div style={{ flex: '1 1 300px', minWidth: 0 }}>
          {mind.stance && (
            <>
              <div style={LABEL}>{t('mind.deal')}</div>
              <div style={{ fontSize: 12.5, lineHeight: 1.5, marginTop: 5 }}>
                <span className={`chip ${tone}`} style={{ marginRight: 6 }}>{mind.stance.label}</span>{mind.reason}
              </div>
            </>
          )}
          {mind.levers && (
            <div style={{ marginTop: 8 }}>
              <div style={LABEL}>{t('mind.levers')}</div>
              {mind.levers.length > 0
                ? <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12.5, lineHeight: 1.5 }}>{mind.levers.map((l) => <li key={l}>{l}</li>)}</ul>
                : <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{t('mind.nothing')}</div>}
            </div>
          )}
          {mind.canAsk && onAsked && <button className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={() => void ask()}>{t('mind.ask')}</button>}
        </div>
      )}
    </div>
  )
}
