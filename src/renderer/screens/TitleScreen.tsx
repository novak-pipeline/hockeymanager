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
}

function phaseLabel(p: string): string {
  return p === 'offseason' ? 'Offseason' : p === 'playoffs' ? 'Playoffs' : 'Regular season'
}

/** "RR" from "Riverside Rapids" when an older save carries no abbreviation. */
function monogram(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]!.toUpperCase()).join('')
}

export function TitleScreen(props: {
  resume: ResumeInfo | null
  saveCount: number
  busy: boolean
  engineVersion: string
  onContinue: () => void
  onNewCareer: () => void
  onLoad: () => void
  onSettings: () => void
  onQuit: () => void
}): JSX.Element {
  const menuRef = useRef<HTMLElement>(null)
  useMenuNav(menuRef, { enabled: !props.busy, autoFocusKey: props.resume?.slot ?? 'none' })
  const r = props.resume

  return (
    <div className="menu-root menu-title">
      <MenuBackdrop scene="arena-night" tone="hero" focus="68% 40%" />

      <div className="mt-col">
        <header className="mt-brand mk-enter">
          <Wordmark size="hero" />
        </header>

        <nav className="mt-menu title-menu mk-enter d1" ref={menuRef} aria-label="Main menu">
          {r ? (
            <button
              className="mt-hero title-item"
              style={clubVars(r.teamColors)}
              onClick={props.onContinue}
              disabled={props.busy}
              data-nav
              data-nav-default
            >
              <ClubCrest name={r.teamName} abbr={r.teamAbbr ?? monogram(r.teamName)} colors={r.teamColors} size={64} />
              <span className="mt-hero-text">
                <span className="mt-hero-kicker">Continue</span>
                <span className="mt-hero-club">{r.teamName}</span>
                <span className="mt-hero-meta">
                  {managedSeasonLabel(r.year, r.phase)} · {phaseLabel(r.phase)}
                  {r.savedAt ? ` · saved ${fmtDate(r.savedAt)}` : ''}
                </span>
              </span>
              <span className="mt-hero-go"><Icon size={20}><Icons.Play /></Icon></span>
            </button>
          ) : (
            <button
              className="mt-hero mt-hero-new title-item"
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
              <span className="mt-hero-go"><Icon size={20}><Icons.ChevronRight /></Icon></span>
            </button>
          )}

          <div className="mt-list">
            {r && (
              <MenuItem label="New career" sub="Start over with a new club" onClick={props.onNewCareer} disabled={props.busy} />
            )}
            <MenuItem
              label="Load career"
              sub={props.saveCount === 0 ? 'Nothing saved yet' : `${props.saveCount} ${props.saveCount === 1 ? 'save' : 'saves'} on this machine`}
              onClick={props.onLoad}
              disabled={props.busy || props.saveCount === 0}
            />
            <MenuItem label="Settings" sub="Theme, match graphics, audio, the press" onClick={props.onSettings} disabled={props.busy} />
            <MenuItem label="Quit" sub="Back to the desktop" onClick={props.onQuit} disabled={props.busy} />
          </div>
        </nav>

        <footer className="mt-foot mk-enter d2">
          <KeyHints hints={[['↑↓', 'Select'], ['Enter', 'Confirm']]} />
          <span className="mt-foot-meta">
            Engine {props.engineVersion} · Fictional clubs and players. Community rosters load as mods.
          </span>
        </footer>
      </div>
    </div>
  )
}

function MenuItem(props: { label: string; sub: string; disabled?: boolean; onClick: () => void }): JSX.Element {
  return (
    <button className="menu-item title-item" onClick={props.onClick} disabled={props.disabled} data-nav>
      <span className="menu-item-label">{props.label}</span>
      <span className="menu-item-sub">{props.sub}</span>
    </button>
  )
}
