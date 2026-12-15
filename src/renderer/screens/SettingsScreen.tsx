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
import { ART_STYLE_OPTIONS, readArtStyle, readMocap, readMotionBlur, writeArtStyle, writeMocap, writeMotionBlur } from '../lib/matchGraphics'
import { readMatchAudio, writeMatchAudio, type MatchAudioPrefs } from '../lib/matchAudio'
import { music } from '../lib/musicPlayer'
import { TRACKS, fmtTrackTime } from '../lib/soundtrack'
import { useMusic } from '../components/MusicMini'
import type { ArtStyle } from '../../render3d/artStyle'
import type { DashboardView } from '../../worker/protocol'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh } from '../components/store'

type SettingsTab = 'display' | 'sound'
const SETTINGS_TABS: Array<[SettingsTab, string]> = [
  ['display', 'Display'],
  ['sound', 'Sound'],
]

export function SettingsScreen(props: { layout?: 'page' | 'tabs' } = {}): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>('display')

  const themeMode = useUiStore((s) => s.themeMode)
  const setThemeMode = useUiStore((s) => s.setThemeMode)

  const appearancePanel = (
    <>
      {/* ── APPEARANCE ── */}
      <Panel title="Appearance">
        <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
          Theme — colours the whole UI. "Team Colours" follows the club you manage.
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
                {opt.label}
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
        <div className="mk-chips settings-tabbar" role="tablist" aria-label="Settings sections">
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
              {label}
            </button>
          ))}
        </div>
        <div className={`settings-tabbody t-${tab}`} role="tabpanel">
          {tab === 'display' && (<>{appearancePanel}<MatchGraphicsPanel /></>)}
          {tab === 'sound' && (<><MatchAudioPanel /><SoundtrackPanel /></>)}
        </div>
      </section>
    )
  }

  return (
    <section className="stack">
      <ScreenHeader title="Settings" />

      <CareerHelpPanel />
      {appearancePanel}
      <MatchGraphicsPanel />
      <MatchAudioPanel />
      <SoundtrackPanel />
    </section>
  )
}

/** Match graphics: the 3D rink's look and the experimental mocap clips. Read
 *  when a watched game builds its renderer, so a change lands next game. */
function MatchGraphicsPanel(): JSX.Element {
  const [style, setStyle] = useState<ArtStyle>(readArtStyle())
  const [mocap, setMocap] = useState<boolean>(readMocap())
  const [blur, setBlur] = useState<boolean>(readMotionBlur())
  return (
    <Panel title="Match Graphics">
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        3D view only. Changes apply from the next game you watch.
      </div>
      <div className="stack" style={{ gap: 6, marginBottom: 'var(--sp-3)' }}>
        <div style={{ fontSize: 12, fontWeight: 600 }}>Art style</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {ART_STYLE_OPTIONS.map((o) => (
            <button
              key={o.value}
              className={`btn btn-sm${style === o.value ? ' btn-primary' : ''}`}
              onClick={() => { writeArtStyle(o.value); setStyle(o.value) }}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <ToggleRow
        label="Motion blur"
        note="A light streak on fast players and sticks in replays, close-ups and the helmet camera."
        value={blur}
        onChange={(v) => { writeMotionBlur(v); setBlur(v) }}
      />
      <ToggleRow
        label="Mocap animations (experimental)"
        note="Skating and shooting clips captured from real footage."
        value={mocap}
        onChange={(v) => { writeMocap(v); setMocap(v) }}
      />
    </Panel>
  )
}

/** Match audio: master, effects and crowd volume for watched games. A watched game listens
 *  for changes, so the sliders move the live mix. */
function MatchAudioPanel(): JSX.Element {
  const [p, setP] = useState<MatchAudioPrefs>(readMatchAudio())
  const rows: Array<{ key: keyof MatchAudioPrefs; label: string; note: string }> = [
    { key: 'master', label: 'Master', note: 'Everything you hear in a watched game.' },
    { key: 'effects', label: 'Effects', note: 'Skates, sticks, shots, saves, boards, whistles, horns.' },
    { key: 'crowd', label: 'Crowd', note: 'The building: its murmur, roars, groans, boos and the organ.' },
  ]
  function set(key: keyof MatchAudioPrefs, v: number): void {
    const next = { ...p, [key]: v }
    setP(next)
    writeMatchAudio(next)
  }
  return (
    <Panel title="Match Audio">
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
              aria-label={`${r.label} volume`}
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
    <Panel title="Soundtrack">
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <ToggleRow
          label="Music"
          note="The title theme, and songs between games when they are installed. It stops when you sit down to watch a game."
          value={m.on}
          onChange={(v) => music.setOn(v)}
        />
        <label className="stack" style={{ gap: 4 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>Volume</span>
            <span className="muted small" style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(m.volume * 100)}%</span>
          </div>
          <input
            type="range" min={0} max={100} step={1}
            value={Math.round(m.volume * 100)}
            onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
            aria-label="Music volume"
          />
        </label>
        {installed ? (
          <>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
              <button className="btn btn-ghost" onClick={() => music.prev()} disabled={!m.on} aria-label="Previous song" title="Previous song">
                <Icon size={14}><Icons.SkipBack /></Icon>
              </button>
              <button className="btn btn-ghost" onClick={() => music.toggle()} aria-label={live ? 'Pause music' : 'Play music'} title={live ? 'Pause' : 'Play'}>
                <Icon size={14}>{live ? <Icons.Pause /> : <Icons.Play />}</Icon>
              </button>
              <button className="btn btn-ghost" onClick={() => music.next()} disabled={!m.on} aria-label="Next song" title="Next song">
                <Icon size={14}><Icons.SkipForward /></Icon>
              </button>
              <span className="small" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m.track
                  ? <><strong>{m.track.title}</strong> <span className="muted">· {m.track.mood} · {fmtTrackTime(m.track.seconds)}</span></>
                  : <span className="muted">Nothing playing</span>}
              </span>
            </div>
            <span className="muted small">{m.count} songs, shuffled. Every song plays once before any repeats.</span>
          </>
        ) : (
          <span className="muted small">
            {TRACKS.length > 0
              ? `The ${TRACKS.length} songs are not on this machine, so there is nothing to play.`
              : 'No songs are installed.'}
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
    <Panel title="Career">
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', cursor: 'pointer' }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} style={{ marginTop: 3 }} />
        <span className="stack" style={{ gap: 2 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>First-season mentor: {on ? 'On' : 'Off'}</span>
          <span className="muted small">
            {finished
              ? 'Your assistant GM has walked you through a full year. There are no notes left for this career.'
              : 'Your assistant GM leaves a short note the first time each part of the job comes up in your first season. Saved with this career.'}
          </span>
        </span>
      </label>
    </Panel>
  )
}
