/**
 * Settings screen — appearance, match graphics, match audio and the soundtrack.
 *
 * layout 'tabs' (settings from the title screen): the same panels grouped into
 * tabs, two panels side by side, so each tab fits one screen without scrolling.
 * 'page' (the in-career screen) is the long stack.
 *
 * The Voices and Press & writer settings were removed with those features
 * (2026-12-13). Their old localStorage keys are simply never read again.
 */
import { useState } from 'react'
import { Icons } from '../components/icons'
import { Panel, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { useUiStore } from '../components/store'
import { THEME_OPTIONS } from '../components/themes'
import { readClassic, writeClassic, type ClassicPrefs } from '../lib/classicLook'
import { ERA_CHOICES } from '../../domain/classicEra'
import { readFightBlood, readMotionBlur, readQuality, writeFightBlood, writeMotionBlur, writeQuality } from '../lib/matchGraphics'
import { readMatchAudio, writeMatchAudio, type MatchAudioPrefs } from '../lib/matchAudio'
import { music } from '../lib/musicPlayer'
import { TRACKS, fmtTrackTime } from '../lib/soundtrack'
import { useMusic } from '../components/MusicMini'
import { QUALITY_MODES, type QualityMode } from '../../render3d/qualityLadder'
import type { DashboardView } from '../../worker/protocol'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh } from '../components/store'
import { resetHints, setHintsEnabled, useHints } from '../lib/hints'
import { toast } from '../components/store'
import { TEXT_SCALES, useA11y, writeA11y } from '../lib/accessibility'
import { useUnits, writeUnits } from '../lib/units'
import { makeReport, openReports, type MadeReport } from '../lib/bugReport'
import { openCrashFolder } from '../lib/crashReport'
import { AUTOSAVE_KEEP_OPTIONS, readAutosaveKeep, writeAutosaveKeep } from '../lib/saves'
import { CC_BY, CC_BY_MODELS, FONTS, FREESOUND_AUTHORS, FURNITURE, SOFTWARE } from '../lib/credits'
import { LANGUAGES, setLanguage, t, tMaybe, useLanguage, useT, type MessageKey } from '../i18n'

type SettingsTab = 'display' | 'access' | 'sound' | 'credits'
const SETTINGS_TABS: Array<[SettingsTab, MessageKey]> = [
  ['display', 'settings.tabDisplay'],
  ['access', 'a11y.tab'],
  ['sound', 'settings.tabSound'],
  ['credits', 'credits.title'],
]

/** Language is an app setting (localStorage), not a career one: it applies at
 *  once, with no restart, and every career shares it. */
