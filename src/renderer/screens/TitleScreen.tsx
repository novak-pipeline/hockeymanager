/**
 * TITLE SCREEN — the front door (playtest F6, bar B1.1; front-end redesign 2026-12).
 *
 * The arena at night, the wordmark, and a short menu. When a save exists the
 * club you were last running is the hero card, focused, one Enter from
 * carrying on; with no save, New career takes that place. Arrow keys, Enter
 * and Esc drive it like a console front end; the mouse works the same.
 * Shared pieces (backdrop, crest, key nav) live in components/MenuKit.
 */
import { useRef } from 'react'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtDate } from '../components/format'
import { managedSeasonLabel } from '../../engine/shared/seasonLabel'
import { ClubCrest, KeyHints, MenuBackdrop, Wordmark, clubVars, useMenuNav } from '../components/MenuKit'
import { LedTicker, RinkLines } from '../components/Rinkside'
import type { SaveRecord } from '../lib/saves'

export { useSceneArt } from '../components/MenuKit'

export interface ResumeInfo {
  slot: string
  teamName: string
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  year: number
  phase: string
  savedAt?: string
  saveName?: string
  /** The club's record in the save (absent on older saves). */
  record?: SaveRecord
  /** The save's newest headlines, newest first (absent on older saves). */
  headlines?: string[]
}

function phaseLabel(p: string): string {
  return p === 'offseason' ? 'Offseason' : p === 'playoffs' ? 'Playoffs' : 'Regular season'
}

/** "RR" from "Riverside Rapids" when an older save carries no abbreviation. */
function monogram(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]!.toUpperCase()).join('')
}

/** Share of available points taken (NHL points percentage). */
function pointsPct(r: SaveRecord): number {
  return r.gp > 0 ? r.pts / (r.gp * 2) : 0
}

function recordLine(r: SaveRecord): string {
  return `${r.w}-${r.l}-${r.otl}`
}

/** What the LED ribbon carries: the save's own news, led by the club's record.
 *  With no save there is no news to run, so it says what the front door offers. */
function tickerItems(r: ResumeInfo | null, loading: boolean): string[] {
  if (r?.headlines && r.headlines.length > 0) {
    const abbr = r.teamAbbr ?? monogram(r.teamName)
    const lead = r.record && r.record.gp > 0 ? [`${abbr} ${recordLine(r.record)} · ${r.record.pts} pts`] : []
    return [...lead, ...r.headlines]
  }
  if (loading) return ['Reading your saves']
  return ['No career on file', 'Pick a league, pick a club, sign the contract', 'Fictional clubs by default', 'Community rosters load as mods']
}

