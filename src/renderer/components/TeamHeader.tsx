/**
 * TeamHeader — EHM-style team-navigation header shown at the top of every
 * Team section sub-tab when the user browses any team (their own or others).
 *
 * Layout:
 *   [◄]  [▼ affiliate]  [►]   ABBR  Team Name   [dropdown]   [Back to my club]
 *
 * ◄ / ► cycle through NHL teams in standings order (or the league of the world club on show).
 * ▼     jumps to the viewed team's AHL affiliate (or back to NHL parent).
 * Dropdown lists all NHL teams + AHL affiliates for direct jump.
 * "Back to my club" is shown when viewing any team other than the user's own.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { LeagueTeamsView } from '../../worker/protocol'
import { useClient, useScreenData } from '../hooks/useSim'
import { useNav } from './NavContext'
import type { ScreenId } from './NavContext'
import { CrestView } from './Crest'
import { t as tr } from '../i18n'

interface TeamHeaderProps {
  /** The team currently being viewed (may be own team). */
  viewedTeamId: string
  /** The GM's own team. */
  userTeamId: string
  /** Current sub-tab so ◄/► preserve the active tab. */
  currentTab: ScreenId
}

export function TeamHeader({ viewedTeamId, userTeamId, currentTab }: TeamHeaderProps): JSX.Element {
  const client = useClient()
  const nav = useNav()

  const { data: leagueTeams } = useScreenData<LeagueTeamsView>(
    () => client.getLeagueTeams(),
    (r) => (r.type === 'leagueTeams' ? r.teams : null)
  )

  // Build a flat ordered list of NHL teams for cycling ◄/►
  const nhlList = useMemo(() => leagueTeams?.nhl ?? [], [leagueTeams])
  const allTeams = useMemo(
    () => [...(leagueTeams?.nhl ?? []), ...(leagueTeams?.ahl ?? [])],
    [leagueTeams]
  )

  // Current viewed team info
  const viewedTeam = useMemo(
    () => allTeams.find((t) => t.teamId === viewedTeamId),
    [allTeams, viewedTeamId]
  )

  // A club of the wider world: junior, college, Europe.
  const worldTeam = useMemo(() => leagueTeams?.world?.find((t) => t.teamId === viewedTeamId), [leagueTeams, viewedTeamId])
  const shown = viewedTeam ?? worldTeam

  // Affiliate jump target
  const affiliateId = viewedTeam?.affiliateId ?? null

  // The clubs the arrows go through: the big league, or the league of the world club on show.
  const ring = useMemo<Array<{ teamId: string }>>(
    () => (worldTeam ? (leagueTeams?.world ?? []).filter((t) => t.league === worldTeam.league) : nhlList),
    [leagueTeams, nhlList, worldTeam]
  )
  const ringIndex = useMemo(
    () => ring.findIndex((t) => t.teamId === viewedTeamId),
    [ring, viewedTeamId]
  )

  function goTo(teamId: string): void {
    if (teamId === userTeamId) {
      // Navigating back to user's own club — clear teamId param
      nav.navigate(currentTab)
    } else {
      nav.navigate(currentTab, { teamId })
    }
  }

  function goPrev(): void {
    if (nhlList.length === 0) return
    // If currently on an AHL team, go to its parent
    if (viewedTeam?.tier === 'ahl') {
      if (viewedTeam.affiliateId) goTo(viewedTeam.affiliateId)
      return
    }
    const prevIdx = (ringIndex - 1 + ring.length) % ring.length
    const prev = ring[prevIdx]
    if (prev) goTo(prev.teamId)
  }

  function goNext(): void {
    if (nhlList.length === 0) return
    if (viewedTeam?.tier === 'ahl') {
      if (viewedTeam.affiliateId) goTo(viewedTeam.affiliateId)
      return
    }
    const nextIdx = (ringIndex + 1) % ring.length
    const next = ring[nextIdx]
    if (next) goTo(next.teamId)
  }

  function goAffiliate(): void {
    if (!affiliateId) return
    goTo(affiliateId)
  }

  const isOwnTeam = viewedTeamId === userTeamId
  const isAhl = viewedTeam?.tier === 'ahl'
  const hasAffiliate = affiliateId !== null

  const [dropOpen, setDropOpen] = useState(false)

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropOpen) return
    function close(): void { setDropOpen(false) }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [dropOpen])

  const navBtnStyle: CSSProperties = {
    background: 'transparent',
    border: 'none',
    color: 'var(--text)',
    cursor: 'pointer',
    height: 30,
    minWidth: 34,
    padding: '0 8px',
    fontSize: 16,
    lineHeight: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }

  return (
    <div className="team-header">
      {/* Team-navigation cluster: prev / affiliate / next as one segmented
          control. Only shown while BROWSING another club — on your own screens
          it's clutter (you reach the farm via the roster's AHL tab or the
          "Jump to team" picker). */}
      {!isOwnTeam && (
        <div
          style={{
            display: 'flex',
            alignItems: 'stretch',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
            background: 'var(--bg1)',
          }}
        >
          <button
            className="teamnav-btn"
            title="Previous team"
            onClick={goPrev}
            disabled={ringIndex <= 0 && !isAhl}
            style={navBtnStyle}
          >
            ‹
          </button>
          <button
            className="teamnav-btn"
            title={isAhl ? 'Back to the parent club' : 'View the farm affiliate'}
            onClick={goAffiliate}
            disabled={!hasAffiliate}
            style={{ ...navBtnStyle, borderLeft: '1px solid var(--line)', borderRight: '1px solid var(--line)', fontSize: 12 }}
          >
            {isAhl ? '↑ Big club' : '↓ Farm'}
          </button>
          <button
            className="teamnav-btn"
            title="Next team"
            onClick={goNext}
            disabled={!isAhl && ringIndex >= ring.length - 1}
            style={navBtnStyle}
          >
            ›
          </button>
        </div>
      )}

      {/* Crest + name */}
      <CrestView
        teamId={viewedTeamId}
        abbr={shown?.abbreviation ?? ''}
        {...(shown?.colors ? { colors: shown.colors } : {})}
        style={{
          width: 28,
          height: 28,
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 700,
          fontSize: 11,
          flexShrink: 0,
        }}
      />

      <span className="team-header-name">
        {shown?.name ?? ''}
      </span>
      {worldTeam && <span className="chip" style={{ fontSize: 10 }}>{worldTeam.league}</span>}

      {isAhl && (
        <span className="chip chip-warn" style={{ fontSize: 10 }}>Farm</span>
      )}

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Another club's own people */}
      {!isOwnTeam && (
        <button
          className="btn btn-ghost btn-sm"
          data-testid="other-club-staff"
          onClick={() => nav.navigate(currentTab === 'personnel' ? 'squad' : 'personnel', { teamId: viewedTeamId })}
        >
          {currentTab === 'personnel' ? tr('nav.roster') : tr('nav.staff')}
        </button>
      )}

      {/* Team dropdown */}
      <div style={{ position: 'relative' }}>
        <button
          className="btn btn-ghost btn-sm"
          onClick={(e) => { e.stopPropagation(); setDropOpen((o) => !o) }}
          title="Jump to team"
        >
          Jump to team ▾
        </button>
        {dropOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              right: 0,
              top: '100%',
              zIndex: 200,
              background: 'var(--bg2)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius)',
              minWidth: 220,
              maxHeight: 340,
              overflowY: 'auto',
              boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            }}
          >
            {leagueTeams && (
              <>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--muted)',
                    padding: '6px 10px 2px',
                  }}
                >
                  Big clubs
                </div>
                {leagueTeams.nhl.map((t) => (
                  <button
                    key={t.teamId}
                    className={t.teamId === viewedTeamId ? 'dropdown-item active' : 'dropdown-item'}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '5px 10px',
                      background: t.teamId === viewedTeamId ? 'var(--team-accent-dim, var(--violet-dim))' : undefined,
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--fg)',
                      fontSize: 13,
                    }}
                    onClick={() => { setDropOpen(false); goTo(t.teamId) }}
                  >
                    <span style={{ fontWeight: 600, marginRight: 6, color: 'var(--muted)' }}>
                      {t.abbreviation}
                    </span>
                    {t.name}
                  </button>
                ))}
                {leagueTeams.ahl.length > 0 && (
                  <>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: 'var(--muted)',
                        padding: '6px 10px 2px',
                        borderTop: '1px solid var(--line)',
                        marginTop: 4,
                      }}
                    >
                      Farm clubs
                    </div>
                    {leagueTeams.ahl.map((t) => (
                      <button
                        key={t.teamId}
                        style={{
                          display: 'block',
                          width: '100%',
                          textAlign: 'left',
                          padding: '5px 10px',
                          background: t.teamId === viewedTeamId ? 'var(--team-accent-dim, var(--violet-dim))' : undefined,
                          border: 'none',
                          cursor: 'pointer',
                          color: 'var(--fg)',
                          fontSize: 12,
                        }}
                        onClick={() => { setDropOpen(false); goTo(t.teamId) }}
                      >
                        <span style={{ fontWeight: 600, marginRight: 6, color: 'var(--muted)' }}>
                          {t.abbreviation}
                        </span>
                        {t.name}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Back to my club */}
      {!isOwnTeam && (
        <button
          className="btn btn-primary btn-sm"
          onClick={() => nav.navigate(currentTab)}
          title="Back to your club"
        >
          ← My club
        </button>
      )}
    </div>
  )
}
