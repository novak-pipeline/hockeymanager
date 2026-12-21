/**
 * Role & duty picker (docs/ROLES.md): the GM sets a skater's on-ice role
 * (sniper, playmaker, shutdown D…) and duty (attack / support / defend). Used
 * on the player profile's Role & Duty card and in the Tactics line editor's
 * token menu. Each role shows how well his ratings suit it; asking a proud man
 * to step down the pecking order can start a talk (inbox) or a flat no.
 */
import { useEffect, useRef, useState } from 'react'
import type { LineRoleView } from '../../engine/career/views'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast } from './store'
import { t, type MessageKey } from '../i18n'

export const ROLE_KEYS = ['sniper', 'playmaker', 'twoWayForward', 'powerForward', 'grinder', 'enforcer',
  'offensiveDefenseman', 'puckMover', 'twoWayDefenseman', 'shutdownDefenseman'] as const
export const DUTY_KEYS = ['attack', 'support', 'defend'] as const

export const roleName = (key: string): string => t(`role.${key}` as MessageKey)
export const roleShort = (key: string): string => t(`role.short.${key}` as MessageKey)
export const dutyName = (key: string): string => t(`duty.${key}` as MessageKey)
export const fitWord = (key: string): string => t(`fit.${key}` as MessageKey)

/** Five small pips: filled = fit stars. */
export function FitPips({ stars }: { stars: number }): JSX.Element {
  const color = stars >= 5 ? 'var(--success)' : stars >= 4 ? 'var(--green, var(--success))' : stars >= 3 ? 'var(--amber, #f59e0b)' : 'var(--danger)'
  return (
    <span aria-label={`${stars}/5`} style={{ display: 'inline-flex', gap: 2, flexShrink: 0 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} style={{ width: 6, height: 6, borderRadius: 3, background: i <= stars ? color : 'rgba(139,149,166,0.3)' }} />
      ))}
    </span>
  )
}

/** Apply a change and say how he took it. */
export async function applyRoleChange(
  client: ReturnType<typeof useClient>,
  playerId: string,
  change: { role?: string | null; duty?: string | null },
): Promise<LineRoleView | undefined> {
  const res = await client.setLineRole(playerId, change as Parameters<typeof client.setLineRole>[1])
  if (res.type === 'error') { toast(res.message, 'error'); return undefined }
  if (res.type !== 'lineRole') return undefined
  if (res.message) toast(res.message, res.result === 'refuses' || res.result === 'forced' ? 'error' : 'info')
  bumpRefresh()
  return res.player.lineRole
}

/** The picker body: role list with fit, duty segmented control, the notes. */
export function RoleDutyPicker({ playerId, view, onChange }: { playerId: string; view: LineRoleView; onChange?: (v: LineRoleView | undefined) => void }): JSX.Element {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const run = async (change: { role?: string | null; duty?: string | null }): Promise<void> => {
    if (busy) return
    setBusy(true)
    try { onChange?.(await applyRoleChange(client, playerId, change)) } finally { setBusy(false) }
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <div className="muted" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{t('roles.role')}</div>
        <div className="stack" style={{ gap: 2 }}>
          {view.options.map((o) => {
            const on = o.role === view.role
            return (
              <button
                key={o.role}
                className="btn btn-ghost btn-sm"
                disabled={busy}
                onClick={() => { if (!on) void run({ role: o.natural ? null : o.role }) }}
                title={`${fitWord(o.word)}${view.refused === o.role ? ` · ${t('roles.refused', { role: roleName(o.role) })}` : ''}`}
                style={{
                  justifyContent: 'flex-start', gap: 8, padding: '3px 8px', fontSize: 12,
                  background: on ? 'rgba(var(--accent-rgb),0.18)' : 'transparent',
                  borderColor: on ? 'var(--accent)' : 'transparent', fontWeight: on ? 700 : 400,
                }}
              >
                <span style={{ flex: 1, textAlign: 'left' }}>
                  {roleName(o.role)}{o.natural ? <span className="muted" style={{ fontSize: 10 }}> · {fitWord('natural')}</span> : null}
                  {o.games ? <span className="muted" style={{ fontSize: 10 }}> · {t('roles.gamesIn', { n: o.games })}</span> : null}
                  {view.refused === o.role ? <span style={{ color: 'var(--danger)', fontSize: 10 }}> · ✕</span> : null}
                </span>
                <FitPips stars={o.stars} />
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <div className="muted" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{t('roles.duty')}</div>
        <div className="row" style={{ gap: 4 }}>
          {DUTY_KEYS.map((d) => (
            <button
              key={d}
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => { if (view.duty !== d) void run({ duty: d === 'support' ? null : d }) }}
              title={t(`duty.tip.${d}` as MessageKey)}
              style={{
                flex: 1, padding: '3px 6px', fontSize: 11,
                background: view.duty === d ? 'rgba(var(--accent-rgb),0.18)' : 'transparent',
                borderColor: view.duty === d ? 'var(--accent)' : 'var(--line)', fontWeight: view.duty === d ? 700 : 400,
              }}
            >{dutyName(d)}</button>
          ))}
        </div>
      </div>
      {view.talkPending && <div className="small" style={{ color: 'var(--amber, #f59e0b)' }}>{t('roles.talk')}</div>}
      {view.refused && !view.talkPending && <div className="small" style={{ color: 'var(--danger)' }}>{t('roles.refused', { role: roleName(view.refused) })}</div>}
    </div>
  )
}

/**
 * The ▾ menu for a Tactics line token: loads his role options on open, then
 * the same picker. Right-click on the token opens it too (see TacticsScreen).
 */
export function RoleMenu({ playerId, open, onClose }: { playerId: string; open: boolean; onClose: () => void }): JSX.Element | null {
  const client = useClient()
  const [view, setView] = useState<LineRoleView | null | undefined>(undefined)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    let live = true
    setView(undefined)
    void client.getPlayer(playerId).then((r) => { if (live) setView(r.type === 'player' ? r.player.lineRole ?? null : null) })
    return () => { live = false }
  }, [open, playerId, client])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute', top: '100%', left: 0, zIndex: 70, width: 232,
        background: 'var(--bg2)', border: '1px solid var(--accent)', borderRadius: 'var(--radius-sm)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.55)', padding: 8,
      }}
    >
      <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>{t('roles.setRole')}</div>
      {view === undefined && <div className="muted small">{t('common.loading')}</div>}
      {view === null && <div className="muted small">—</div>}
      {view && <RoleDutyPicker playerId={playerId} view={view} onChange={(v) => { if (v) setView(v) }} />}
    </div>
  )
}
