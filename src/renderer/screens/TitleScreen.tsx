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
import { t, useT, type MessageKey } from '../i18n'

export { useSceneArt } from '../components/MenuKit'

export interface ResumeInfo {
  slot: string
  teamName: string
  teamAbbr?: string
  teamColors?: { primary: number; secondary: number }
  year: number
  phase: string
  savedAt?: string
  /** The in-game date the save was written on (absent on older saves). */
  gameDateISO?: string
  saveName?: string
  /** The club's record in the save (absent on older saves). */
  record?: SaveRecord
  /** The save's newest headlines, newest first (absent on older saves). */
  headlines?: string[]
}

function phaseLabel(p: string): string {
  const k: MessageKey = p === 'offseason' ? 'phase.offseason' : p === 'playoffs' ? 'phase.playoffs' : 'phase.regularSeason'
  return t(k)
}

/** "RR" from "Riverside Rapids" when an older save carries no abbreviation. */
function monogram(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]!.toUpperCase()).join('')
}

/** Share of available points taken (NHL points percentage). */
function pointsPct(r: SaveRecord): number {
  return r.gp > 0 ? (r.w * 2 + r.otl) / (r.gp * 2) : 0
}

function recordLine(r: SaveRecord): string {
  return `${r.w}-${r.l}-${r.otl}`
}

/** What the LED ribbon carries: the save's own news, led by the club's record.
 *  With no save there is no news to run, so it says what the front door offers. */
function tickerItems(r: ResumeInfo | null, loading: boolean): string[] {
  if (r?.headlines && r.headlines.length > 0) {
    const abbr = r.teamAbbr ?? monogram(r.teamName)
    const lead = r.record && r.record.gp > 0 ? [t('title.tickRecord', { abbr, record: recordLine(r.record), pts: r.record.pts })] : []
    return [...lead, ...r.headlines]
  }
  if (loading) return [t('title.readingSaves')]
  return [t('title.tickNoCareer'), t('title.firstJobSub'), t('title.tickFictional'), t('title.tickMods')]
}

export function TitleScreen(props: {
  resume: ResumeInfo | null
  saveCount: number
  /** A fantasy draft left before its career opened. */
  openDraft?: { team: string; sub: string; onResume: () => void } | null
  /** The saves are still being read: say so, never "no career". */
  savesLoading?: boolean
  busy: boolean
  engineVersion: string
  onContinue: () => void
  onNewCareer: () => void
  onLoad: () => void
  onReplays: () => void
  onSettings: () => void
  /** The Mods screen (docs/WORKSHOP.md). */
  onMods?: () => void
  /** The roster editor (docs/WORKSHOP.md). */
  onEditor?: () => void
  onQuit: () => void
}): JSX.Element {
  const menuRef = useRef<HTMLElement>(null)
  useT()
  useMenuNav(menuRef, { enabled: !props.busy, autoFocusKey: props.resume?.slot ?? 'none' })
  const r = props.resume
  const live = !!r?.headlines && r.headlines.length > 0
  const rec = r?.record && r.record.gp > 0 ? r.record : null

  return (
    <div className="menu-root menu-title">
      <MenuBackdrop scene="title-alt" tone="hero" />
      <RinkLines variant="title" />
      <LedTicker tag={live ? t('title.tagLive') : t('title.tagWire')} items={tickerItems(r, !!props.savesLoading)} label={live ? t('title.tickerLabel') : 'Dynasty Hockey Manager'} />

      <div className="mt-col">
        <header className="mt-brand mk-enter">
          <Wordmark size="hero" />
        </header>

        <nav className="mt-menu title-menu mk-enter d1" ref={menuRef} aria-label={t('common.mainMenu')}>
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
                <span className="mt-hero-kicker">{t('title.continue')} · {r.gameDateISO ? `${fmtDate(r.gameDateISO)} · ` : ''}{managedSeasonLabel(r.year, r.phase)}</span>
                <span className="mt-hero-club">{r.teamName}</span>
                <span className="mt-hero-meta">
                  {phaseLabel(r.phase)}
                  {rec ? ` · ${recordLine(rec)}` : ''}
                  {r.savedAt ? t('title.savedOn', { date: fmtDate(r.savedAt) }) : ''}
                </span>
              </span>
              <span className="mt-hero-go">{t('title.play')}</span>
            </button>
          ) : props.savesLoading ? (
            <div className="mt-hero mt-hero-new rs-panel title-item" role="status">
              <span className="mt-hero-icon"><Icon size={24}><Icons.Briefcase /></Icon></span>
              <span className="mt-hero-text">
                <span className="mt-hero-kicker">{t('title.continue')}</span>
                <span className="mt-hero-club">{t('title.readingSaves')}</span>
                <span className="mt-hero-meta">{t('title.lastCareerHere')}</span>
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
                <span className="mt-hero-kicker">{t('title.newCareer')}</span>
                <span className="mt-hero-club">{t('title.firstJob')}</span>
                <span className="mt-hero-meta">{t('title.firstJobSub')}</span>
              </span>
              <span className="mt-hero-go">{t('title.start')}</span>
            </button>
          )}

          <div className="mt-list">
            {props.openDraft && <MenuItem label={t('title.draft')} sub={props.openDraft.sub} onClick={props.openDraft.onResume} disabled={props.busy} />}
            {(r || props.savesLoading) && (
              <MenuItem label={t('title.newCareer')} sub={t('title.newCareerSub')} onClick={props.onNewCareer} disabled={props.busy} />
            )}
            <MenuItem
              label={t('title.loadCareer')}
              count={props.saveCount > 0 ? t('title.saveCount', { count: props.saveCount }) : undefined}
              sub={props.savesLoading ? t('title.readingSaves') : props.saveCount === 0 ? t('title.loadNone') : t('title.loadSub')}
              onClick={props.onLoad}
              disabled={props.busy || props.saveCount === 0}
            />
            <MenuItem label={t('title.replays')} sub={t('title.replaysSub')} onClick={props.onReplays} disabled={props.busy} />
            {props.onMods && <MenuItem label={t('title.mods')} sub={t('title.modsSub')} onClick={props.onMods} disabled={props.busy} />}
            {props.onEditor && <MenuItem label={t('title.editor')} sub={t('title.editorSub')} onClick={props.onEditor} disabled={props.busy} />}
            <MenuItem label={t('title.settings')} sub={t('title.settingsSub')} onClick={props.onSettings} disabled={props.busy} />
            <MenuItem label={t('title.quit')} sub={t('title.quitSub')} onClick={props.onQuit} disabled={props.busy} />
          </div>
        </nav>

        <footer className="mt-foot mk-enter d2">
          <KeyHints hints={[['↑↓', t('keys.select')], ['Enter', t('keys.confirm')]]} />
          <span className="mt-foot-meta">
            {t('title.foot', { version: props.engineVersion })}
          </span>
        </footer>
      </div>

      {r && rec && (
        <aside className="mt-card rs-panel mk-enter d2" aria-label={t('title.cardAria')}>
          <span className="rs-kicker">{r.teamAbbr ?? monogram(r.teamName)} · {phaseLabel(r.phase)}</span>
          <span className="mt-card-row">
            <span className="mt-card-label">{t('title.record')}</span>
            <span className="mt-card-score">{recordLine(rec)}</span>
          </span>
          <span className="mt-card-row sub">
            <span>{t('title.ptsInGames', { pts: rec.pts, gp: rec.gp })}</span>
            <span>{t('title.ptsPct', { pct: pointsPct(rec).toFixed(3).replace(/^0/, '') })}</span>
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
