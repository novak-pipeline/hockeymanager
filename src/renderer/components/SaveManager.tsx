/**
 * SAVE MANAGER (playtest F6) — save/load as a real game does it.
 *
 * Before this, Save wrote a single hard-coded slot and Load silently opened
 * whichever file happened to be newest: you could neither keep two careers
 * nor choose between them, and nothing on screen ever told you what a save
 * contained. This shows every slot with the things you actually pick by —
 * club, season, phase, when it was written — and lets you write a new one,
 * overwrite an old one, or delete it.
 *
 * Used from two places: the title screen (load-only) and the shell's topbar
 * (the full manager). Disk access stays behind lib/saves.ts.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteCareerSave, listCareerSaves, type CareerSaveInfo } from '../lib/saves'
import { isAutosaveSlot } from '../lib/saveRecovery'
import { Icon } from './primitives'
import { Icons } from './icons'
import { fmtDate } from './format'
import { t, tMaybe, useT } from '../i18n'
import { ClubCrest, useMenuNav } from './MenuKit'
import { managedSeasonLabel } from '../../engine/shared/seasonLabel'


function sizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

function timeLabel(iso: string, mtimeMs: number): string {
  const d = iso || new Date(mtimeMs).toISOString()
  const time = /T(\d{2}:\d{2})/.exec(d)?.[1]
  return `${fmtDate(d)}${time ? ` · ${time}` : ''}`
}

/** A slot name safe for the filesystem, derived from what the GM typed. */
export function slugSlot(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return (base || 'career').slice(0, 40)
}

/**
 * The file for a NEW save: the slug plus a time stamp, so two machines sharing Steam Cloud (a desktop and a Deck)
 * never write the same file for two different saves, and a second "Leafs 2031" never replaces the first. The GM sees
 * only the name he typed (it lives in the save). Stays inside the slot pattern: letters, digits, hyphens, 40 chars.
 */
export function newSaveSlot(name: string, nowMs: number = Date.now()): string {
  return `${slugSlot(name).slice(0, 33).replace(/-+$/, '')}-${nowMs.toString(36).slice(-6)}`
}