function LanguagePanel(): JSX.Element {
  const lang = useLanguage()
  return (
    <Panel title={t('settings.language')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>{t('settings.languageNote2')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)' }} role="radiogroup" aria-label={t('settings.language')}>
        {LANGUAGES.map((l) => {
          const active = lang === l.id
          return (
            <button
              key={l.id}
              role="radio"
              aria-checked={active}
              data-lang={l.id}
              data-nav
              onClick={() => setLanguage(l.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 12px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                background: active ? 'var(--violet-dim)' : 'var(--bg2)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`,
                color: 'var(--text)', font: 'inherit', fontSize: 13, fontWeight: 600,
              }}
            >
              {l.name}
              {active && <Icon size={14} color="var(--violet-h)"><Icons.Tick /></Icon>}
            </button>
          )
        })}
      </div>
    </Panel>
  )
}

export function SettingsScreen(props: { layout?: 'page' | 'tabs' } = {}): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>('display')
  useT()

  const themeMode = useUiStore((s) => s.themeMode)
  const setThemeMode = useUiStore((s) => s.setThemeMode)

  const appearancePanel = (
    <>
      {/* ── APPEARANCE ── */}
      <Panel title={t('settings.appearance')}>
        <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
          {t('settings.themeNote')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)' }}>
          {THEME_OPTIONS.map((opt) => {
            const active = themeMode === opt.id
            return (
              <button
                key={opt.id}
                onClick={() => setThemeMode(opt.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '8px 12px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
                  background: active ? 'var(--violet-dim)' : 'var(--bg2)',
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`,
                  color: 'var(--text)', font: 'inherit', fontSize: 13, fontWeight: 600,
                }}
              >
                <span style={{ width: 14, height: 14, borderRadius: 4, background: opt.swatch, boxShadow: '0 0 0 1px rgba(0,0,0,0.3)' }} />
                {tMaybe(`settings.theme.${opt.id}`, opt.label)}
                {active && <Icon size={14} color="var(--violet-h)"><Icons.Tick /></Icon>}
              </button>
            )
          })}
        </div>
      </Panel>

    </>
  )

  if (props.layout === 'tabs') {
    return (
      <section className="settings-tabs">
        <div className="mk-chips settings-tabbar" role="tablist" aria-label={t('settings.tabsAria')}>
          {SETTINGS_TABS.map(([id, label]) => (
            <button
              key={id}
              className={`mk-chip${tab === id ? ' on' : ''}`}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              onFocus={() => setTab(id)}
              data-nav
            >
              {t(label)}
            </button>
          ))}
        </div>
        <div className={`settings-tabbody t-${tab}`} role="tabpanel">
          {tab === 'display' && (<><div className="stack" style={{ gap: 16 }}><LanguagePanel /><UnitsPanel />{appearancePanel}</div><div className="stack" style={{ gap: 16 }}><MatchGraphicsPanel /><ClassicPanel /><HintsPanel /></div></>)}
          {tab === 'access' && (<><AccessibilityPanel /><div className="stack" style={{ gap: 16 }}><SavesPanel /><ReportPanel /></div></>)}
          {tab === 'sound' && (<><MatchAudioPanel /><SoundtrackPanel /></>)}
          {tab === 'credits' && (<><CreditsArtPanel /><CreditsSoundPanel /></>)}
        </div>
      </section>
    )
  }

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.settings')} />

      <LanguagePanel />
      <UnitsPanel />
      <CareerHelpPanel />
      <HintsPanel />
      <AccessibilityPanel />
      <SavesPanel />
      <ReportPanel />
      {appearancePanel}
      <MatchGraphicsPanel />
      <ClassicPanel />
      <MatchAudioPanel />
      <SoundtrackPanel />
      <CreditsArtPanel />
      <CreditsSoundPanel />
    </section>
  )
}

/** Match graphics: the 3D rink's look and detail. Read when a watched game
 *  builds its renderer, so a change lands next game. */
function MatchGraphicsPanel(): JSX.Element {
  const [blur, setBlur] = useState<boolean>(readMotionBlur())
  const [blood, setBlood] = useState<boolean>(readFightBlood())
  const [quality, setQuality] = useState<QualityMode>(readQuality())
  return (
    <Panel title={t('settings.graphics')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        {t('settings.graphicsNote')}
      </div>
      <div className="stack" style={{ gap: 6, marginBottom: 'var(--sp-3)' }}>
        <div style={{ fontSize: 12, fontWeight: 600 }}>{t('settings.quality')}</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {QUALITY_MODES.map((q) => (
            <button
              key={q}
              className={`btn btn-sm${quality === q ? ' btn-primary' : ''}`}
              aria-pressed={quality === q}
              onClick={() => { writeQuality(q); setQuality(q) }}
            >
              {t(`settings.quality.${q}`)}
            </button>
          ))}
        </div>
        <div className="muted small">{t(`settings.qualityNote.${quality}`)}</div>
      </div>
      <ToggleRow
        label={t('settings.blur')}
        note={t('settings.blurNote')}
        value={blur}
        onChange={(v) => { writeMotionBlur(v); setBlur(v) }}
      />
      <ToggleRow
        label={t('settings.blood')}
        note={t('settings.bloodNote')}
        value={blood}
        onChange={(v) => { writeFightBlood(v); setBlood(v) }}
      />
    </Panel>
  )
}

/** The old broadcasts (lib/classicLook.ts). */
function ClassicPanel(): JSX.Element {
  const [p, setP] = useState<ClassicPrefs>(readClassic())
  const set = (d: Partial<ClassicPrefs>): void => { writeClassic(d); setP({ ...p, ...d }) }
  return (
    <Panel title={t('classic.title')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>{t('classic.note')}</div>
      <div className="stack" style={{ gap: 6, marginBottom: 'var(--sp-3)' }}>
        <div className="row" role="group" aria-label={t('classic.title')} style={{ gap: 6, flexWrap: 'wrap' }}>
          {ERA_CHOICES.map((e) => (
            <button key={e} data-testid={`classic-${e}`} className={`btn btn-sm${p.era === e ? ' btn-primary' : ''}`} aria-pressed={p.era === e} onClick={() => set({ era: e })}>{t(`classic.${e}`)}</button>
          ))}
        </div>
        <div className="muted small">{t(`classic.${p.era}Note`)}</div>
      </div>
      {p.era !== 'off' && (
        <>
          <label className="stack" style={{ gap: 4, marginBottom: 'var(--sp-3)' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{t('classic.strength')}</span>
              <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(p.strength * 100)}%</span>
            </div>
            <input type="range" min={0} max={100} step={5} value={Math.round(p.strength * 100)} aria-label={t('classic.strength')} onChange={(e) => set({ strength: Number(e.target.value) / 100 })} />
          </label>
          <ToggleRow label={t('classic.gear')} note={t('classic.gearNote')} value={p.gear} onChange={(v) => set({ gear: v })} />
          <ToggleRow label={t('classic.narrow')} note={t('classic.narrowNote')} value={p.narrow} onChange={(v) => set({ narrow: v })} />
        </>
      )}
    </Panel>
  )
}

/** Match audio: master, effects and crowd volume for watched games. A watched game listens
 *  for changes, so the sliders move the live mix. */
function MatchAudioPanel(): JSX.Element {
  const [p, setP] = useState<MatchAudioPrefs>(readMatchAudio())
  const rows: Array<{ key: keyof MatchAudioPrefs; label: string; note: string }> = [
    { key: 'master', label: t('settings.master'), note: t('settings.masterNote') },
    { key: 'effects', label: t('settings.effects'), note: t('settings.effectsNote') },
    { key: 'crowd', label: t('settings.crowd'), note: t('settings.crowdNote') },
  ]
  function set(key: keyof MatchAudioPrefs, v: number): void {
    const next = { ...p, [key]: v }
    setP(next)
    writeMatchAudio(next)
  }
  return (
    <Panel title={t('settings.audio')}>
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        {rows.map((r) => (
          <label key={r.key} className="stack" style={{ gap: 4 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{r.label}</span>
              <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(p[r.key] * 100)}%</span>
            </div>
            <input
              type="range" min={0} max={100} step={1}
              value={Math.round(p[r.key] * 100)}
              onChange={(e) => set(r.key, Number(e.target.value) / 100)}
              aria-label={t('settings.volumeOf', { name: r.label })}
            />
            <span className="muted small">{r.note}</span>
          </label>
        ))}
      </div>
    </Panel>
  )
}

/** Soundtrack: on/off, volume, and the songs. The same player as the sidebar's transport. */
function SoundtrackPanel(): JSX.Element {
  const m = useMusic()
  const installed = m.count > 0
  const live = m.on && !m.paused
  return (
    <Panel title={t('settings.soundtrack')}>
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <ToggleRow
          label={t('settings.music')}
          note={t('settings.musicNote')}
          value={m.on}
          onChange={(v) => music.setOn(v)}
        />
        <label className="stack" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{t('settings.volume')}</span>
            <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(m.volume * 100)}%</span>
          </div>
          <input
            type="range" min={0} max={100} step={1}
            value={Math.round(m.volume * 100)}
            onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
            aria-label={t('settings.musicVolume')}
          />
        </label>
        {installed ? (
          <>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
              <button className="btn btn-ghost" onClick={() => music.prev()} disabled={!m.on} aria-label={t('settings.prevSong')} title={t('settings.prevSong')}>
                <Icon size={14}><Icons.SkipBack /></Icon>
              </button>
              <button className="btn btn-ghost" onClick={() => music.toggle()} aria-label={live ? t('settings.pauseMusic') : t('settings.playMusic')} title={live ? t('settings.pause') : t('settings.play')}>
                <Icon size={14}>{live ? <Icons.Pause /> : <Icons.Play />}</Icon>
              </button>
              <button className="btn btn-ghost" onClick={() => music.next()} disabled={!m.on} aria-label={t('settings.nextSong')} title={t('settings.nextSong')}>
                <Icon size={14}><Icons.SkipForward /></Icon>
              </button>
              <span className="small" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m.track
                  ? <><strong>{m.track.title}</strong> <span className="muted">· {m.track.mood} · {fmtTrackTime(m.track.seconds)}</span></>
                  : <span className="muted">{t('settings.nothingPlaying')}</span>}
              </span>
            </div>
            <span className="muted small">{t('settings.shuffled', { count: m.count })}</span>
          </>
        ) : (
          <span className="muted small">
            {TRACKS.length > 0
              ? t('settings.songsMissing', { count: TRACKS.length })
              : t('settings.noSongs')}
          </span>
        )}
      </div>
    </Panel>
  )
}

function ToggleRow(props: {
  label: string
  note: string
  value: boolean
  onChange: (v: boolean) => void
}): JSX.Element {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', cursor: 'pointer' }}>
      <input
        type="checkbox"
        checked={props.value}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <div>
        <div style={{ fontSize: 13, fontWeight: 500 }}>{props.label}</div>
        <div className="muted small">{props.note}</div>
      </div>
    </label>
  )
}

/** Report a problem: a local folder with the career, the log and version info (lib/bugReport.ts). Nothing is sent. */
function ReportPanel(): JSX.Element {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<MadeReport | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const available = typeof window !== 'undefined' && !!window.hockey?.reports
  const make = async (): Promise<void> => {
    setBusy(true); setErr(null)
    try { setMade(await makeReport(note)); setNote('') } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Panel title={t('report.title')}>
      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
        <div className="muted small">{t('report.lede')}</div>
        <textarea
          className="input report-note"
          rows={3}
          maxLength={4000}
          value={note}
          placeholder={t('report.placeholder')}
          aria-label={t('report.noteLabel')}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm btn-primary" data-nav data-report="make" disabled={busy || !available} onClick={() => void make()}>
            {busy ? t('report.making') : t('report.make')}
          </button>
          <button className="btn btn-sm" data-nav data-report="open" disabled={!available} onClick={() => void openReports(made?.dir)}>
            {made ? t('report.openThis') : t('report.openFolder')}
          </button>
        </div>
        {made && (
          <div className="small report-done" role="status">
            {t(made.withCareer ? 'report.doneCareer' : 'report.doneNoCareer', { folder: made.dir.split(/[\\/]/).pop() ?? made.dir })}
          </div>
        )}
        {err && <div className="small" style={{ color: 'var(--bad)' }}>{err}</div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="muted small" style={{ flex: '1 1 220px' }}>{t('report.crashNote')}</span>
          <button className="btn btn-sm" data-nav data-report="crash" disabled={!available} onClick={() => void openCrashFolder()}>{t('report.crashOpen')}</button>
        </div>
        {!available && <div className="muted small">{t('report.desktopOnly')}</div>}
      </div>
    </Panel>
  )
}

/** App setting: height and weight in cm/kg or ft/lb (lib/units.ts). */
function UnitsPanel(): JSX.Element {
  const units = useUnits()
  return (
    <Panel title={t('units.title')}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="radiogroup" aria-label={t('units.title')}>
        {(['metric', 'imperial'] as const).map((u) => (
          <button key={u} role="radio" aria-checked={units === u} data-nav data-units={u}
            className={`btn btn-sm${units === u ? ' btn-primary' : ''}`} onClick={() => writeUnits(u)}>
            {t(`units.${u}`)}
          </button>
        ))}
      </div>
    </Panel>
  )
}

/** App settings: colour-blind-safe palette, text scale, reduced motion (lib/accessibility.ts). */
function AccessibilityPanel(): JSX.Element {
  const p = useA11y()
  return (
    <Panel title={t('a11y.title')}>
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <ToggleRow label={t('a11y.colorSafe')} note={t('a11y.colorSafeNote')} value={p.colorSafe} onChange={(v) => writeA11y({ ...p, colorSafe: v })} />
        <div className="stack" style={{ gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{t('a11y.textScale')}</span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="radiogroup" aria-label={t('a11y.textScale')}>
            {TEXT_SCALES.map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={p.textScale === f}
                data-nav
                data-text-scale={f}
                className={`btn btn-sm${p.textScale === f ? ' btn-primary' : ''}`}
                onClick={() => writeA11y({ ...p, textScale: f })}
              >
                {Math.round(f * 100)}%
              </button>
            ))}
          </div>
          <span className="muted small">{t('a11y.textScaleNote')}</span>
        </div>
        <ToggleRow label={t('a11y.reducedMotion')} note={t('a11y.reducedMotionNote')} value={p.reducedMotion} onChange={(v) => writeA11y({ ...p, reducedMotion: v })} />
      </div>
    </Panel>
  )
}

/** App setting: how many autosaves rotate (src/main/saves.ts rotateAutosaves; docs/STEAM-DECK.md §3). */
function SavesPanel(): JSX.Element {
  const [keep, setKeep] = useState(readAutosaveKeep())
  return (
    <Panel title={t('saves.keepTitle')}>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }} role="radiogroup" aria-label={t('saves.keepLabel')}>
        <span style={{ fontSize: 13, fontWeight: 600, marginRight: 6 }}>{t('saves.keepLabel')}</span>
        {AUTOSAVE_KEEP_OPTIONS.map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={keep === n}
            data-nav
            data-autosave-keep={n}
            className={`btn btn-sm${keep === n ? ' btn-primary' : ''}`}
            onClick={() => { writeAutosaveKeep(n); setKeep(n) }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="muted small" style={{ marginTop: 'var(--sp-2)' }}>{t('saves.keepNote')}</div>
    </Panel>
  )
}

/** App setting: the one-line first-encounter hints (lib/hints.ts, EXCELLENCE B1.3). */
function HintsPanel(): JSX.Element {
  const st = useHints()
  return (
    <Panel title={t('hints.settingTitle')}>
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={st.enabled} onChange={(e) => setHintsEnabled(e.target.checked)} style={{ marginTop: 3 }} data-hints-switch />
        <span className="stack" style={{ gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{t('hints.settingTitle')}</span>
          <span className="muted small">{t('hints.settingNote')}</span>
        </span>
      </label>
      {st.seen.size > 0 && (
        <button className="btn btn-sm" style={{ marginTop: 'var(--sp-2)' }} onClick={() => { resetHints(); toast(t('hints.resetDone')) }}>
          {t('hints.reset')}
        </button>
      )}
    </Panel>
  )
}

/** In-career only: the first-season mentor switch (docs/MENTOR.md). Saved with the career. */
function CareerHelpPanel(): JSX.Element | null {
  const client = useClient()
  const { data } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const on = data.mentor?.enabled === true
  const finished = data.mentor?.finished === true
  const toggle = async (next: boolean): Promise<void> => {
    setBusy(true)
    try { await client.setMentorEnabled(next); bumpRefresh() } finally { setBusy(false) }
  }
  return (
    <Panel title={t('settings.career')}>
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} style={{ marginTop: 3 }} />
        <span className="stack" style={{ gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>{t('contract.mentor', { state: on ? t('contract.on') : t('contract.off') })}</span>
          <span className="muted small">
            {finished
              ? t('settings.mentorDone')
              : t('settings.mentorNote')}
          </span>
        </span>
      </label>
    </Panel>
  )
}

/** The makers whose models, furniture, software and fonts are in the game (lib/credits.ts). */
function CreditsArtPanel(): JSX.Element {
  useT()
  return (
    <Panel title={t('credits.art')}>
      <div className="stack" style={{ gap: 14, userSelect: 'text' }}>
        <div className="stack" style={{ gap: 6 }}>
          {CC_BY_MODELS.map((m) => (
            <div key={m.url}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t('credits.by', { title: m.title, by: m.by })}</div>
              <div className="muted small" style={{ overflowWrap: 'anywhere' }}>{m.url}</div>
            </div>
          ))}
          <div className="muted small">{t('credits.ccby', { url: CC_BY })}</div>
        </div>
        <CreditsLine label={t('credits.furniture')} names={FURNITURE} />
        <CreditsLine label={t('credits.software')} names={SOFTWARE} />
        <CreditsLine label={t('credits.fonts')} names={FONTS} />
        <div className="muted small">{t('credits.notices', { file: 'THIRD-PARTY-NOTICES.txt' })}</div>
      </div>
    </Panel>
  )
}

function CreditsSoundPanel(): JSX.Element {
  useT()
  return (
    <Panel title={t('credits.sounds')}>
      <div className="stack" style={{ gap: 10, userSelect: 'text' }}>
        <div className="muted small">{t('credits.soundsNote')}</div>
        <div style={{ fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>{FREESOUND_AUTHORS.join(' · ')}</div>
      </div>
    </Panel>
  )
}

function CreditsLine(props: { label: string; names: readonly string[] }): JSX.Element {
  return (
    <div>
      <div className="muted small">{props.label}</div>
      <div style={{ fontSize: 13 }}>{props.names.join(' · ')}</div>
    </div>
  )
}
