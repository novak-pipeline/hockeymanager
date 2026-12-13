/**
 * Settings screen — includes the PRESS PASS panel for BYO API key,
 * writer model selection, and feature toggles.
 *
 * layout 'tabs' (settings from the title screen): the same panels grouped into
 * four tabs, two panels side by side, so each tab fits one screen without
 * scrolling. 'page' (the in-career screen) is the long stack, unchanged.
 */
import { useEffect, useRef, useState } from 'react'
import { Icons } from '../components/icons'
import { Panel, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { getPressSettings, setPressSettings } from '../lib/press'
import { feedModelBridge, getFeedWriterEnabled, setFeedWriterEnabled, type FeedModelStatus } from '../lib/feedModel'
import { useUiStore } from '../components/store'
import { THEME_OPTIONS } from '../components/themes'
import {
  loadKokoro,
  kokoroState,
  getKokoroEngine,
  readVoiceQuality,
  setVoiceQuality,
  kokoroTransport,
  neuralTooSlow,
  realtimeRatio,
  isForceNeural,
  setForceNeural,
  resetVoiceSpeedVerdict,
  type KokoroLoadState,
  type VoiceQuality,
} from '../lib/kokoroVoice'
import { castFor } from '../lib/voiceCast'
import {
  isAutoNeuralEnabled, setAutoNeuralEnabled,
  isVoiceEnabled, setVoiceEnabled,
  isAutoplayEnabled, setAutoplayEnabled,
} from '../lib/speak'
import { ART_STYLE_OPTIONS, readArtStyle, readMocap, writeArtStyle, writeMocap } from '../lib/matchGraphics'
import { readMatchAudio, writeMatchAudio, type MatchAudioPrefs } from '../lib/matchAudio'
import { music } from '../lib/musicPlayer'
import { TRACKS, fmtTrackTime } from '../lib/soundtrack'
import { useMusic } from '../components/MusicMini'
import type { ArtStyle } from '../../render3d/artStyle'

type KeyStatus = 'unknown' | 'present' | 'absent' | 'saving' | 'testing'

function pressApi() {
  const hockey = (window as unknown as { hockey?: { press?: {
    setKey(key: string): Promise<{ ok: boolean }>
    keyStatus(): Promise<{ present: boolean }>
  } } }).hockey
  return hockey?.press ?? null
}

const MODEL_OPTIONS: Array<{ value: string; label: string; note: string }> = [
  { value: 'claude-haiku-4-5',  label: 'Haiku (Standard)',  note: 'Fastest · ~1 cent / 10 articles' },
  { value: 'claude-sonnet-4-5', label: 'Sonnet (Premium)',  note: 'Better prose · ~10× cost' },
]

type SettingsTab = 'display' | 'sound' | 'voices' | 'press'
const SETTINGS_TABS: Array<[SettingsTab, string]> = [
  ['display', 'Display'],
  ['sound', 'Sound'],
  ['voices', 'Voices'],
  ['press', 'Press & writer'],
]

export function SettingsScreen(props: { layout?: 'page' | 'tabs' } = {}): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>('display')
  const [keyDraft, setKeyDraft] = useState('')
  const [keyStatus, setKeyStatus] = useState<KeyStatus>('unknown')
  const [saveMsg, setSaveMsg] = useState('')
  const api = pressApi()

  const settings = getPressSettings()
  const [model, setModel] = useState(settings.model)
  const [weeklyEnabled, setWeeklyEnabled] = useState(settings.weeklyEnabled)
  const [specialsEnabled, setSpecialsEnabled] = useState(settings.specialsEnabled)
  const [pressersEnabled, setPressersEnabled] = useState(settings.pressersEnabled)

  // Check current key status on mount.
  const didCheck = useRef(false)
  useEffect(() => {
    if (didCheck.current || !api) return
    didCheck.current = true
    api.keyStatus().then((res) => setKeyStatus(res.present ? 'present' : 'absent')).catch(() => setKeyStatus('absent'))
  }, [api])

  function saveToggle(field: 'weeklyEnabled' | 'specialsEnabled' | 'pressersEnabled', value: boolean) {
    setPressSettings({ [field]: value })
    if (field === 'weeklyEnabled') setWeeklyEnabled(value)
    if (field === 'specialsEnabled') setSpecialsEnabled(value)
    if (field === 'pressersEnabled') setPressersEnabled(value)
  }

  function saveModel(m: string) {
    setPressSettings({ model: m })
    setModel(m)
  }

  async function handleSaveKey() {
    if (!api || !keyDraft.trim()) return
    setKeyStatus('saving')
    setSaveMsg('')
    try {
      await api.setKey(keyDraft.trim())
      setKeyStatus('present')
      setKeyDraft('')
      setSaveMsg('Key saved.')
    } catch {
      setKeyStatus('absent')
      setSaveMsg('Failed to save key.')
    }
  }

  async function handleTestKey() {
    if (!api) return
    setKeyStatus('testing')
    setSaveMsg('')
    try {
      const res = await api.keyStatus()
      setKeyStatus(res.present ? 'present' : 'absent')
      setSaveMsg(res.present ? 'Key is active.' : 'No key stored.')
    } catch {
      setKeyStatus('absent')
      setSaveMsg('Could not reach key store.')
    }
  }

  const statusColor = keyStatus === 'present' ? 'var(--green)' : keyStatus === 'absent' ? 'var(--amber)' : 'var(--muted)'
  const statusLabel = keyStatus === 'present' ? 'Key configured' : keyStatus === 'absent' ? 'No key' : keyStatus === 'saving' ? 'Saving…' : keyStatus === 'testing' ? 'Checking…' : '—'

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
  const pressPanel = (
    <>
      {/* ── PRESS PASS ── */}
      <Panel>
        <div className="stack">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', marginBottom: 'var(--sp-2)' }}>
            <Icon size={18} color="var(--violet-h)"><Icons.News /></Icon>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Press Pass</div>
              <div className="muted small">AI-written articles from the press corps — bring your own Anthropic API key.</div>
            </div>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: statusColor, fontWeight: 600 }}>
              {statusLabel}
            </span>
          </div>

          {!api && (
            <div className="muted small" style={{ padding: 'var(--sp-3)', background: 'var(--bg3)', borderRadius: 'var(--radius-sm)' }}>
              Press bridge unavailable — requires the desktop app.
            </div>
          )}

          {api && (
            <>
              <div>
                <label className="field-label" htmlFor="api-key-input">Anthropic API key</label>
                <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                  <input
                    id="api-key-input"
                    className="input"
                    type="password"
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="sk-ant-…"
                    style={{ flex: 1 }}
                  />
                  <button
                    className="btn"
                    onClick={handleSaveKey}
                    disabled={!keyDraft.trim() || keyStatus === 'saving'}
                  >
                    Save
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={handleTestKey}
                    disabled={keyStatus === 'testing'}
                  >
                    Test
                  </button>
                </div>
                {saveMsg && (
                  <div className="muted small" style={{ marginTop: 'var(--sp-1)' }}>{saveMsg}</div>
                )}
              </div>

              <div>
                <label className="field-label">Writer model</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                  {MODEL_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', cursor: 'pointer' }}
                    >
                      <input
                        type="radio"
                        name="writer-model"
                        value={opt.value}
                        checked={model === opt.value}
                        onChange={() => saveModel(opt.value)}
                      />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 500 }}>{opt.label}</div>
                        <div className="muted small">{opt.note}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="field-label">Feature toggles</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                  <ToggleRow
                    label="Weekly column"
                    note="A beat-reporter piece after every 7th match day."
                    value={weeklyEnabled}
                    onChange={(v) => saveToggle('weeklyEnabled', v)}
                  />
                  <ToggleRow
                    label="Special editions"
                    note="Deadline, draft, champion recap, and other tentpoles."
                    value={specialsEnabled}
                    onChange={(v) => saveToggle('specialsEnabled', v)}
                  />
                  <ToggleRow
                    label="Press conferences"
                    note="Answer questions after notable results."
                    value={pressersEnabled}
                    onChange={(v) => saveToggle('pressersEnabled', v)}
                  />
                </div>
              </div>

              <div className="muted small" style={{ padding: 'var(--sp-3)', background: 'var(--bg3)', borderRadius: 'var(--radius-sm)' }}>
                Cost estimate: a full 60-game season with weekly columns on Haiku costs approximately a few cents. Keys are stored locally using OS secure storage and never leave your machine except to Anthropic.
              </div>
            </>
          )}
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
          {tab === 'voices' && <VoicePanel />}
          {tab === 'press' && (<>{pressPanel}<FeedModelPanel /></>)}
        </div>
      </section>
    )
  }

  return (
    <section className="stack">
      <ScreenHeader title="Settings" />

      {appearancePanel}
      <MatchGraphicsPanel />
      <MatchAudioPanel />
      <SoundtrackPanel />
      {pressPanel}
      <FeedModelPanel />
      <VoicePanel />
    </section>
  )
}

