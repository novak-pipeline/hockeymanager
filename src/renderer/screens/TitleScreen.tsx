/**
 * TITLE SCREEN — the first sixty seconds (playtest F6, bar B1.1).
 *
 * What used to greet a new player was a seed field and a "Generate league"
 * button: a developer's entry point, not a game's. This is the front door —
 * the club you were last managing, one keystroke from carrying on; a new
 * career; your saves; settings; and the door out. Nothing else.
 *
 * The backdrop is the same scene-art pipeline the meeting screens use
 * (assets/scenes/arena-night.png). When it isn't there — browser dev, a
 * stripped install — the CSS fallback underneath is a designed surface in its
 * own right, not a blank panel.
 */
import { useEffect, useState } from 'react'
import { getScene } from '../lib/mods'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtDate } from '../components/format'
import { useT } from '../i18n'

export interface ResumeInfo {
  slot: string
  teamName: string
  year: number
  phase: string
  savedAt?: string
}

function phaseLabel(p: string, t: ReturnType<typeof useT>): string {
  return p === 'offseason' ? t('phase.in.offseason') : p === 'playoffs' ? t('phase.in.playoffs') : t('phase.in.regularSeason')
}

/** The scene backdrop, or null when the bridge/art isn't there. */
export function useSceneArt(name: string): string | null {
  const [art, setArt] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void getScene(name).then((url) => { if (alive) setArt(url) })
    return () => { alive = false }
  }, [name])
  return art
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
  const art = useSceneArt('arena-night')
  const t = useT()

  return (
    <div className="title" style={art ? { backgroundImage: `url(${art})` } : undefined}>
      <div className="title-scrim" />
      <div className="title-inner">
        <header className="title-brand">
          <h1 className="title-wordmark">THE SHOW</h1>
          <div className="title-tagline">Franchise Hockey Manager</div>
        </header>

        <nav className="title-menu">
          {props.resume && (
            <MenuItem
              primary
              icon={<Icons.Play />}
              label={t('title.continue')}
              sub={t('title.continueSub', {
                team: props.resume.teamName, year: props.resume.year, phase: phaseLabel(props.resume.phase, t),
              }) + (props.resume.savedAt ? t('title.savedOn', { date: fmtDate(props.resume.savedAt) }) : '')}
              disabled={props.busy}
              onClick={props.onContinue}
              autoFocus
            />
          )}
          <MenuItem
            icon={<Icons.Briefcase />}
            label={t('title.newCareer')}
            sub={t('title.newCareerSub')}
            disabled={props.busy}
            onClick={props.onNewCareer}
            autoFocus={!props.resume}
          />
          <MenuItem
            icon={<Icons.History />}
            label={t('title.loadCareer')}
            sub={props.saveCount === 0 ? t('title.loadNone') : t('title.loadCount', { count: props.saveCount })}
            disabled={props.busy || props.saveCount === 0}
            onClick={props.onLoad}
          />
          <MenuItem
            icon={<Icons.Settings />}
            label={t('title.settings')}
            sub={t('title.settingsSub')}
            disabled={props.busy}
            onClick={props.onSettings}
          />
          <MenuItem
            icon={<Icons.Back />}
            label={t('title.quit')}
            sub={t('title.quitSub')}
            disabled={props.busy}
            onClick={props.onQuit}
          />
        </nav>

        <footer className="title-foot">
          <span>{t('title.engine', { version: props.engineVersion })}</span>
          <span className="title-foot-dot">·</span>
          <span>{t('title.footNote')}</span>
        </footer>
      </div>
    </div>
  )
}

function MenuItem(props: {
  icon: JSX.Element
  label: string
  sub: string
  primary?: boolean
  disabled?: boolean
  autoFocus?: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      className={`title-item${props.primary ? ' primary' : ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      autoFocus={props.autoFocus}
    >
      <Icon size={20} className="title-item-icon">{props.icon}</Icon>
      <span className="title-item-text">
        <span className="title-item-label">{props.label}</span>
        <span className="title-item-sub">{props.sub}</span>
      </span>
      <Icon size={16} className="title-item-chev"><Icons.ChevronRight /></Icon>
    </button>
  )
}