export function TitleScreen(props: {
  resume: ResumeInfo | null
  saveCount: number
  /** The saves are still being read: say so, never "no career". */
  savesLoading?: boolean
  busy: boolean
  engineVersion: string
  onContinue: () => void
  onNewCareer: () => void
  onLoad: () => void
  onReplays: () => void
  onSettings: () => void
  onQuit: () => void
}): JSX.Element {
  const menuRef = useRef<HTMLElement>(null)
  useMenuNav(menuRef, { enabled: !props.busy, autoFocusKey: props.resume?.slot ?? 'none' })
  const r = props.resume
  const live = !!r?.headlines && r.headlines.length > 0
  const rec = r?.record && r.record.gp > 0 ? r.record : null

  return (
    <div className="menu-root menu-title">
      <MenuBackdrop scene="title-alt" tone="hero" />
      <RinkLines variant="title" />
      <LedTicker tag={live ? 'Live' : 'Wire'} items={tickerItems(r, !!props.savesLoading)} label={live ? 'Latest from your career' : 'Dynasty Hockey Manager'} />

      <div className="mt-col">
        <header className="mt-brand mk-enter">
          <Wordmark size="hero" />
        </header>

        <nav className="mt-menu title-menu mk-enter d1" ref={menuRef} aria-label="Main menu">
          {r ? (
            <button
              className="mt-hero rs-panel rs-goal title-item"
              style={clubVars(r.teamColors)}
              onClick={props.onContinue}
              disabled={props.busy}
              data-nav
              data-nav-default
            >
              <ClubCrest name={r.teamName} abbr={r.teamAbbr ?? monogram(r.teamName)} colors={r.teamColors} size={56} />
              <span className="mt-hero-text">
                <span className="mt-hero-kicker">Continue · {managedSeasonLabel(r.year, r.phase)}</span>
                <span className="mt-hero-club">{r.teamName}</span>
                <span className="mt-hero-meta">
                  {phaseLabel(r.phase)}
                  {rec ? ` · ${recordLine(rec)}` : ''}
                  {r.savedAt ? ` · saved ${fmtDate(r.savedAt)}` : ''}
                </span>
              </span>
              <span className="mt-hero-go">Play</span>
            </button>
          ) : props.savesLoading ? (
            <div className="mt-hero mt-hero-new rs-panel title-item" role="status">
              <span className="mt-hero-icon"><Icon size={24}><Icons.Briefcase /></Icon></span>
              <span className="mt-hero-text">
                <span className="mt-hero-kicker">Continue</span>
                <span className="mt-hero-club">Reading your saves</span>
                <span className="mt-hero-meta">Your last career shows up here</span>
              </span>
            </div>
          ) : (
            <button
              className="mt-hero mt-hero-new rs-panel rs-goal title-item"
              onClick={props.onNewCareer}
              disabled={props.busy}
              data-nav
              data-nav-default
            >
              <span className="mt-hero-icon"><Icon size={24}><Icons.Briefcase /></Icon></span>
              <span className="mt-hero-text">
                <span className="mt-hero-kicker">New career</span>
                <span className="mt-hero-club">Take your first job</span>
                <span className="mt-hero-meta">Pick a league, pick a club, sign the contract</span>
              </span>
              <span className="mt-hero-go">Start</span>
            </button>
          )}

          <div className="mt-list">
            {(r || props.savesLoading) && (
              <MenuItem label="New career" sub="Start over with a new club" onClick={props.onNewCareer} disabled={props.busy} />
            )}
            <MenuItem
              label="Load career"
              count={props.saveCount > 0 ? `${props.saveCount} ${props.saveCount === 1 ? 'save' : 'saves'}` : undefined}
              sub={props.savesLoading ? 'Reading your saves' : props.saveCount === 0 ? 'Nothing saved yet' : 'Saved careers on this machine'}
              onClick={props.onLoad}
              disabled={props.busy || props.saveCount === 0}
            />
            <MenuItem label="My Replays" sub="Moments you kept, from every career" onClick={props.onReplays} disabled={props.busy} />
            <MenuItem label="Settings" sub="Theme, match graphics, audio, the press" onClick={props.onSettings} disabled={props.busy} />
            <MenuItem label="Quit" sub="Back to the desktop" onClick={props.onQuit} disabled={props.busy} />
          </div>
        </nav>

        <footer className="mt-foot mk-enter d2">
          <KeyHints hints={[['↑↓', 'Select'], ['Enter', 'Confirm']]} />
          <span className="mt-foot-meta">
            Fictional clubs and players · Rosters load as mods · Engine {props.engineVersion}
          </span>
        </footer>
      </div>

      {r && rec && (
        <aside className="mt-card rs-panel mk-enter d2" aria-label="Your club this season">
          <span className="rs-kicker">{r.teamAbbr ?? monogram(r.teamName)} · {phaseLabel(r.phase)}</span>
          <span className="mt-card-row">
            <span className="mt-card-label">Record</span>
            <span className="mt-card-score">{recordLine(rec)}</span>
          </span>
          <span className="mt-card-row sub">
            <span>{rec.pts} pts in {rec.gp} games</span>
            <span>{pointsPct(rec).toFixed(3).replace(/^0/, '')} pts%</span>
          </span>
          <span className="mt-card-bar"><i style={{ width: `${Math.min(100, pointsPct(rec) * 100)}%` }} /></span>
        </aside>
      )}
    </div>
  )
}

function MenuItem(props: { label: string; sub: string; count?: string | undefined; disabled?: boolean; onClick: () => void }): JSX.Element {
  return (
    <button className="menu-item title-item" onClick={props.onClick} disabled={props.disabled} data-nav>
      <span className="menu-item-label">{props.label}</span>
      {props.count && <span className="menu-item-count">{props.count}</span>}
      <span className="menu-item-sub">{props.sub}</span>
    </button>
  )
}