/** Match graphics: the 3D rink's look and the experimental mocap clips. Read
 *  when a watched game builds its renderer, so a change lands next game. */
function MatchGraphicsPanel(): JSX.Element {
  const [style, setStyle] = useState<ArtStyle>(readArtStyle())
  const [mocap, setMocap] = useState<boolean>(readMocap())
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
          label="Music between games"
          note="Plays on every screen. It stops when you sit down to watch a game."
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

/** Voice: fidelity selector + enhanced (Kokoro neural) download + a per-role test.
 *  Max-local, fully offline once downloaded; the system voice is the fallback. */
function VoicePanel(): JSX.Element {
  const [quality, setQuality] = useState<VoiceQuality>(readVoiceQuality())
  const [state, setState] = useState<KokoroLoadState>(kokoroState())
  const [pct, setPct] = useState(0)
  const [errMsg, setErrMsg] = useState('')
  const [autoNeural, setAutoNeural] = useState<boolean>(isAutoNeuralEnabled())
  const [voiceOn, setVoiceOn] = useState<boolean>(isVoiceEnabled())
  const [autoplay, setAutoplay] = useState<boolean>(isAutoplayEnabled())
  const [force, setForce] = useState<boolean>(isForceNeural())
  // Re-read on each render of this panel: the verdict is measured while you play.
  const tooSlow = neuralTooSlow()
  const ratio = realtimeRatio()

  async function download(): Promise<void> {
    if (state === 'downloading' || state === 'ready') return
    setState('downloading'); setErrMsg(''); setPct(0)
    try {
      await loadKokoro((info) => {
        const p = info as { progress?: number; status?: string }
        if (typeof p.progress === 'number') setPct(Math.round(p.progress))
      })
      setState('ready')
    } catch (err) {
      setErrMsg((err as Error)?.message ?? 'unknown error')
      setState('failed')
    }
  }

  function test(role: 'pbp' | 'coach' | 'physio'): void {
    const eng = getKokoroEngine()
    const lines: Record<string, string> = {
      pbp: 'He shoots — and scores! What a finish top corner!',
      coach: "I want us harder on the forecheck tonight. No easy exits.",
      physio: "He's day to day. I'd rest him and not risk it.",
    }
    const cast = castFor(role)
    if (eng) eng.speak({ text: lines[role]!, speech: lines[role]!, importance: 2, voice: cast.voice, rate: cast.rate })
  }

  const QUAL: Array<{ v: VoiceQuality; label: string; note: string }> = [
    { v: 'standard', label: 'Standard', note: '~86 MB · fastest' },
    { v: 'high', label: 'High', note: '~160 MB · recommended' },
    { v: 'ultra', label: 'Ultra', note: '~330 MB · best fidelity' },
  ]

  return (
    <Panel title="AI Voices">
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
        Neural voices for staff meetings and calls — cast per character. They
        download themselves in the background (no button to hunt for) and run fully local and
        offline after that; the system voice covers the gap until then.
      </div>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, cursor: 'pointer', fontSize: 12.5 }}>
        <input
          type="checkbox"
          checked={voiceOn}
          onChange={(e) => { const on = e.target.checked; setVoiceEnabled(on); setVoiceOn(on) }}
        />
        <span>Voices on <span className="muted">(master switch for meetings and calls)</span></span>
      </label>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, cursor: 'pointer', fontSize: 12.5, opacity: voiceOn ? 1 : 0.5 }}>
        <input
          type="checkbox"
          checked={autoplay}
          disabled={!voiceOn}
          onChange={(e) => { const on = e.target.checked; setAutoplayEnabled(on); setAutoplay(on) }}
        />
        <span>Autoplay scene dialogue <span className="muted">(meetings and replies speak on their own; off = click the speaker button)</span></span>
      </label>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 12, cursor: 'pointer', fontSize: 12.5 }}>
        <input
          type="checkbox"
          checked={autoNeural}
          onChange={(e) => { const on = e.target.checked; setAutoNeuralEnabled(on); setAutoNeural(on) }}
        />
        <span>Download & use enhanced neural voices automatically <span className="muted">(experimental)</span></span>
      </label>
      <div className="stack" style={{ gap: 6, marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600 }}>Fidelity</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {QUAL.map((q) => (
            <button
              key={q.v}
              className={`btn btn-sm${quality === q.v ? ' btn-primary' : ''}`}
              onClick={() => { setVoiceQuality(q.v); setQuality(q.v) }}
              title={q.note}
            >
              {q.label}
            </button>
          ))}
        </div>
        <div className="muted" style={{ fontSize: 11 }}>
          {QUAL.find((q) => q.v === quality)?.note}
          {state === 'ready' ? ' · change takes effect after re-downloading the model.' : ''}
        </div>
      </div>
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {/* Status, not a chore. The download runs itself and retries on failure
          * (see speak.ts) — the button is only ever a way to jump the queue, so it
          * never reads as the thing that turns neural voices on. */}
        {state === 'ready' ? (
          <span className="chip chip-accent" style={{ fontSize: 11 }}>Neural voices ready</span>
        ) : state === 'downloading' ? (
          <span className="chip" style={{ fontSize: 11 }}>Downloading…{pct > 0 ? ` ${pct}%` : ''}</span>
        ) : !autoNeural ? (
          <button className="btn btn-sm btn-primary" onClick={() => void download()}>Download now</button>
        ) : state === 'failed' ? (
          <span className="chip" style={{ fontSize: 11 }}>
            Couldn’t reach the voice server — retrying
            <button className="btn btn-sm btn-ghost" style={{ marginLeft: 8 }} onClick={() => void download()}>↻ now</button>
          </span>
        ) : (
          <span className="chip" style={{ fontSize: 11 }}>Downloading in the background…</span>
        )}
        {state === 'ready' && (
          <>
            <button className="btn btn-sm btn-ghost" onClick={() => test('pbp')}>▶ Commentator</button>
            <button className="btn btn-sm btn-ghost" onClick={() => test('coach')}>▶ Coach</button>
            <button className="btn btn-sm btn-ghost" onClick={() => test('physio')}>▶ Physio</button>
          </>
        )}
      </div>
      {/* Why the system voice might be talking even though neural is "ready".
        * The model runs on the CPU, and on a slower machine it produces speech
        * more slowly than the speech is spoken — every line then arrives late and
        * the gap grows across a scene. Rather than let that happen silently, the
        * engine measures itself and steps aside. Say so, and let the GM overrule it. */}
      {state === 'ready' && tooSlow && (
        <div className="stack" style={{ gap: 6, marginTop: 10, fontSize: 11.5 }}>
          <div className="muted">
            The neural voices run slower than real time on this machine
            {ratio > 0 ? ` (${ratio.toFixed(2)}× — under 1.0 means the words arrive after they were due)` : ''},
            so lines are being spoken by the faster system voice instead. Standard fidelity is
            the quickest of the three if you'd rather keep the neural cast.
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <label className="row" style={{ gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => { const on = e.target.checked; setForceNeural(on); setForce(on) }}
              />
              <span>Use the neural voices anyway <span className="muted">(accepting the delay)</span></span>
            </label>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => { resetVoiceSpeedVerdict(); setForce(isForceNeural()) }}
            >↻ Measure again</button>
          </div>
        </div>
      )}
      {state === 'ready' && kokoroTransport() === 'main-thread' && (
        <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>
          Synthesis is running on the interface thread on this machine, so long lines may
          stutter the UI. (Normally it runs on a background worker.)
        </div>
      )}
      {state === 'failed' && (
        <div className="muted" style={{ fontSize: 11, marginTop: 8, color: 'var(--danger)' }}>
          Couldn’t fetch the voice model{errMsg ? `: ${errMsg}` : ''}. Check your internet connection and try again — the weights come from Hugging Face on first use.
        </div>
      )}
    </Panel>
  )
}

