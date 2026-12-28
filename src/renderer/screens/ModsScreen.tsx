/**
 * MODS — every installed mod (local folder now, Steam Workshop subscriptions later through the same ModSource), switched on and off, put in load order, with conflicts and missing dependencies said plainly, and "Prepare for upload" for creators (docs/WORKSHOP.md).
 *
 * Opened from the title menu and from New Career. Changes save at once
 * (<userData>/mods-state.json) and take effect for the next career or load.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ModKind, ModProblem, UniformNote } from '@domain/modManifest'
import { formatBytes } from '@domain/modManifest'
import {
  getModCatalog, getModPreview, openModsFolder, prepareModUpload, setModState,
  type ModCatalog, type ModRow, type PrepareReport,
} from '../lib/mods'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { KeyHints, MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { t, tMaybe, useT } from '../i18n'
import './modsScreen.css'

const KIND_ICON: Record<ModKind, () => JSX.Element> = {
  database: () => <Icons.Squad />,
  era: () => <Icons.History />,
  facepack: () => <Icons.Person />,
  kits: () => <Icons.Shield />,
}

function titleOf(rows: ModRow[], id: string): string {
  return rows.find((r) => r.id === id)?.manifest?.title ?? id
}

/** One thing left out of a made uniform. */
const uniformNote = (n: UniformNote): string => t(`mods.u.${n.code}`, { where: [n.club, n.where].filter(Boolean).join(', '), got: n.got ?? '' })

/** One problem in plain words. */
export function problemText(p: ModProblem, rows: ModRow[]): string {
  switch (p.code) {
    case 'invalid': return t('mods.p.invalid', { errors: p.errors.slice(0, 3).join('; ') })
    case 'duplicate': return t('mods.p.duplicate', { source: t(p.otherSource === 'workshop' ? 'mods.origin.workshop' : 'mods.origin.local') })
    case 'gameVersion': return t('mods.p.gameVersion', { range: p.range, game: p.game })
    case 'missingDep': return t('mods.p.missingDep', { dep: p.dep })
    case 'depDisabled': return t('mods.p.depDisabled', { dep: titleOf(rows, p.dep) })
    case 'depVersion': return t('mods.p.depVersion', { dep: titleOf(rows, p.dep), range: p.range, has: p.has })
    case 'depHeldBack': return t('mods.p.depHeldBack', { dep: titleOf(rows, p.dep) })
    case 'depLoadsAfter': return t('mods.p.depLoadsAfter', { dep: titleOf(rows, p.dep) })
    case 'conflict': return t('mods.p.conflict', { other: titleOf(rows, p.other) })
    case 'unsafeFiles': return t('mods.p.unsafeFiles', { count: p.files.length, files: p.files.slice(0, 3).join(', ') })
    case 'uniform': return t('mods.p.uniform', { what: [...p.notes.slice(0, 3).map(uniformNote), ...(p.notes.length > 3 ? [t('mods.u.more', { n: p.notes.length - 3 })] : [])].join(' ') })
  }
}

const isWarningOnly = (p: ModProblem): boolean => p.code === 'depLoadsAfter' || p.code === 'unsafeFiles' || p.code === 'uniform'

function contentsLine(m: ModRow): string {
  const c = m.contents
  const bits: string[] = []
  if (c.database) bits.push(t('mods.c.clubs', { count: c.teamCount ?? 0 }))
  if (c.faces) bits.push(t('mods.c.faces', { count: c.faces }))
  if (c.logos) bits.push(t('mods.c.logos', { count: c.logos }))
  if (c.kits) bits.push(t('mods.c.kits'))
  if (c.uniforms) bits.push(t('mods.c.uniforms', { count: c.uniforms }))
  if (c.skinTones) bits.push(t('mods.c.skinTones'))
  if (c.looks) bits.push(t('mods.c.looks'))
  if (c.audio) bits.push(t('mods.c.audio', { count: c.audio }))
  bits.push(formatBytes(c.bytes))
  return bits.join(' · ')
}