export function SaveManager(props: {
  /** 'load' hides the write controls (there is no career to write yet). */
  mode: 'load' | 'manage'
  /** Suggested name for a new save — usually "<Club> <year>". */
  suggestedName?: string
  /** The career being played is Ironman: no new saves, no overwriting, and its own row cannot be loaded. */
  ironman?: boolean
  /** Leave Ironman for good (asks first). */
  onLeaveIronman?: () => Promise<void> | void
  busy?: boolean
  onLoad: (slot: string, label: string) => void
  onSave?: (slot: string, name: string) => Promise<void> | void
  onClose: () => void
}): JSX.Element {
  const [rows, setRows] = useState<CareerSaveInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [name, setName] = useState(props.suggestedName ?? '')
  const [working, setWorking] = useState(false)
  useT()
  const dialogRef = useRef<HTMLDivElement>(null)
  // Arrow keys walk the Load buttons (Esc is handled below).
  useMenuNav(dialogRef, { enabled: props.mode === 'load', autoFocusKey: rows?.length ?? -1 })

  const refresh = useCallback((): void => {
    void listCareerSaves()
      .then((s) => { setRows([...s].sort((a, b) => b.mtimeMs - a.mtimeMs)); setError(null) })
      .catch((err) => { setRows([]); setError(err instanceof Error ? err.message : String(err)) })
  }, [])

  useEffect(refresh, [refresh])

  // Esc closes — a dialog you can't dismiss with the keyboard reads as a bug.
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') { e.preventDefault(); props.onClose() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props])

  const write = async (slot: string, label: string): Promise<void> => {
    if (!props.onSave || working) return
    setWorking(true)
    try {
      await props.onSave(slot, label)
      refresh()
    } finally {
      setWorking(false)
    }
  }

  const busy = !!props.busy || working

  return (
    <div className="modal-backdrop" onClick={props.onClose}>
      <div className={`modal savemgr${props.mode === 'load' ? ' savemgr-load' : ''}`} ref={dialogRef} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="modal-head">
          <h2 className="modal-title">{props.mode === 'load' ? t('saves.titleLoad') : t('saves.titleManage')}</h2>
          <button className="modal-close" onClick={props.onClose} aria-label={t('common.close')}>×</button>
        </header>

        {props.ironman && (
          <div className="savemgr-new" data-testid="ironman-note">
            <span style={{ flex: 1 }}>{t('saves.ironmanHead')}</span>
            <button className="btn btn-sm" disabled={busy} onClick={() => { void Promise.resolve(props.onLeaveIronman?.()).then(refresh) }}>{t('saves.ironmanLeave')}</button>
          </div>
        )}
        {props.mode === 'manage' && !props.ironman && (
          <div className="savemgr-new">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('saves.namePlaceholder')}
              aria-label={t('saves.nameAria')}
            />
            <button
              className="btn btn-primary"
              disabled={busy || name.trim().length === 0}
              onClick={() => void write(newSaveSlot(name), name.trim())}
            >
              {t('saves.saveNew')}
            </button>
          </div>
        )}

        <div className="savemgr-list">
          {error && (
            <p className="savemgr-empty">{t('saves.unavailable', { error })}</p>
          )}
          {rows === null && !error && <p className="savemgr-empty">{t('saves.reading')}</p>}
          {rows !== null && rows.length === 0 && !error && (
            <p className="savemgr-empty">{t('saves.empty')}</p>
          )}
          {(rows ?? []).map((r, i) => (
            <div className={`savemgr-row${isAutosaveSlot(r.slot) ? ' auto' : ''}${r.damaged ? ' damaged' : ''}`} key={r.slot} data-slot={r.slot}>
              {r.teamAbbr ? (
                <ClubCrest name={r.teamName} abbr={r.teamAbbr} {...(r.teamColors ? { colors: r.teamColors } : {})} size={40} className="savemgr-crest" />
              ) : (
                <span className="savemgr-icon">
                  <Icon size={18}>{isAutosaveSlot(r.slot) ? <Icons.Bell /> : <Icons.History />}</Icon>
                </span>
              )}
              <span className="savemgr-id">
                <span className="savemgr-name">
                  {r.saveName}
                  {isAutosaveSlot(r.slot) && <span className="savemgr-tag">{t('saves.auto')}</span>}
                  {r.ironman && <span className="savemgr-tag">{t('saves.ironman')}</span>}
                  {r.damaged && <span className="savemgr-tag bad">{t('saves.damaged')}</span>}
                </span>
                <span className="savemgr-meta">
                  {r.damaged ? t('saves.damagedMeta') : <>{r.teamName} · {r.gameDateISO ? <b className="savemgr-gamedate" data-testid="save-game-date">{fmtDate(r.gameDateISO)} · </b> : null}{managedSeasonLabel(r.year, r.phase)} · {tMaybe(`phase.${r.phase}`, r.phase)}</>}
                </span>
                <span className="savemgr-meta dim">
                  {timeLabel(r.savedAt, r.mtimeMs)} · {sizeLabel(r.sizeBytes)}
                  {r.startedOn && <> · {t('saves.startedOn', { rules: r.startedOn.rulesEdition, version: r.startedOn.gameVersion })}</>}
                </span>
              </span>
              <span className="savemgr-actions">
                <button
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => props.onLoad(r.slot, r.saveName)}
                  data-nav
                  {...(i === 0 ? { 'data-nav-default': true } : {})}
                >
                  {t('common.load')}
                </button>
                {props.mode === 'manage' && !props.ironman && !r.ironman && !isAutosaveSlot(r.slot) && (
                  <button
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => void write(r.slot, r.saveName)}
                    title={t('saves.overwriteTitle')}
                  >
                    {t('saves.overwrite')}
                  </button>
                )}
                {confirmDelete === r.slot ? (
                  <button
                    className="btn btn-sm danger"
                    disabled={busy}
                    onClick={() => {
                      void deleteCareerSave(r.slot).then(() => { setConfirmDelete(null); refresh() })
                    }}
                  >
                    {t('saves.deleteConfirm')}
                  </button>
                ) : (
                  <button
                    className="btn btn-sm btn-ghost"
                    disabled={busy}
                    onClick={() => setConfirmDelete(r.slot)}
                    title={t('saves.deleteTitle')}
                  >
                    {t('common.delete')}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>

        {!props.ironman && <footer className="savemgr-foot">
          {t('saves.foot')}
        </footer>}
      </div>
    </div>
  )
}