/** #149: opt-in local AI Feed writer — download the model + toggle it on. Fully
 *  offline once downloaded; the template writer is always the fallback. */
function FeedModelPanel(): JSX.Element | null {
  const bridge = feedModelBridge()
  const [status, setStatus] = useState<FeedModelStatus | null>(null)
  const [enabled, setEnabled] = useState(getFeedWriterEnabled())
  const [pct, setPct] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!bridge) return
    void bridge.status().then(setStatus).catch(() => {})
    const off = bridge.onProgress((p) => setPct(p))
    return off
  }, [bridge])

  if (!bridge) return null // main-process runtime not present (e.g. web build)

  async function doDownload(): Promise<void> {
    if (busy || !bridge) return
    setBusy(true); setMsg('')
    try {
      const r = await bridge.download()
      const s = await bridge.status()
      setStatus(s)
      setMsg(r.ok ? 'Model ready.' : `Download failed: ${r.message ?? 'unknown'}`)
    } finally { setBusy(false) }
  }

  const ready = status?.ready ?? false
  const bundled = status?.bundled ?? false
  const sizeMb = status?.approxSizeMb ?? 1000

  const statusText = bundled ? 'Included with the app' : ready ? 'Model ready' : busy ? `Downloading… ${pct}%` : 'Not installed'
  const statusColor = ready ? 'var(--green)' : 'var(--amber)'

  return (
    <Panel title="Local AI Feed writer">
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        Experimental, off by default — the Feed's posts can be rewritten by a small model
        that runs entirely on your machine (no account, no internet). The template writer
        is always the fallback, so the Feed works even when the model isn't installed.
      </div>
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <div className="row" style={{ alignItems: 'center', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          <span className="chip" style={{ color: statusColor, borderColor: statusColor }}>{statusText}</span>
          {!ready && !bundled && (
            <button className="btn btn-sm" disabled={busy} onClick={() => void doDownload()}>
              {busy ? `Downloading… ${pct}%` : `Download model (~${Math.round(sizeMb)} MB)`}
            </button>
          )}
        </div>
        <ToggleRow
          label="Rewrite Feed posts with the local model"
          note={enabled
            ? (ready ? 'On — posts are being rewritten locally.' : 'On — activates automatically once the model is installed.')
            : 'Off — the Feed uses the deterministic template writer.'}
          value={enabled}
          onChange={(v) => { setEnabled(v); setFeedWriterEnabled(v) }}
        />
        {msg && <div className="muted small">{msg}</div>}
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

