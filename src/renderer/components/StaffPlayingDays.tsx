/** A staff man who used to play: what he did on the ice, the jobs he has had since, and who on the roster played with him. */
import type { StaffFormerPlayerView } from '../../engine/career/views'
import { t } from '../i18n'
import { GameCard } from './cards/GameCard'
import { PlayerLink } from './NavContext'

export function StaffPlayingDays({ former: f }: { former: StaffFormerPlayerView }): JSX.Element {
  const facts = [
    f.position === 'G' ? t('staffPast.goalie', { gp: f.games.toLocaleString() }) : t('staffPast.skater', { pos: f.position, gp: f.games.toLocaleString(), pts: f.points.toLocaleString() }),
    ...(f.forUs > 0 ? [t('staffPast.forUs', { gp: f.forUs.toLocaleString() })] : []),
    ...(f.captainYears > 0 ? [t('staffPast.captain', { n: f.captainYears })] : []),
    t('staffPast.last', { season: f.lastSeason }),
  ]
  return (
    <div data-testid="staff-playing-days" style={{ marginTop: 14, display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>{t('staffPast.title')}</h3>
      {facts.map((x) => <div key={x} className="small">{x}</div>)}
      {f.clubs.length > 0 && <div className="small">{t('staffPast.clubs')}: {f.clubs.join(', ')}</div>}
      <div className="small" style={{ marginTop: 4 }}><PlayerLink playerId={f.playerId} name={t('staffPast.page')} /></div>
      {f.path.length > 0 && (
        <>
          <h3 style={{ margin: '12px 0 6px', fontSize: 16 }}>{t('staffPast.jobs')}</h3>
          {f.path.map((x) => <div key={x} className="small">{x}</div>)}
        </>
      )}
      {f.mates.length > 0 && (
        <>
          <h3 style={{ margin: '12px 0 6px', fontSize: 16 }}>{t('staffPast.mates')}</h3>
          <div className="small">{f.mates.map((m, i) => <span key={m.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={m.playerId} name={m.name} /></span>)}</div>
        </>
      )}
      </div>
      {f.card && <GameCard card={f.card} width={150} />}
    </div>
  )
}
