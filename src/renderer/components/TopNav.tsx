import type { DashboardView } from '../../worker/protocol'
import { useShellActions } from './ActionsContext'
import { Crest } from './Crest'
import { fmtDate } from './format'
import { useNav } from './NavContext'
import { Icon } from './primitives'
import { Icons } from './icons'
import { useT, type MessageKey } from '../i18n'
import { localizeContinueLabel } from '../i18n/continueLabel'

const PHASE_CHIP: Record<DashboardView['phase'], string> = {
  regularSeason: 'chip chip-violet',
  playoffs:      'chip chip-warn',
  offseason:     'chip',
}

const PHASE_LABEL: Record<DashboardView['phase'], MessageKey> = {
  regularSeason: 'phase.regularSeason',
  playoffs:      'phase.playoffs',
  offseason:     'phase.offseason',
}

/**
 * Slim topbar (sits to the right of the SideNav): club identity | date + phase +
 * next game | back/save/load + sim controls + Continue. All section/screen
 * navigation now lives in the left SideNav.
 */
export function TopNav(props: {
  teamId: string
  clubName: string
  clubAbbr: string
  dashboard: DashboardView | null
  busy: boolean
  engineVersion: string
  onSave: () => void
  onLoad: () => void
}): JSX.Element {
  const nav = useNav()
  const actions = useShellActions()
  const t = useT()
  const d = props.dashboard
  const standing = d?.userTeam.standing ?? null
  const next = d?.nextGame ?? null

  return (
    <header className="topnav">
      <div className="topnav-row1">
        {/* Club identity */}
        <div className="topnav-club">
          <Crest teamId={props.teamId} abbr={props.clubAbbr} className="topnav-crest" />
          <div>
            <div className="topnav-club-name">{d?.userTeam.name ?? props.clubName}</div>
            <div className="topnav-club-record">
              {standing
                ? t('top.record', { w: standing.wins, l: standing.losses, otl: standing.overtimeLosses, pts: standing.points })
                : '—'}
            </div>
          </div>
        </div>

        {/* Date + phase + next game (center) */}
        <div className="topnav-date">
          <span className="topnav-date-main">{d ? fmtDate(d.date) : '—'}</span>
          <div className="topnav-date-sub">
            {d && <span>{t('top.season', { year: d.year })}</span>}
            {d && <span className={PHASE_CHIP[d.phase]}>{t(PHASE_LABEL[d.phase])}</span>}
          </div>
          {next && (
            <div className="topnav-next">
              <span>{t('top.next')}</span>
              <strong>{next.home ? t('top.vs') : t('top.at')} {next.opponentName}</strong>
              <span className="chip" style={{ fontSize: 10 }}>#{next.opponentRank}</span>
              <span>{fmtDate(next.date)}</span>
            </div>
          )}
          {/* Beat flags (playtest A6/A7, bar B2.2): a gate that holds Continue is
              visible up here too, and clicking it goes straight to the desk that
              can clear it. The button already names the beat — this says it is
              still standing after you've navigated away. */}
          {(d?.deadlinePending || (d?.tradeOffersPending ?? 0) > 0) && (
            <div className="topnav-beats">
              {d?.deadlinePending && (
                <button
                  className="chip chip-danger topnav-beat"
                  onClick={() => nav.navigate('deadlineDay')}
                  title={t('top.deadlineTitle')}
                >
                  {t('top.deadlineDay')}
                </button>
              )}
              {(d?.tradeOffersPending ?? 0) > 0 && (
                <button
                  className="chip chip-warn topnav-beat"
                  onClick={() => nav.navigate('trades')}
                  title={t('top.tradeOffersTitle')}
                >
                  {t('top.tradeOffers', { count: d?.tradeOffersPending ?? 0 })}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Actions right cluster */}
        <div className="topnav-actions">
          <button
            className="topnav-util-btn"
            onClick={() => nav.goBack()}
            disabled={!nav.canGoBack}
            title={nav.canGoBack ? t('top.backTitle') : t('top.backNone')}
            aria-label={t('common.back')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Icon size={14}><Icons.Back /></Icon> {t('common.back')}
          </button>
          <button className="topnav-util-btn" onClick={props.onSave} disabled={props.busy} title={t('top.saveTitle')}>
            {t('common.save')}
          </button>
          <button className="topnav-util-btn" onClick={props.onLoad} disabled={props.busy} title={t('top.savesTitle')}>
            {t('top.saves')}
          </button>

          <div className="sim-secondary">
            <button className="btn" onClick={() => actions.advanceDays(1)} disabled={actions.busy} title={t('top.simDayTitle')}>
              {t('top.simDay')}
            </button>
            <button className="btn" onClick={() => actions.advanceDays(7)} disabled={actions.busy} title={t('top.sim7Title')}>
              {t('top.sim7')}
            </button>
            <button className="btn" onClick={actions.toNextGame} disabled={actions.busy} title={t('top.toGameTitle')}>
              {t('top.toGame')}
            </button>
            {next && (
              <button className="btn" onClick={() => actions.watchNext()} disabled={actions.busy} title={t('top.watchTitle')}>
                {t('top.watch')}
              </button>
            )}
          </div>

          <button
            className="topnav-util-btn"
            onClick={() => nav.navigate('settings')}
            title={t('top.settings')}
            aria-label={t('top.settings')}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon size={16}><Icons.Settings /></Icon>
          </button>

          <span className="topnav-version">v{props.engineVersion}</span>

          <button
            className="btn btn-hero btn-lg"
            onClick={actions.continueGame}
            disabled={actions.busy}
            title={t('top.continueTitle')}
          >
            {actions.busy ? '…' : localizeContinueLabel(d?.continueLabel)}
          </button>
        </div>
      </div>
    </header>
  )
}
