/**
 * Settings screen — includes the PRESS PASS panel for BYO API key,
 * writer model selection, and feature toggles.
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
import { getMatchEngine, setMatchEngine, type MatchEngine } from '../lib/matchEngine'
import { useClient } from '../hooks/useSim'
import { LANGUAGES, setLanguage, t, useLanguage, useT } from '../i18n'
import {
  isAutoNeuralEnabled, setAutoNeuralEnabled,
  isVoiceEnabled, setVoiceEnabled,
  isAutoplayEnabled, setAutoplayEnabled,
} from '../lib/speak'

type KeyStatus = 'unknown' | 'present' | 'absent' | 'saving' | 'testing'

function pressApi() {
  const hockey = (window as unknown as { hockey?: { press?: {
    setKey(key: string): Promise<{ ok: boolean }>
    keyStatus(): Promise<{ present: boolean }>
  } } }).hockey
  return hockey?.press ?? null
}

const MODEL_OPTIONS = (): Array<{ value: string; label: string; note: string }> => [
  { value: 'claude-haiku-4-5',  label: t('settings.modelHaiku'),  note: t('settings.modelHaikuNote') },
  { value: 'claude-sonnet-4-5', label: t('settings.modelSonnet'), note: t('settings.modelSonnetNote') },
]

/** Settings → Language: an app setting (not in career saves), applied live. */
function LanguagePanel(): JSX.Element {
  const lang = useLanguage()
  return (
    <Panel title={t('settings.language')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>{t('settings.languageNote')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)' }} role="radiogroup" aria-label={t('settings.language')}>
        {LANGUAGES.map((l) => {
          const active = lang === l.id
          return (
            <button
              key={l.id}
              role="radio"
              aria-checked={active}
              data-lang={l.id}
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

export function SettingsScreen(): JSX.Element {
  const [keyDraft, setKeyDraft] = useState('')
  const [keyStatus, setKeyStatus] = useState<KeyStatus>('unknown')
  const [saveMsg, setSaveMsg] = useState('')
  const api = pressApi()
  useT()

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
      setSaveMsg(t('settings.keySaved'))
    } catch {
      setKeyStatus('absent')
      setSaveMsg(t('settings.keySaveFailed'))
    }
  }

  async function handleTestKey() {
    if (!api) return
    setKeyStatus('testing')
    setSaveMsg('')
    try {
      const res = await api.keyStatus()
      setKeyStatus(res.present ? 'present' : 'absent')
      setSaveMsg(res.present ? t('settings.keyActive') : t('settings.keyNoneStored'))
    } catch {
      setKeyStatus('absent')
      setSaveMsg(t('settings.keyStoreDown'))
    }
  }

  const statusColor = keyStatus === 'present' ? 'var(--green)' : keyStatus === 'absent' ? 'var(--amber)' : 'var(--muted)'
  const statusLabel = keyStatus === 'present' ? t('settings.keyConfigured') : keyStatus === 'absent' ? t('settings.keyNone') : keyStatus === 'saving' ? t('settings.keySaving') : keyStatus === 'testing' ? t('settings.keyChecking') : '—'

  const themeMode = useUiStore((s) => s.themeMode)
  const setThemeMode = useUiStore((s) => s.setThemeMode)

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.settings')} />

      <LanguagePanel />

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
                {opt.label}
                {active && <Icon size={14} color="var(--violet-h)"><Icons.Tick /></Icon>}
              </button>
            )
          })}
        </div>
      </Panel>

      {/* ── MATCH ENGINE ── */}
      <MatchEnginePanel />

      {/* ── PRESS PASS ── */}
      <Panel>
        <div className="stack">
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', marginBottom: 'var(--sp-2)' }}>
            <Icon size={18} color="var(--violet-h)"><Icons.News /></Icon>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{t('settings.press')}</div>
              <div className="muted small">{t('settings.pressNote')}</div>
            </div>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: statusColor, fontWeight: 600 }}>
              {statusLabel}
            </span>
          </div>

          {!api && (
            <div className="muted small" style={{ padding: 'var(--sp-3)', background: 'var(--bg3)', borderRadius: 'var(--radius-sm)' }}>
              {t('settings.pressUnavailable')}
            </div>
          )}

          {api && (
            <>
              <div>
                <label className="field-label" htmlFor="api-key-input">{t('settings.apiKey')}</label>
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
                    {t('common.save')}
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={handleTestKey}
                    disabled={keyStatus === 'testing'}
                  >
                    {t('settings.test')}
                  </button>
                </div>
                {saveMsg && (
                  <div className="muted small" style={{ marginTop: 'var(--sp-1)' }}>{saveMsg}</div>
                )}
              </div>

              <div>
                <label className="field-label">{t('settings.writerModel')}</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                  {MODEL_OPTIONS().map((opt) => (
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
                <label className="field-label">{t('settings.toggles')}</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                  <ToggleRow
                    label={t('settings.weekly')}
                    note={t('settings.weeklyNote')}
                    value={weeklyEnabled}
                    onChange={(v) => saveToggle('weeklyEnabled', v)}
                  />
                  <ToggleRow
                    label={t('settings.specials')}
                    note={t('settings.specialsNote')}
                    value={specialsEnabled}
                    onChange={(v) => saveToggle('specialsEnabled', v)}
                  />
                  <ToggleRow
                    label={t('settings.pressers')}
                    note={t('settings.pressersNote')}
                    value={pressersEnabled}
                    onChange={(v) => saveToggle('pressersEnabled', v)}
                  />
                </div>
              </div>

              <div className="muted small" style={{ padding: 'var(--sp-3)', background: 'var(--bg3)', borderRadius: 'var(--radius-sm)' }}>
                {t('settings.costNote')}
              </div>
            </>
          )}
        </div>
      </Panel>

      <FeedModelPanel />
      <VoicePanel />
    </section>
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
    { v: 'standard', label: t('settings.fidStandard'), note: t('settings.fidStandardNote') },
    { v: 'high', label: t('settings.fidHigh'), note: t('settings.fidHighNote') },
    { v: 'ultra', label: t('settings.fidUltra'), note: t('settings.fidUltraNote') },
  ]

  return (
    <Panel title={t('settings.voices')}>
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
        {t('settings.voicesNote')}
      </div>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, cursor: 'pointer', fontSize: 12.5 }}>
        <input
          type="checkbox"
          checked={voiceOn}
          onChange={(e) => { const on = e.target.checked; setVoiceEnabled(on); setVoiceOn(on) }}
        />
        <span>{t('settings.voicesOn')} <span className="muted">{t('settings.voicesOnNote')}</span></span>
      </label>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, cursor: 'pointer', fontSize: 12.5, opacity: voiceOn ? 1 : 0.5 }}>
        <input
          type="checkbox"
          checked={autoplay}
          disabled={!voiceOn}
          onChange={(e) => { const on = e.target.checked; setAutoplayEnabled(on); setAutoplay(on) }}
        />
        <span>{t('settings.autoplay')} <span className="muted">{t('settings.autoplayNote')}</span></span>
      </label>
      <label className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 12, cursor: 'pointer', fontSize: 12.5 }}>
        <input
          type="checkbox"
          checked={autoNeural}
          onChange={(e) => { const on = e.target.checked; setAutoNeuralEnabled(on); setAutoNeural(on) }}
        />
        <span>{t('settings.autoNeural')} <span className="muted">{t('settings.experimental')}</span></span>
      </label>
      <div className="stack" style={{ gap: 6, marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600 }}>{t('settings.fidelity')}</div>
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
          {state === 'ready' ? t('settings.fidRedownload') : ''}
        </div>
      </div>
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {/* Status, not a chore. The download runs itself and retries on failure
          * (see speak.ts) — the button is only ever a way to jump the queue, so it
          * never reads as the thing that turns neural voices on. */}
        {state === 'ready' ? (
          <span className="chip chip-accent" style={{ fontSize: 11 }}>{t('settings.neuralReady')}</span>
        ) : state === 'downloading' ? (
          <span className="chip" style={{ fontSize: 11 }}>{t('settings.downloading')}{pct > 0 ? ` ${pct}%` : ''}</span>
        ) : !autoNeural ? (
          <button className="btn btn-sm btn-primary" onClick={() => void download()}>{t('settings.downloadNow')}</button>
        ) : state === 'failed' ? (
          <span className="chip" style={{ fontSize: 11 }}>
            {t('settings.voiceRetry')}
            <button className="btn btn-sm btn-ghost" style={{ marginLeft: 8 }} onClick={() => void download()}>{t('settings.retryNow')}</button>
          </span>
        ) : (
          <span className="chip" style={{ fontSize: 11 }}>{t('settings.downloadingBg')}</span>
        )}
        {state === 'ready' && (
          <>
            <button className="btn btn-sm btn-ghost" onClick={() => test('pbp')}>{t('settings.testPbp')}</button>
            <button className="btn btn-sm btn-ghost" onClick={() => test('coach')}>{t('settings.testCoach')}</button>
            <button className="btn btn-sm btn-ghost" onClick={() => test('physio')}>{t('settings.testPhysio')}</button>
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
            {t('settings.tooSlow')}
            {ratio > 0 ? <> {t('settings.tooSlowRatio', { ratio: ratio.toFixed(2) })}</> : null}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <label className="row" style={{ gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => { const on = e.target.checked; setForceNeural(on); setForce(on) }}
              />
              <span>{t('settings.forceNeural')} <span className="muted">{t('settings.forceNeuralNote')}</span></span>
            </label>
            <button
              className="btn btn-sm btn-ghost"
              onClick={() => { resetVoiceSpeedVerdict(); setForce(isForceNeural()) }}
            >{t('settings.measureAgain')}</button>
          </div>
        </div>
      )}
      {state === 'ready' && kokoroTransport() === 'main-thread' && (
        <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>
          {t('settings.mainThread')}
        </div>
      )}
      {state === 'failed' && (
        <div className="muted" style={{ fontSize: 11, marginTop: 8, color: 'var(--danger)' }}>
          {t('settings.voiceFetchFailed', { detail: errMsg ? `: ${errMsg}` : '' })}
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
      setMsg(r.ok ? t('settings.feedReady') : t('settings.feedDownloadFailed', { reason: r.message ?? '?' }))
    } finally { setBusy(false) }
  }

  const ready = status?.ready ?? false
  const bundled = status?.bundled ?? false
  const sizeMb = status?.approxSizeMb ?? 1000

  const statusText = bundled ? t('settings.feedBundled') : ready ? t('settings.feedReady') : busy ? t('settings.feedDownloading', { pct }) : t('settings.feedNotInstalled')
  const statusColor = ready ? 'var(--green)' : 'var(--amber)'

  return (
    <Panel title={t('settings.feedWriter')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        {t('settings.feedWriterNote')}
      </div>
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <div className="row" style={{ alignItems: 'center', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          <span className="chip" style={{ color: statusColor, borderColor: statusColor }}>{statusText}</span>
          {!ready && !bundled && (
            <button className="btn btn-sm" disabled={busy} onClick={() => void doDownload()}>
              {busy ? t('settings.feedDownloading', { pct }) : t('settings.feedDownload', { mb: Math.round(sizeMb) })}
            </button>
          )}
        </div>
        <ToggleRow
          label={t('settings.feedToggle')}
          note={enabled
            ? (ready ? t('settings.feedOnReady') : t('settings.feedOnPending'))
            : t('settings.feedOff')}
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

const ENGINE_OPTIONS = (): Array<{ v: MatchEngine; label: string; note: string }> => [
  { v: 'classic', label: t('settings.engineClassic'), note: t('settings.engineClassicNote') },
  { v: 'agent', label: t('settings.engineAgent'), note: t('settings.engineAgentNote') },
]

/** Settings → Match engine: which engine plays your games (takes effect from the next game). */
function MatchEnginePanel(): JSX.Element {
  const client = useClient()
  const [engine, setEngine] = useState<MatchEngine>(getMatchEngine())
  const choose = (v: MatchEngine): void => {
    setMatchEngine(v)
    setEngine(v)
    void client.setMatchEngine(v)
  }
  return (
    <Panel title={t('settings.engine')}>
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        {t('settings.engineNote')}
      </div>
      {ENGINE_OPTIONS().map((o) => (
        <label key={o.v} className="row" style={{ gap: 8, alignItems: 'flex-start', marginBottom: 8, cursor: 'pointer', fontSize: 12.5 }}>
          <input type="radio" name="match-engine" checked={engine === o.v} onChange={() => choose(o.v)} style={{ marginTop: 3 }} />
          <span>
            <span style={{ fontWeight: 600 }}>{o.label}</span>
            <span className="muted" style={{ display: 'block' }}>{o.note}</span>
          </span>
        </label>
      ))}
    </Panel>
  )
}