export function ModsScreen(props: { onBack: () => void; backLabel: string; onChanged?: () => void; onUniforms?: () => void }): JSX.Element {
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  const [cat, setCat] = useState<ModCatalog | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [previews, setPreviews] = useState<Record<string, string | null>>({})
  const [prep, setPrep] = useState<{ id: string; busy: boolean; report?: PrepareReport; error?: string } | null>(null)
  useMenuNav(rootRef, { onBack: props.onBack, autoFocusKey: loaded })

  const load = useCallback(async (refresh: boolean) => {
    const c = await getModCatalog(refresh)
    setCat(c)
    setLoaded(true)
    if (c && !c.mods.some((m) => m.id === selected)) setSelected(c.mods[0]?.id ?? null)
  }, [selected])

  useEffect(() => { void load(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Previews: fetched once per mod, in the background.
  useEffect(() => {
    if (!cat) return
    for (const m of cat.mods) {
      if (!m.manifest?.preview || m.id in previews) continue
      void getModPreview(m.id).then((url) => setPreviews((p) => ({ ...p, [m.id]: url })))
    }
  }, [cat]) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = cat?.mods ?? []
  const sel = rows.find((m) => m.id === selected) ?? null
  const running = rows.filter((m) => m.status === 'active').length

  const commit = async (next: ModRow[], toggled?: string): Promise<void> => {
    const disabled = next.filter((m) => (m.id === toggled ? m.enabled : !m.enabled)).map((m) => m.id)
    const c = await setModState({ disabled, order: next.map((m) => m.id) })
    if (c) setCat(c)
    props.onChanged?.()
  }
  const move = (id: string, dir: -1 | 1): void => {
    const i = rows.findIndex((m) => m.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= rows.length) return
    const next = [...rows]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    void commit(next)
  }
  const toggle = (id: string): void => { void commit(rows, id) }

  const prepare = async (id: string): Promise<void> => {
    setPrep({ id, busy: true })
    try {
      setPrep({ id, busy: false, report: await prepareModUpload(id) })
    } catch (err) {
      setPrep({ id, busy: false, error: err instanceof Error ? err.message : String(err) })
    }
  }

  const statusLabel = (m: ModRow): string => t(m.status === 'active' ? 'mods.s.active' : m.status === 'disabled' ? 'mods.s.disabled' : 'mods.s.held')

  const detailDeps = useMemo(() => {
    if (!sel?.manifest) return []
    return sel.manifest.dependencies.map((d) => {
      const r = rows.find((x) => x.id === d.id)
      const state = !r ? t('mods.dep.missing') : r.status === 'active' ? t('mods.s.active') : r.status === 'disabled' ? t('mods.s.disabled') : t('mods.s.held')
      return { id: d.id, title: r?.manifest?.title ?? d.id, range: d.version, state, ok: r?.status === 'active' }
    })
  }, [sel, rows])

  return (
    <div className="menu-root menu-flow mods-root" ref={rootRef}>
      <MenuBackdrop scene="fe-rafters" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} data-nav>
          <Icon size={16}><Icons.Back /></Icon> {props.backLabel}
        </button>
        <h1 className="ms-title">{t('mods.title')}</h1>
        <span className="nc-top-spacer" />
      </header>

      <main className="ms-panel mods-panel mk-enter d1">
        <div className="mods-bar">
          <div className="mods-summary">
            <span className="mods-count">{t('mods.installed', { count: rows.length })}</span>
            <span className="mods-dot">·</span>
            <span>{t('mods.running', { count: running })}</span>
          </div>
          <div className="mods-sources" aria-label={t('mods.sourcesAria')}>
            <span className="mods-source on"><Icon size={14}><Icons.Home /></Icon>{t('mods.origin.local')}</span>
            <span className={`mods-source${cat?.workshop ? ' on' : ''}`} title={t('mods.workshopSoon')}>
              <Icon size={14}><Icons.Globe /></Icon>{t('mods.origin.workshop')}{cat?.workshop ? '' : ` · ${t('mods.notYet')}`}
            </span>
          </div>
          <div className="mods-actions">
            <button className="btn" onClick={() => void load(true)} data-nav><Icon size={14}><Icons.Restart /></Icon> {t('mods.refresh')}</button>
            {props.onUniforms && <button className="btn" onClick={props.onUniforms} data-nav data-testid="mods-uniforms">{t('mods.openUniforms')}</button>}
            <button className="btn" onClick={() => void openModsFolder('mods')} data-nav>{t('mods.openFolder')}</button>
          </div>
        </div>

        {loaded && rows.length === 0 && (
          <div className="mods-empty">
            <div className="mods-empty-title">{t('mods.emptyTitle')}</div>
            <p>{t('mods.emptyBody')}</p>
          </div>
        )}

        {rows.length > 0 && (
          <div className="mods-grid">
            <ol className="mods-list" aria-label={t('mods.listAria')}>
              {rows.map((m, i) => {
                const kind = m.manifest?.kind
                const blocking = m.problems.filter((p) => !isWarningOnly(p))
                const warns = m.problems.filter(isWarningOnly)
                return (
                  <li key={m.id} className={`mods-row s-${m.status}${m.id === selected ? ' sel' : ''}`}>
                    <span className="mods-n">{i + 1}</span>
                    <button className="mods-main" onClick={() => setSelected(m.id)} onFocus={() => setSelected(m.id)} data-nav {...(i === 0 ? { 'data-nav-default': true } : {})}>
                      <span className="mods-thumb">
                        {previews[m.id] ? <img src={previews[m.id]!} alt="" /> : <Icon size={24}>{kind ? KIND_ICON[kind]() : <Icons.Warning />}</Icon>}
                      </span>
                      <span className="mods-text">
                        <span className="mods-name">{m.manifest?.title ?? m.folderName}</span>
                        <span className="mods-meta">
                          {kind && <span className={`mods-kind k-${kind}`}>{t(`mods.kind.${kind}`)}</span>}
                          {m.manifest && <span>{m.manifest.version}</span>}
                          {m.manifest && <span>{t('mods.by', { author: m.manifest.author })}</span>}
                          {m.origin === 'workshop' && <span>{t('mods.origin.workshop')}</span>}
                        </span>
                        {blocking.slice(0, 2).map((p, k) => <span key={k} className="mods-problem bad">{problemText(p, rows)}</span>)}
                        {blocking.length === 0 && warns.slice(0, 1).map((p, k) => <span key={k} className="mods-problem warn">{problemText(p, rows)}</span>)}
                      </span>
                    </button>
                    <span className={`mods-status s-${m.status}`}>{statusLabel(m)}</span>
                    <label className="mods-switch" title={m.enabled ? t('mods.turnOff') : t('mods.turnOn')}>
                      <input type="checkbox" role="switch" checked={m.enabled} onChange={() => toggle(m.id)} aria-label={`${m.manifest?.title ?? m.folderName}: ${m.enabled ? t('mods.turnOff') : t('mods.turnOn')}`} data-nav />
                      <span aria-hidden />
                    </label>
                    <span className="mods-move">
                      <button className="mods-arrow" onClick={() => move(m.id, -1)} disabled={i === 0} aria-label={t('mods.moveUp')} data-nav><Icon size={14}><Icons.ChevronUp /></Icon></button>
                      <button className="mods-arrow" onClick={() => move(m.id, 1)} disabled={i === rows.length - 1} aria-label={t('mods.moveDown')} data-nav><Icon size={14}><Icons.ChevronDown /></Icon></button>
                    </span>
                  </li>
                )
              })}
            </ol>

            {sel && (
              <aside className="mods-detail" aria-label={t('mods.detailAria')}>
                <div className="mods-hero">
                  {previews[sel.id] ? <img src={previews[sel.id]!} alt="" /> : <span className="mods-hero-glyph"><Icon size={24}>{sel.manifest ? KIND_ICON[sel.manifest.kind]() : <Icons.Warning />}</Icon></span>}
                </div>
                <h2 className="mods-d-title">{sel.manifest?.title ?? sel.folderName}</h2>
                <div className="mods-d-sub">
                  {sel.manifest ? t('mods.byLine', { kind: t(`mods.kind.${sel.manifest.kind}`), version: sel.manifest.version, author: sel.manifest.author }) : sel.folderName}
                  {sel.manifest?.season ? ` · ${sel.manifest.season}` : ''}
                </div>
                {sel.manifest?.description && <p className="mods-d-desc">{sel.manifest.description}</p>}
                <dl className="mods-facts">
                  <dt>{t('mods.f.contents')}</dt><dd>{contentsLine(sel)}</dd>
                  <dt>{t('mods.f.folder')}</dt><dd>{t(sel.origin === 'workshop' ? 'mods.origin.workshop' : 'mods.origin.local')} · {sel.folderName}</dd>
                  {sel.manifest && <><dt>{t('mods.f.game')}</dt><dd>{sel.manifest.gameVersion === '*' ? t('mods.anyVersion') : sel.manifest.gameVersion}</dd></>}
                  {detailDeps.length > 0 && <><dt>{t('mods.f.needs')}</dt><dd>{detailDeps.map((d) => <span key={d.id} className={`mods-dep${d.ok ? '' : ' bad'}`}>{d.title} {d.range !== '*' ? d.range : ''} · {d.state}</span>)}</dd></>}
                  {sel.manifest && sel.manifest.conflicts.length > 0 && <><dt>{t('mods.f.conflicts')}</dt><dd>{sel.manifest.conflicts.map((c) => titleOf(rows, c)).join(', ')}</dd></>}
                </dl>
                {sel.legacy && <p className="mods-note">{t('mods.legacy')}</p>}
                {sel.problems.length > 0 && (
                  <ul className="mods-d-problems">
                    {sel.problems.map((p, k) => <li key={k} className={isWarningOnly(p) ? 'warn' : 'bad'}>{problemText(p, rows)}</li>)}
                  </ul>
                )}
                {sel.origin === 'local' && (
                  <div className="mods-prep">
                    <button className="btn btn-primary" onClick={() => void prepare(sel.id)} disabled={prep?.busy} data-nav>
                      <Icon size={14}><Icons.Wrench /></Icon> {prep?.busy && prep.id === sel.id ? t('mods.preparing') : t('mods.prepare')}
                    </button>
                    <span className="mods-prep-note">{t('mods.prepareNote')}</span>
                  </div>
                )}
                {prep && prep.id === sel.id && !prep.busy && <PrepareResult prep={prep} />}
              </aside>
            )}
          </div>
        )}
        <p className="mods-foot">{t('mods.orderNote')}</p>
      </main>

      <footer className="nc-bar slim">
        <KeyHints hints={[['↑↓', t('keys.select')], ['Enter', t('keys.confirm')], ['Esc', props.backLabel]]} />
      </footer>
    </div>
  )
}

function PrepareResult(props: { prep: { id: string; report?: PrepareReport; error?: string } }): JSX.Element {
  const r = props.prep.report
  if (!r) return <div className="mods-check fail">{props.prep.error}</div>
  return (
    <div className="mods-result">
      <div className={`mods-result-head ${r.ok ? 'ok' : 'fail'}`}>{r.ok ? t('mods.prep.ready') : t('mods.prep.notReady')}</div>
      <ul className="mods-checks">
        {r.checks.map((c, i) => (
          <li key={i} className={`mods-check ${c.level}`}>{tMaybe(`mods.check.${c.code}`, c.text, c.vars)}</li>
        ))}
      </ul>
      {r.stripped.length > 0 && (
        <details className="mods-stripped">
          <summary>{t('mods.prep.leftOut', { count: r.stripped.length })}</summary>
          <ul>
            {r.stripped.slice(0, 60).map((s) => (
              <li key={s.path}><code>{s.path}</code> {tMaybe(`mods.strip.${s.reason}`, s.reason)}{s.detail ? ` (${s.detail})` : ''}</li>
            ))}
          </ul>
        </details>
      )}
      {r.ok && (
        <div className="mods-prep">
          <button className="btn" onClick={() => void openModsFolder('staging', props.prep.id)} data-nav>{t('mods.prep.open')}</button>
          <span className="mods-prep-note">{t('mods.prep.uploadLater')}</span>
        </div>
      )}
    </div>
  )
}
