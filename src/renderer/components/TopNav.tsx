import type { DashboardView } from '../../worker/protocol'
import { managedSeasonLabel } from '../../engine/shared/seasonLabel'
import { useShellActions } from './ActionsContext'
import { Crest } from './Crest'
import { fmtDate } from './format'
import { useNav } from './NavContext'
import { Icon } from './primitives'
import { Icons } from './icons'

const PHASE_CHIP: Record<DashboardView['phase'], string> = {
  regularSeason: 'chip chip-violet',
  playoffs:      'chip chip-warn',
  offseason:     'chip',
}

const PHASE_LABEL: Record<DashboardView['phase'], string> = {
  regularSeason: 'Regular season',
  playoffs:      'Playoffs',
  offseason:     'Offseason',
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
  /** The Office (docs/THE-OFFICE.md): one click from any screen. Absent art = disabled, with why. */
  onOffice?: () => void
  officeNote?: string | null
}): JSX.Element {
  const nav = useNav()
  const actions = useShellActions()
  const d = props.dashboard
  // The deadline clock is walked from its desk or with Continue. A calendar jump
  // from up here would run out the day and past any warning.
  const clockLive = !!d?.deadlineClock && !d.deadlineClock.closed
  const clockTitle = clockLive ? 'The deadline clock is running. Move it from the desk, or press Continue.' : null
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
                ? `${standing.wins}–${standing.losses}–${standing.overtimeLosses} · ${standing.points} pts`
                : '—'}
            </div>
          </div>
        </div>

        {/* Date + phase + next game (center) */}
        <div className="topnav-date">
          <span className="topnav-date-main">{d ? fmtDate(d.date) : '—'}</span>
          <div className="topnav-date-sub">
            {d && <span>{managedSeasonLabel(d.year, d.phase)} season</span>}
            {d && <span className={PHASE_CHIP[d.phase]}>{PHASE_LABEL[d.phase]}</span>}
          </div>
          {next && (
            <div className="topnav-next">
              <span>Next:</span>
              <strong>{next.home ? 'vs' : '@'} {next.opponentName}</strong>
              <span className="chip" style={{ fontSize: 10 }}>#{next.opponentRank}</span>
              <span>{fmtDate(next.date)}</span>
            </div>
          )}
          {/* Beat flags (playtest A6/A7, bar B2.2): a gate that holds Continue is
              visible up here too, and clicking it goes straight to the desk that
              can clear it. The button already names the beat — this says it is
              still standing after you've navigated away. */}
          {(d?.deadlinePending || (d?.tradeOffersPending ?? 0) > 0 || d?.counterOfferGate) && (
            <div className="topnav-beats">
              {d?.counterOfferGate && (
                <button
                  className="chip chip-danger topnav-beat"
                  onClick={() => nav.navigate('trades')}
                  title={d.counterOfferGate}
                >
                  Answer the counter-offer
                </button>
              )}
              {d?.deadlinePending && (
                <button
                  className="chip chip-danger topnav-beat"
                  onClick={() => nav.navigate('deadlineDay')}
                  title={d.deadlineClock ? `Back to the deadline desk. ${d.deadlineClock.leftLabel}.` : 'Back to the deadline desk'}
                >
                  Deadline day
                </button>
              )}
              {(d?.tradeOffersPending ?? 0) > 0 && !d?.counterOfferGate && (
                <button
                  className="chip chip-warn topnav-beat"
                  onClick={() => nav.navigate('trades')}
                  title="A rival GM is waiting on an answer"
                >
                  {d?.tradeOffersPending === 1
                    ? '1 trade offer'
                    : `${d?.tradeOffersPending} trade offers`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Actions right cluster */}
        <div className="topnav-actions">
          {props.onOffice && (
            <button
              className="topnav-util-btn"
              onClick={props.onOffice}
              disabled={props.busy || !!props.officeNote}
              title={props.officeNote ?? 'Step into the office (O)'}
              aria-label="Open the office"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Icon size={14}><Icons.Home /></Icon> <span className="topnav-util-label">Office</span>
            </button>
          )}
          <button
            className="topnav-util-btn"
            onClick={() => nav.goBack()}
            disabled={!nav.canGoBack}
            title={nav.canGoBack ? 'Go back to the previous screen' : 'No previous screen'}
            aria-label="Go back"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Icon size={14}><Icons.Back /></Icon> <span className="topnav-util-label">Back</span>
          </button>
          <button className="topnav-util-btn" onClick={props.onSave} disabled={props.busy} title="Quick save this career">
            Save
          </button>
          <button className="topnav-util-btn" onClick={props.onLoad} disabled={props.busy} title="Saved careers — load, overwrite or delete">
            Saves
          </button>

          <div className="sim-secondary">
            {d?.playoffSkip && (
              <button className="btn" onClick={() => nav.navigate('playoffs')} title="Your club is out. Continue plays one night; the bracket screen has the ways to skip ahead.">
                Skip ahead…
              </button>
            )}
            <button className="btn" onClick={() => actions.advanceDays(1)} disabled={actions.busy || clockLive} title={clockTitle ?? 'Simulate 1 day'}>
              Sim day
            </button>
            <button className="btn" onClick={() => actions.advanceDays(7)} disabled={actions.busy || clockLive} title={clockTitle ?? 'Simulate 7 days'}>
              +7d
            </button>
            <button className="btn" onClick={actions.toNextGame} disabled={actions.busy || clockLive} title={clockTitle ?? 'Advance to next fixture'}>
              To game
            </button>
            {next && (
              <button className="btn" onClick={() => actions.watchNext()} disabled={actions.busy || clockLive} title={clockTitle ?? 'Watch next game in full viewer'}>
                Watch
              </button>
            )}
          </div>

          <button
            className="topnav-util-btn"
            onClick={() => nav.navigate('settings')}
            title="Settings"
            aria-label="Settings"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon size={16}><Icons.Settings /></Icon>
          </button>

          <span className="topnav-version">v{props.engineVersion}</span>

          <button
            className="btn btn-hero btn-lg"
            onClick={actions.continueGame}
            disabled={actions.busy}
            title={d?.continueLabel ? `${d.continueLabel} — advance the calendar to the next game or key date` : 'Advance the calendar to the next game or key date'}
          >
            <span className="btn-hero-label">{actions.busy ? '…' : (d?.continueLabel ?? 'Continue')}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
