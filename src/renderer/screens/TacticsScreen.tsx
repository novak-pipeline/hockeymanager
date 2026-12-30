import { Fragment, useState, useRef, useEffect, useCallback } from 'react'
import { ShootoutCard } from './ShootoutCard'
import { askText } from '../components/ChoiceDialog'
import { OverallStars } from '../components/Stars'
import type { TacticsView, LinesUpdate } from '../../worker/protocol'
import type { SquadView, StaffMeetingSummaryView } from '../../worker/protocol'
import type {
  LinesView,
  LineSlotView,
  LineSynergyView,
  PlayerBadge,
  SquadRowView,
} from '../../engine/career/views'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { toast } from '../components/store'
import { moraleColor, moraleWord, rosterFitWord } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { Dropdown } from '../components/Dropdown'
import { systemFitColor, systemFitLine, systemFitWord } from '../lib/systemFit'
import { PlayerFace } from '../components/PlayerFace'
import { PlayerLink } from '../components/NavContext'
import { CoachRules } from '../components/CoachRules'
import { CoachWhy } from '../components/CoachWhy'
import { t, tMaybe } from '../i18n'
import { goalieMindColor, goalieMindWhy } from '../lib/soulText'
import { RoleMenu, roleName, roleShort } from '../components/RolePicker'

/* ── helpers ── */

function linesViewToUpdate(lines: LinesView): LinesUpdate {
  return {
    shootoutOrder: lines.shootoutOrder ?? [],
    forwards: lines.forwards.map((line) => line.map((s) => s.player?.playerId ?? '')),
    defensePairs: lines.defensePairs.map((pair) => pair.map((s) => s.player?.playerId ?? '')),
    goalies: lines.goalies.map((s) => s.player?.playerId ?? ''),
    powerPlayUnits: lines.powerPlayUnits.map((unit) => unit.map((s) => s.player?.playerId ?? '')),
    penaltyKillUnits: lines.penaltyKillUnits.map((unit) => unit.map((s) => s.player?.playerId ?? '')),
  }
}

function deepCloneLines(lines: LinesView): LinesView {
  return JSON.parse(JSON.stringify(lines)) as LinesView
}

/* ── Drag-and-drop types ── */

/** Identifies a slot on the board. */
type SlotAddr =
  | { kind: 'slot'; section: Section; lineIdx: number; slotIdx: number }
  | { kind: 'scratch'; playerId: string }

type Section = 'forwards' | 'defense' | 'goalies' | 'pp' | 'pk'

/** JSON-serialisable payload carried via dataTransfer. */
interface DragPayload {
  src: SlotAddr
  playerId: string
  /** Set when dragged from the depth-chart list: locate the player wherever he is. */
  fromRoster?: boolean
}

/* ── Mutation helpers (pure) ── */

/** Return the slot array for a given section within a draft clone. */
function getSectionSlots(l: LinesView, section: Section): LineSlotView[][] {
  if (section === 'forwards') return l.forwards
  if (section === 'defense') return l.defensePairs
  if (section === 'pp') return l.powerPlayUnits
  if (section === 'pk') return l.penaltyKillUnits
  // goalies: wrap in [[...]] for uniform handling
  return [l.goalies]
}

/** Get the PlayerBadge at a slot address (from draft lines). */
function getAtAddr(l: LinesView, addr: SlotAddr): PlayerBadge | null {
  if (addr.kind === 'scratch') {
    return l.scratches.find((p) => p.playerId === addr.playerId) ?? null
  }
  const { section, lineIdx, slotIdx } = addr
  const rows = getSectionSlots(l, section)
  return rows[lineIdx]?.[slotIdx]?.player ?? null
}

/** Set the player at a slot address. */
function setAtAddr(l: LinesView, addr: SlotAddr, player: PlayerBadge | null): void {
  if (addr.kind === 'scratch') return // scratches are managed as a list, not by addr
  const { section, lineIdx, slotIdx } = addr
  if (section === 'goalies') {
    const slot = l.goalies[lineIdx]
    if (slot) slot.player = player
  } else {
    const rows = getSectionSlots(l, section)
    const slot = rows[lineIdx]?.[slotIdx]
    if (slot) slot.player = player
  }
}

/** Remove a player from scratches list. Returns true if found. */
function removeFromScratches(l: LinesView, playerId: string): boolean {
  const idx = l.scratches.findIndex((p) => p.playerId === playerId)
  if (idx === -1) return false
  l.scratches.splice(idx, 1)
  return true
}

/** Add a player to scratches list (dedup). */
function addToScratches(l: LinesView, player: PlayerBadge): void {
  if (!l.scratches.some((p) => p.playerId === player.playerId)) {
    l.scratches.push(player)
  }
}

/**
 * Apply a DnD move inside the draft lines.
 *
 * Rules:
 * - slot → empty slot: move
 * - slot → occupied slot: swap
 * - slot → scratches: bench (player goes to scratches, slot becomes empty)
 * - scratch → slot: place (if slot occupied, displaced player goes to scratches)
 * - scratch → scratch: no-op
 */
function applyDrop(l: LinesView, src: SlotAddr, dst: SlotAddr, draggedPlayer: PlayerBadge): void {
  if (src.kind === 'scratch' && dst.kind === 'scratch') return // no-op

  if (src.kind === 'slot' && dst.kind === 'scratch') {
    setAtAddr(l, src, null)
    addToScratches(l, draggedPlayer)
    return
  }

  if (src.kind === 'scratch' && dst.kind === 'slot') {
    const displaced = getAtAddr(l, dst)
    removeFromScratches(l, draggedPlayer.playerId)
    setAtAddr(l, dst, draggedPlayer)
    if (displaced) addToScratches(l, displaced)
    return
  }

  if (src.kind === 'slot' && dst.kind === 'slot') {
    const dstPlayer = getAtAddr(l, dst)
    setAtAddr(l, src, dstPlayer) // may be null (move) or another player (swap)
    setAtAddr(l, dst, draggedPlayer)
  }
}

/* ── Synergy → colour/word (green / yellow / red) ── */

function synergyColor(score: number): string {
  if (score >= 70) return 'var(--success)'
  if (score >= 50) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}
function synergyWord(score: number): string {
  if (score >= 70) return t('chem.strong')
  if (score >= 50) return t('chem.workable')
  return t('chem.poor')
}

/** docs/ROLES.md: the one plain line that says why a line reads the way it does. */
function synergyWhy(s: LineSynergyView): string | null {
  if (!s.why) return null
  return tMaybe(`chem.${s.why.key}`, s.why.text, s.why.vars)
}

/* ── Star rating (0–5, half-steps) on the canonical NHL-calibrated scale ── */
function StarRating({ value }: { value: number }): JSX.Element {
  return <OverallStars value={value} size={11} />
}

/**
 * What his shot side means in this slot (Max 2026-12-21, work queue M). A forward
 * on the off wing (a left shot on the right) is not a fault: many prefer it, with the
 * stick to the middle for one-timers and cutting to the net, so the note is neutral.
 * Only a defenceman on his off side gets an amber note, and as a trade-off. Matches
 * the engine's seatByHand convention (lineup.ts): left shots seat left by default.
 * The sims carry no off-wing penalty; the agent sim plays forehand/backhand geometry
 * both ways. Handedness absent (older views) = no note.
 */
function handNote(slot: string, handedness?: 'L' | 'R'): { text: string; tone: 'neutral' | 'tradeoff' } | null {
  if (!handedness) return null
  const s = slot.toUpperCase()
  if (s === 'RW' && handedness === 'L') return { text: 'Left shot on the right wing: one-timer side, forehand to the middle', tone: 'neutral' }
  if (s === 'LW' && handedness === 'R') return { text: 'Right shot on the left wing: one-timer side, forehand to the middle', tone: 'neutral' }
  if (s === 'LD' && handedness === 'R') return { text: 'Right shot on the left side: one-timers from the point, but rims on the wall come to his backhand', tone: 'tradeoff' }
  if (s === 'RD' && handedness === 'L') return { text: 'Left shot on the right side: one-timers from the point, but rims on the wall come to his backhand', tone: 'tradeoff' }
  return null
}

/* ── Player picker modal (for assigning into an empty slot / search) ── */
interface PickerProps {
  slot: string
  current: PlayerBadge | null
  roster: PlayerBadge[]
  onSelect: (p: PlayerBadge | null) => void
  onClose: () => void
}

function PlayerPicker({ slot, current, roster, onSelect, onClose }: PickerProps): JSX.Element {
  const [search, setSearch] = useState('')
  const filtered = roster.filter((p) =>
    !search.trim() || p.name.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 40,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        className="panel"
        style={{ width: 380, maxHeight: '70vh', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between">
          <span style={{ fontWeight: 700 }}>Pick {slot}</span>
          <button className="btn btn-ghost" onClick={onClose} style={{ padding: '2px 8px' }}>✕</button>
        </div>
        <input
          className="input"
          placeholder="Search…"
          value={search}
          autoFocus
          onChange={(e) => setSearch(e.target.value)}
        />
        <div style={{ overflowY: 'auto', flex: 1 }}>
          {current && (
            <button
              className="btn btn-ghost"
              style={{ width: '100%', textAlign: 'left', marginBottom: 'var(--sp-1)' }}
              onClick={() => { onSelect(null); onClose() }}
            >
              <span className="muted small">Clear slot</span>
            </button>
          )}
          {filtered.map((p) => (
            <button
              key={p.playerId}
              className="btn btn-ghost"
              style={{
                width: '100%', textAlign: 'left', justifyContent: 'flex-start',
                background: current?.playerId === p.playerId ? 'rgba(var(--accent-rgb),0.14)' : undefined,
                borderColor: current?.playerId === p.playerId ? 'var(--accent)' : undefined,
                gap: 'var(--sp-3)', marginBottom: 2,
              }}
              onClick={() => { onSelect(p); onClose() }}
            >
              <PlayerFace faceId={p.faceId} name={p.name} size={22} />
              <span className="muted small" style={{ width: 28, textAlign: 'right' }}>{p.position}</span>
              <span style={{ flex: 1 }}>{p.name}</span>
              <StarRating value={p.overall} />
              <span className="muted small">{p.age}y</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="muted small" style={{ padding: '12px 8px' }}>No players found.</div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── Depth-chart dropdown (per-position quick swap) ── */

interface DepthDropdownProps {
  current: PlayerBadge | null
  roster: PlayerBadge[]
  onSelect: (p: PlayerBadge) => void
}

function DepthDropdown({ current, roster, onSelect }: DepthDropdownProps): JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent): void {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        className="btn btn-ghost btn-sm"
        style={{
          padding: '1px 4px', fontSize: 10, lineHeight: 1,
          color: 'var(--muted)', borderColor: 'transparent', minWidth: 0,
        }}
        title="Quick depth swap"
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }}
      >
        ▾
      </button>
      {open && (
        <div
          style={{
            position: 'absolute', top: '100%', left: 0, zIndex: 60,
            minWidth: 220, maxHeight: 260, overflowY: 'auto',
            background: 'var(--bg2)', border: '1px solid var(--accent)',
            borderRadius: 'var(--radius-sm)', boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
            padding: '4px 0',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {roster.map((p) => (
            <button
              key={p.playerId}
              className="btn btn-ghost"
              style={{
                width: '100%', justifyContent: 'flex-start', gap: 6, padding: '4px 10px',
                fontSize: 12, borderRadius: 0, borderColor: 'transparent',
                background: current?.playerId === p.playerId ? 'rgba(var(--accent-rgb),0.18)' : 'transparent',
                fontWeight: current?.playerId === p.playerId ? 600 : 400,
              }}
              onClick={() => { onSelect(p); setOpen(false) }}
            >
              <PlayerFace faceId={p.faceId} name={p.name} size={18} />
              <span className="muted" style={{ fontSize: 10, width: 24, flexShrink: 0 }}>{p.position}</span>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <StarRating value={p.overall} />
            </button>
          ))}
          {roster.length === 0 && (
            <div className="muted small" style={{ padding: '8px 10px' }}>No players available.</div>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Rink backdrop (decorative SVG, stretches to fill its container) ── */

function RinkBackdrop(): JSX.Element {
  return (
    <svg
      viewBox="0 0 1000 600"
      preserveAspectRatio="none"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.4 }}
      aria-hidden
    >
      <defs>
        <linearGradient id="ice" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(120,170,225,0.12)" />
          <stop offset="55%" stopColor="rgba(120,170,225,0.05)" />
          <stop offset="100%" stopColor="rgba(120,170,225,0.10)" />
        </linearGradient>
      </defs>
      {/* ice sheet */}
      <rect x="6" y="6" width="988" height="588" rx="96" fill="url(#ice)" stroke="rgba(150,170,200,0.28)" strokeWidth="2" />
      {/* zone lines run horizontally across the sheet (blue lines + centre red) */}
      <rect x="6" y="208" width="988" height="4" fill="rgba(60,120,230,0.32)" />
      <rect x="6" y="388" width="988" height="4" fill="rgba(60,120,230,0.32)" />
      <rect x="6" y="298" width="988" height="4" fill="rgba(220,60,60,0.3)" />
      {/* centre faceoff circle + dot */}
      <circle cx="500" cy="300" r="64" fill="none" stroke="rgba(60,120,230,0.28)" strokeWidth="2" />
      <circle cx="500" cy="300" r="5" fill="rgba(220,60,60,0.4)" />
      {/* zone faceoff circles (texture only) */}
      {[300, 700].map((x) =>
        [110, 490].map((y) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="34" fill="none" stroke="rgba(220,60,60,0.2)" strokeWidth="2" />
        ))
      )}
    </svg>
  )
}

/* ── Synergy connector between two adjacent linemates ── */

function Connector({ synergy }: { synergy: LineSynergyView | null }): JSX.Element {
  const color = synergy ? synergyColor(synergy.score) : 'rgba(139,149,166,0.35)'
  const title = synergy
    ? `${synergyWord(synergy.score)} — ${synergy.score}/100\n${synergyWhy(synergy) ?? ''}\n\n${synergy.notes.join('\n')}`
    : undefined
  return (
    <div
      title={title}
      style={{
        flex: '1 1 auto', minWidth: 'clamp(6px, 4vw - 48px, 18px)', alignSelf: 'center', height: 4, borderRadius: 2,
        background: color,
        boxShadow: synergy ? `0 0 6px ${color}` : 'none',
      }}
    />
  )
}

/* ── Rink token (DnD-aware): face + name(link→profile) + stars + depth dropdown ── */

interface RinkTokenProps {
  slotDef: LineSlotView
  addr: SlotAddr & { kind: 'slot' }
  roster: PlayerBadge[]
  dragOver: boolean
  onOpenPicker: () => void
  onDragStart: (addr: SlotAddr & { kind: 'slot' }) => void
  onDragOver: (addr: SlotAddr & { kind: 'slot' }) => void
  onDragLeave: () => void
  onDrop: (dst: SlotAddr & { kind: 'slot' }) => void
  onDepthSelect: (addr: SlotAddr & { kind: 'slot' }, player: PlayerBadge) => void
}

function RinkToken({
  slotDef, addr, roster, dragOver,
  onOpenPicker, onDragStart, onDragOver, onDragLeave, onDrop, onDepthSelect,
}: RinkTokenProps): JSX.Element {
  const p = slotDef.player
  const [roleOpen, setRoleOpen] = useState(false)
  const closeRole = useCallback(() => setRoleOpen(false), [])
  const skater = p !== null && p.position !== 'G'

  return (
    <div
      className="rink-token"
      draggable={p !== null}
      onContextMenu={(e) => { if (skater) { e.preventDefault(); setRoleOpen(true) } }}
      onDragStart={(e) => {
        if (!p) return
        const payload: DragPayload = { src: addr, playerId: p.playerId }
        e.dataTransfer.setData('application/x-lineup-slot', JSON.stringify(payload))
        e.dataTransfer.effectAllowed = 'move'
        onDragStart(addr)
      }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; onDragOver(addr) }}
      onDragLeave={onDragLeave}
      onDrop={(e) => { e.preventDefault(); onDrop(addr) }}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
        minWidth: 118, padding: '6px 7px', gap: 2,
        background: dragOver
          ? 'rgba(var(--accent-rgb),0.22)'
          : p ? 'rgba(20,26,38,0.82)' : 'rgba(20,26,38,0.45)',
        border: dragOver
          ? '1px solid var(--accent)'
          : p ? '1px solid var(--line)' : '1px dashed rgba(139,149,166,0.4)',
        borderRadius: 'var(--radius-sm)',
        cursor: p ? 'grab' : 'default',
        // No backdrop-filter: it made every token its own stacking context, so a
        // token's open depth picker was painted UNDER the next tokens (QA: the
        // picker's rows could not be clicked through a neighbour's face avatar).
        transition: 'background 0.1s, border-color 0.1s',
        userSelect: 'none',
        position: 'relative',
      }}
    >
      {skater && <RoleMenu playerId={p.playerId} open={roleOpen} onClose={closeRole} />}
      {/* slot label + depth caret */}
      <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 4 }}>
        <span className="muted" style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 }}>
          {slotDef.slot}
        </span>
        <DepthDropdown current={p ?? null} roster={roster} onSelect={(chosen) => onDepthSelect(addr, chosen)} />
      </div>

      {p ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
          <PlayerFace faceId={p.faceId} name={p.name} size={24} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4, maxWidth: 'var(--slot-name-max, clamp(84px, 6.9vw, 110px))' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <PlayerLink playerId={p.playerId} name={p.name} />
              </span>
              {(() => {
                const note = handNote(slotDef.slot, p.handedness)
                return note ? <span title={note.text} data-hand-note={note.tone} style={{ color: note.tone === 'tradeoff' ? 'var(--amber, #f59e0b)' : 'var(--muted)', fontSize: 11, flexShrink: 0 }}>↔</span> : null
              })()}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <StarRating value={p.overall} />
              {skater && p.archetype && (
                <button
                  className="chip"
                  onClick={(e) => { e.stopPropagation(); setRoleOpen((o) => !o) }}
                  title={`${roleName(p.archetype.role ?? p.archetype.key)} — ${t('roles.setRole')}`}
                  style={{
                    fontSize: 9, padding: '0 4px', lineHeight: '14px', cursor: 'pointer', border: '1px solid var(--line)',
                    color: p.archetype.role ? 'var(--accent)' : 'var(--muted)', background: 'transparent',
                  }}
                >
                  {roleShort(p.archetype.role ?? p.archetype.key)}
                  {' ▾'}
                </button>
              )}
            </div>
            {slotDef.systemFit && (
              <div data-system-fit={slotDef.systemFit.tier} title={`${t('sysfit.title')}: ${systemFitWord(slotDef.systemFit)}. ${systemFitLine(slotDef.systemFit)}`}
                style={{ fontSize: 10, lineHeight: 1.2, fontWeight: 600, color: systemFitColor(slotDef.systemFit.tier), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{t('sysfit.title')}: </span>{systemFitWord(slotDef.systemFit)}
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          className="btn btn-ghost btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px', borderColor: 'transparent' }}
          onClick={onOpenPicker}
          title={`${slotDef.slot} — click to assign a player`}
        >
          <span style={{
            width: 24, height: 24, borderRadius: '50%', border: '1px dashed rgba(139,149,166,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <span className="muted" style={{ fontSize: 10 }}>+</span>
          </span>
          <span className="muted" style={{ fontSize: 11 }}>Click to assign</span>
        </button>
      )}
    </div>
  )
}

/* ── A line / pair row: tokens joined by colour-coded synergy connectors ── */

interface TokenRowProps {
  slots: LineSlotView[]
  section: Section
  lineIdx: number
  label: string
  roster: PlayerBadge[]
  synergy: LineSynergyView | null
  dragOverAddr: SlotAddr | null
  onOpenPicker: (lineIdx: number, slotIdx: number) => void
  onDragStart: (addr: SlotAddr & { kind: 'slot' }) => void
  onDragOver: (addr: SlotAddr) => void
  onDragLeave: () => void
  onDrop: (dst: SlotAddr) => void
  onDepthSelect: (addr: SlotAddr & { kind: 'slot' }, player: PlayerBadge) => void
  /** Centre the tokens (defence pairs / goalies) instead of spanning the full width. */
  centered?: boolean
  /** Pack tokens together with no stretched chemistry connector (goalies, special teams). */
  packed?: boolean
}

function TokenRow({
  slots, section, lineIdx, label, roster, synergy, dragOverAddr,
  onOpenPicker, onDragStart, onDragOver, onDragLeave, onDrop, onDepthSelect, centered, packed,
}: TokenRowProps): JSX.Element {
  function isOver(si: number): boolean {
    const a = dragOverAddr
    if (!a || a.kind !== 'slot') return false
    return a.section === section && a.lineIdx === lineIdx && a.slotIdx === si
  }
  // Packed rows (goalies, special-teams units) are NOT chemistry lines, so the
  // tokens simply sit together with a small gap — no stretched connector.
  const inner: React.CSSProperties = packed
    ? { display: 'flex', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 0, padding: '0 8px', justifyContent: centered ? 'center' : 'flex-start' }
    : { display: 'flex', alignItems: 'stretch', flex: 1, minWidth: 0, padding: '0 4px', ...(centered ? { maxWidth: 560, margin: '0 auto' } : {}) }
  return (
    <div className="row" style={{ gap: 0, alignItems: 'stretch', width: '100%' }}>
      <span className="muted small" style={{ width: 22, textAlign: 'right', alignSelf: 'center', flexShrink: 0 }}>
        {label}
      </span>
      <div style={inner}>
        {slots.map((slot, si) => {
          const addr: SlotAddr & { kind: 'slot' } = { kind: 'slot', section, lineIdx, slotIdx: si }
          return (
            <Fragment key={si}>
              {!packed && si > 0 && <Connector synergy={synergy} />}
              <RinkToken
                slotDef={slot}
                addr={addr}
                roster={roster}
                dragOver={isOver(si)}
                onOpenPicker={() => onOpenPicker(lineIdx, si)}
                onDragStart={onDragStart}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={() => onDrop(addr)}
                onDepthSelect={onDepthSelect}
              />
            </Fragment>
          )
        })}
      </div>
      {synergy && !packed && (
        <span
          className="small"
          style={{ alignSelf: 'center', width: 'clamp(56px, 14vw - 136px, 116px)', flexShrink: 0, color: synergyColor(synergy.score), fontWeight: 600, fontSize: 11, lineHeight: 1.25 }}
          title={synergy.notes.join('\n')}
        >
          {synergyWord(synergy.score)}
          {synergyWhy(synergy) && (
            <span className="muted" style={{ display: 'block', fontWeight: 400, fontSize: 10, lineHeight: 1.25, marginTop: 2 }}>{synergyWhy(synergy)}</span>
          )}
        </span>
      )}
    </div>
  )
}

/* ── Right-side depth chart (live morale / condition / form) ── */

function CondPip({ value }: { value: number }): JSX.Element {
  const v = Math.round(value)
  const color = value >= 85 ? 'var(--success)' : value >= 65 ? 'var(--amber, #f59e0b)' : 'var(--danger)'
  const label = value >= 85 ? 'peak' : value >= 65 ? 'good' : 'fatigued'
  return (
    <span
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
      title={`Condition ${v}/100 — ${label}`}
    >
      <span className="tac-cond" style={{ height: 5, borderRadius: 3, background: 'var(--bg0)', overflow: 'hidden', display: 'inline-block' }}>
        <span style={{ display: 'block', width: `${Math.max(0, Math.min(100, value))}%`, height: '100%', background: color }} />
      </span>
      <span className="muted" style={{ fontSize: 10, minWidth: 18, textAlign: 'right' }}>{v}</span>
    </span>
  )
}

function FormArrow({ value }: { value: number }): JSX.Element {
  if (value > 1.5) return <span style={{ color: 'var(--success)' }} title="In form">▲</span>
  if (value < -1.5) return <span style={{ color: 'var(--danger)' }} title="Out of form">▼</span>
  return <span className="muted" title="Steady">▬</span>
}

type DepthSortKey = 'name' | 'positions' | 'lineLabel' | 'overall' | 'condition' | 'form' | 'morale'

function depthVal(r: SquadRowView, key: DepthSortKey): number | string {
  switch (key) {
    case 'name': return r.name
    case 'positions': return r.positions
    case 'lineLabel': return r.lineLabel
    case 'overall': return r.overall
    case 'condition': return r.condition
    case 'form': return r.form
    case 'morale': return r.morale
  }
}

function DepthChart({ squad, onRosterDragStart }: {
  squad: SquadView | null
  onRosterDragStart: (playerId: string) => void
}): JSX.Element {
  const [sort, setSort] = useState<{ key: DepthSortKey; dir: 1 | -1 }>({ key: 'overall', dir: -1 })

  if (!squad) {
    return <Panel title="Depth Chart"><div className="muted small">Loading roster…</div></Panel>
  }
  const groups: Array<{ label: string; rows: SquadRowView[] }> = [
    { label: 'Forwards', rows: squad.rows.filter((r) => r.position !== 'D' && r.position !== 'G') },
    { label: 'Defence', rows: squad.rows.filter((r) => r.position === 'D') },
    { label: 'Goalies', rows: squad.rows.filter((r) => r.position === 'G') },
  ]
  const cmp = (a: SquadRowView, b: SquadRowView): number => {
    const av = depthVal(a, sort.key)
    const bv = depthVal(b, sort.key)
    const d = typeof av === 'string' ? av.localeCompare(bv as string) : av - (bv as number)
    return d * sort.dir || b.overall - a.overall
  }
  for (const g of groups) g.rows.sort(cmp)

  // Numeric columns default to descending (best first); text columns to ascending.
  function clickHeader(key: DepthSortKey): void {
    setSort((s) => (s.key === key ? { key, dir: (s.dir === 1 ? -1 : 1) } : { key, dir: key === 'name' || key === 'positions' || key === 'lineLabel' ? 1 : -1 }))
  }
  const arrow = (key: DepthSortKey): string => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '')
  const HEADERS: Array<[DepthSortKey, string]> = [
    ['name', 'Player'], ['positions', 'Pos'], ['lineLabel', 'Line'],
    ['overall', 'Ability'], ['condition', 'Cond'], ['form', 'Form'], ['morale', 'Morale'],
  ]

  return (
    <Panel title="Depth Chart" className="tac-depth-panel">
      <div className="muted small" style={{ marginBottom: 'var(--sp-2)' }}>
        Click a column to sort · drag a name onto the board to slot him in · click a name for the profile.
      </div>
      <div className="table-wrap">
        <table className="table tac-depth">
          <thead>
            <tr>
              {HEADERS.map(([key, label]) => (
                <th
                  key={key}
                  // `sortable` is what scripts/dev/ui-audit.mjs presses: this
                  // header has always sorted, but without the class nothing
                  // automated ever checked that it still does.
                  className="sortable"
                  onClick={() => clickHeader(key)}
                  style={{ userSelect: 'none', color: sort.key === key ? 'var(--accent)' : undefined }}
                  title={`Sort by ${label}`}
                >
                  {label}{arrow(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) =>
              g.rows.length === 0 ? null : (
                <>
                  <tr key={`hdr-${g.label}`} style={{ background: 'var(--surface-raised)' }}>
                    <td colSpan={7} style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--muted)', padding: '5px 8px' }}>
                      {g.label}
                    </td>
                  </tr>
                  {g.rows.map((r) => {
                    const natural = r.positions.split(',')[0]?.trim() ?? ''
                    const extras = r.positions.split(',').slice(1).map((s) => s.trim()).filter(Boolean)
                    return (
                    <tr
                      key={r.playerId}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-lineup-slot', JSON.stringify({ fromRoster: true, playerId: r.playerId }))
                        e.dataTransfer.effectAllowed = 'move'
                        onRosterDragStart(r.playerId)
                      }}
                      className={r.injury ? 'is-out' : undefined}
                      style={{ cursor: 'grab' }}
                      title={`${r.name} — drag onto the board to slot him in`}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <PlayerFace faceId={r.faceId} name={r.name} size={20} />
                          <div style={{ minWidth: 0 }}>
                            <PlayerLink playerId={r.playerId} name={r.name} />
                            {r.archetype && !r.systemSpecialty && (
                              <div className="muted" style={{ fontSize: 10, lineHeight: 1.1 }}>{r.archetype.label}</div>
                            )}
                            {r.systemSpecialty && (
                              <div style={{ fontSize: 10, lineHeight: 1.1, color: 'var(--success)' }} title={`${r.systemSpecialty.label}: ${r.systemSpecialty.does}${r.systemFit ? `\n${t('sysfit.title')}: ${systemFitWord(r.systemFit)}. ${systemFitLine(r.systemFit)}` : ''}`}>
                                {r.systemSpecialty.label}
                              </div>
                            )}
                          </div>
                          {r.injury && <span title="Injured" style={{ color: 'var(--danger)', fontSize: 11 }}>＋</span>}
                        </div>
                      </td>
                      <td title={`Can play: ${r.positions}`} style={{ whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 600 }}>{natural}</span>
                        {extras.length > 0 && (
                          <span className="muted" style={{ fontSize: 10 }}> /{extras.join('/')}</span>
                        )}
                      </td>
                      <td><span className="chip" style={{ fontSize: 10 }}>{r.lineLabel}</span></td>
                      <td><StarRating value={r.overall} /></td>
                      <td><CondPip value={r.condition} /></td>
                      <td style={{ textAlign: 'center' }}><FormArrow value={r.form} /></td>
                      <td style={{ color: moraleColor(r.morale), fontWeight: 600 }}>{moraleWord(r.morale)}</td>
                    </tr>
                    )
                  })}
                </>
              )
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

/* ── Coach system bar with hover info ── */

function SystemInfoBar({ summary }: { summary: StaffMeetingSummaryView }): JSX.Element {
  const [open, setOpen] = useState(false)
  const fitC = summary.rosterFit >= 66 ? 'var(--success)' : summary.rosterFit >= 55 ? 'var(--amber, #f59e0b)' : 'var(--danger)'
  const phases: Array<[string, string]> = [
    ['Forecheck', summary.forecheckName],
    ['Breakout', summary.breakoutName],
    ['Neutral zone', summary.nzName],
    ['D-zone', summary.dZoneName],
    ['Power play', summary.ppName],
    ['Penalty kill', summary.pkName],
    ['Pace', summary.paceName],
  ]
  return (
    <div
      style={{ position: 'relative' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div
        className="row"
        style={{
          gap: 12, alignItems: 'center', flexWrap: 'wrap', cursor: 'help',
          padding: '8px 12px', background: 'var(--bg2)', border: '1px solid var(--line)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        <span className="muted small" style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {summary.coachName}’s system
        </span>
        <span style={{ fontWeight: 700, color: 'var(--accent)' }}>{summary.systemLabel}</span>
        <span style={{ color: 'var(--accent)', fontSize: 11 }}>ⓘ</span>
        <span className="muted small">
          {summary.forecheckName} · {summary.dZoneName} D-zone · {summary.paceName}
        </span>
        {summary.built && (
          <span className="small" style={{ color: summary.built.level === 'built' ? 'var(--success)' : summary.built.level === 'partly' ? 'var(--amber, #f59e0b)' : 'var(--muted)' }}
            title="This system needs the whole lineup. When most of the men suit it, everybody in it plays better; with a few, it costs a little.">
            {t(`sysfit.built.${summary.built.level}`)} ({t('sysfit.built.count', { fits: summary.built.fits, of: summary.built.of })})
          </span>
        )}
        <span className="small" style={{ marginLeft: 'auto', color: 'var(--muted)' }} title={`Roster fit ${summary.rosterFit}/100`}>
          roster fit <strong style={{ color: fitC }}>{rosterFitWord(summary.rosterFit)}</strong>
        </span>
      </div>

      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
            width: 'min(460px, 90vw)', background: 'var(--bg1)', border: '1px solid var(--accent)',
            borderRadius: 'var(--radius)', boxShadow: '0 12px 32px rgba(0,0,0,0.5)', padding: 'var(--sp-4)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--accent)', marginBottom: 4 }}>
            {summary.systemLabel}
          </div>
          <div className="small" style={{ lineHeight: 1.5, marginBottom: 6 }}>{summary.systemBlurb}</div>
          <div className="small" style={{ lineHeight: 1.5, marginBottom: 'var(--sp-3)' }}>
            <span style={{ color: 'var(--success)', fontWeight: 600 }}>Favours: </span>
            <span className="muted">{summary.systemFavors}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', fontSize: 12 }}>
            {phases.map(([k, v]) => (
              <Fragment key={k}>
                <span className="muted">{k}</span>
                <span style={{ fontWeight: 600 }}>{v}</span>
              </Fragment>
            ))}
          </div>
          <div className="small" style={{ lineHeight: 1.5, marginTop: 'var(--sp-3)' }}>{t('tactics.scorePlan')}</div>
          <div className="muted" style={{ fontSize: 10, marginTop: 'var(--sp-3)' }}>
            Your coach owns the system — influence it in Front Office → Staff Meeting, or change coaches in Staff → Job Market.
          </div>
        </div>
      )}
    </div>
  )
}

/* ── #154: the assistant coach's read on the board ── */

/**
 * The bench boss's opinion of your line-up.
 *
 * Underneath this is the lever audit (#154, docs/LEVER-AUDIT.md), which prices
 * every deployment decision in standings points measured over 40,000 simulated
 * games. That measurement is real and it still drives what is said here — but
 * playtest 2026-08-26 §F2 caught the engine's own units leaking onto the screen
 * as *"What this board is worth ≈ 4.3 pts on the table"*, next to a footnote
 * about the simulation that produced it. A GM standing at a whiteboard is not
 * handed a regression coefficient; he is told, by the man who runs the bench,
 * that his second power-play unit is a waste of two minutes.
 *
 * So the numbers stay in the model and the words come out of the coach. The
 * information a GM can act on — WHICH lever is being wasted, and roughly how
 * much it matters — is fully preserved; the false precision is not.
 */

/** How loudly the coach complains about one lever. Bands, never decimals. */
function leverGripe(pointsLost: number): 'fine' | 'minor' | 'real' | 'bad' {
  if (pointsLost < 0.5) return 'fine'
  if (pointsLost < 1.5) return 'minor'
  if (pointsLost < 3) return 'real'
  return 'bad'
}

const GRIPE_STYLE: Record<'fine' | 'minor' | 'real' | 'bad', { mark: string; color: string }> = {
  fine:  { mark: 'Happy',        color: 'var(--success)' },
  minor: { mark: 'Would tweak',  color: 'var(--text)' },
  real:  { mark: 'Wants a change', color: 'var(--amber, #f59e0b)' },
  bad:   { mark: 'Unhappy',      color: 'var(--danger)' },
}

function LeverReceiptBar({ receipts }: { receipts: NonNullable<TacticsView['receipts']> }): JSX.Element {
  const [open, setOpen] = useState(false)
  const { deployment: d, powerPlay: pp, penaltyKill: pk, goalie: g, condition: c } = receipts
  const total = receipts.totalPointsLost

  const verdict =
    total < 2 ? { text: 'He would not change a thing', color: 'var(--success)' }
    : total < 5 ? { text: 'He would move one or two men', color: 'var(--text)' }
    : total < 10 ? { text: 'He thinks you are leaving results out there', color: 'var(--amber, #f59e0b)' }
    : { text: 'He thinks this board is costing you games', color: 'var(--danger)' }

  /**
   * Each lever in the coach's own words. The sentence is chosen from the SAME
   * band as the verdict beside it — key them off different thresholds and you
   * get rows like "The mood is good · Unhappy", which is how a UI stops being
   * believed.
   */
  const say = (
    lost: number,
    words: Record<'fine' | 'minor' | 'real' | 'bad', string>,
  ): string => words[leverGripe(lost)]

  const rows: Array<{ label: string; said: string; lost: number }> = [
    {
      label: 'Line order',
      said: say(d.pointsLost, {
        fine: 'The minutes are going to the right men.',
        minor: 'One or two of the top-six minutes could be better spent.',
        real: 'He would move a couple of men up and down the sheet.',
        bad: 'Your best players are not getting the ice time their level says they should.',
      }),
      lost: d.pointsLost,
    },
    {
      label: 'Power play 1',
      said: say(pp.pointsLost, {
        fine: 'The first unit is the five he would pick.',
        minor: 'He would swap one man on the first unit.',
        real: 'He would put a different man on the first unit.',
        bad: 'He thinks the wrong five are getting the power-play minutes.',
      }),
      lost: pp.pointsLost,
    },
    {
      label: 'Penalty kill 1',
      said: say(pk.pointsLost, {
        fine: 'The kill is in the right hands.',
        minor: 'He would change one man on the first kill pair.',
        real: 'His best penalty killer is not on the first pair.',
        bad: 'He does not trust the men you are killing penalties with.',
      }),
      lost: pk.pointsLost,
    },
    {
      label: 'Starting goalie',
      said: say(g.pointsLost, {
        fine: 'He is happy with the man in net.',
        minor: 'He would give the other goalie a few more starts.',
        real: 'He would start the other goalie.',
        bad: 'He thinks you are starting the wrong goalie.',
      }),
      lost: g.pointsLost,
    },
    {
      label: 'Fresh legs',
      said: say(c.fatiguePointsLost, {
        fine: 'The room has its legs.',
        minor: 'A couple of them are heavy-legged.',
        real: 'Too many of them are running on empty.',
        bad: 'This group is worn down and it shows in the third period.',
      }),
      lost: c.fatiguePointsLost,
    },
    {
      label: 'Room morale',
      said: say(c.moralePointsLost, {
        fine: 'The mood is good.',
        minor: 'The mood could be better.',
        real: 'The room is flat and he can feel it at practice.',
        bad: 'The room is unhappy, and it is costing you on the ice.',
      }),
      lost: c.moralePointsLost,
    },
  ]

  const gripes = rows.filter((r) => leverGripe(r.lost) !== 'fine').length

  return (
    <div style={{ position: 'relative' }} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <div
        className="row"
        style={{
          gap: 12, alignItems: 'center', flexWrap: 'wrap', cursor: 'help',
          padding: '8px 12px', background: 'var(--bg2)', border: '1px solid var(--line)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        <span className="muted small" style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
          Your assistant's read
        </span>
        <span style={{ fontWeight: 700, color: verdict.color }}>{verdict.text}</span>
        <span style={{ color: 'var(--accent)', fontSize: 11 }}>ⓘ</span>
        <span className="small" style={{ marginLeft: 'auto', color: 'var(--muted)' }}>
          {gripes === 0 ? 'nothing on his list' : `${gripes} thing${gripes === 1 ? '' : 's'} on his list`}
        </span>
      </div>

      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
            width: 'min(520px, 92vw)', background: 'var(--bg1)', border: '1px solid var(--accent)',
            borderRadius: 'var(--radius)', boxShadow: '0 12px 32px rgba(0,0,0,0.5)', padding: 'var(--sp-4)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--accent)', marginBottom: 6 }}>
            What your assistant would change
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '4px 10px', fontSize: 12 }}>
            {rows.map((r) => {
              const style = GRIPE_STYLE[leverGripe(r.lost)]
              return (
                <Fragment key={r.label}>
                  <span style={{ fontWeight: 600 }}>{r.label}</span>
                  <span className="muted">{r.said}</span>
                  <span style={{ fontWeight: 700, color: style.color, whiteSpace: 'nowrap' }}>{style.mark}</span>
                </Fragment>
              )
            })}
          </div>
          <div className="muted" style={{ fontSize: 10, marginTop: 'var(--sp-3)', lineHeight: 1.5 }}>
            He watches every practice and every shift. Move a player and ask him again.
          </div>
        </div>
      )}
    </div>
  )
}

/* ── main component ── */

export function TacticsScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<TacticsView>(
    () => client.getTactics(),
    (r) => (r.type === 'tactics' ? r.tactics : null)
  )
  const { data: squad } = useScreenData<SquadView>(
    () => client.getSquad(),
    (r) => (r.type === 'squad' ? r.squad : null)
  )
  const { data: coachSummary } = useScreenData<StaffMeetingSummaryView>(
    () => client.getStaffMeetingSummary(),
    (r) => (r.type === 'staffMeetingSummary' ? r.summary : null)
  )

  // Optimistic local copy of the lines while a save round-trips. The board is
  // auto-saved on every change — there is no Save button. Cleared whenever fresh
  // server data arrives (which also carries recomputed, legalised lines).
  const [draftLines, setDraftLines] = useState<LinesView | null>(null)
  const [saving, setSaving] = useState(false)
  const [coachBuilding, setCoachBuilding] = useState(false)
  const [coachAsked, setCoachAsked] = useState(0)
  const [coachPanel, setCoachPanel] = useState<'rules' | 'why' | null>(null)

  // Picker state
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerContext, setPickerContext] = useState<{ section: Section; lineIdx: number; slotIdx: number } | null>(null)

  // DnD state
  const [, setDragSrc] = useState<SlotAddr | null>(null)
  const [dragOverAddr, setDragOverAddr] = useState<SlotAddr | null>(null)
  const dragPayloadRef = useRef<DragPayload | null>(null)

  // When new server data lands, the optimistic copy is no longer needed —
  // synergies and any legalisation now come from the server.
  useEffect(() => { setDraftLines(null) }, [data])

  const lines = draftLines ?? data?.lines ?? null

  // Persist the lineup immediately (auto-save), then refresh to pull recomputed
  // line chemistry so the connectors recolour without any manual save.
  const persistLines = useCallback(async (next: LinesView): Promise<void> => {
    setSaving(true)
    try {
      const res = await client.setLines(linesViewToUpdate(next))
      if (res.type === 'error') { toast(res.message, 'error'); return }
      refetch()
    } catch {
      toast('Could not save the lineup.', 'error')
    } finally {
      setSaving(false)
    }
  }, [client, refetch])

  async function handleSaveSetup(): Promise<void> {
    const name = await askText({
      title: 'Save line setup', body: 'Name this line board so you can load it again.',
      confirmLabel: 'Save', cancelLabel: 'Cancel', input: { placeholder: 'e.g. Road lines' },
    })
    if (!name) return
    const res = await client.saveLineSetup(name)
    if (res.type === 'error') { toast(res.message, 'error'); return }
    toast(`Saved line setup “${name}”.`, 'success')
    refetch()
  }
  async function handleApplySetup(name: string): Promise<void> {
    if (!name) return
    const res = await client.applyLineSetup(name)
    if (res.type === 'error') { toast(res.message, 'error'); return }
    toast(`Loaded “${name}”.`, 'success')
    refetch()
  }
  async function handleSetLineMode(mode: 'coach' | 'fillGaps'): Promise<void> {
    const res = await client.setLineManagementMode(mode)
    if (res.type === 'error') { toast(res.message, 'error'); return }
    toast(mode === 'coach' ? 'Coach will keep the best players dressed.' : 'Coach will only fill gaps — you control the lines.', 'success')
    refetch()
  }

  function setLines(updater: (l: LinesView) => LinesView): void {
    const base = lines ?? data?.lines
    if (!base) return
    const next = updater(deepCloneLines(base))
    setDraftLines(next) // optimistic — board updates instantly
    void persistLines(next) // auto-save + chemistry refresh
  }

  function openPicker(section: Section, lineIdx: number, slotIdx: number): void {
    setPickerContext({ section, lineIdx, slotIdx })
    setPickerOpen(true)
  }

  function getPickerSlot(): LineSlotView | null {
    if (!pickerContext || !lines) return null
    const { section, lineIdx, slotIdx } = pickerContext
    if (section === 'forwards') return lines.forwards[lineIdx]?.[slotIdx] ?? null
    if (section === 'defense') return lines.defensePairs[lineIdx]?.[slotIdx] ?? null
    if (section === 'goalies') return lines.goalies[lineIdx] ?? null
    if (section === 'pp') return lines.powerPlayUnits[lineIdx]?.[slotIdx] ?? null
    if (section === 'pk') return lines.penaltyKillUnits[lineIdx]?.[slotIdx] ?? null
    return null
  }

  function handlePickerSelect(player: PlayerBadge | null): void {
    if (!pickerContext) return
    setLines((l) => {
      const { section, lineIdx, slotIdx } = pickerContext
      const target =
        section === 'forwards' ? l.forwards[lineIdx]?.[slotIdx] :
        section === 'defense' ? l.defensePairs[lineIdx]?.[slotIdx] :
        section === 'goalies' ? l.goalies[lineIdx] :
        section === 'pp' ? l.powerPlayUnits[lineIdx]?.[slotIdx] :
        section === 'pk' ? l.penaltyKillUnits[lineIdx]?.[slotIdx] :
        null
      if (target) target.player = player
      return l
    })
  }

  // Healthy roster for picker/dropdown sorted by overall desc.
  function buildRoster(): PlayerBadge[] {
    if (!data) return []
    const fromSlots = [
      ...data.lines.forwards.flat(),
      ...data.lines.defensePairs.flat(),
      ...data.lines.goalies,
    ]
      .map((s) => s.player)
      .filter((p): p is PlayerBadge => p != null)
    const healthy = fromSlots.concat(data.lines.scratches)
    const seen = new Set<string>()
    const deduped = healthy.filter((p) => {
      if (seen.has(p.playerId)) return false
      seen.add(p.playerId)
      return true
    })
    return deduped.slice().sort((a, b) => b.overall - a.overall)
  }

  // ── DnD handlers ──
  const handleDragStart = useCallback((addr: SlotAddr & { kind: 'slot' }) => {
    dragPayloadRef.current = { src: addr, playerId: '' }
    setDragSrc(addr)
  }, [])

  const handleDragOver = useCallback((addr: SlotAddr) => { setDragOverAddr(addr) }, [])
  const handleDragLeave = useCallback(() => { setDragOverAddr(null) }, [])

  // A name dragged from the depth chart: locate-and-place on drop (see handleDrop).
  const handleRosterDragStart = useCallback((playerId: string) => {
    dragPayloadRef.current = { src: { kind: 'scratch', playerId: '' }, playerId, fromRoster: true }
  }, [])

  function handleDrop(dst: SlotAddr): void {
    const payload = dragPayloadRef.current
    dragPayloadRef.current = null
    setDragSrc(null)
    setDragOverAddr(null)
    if (!payload || !lines) return

    // Dragged from the depth-chart list → place that player into the target slot
    // (locating and vacating wherever he currently sits). Only valid onto a slot.
    if (payload.fromRoster) {
      if (dst.kind !== 'slot') return
      const chosen = buildRoster().find((p) => p.playerId === payload.playerId)
      if (chosen) handleDepthSelect(dst, chosen)
      return
    }

    const src = payload.src
    if (
      src.kind === 'slot' && dst.kind === 'slot' &&
      src.section === dst.section && src.lineIdx === dst.lineIdx && src.slotIdx === dst.slotIdx
    ) return

    setLines((l) => {
      const draggedPlayer = getAtAddr(l, src)
        ?? l.scratches.find((p) => p.playerId === payload.playerId)
        ?? null
      if (!draggedPlayer) return l
      applyDrop(l, src, dst, draggedPlayer)
      return l
    })
  }

  function handleScratchDragOver(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverAddr({ kind: 'scratch', playerId: '' })
  }

  function handleScratchDrop(e: React.DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    const raw = e.dataTransfer.getData('application/x-lineup-slot')
    if (!raw) return
    try {
      const payload = JSON.parse(raw) as DragPayload
      dragPayloadRef.current = payload
      handleDrop({ kind: 'scratch', playerId: '' })
    } catch {
      setDragSrc(null)
      setDragOverAddr(null)
    }
  }

  // ── Depth dropdown handler ──
  function handleDepthSelect(targetAddr: SlotAddr & { kind: 'slot' }, chosen: PlayerBadge): void {
    setLines((l) => {
      let chosenSrc: SlotAddr | null = null
      const sections: Section[] = ['forwards', 'defense', 'goalies', 'pp', 'pk']
      outer: for (const sec of sections) {
        if (sec === 'goalies') {
          for (let i = 0; i < l.goalies.length; i++) {
            if (l.goalies[i]?.player?.playerId === chosen.playerId) {
              chosenSrc = { kind: 'slot', section: 'goalies', lineIdx: i, slotIdx: 0 }
              break outer
            }
          }
        } else {
          const rows = getSectionSlots(l, sec)
          for (let li = 0; li < rows.length; li++) {
            const row = rows[li]
            if (!row) continue
            for (let si = 0; si < row.length; si++) {
              if (row[si]?.player?.playerId === chosen.playerId) {
                chosenSrc = { kind: 'slot', section: sec, lineIdx: li, slotIdx: si }
                break outer
              }
            }
          }
        }
      }
      if (!chosenSrc && l.scratches.some((p) => p.playerId === chosen.playerId)) {
        chosenSrc = { kind: 'scratch', playerId: chosen.playerId }
      }
      if (!chosenSrc) return l
      applyDrop(l, chosenSrc, targetAddr, chosen)
      return l
    })
  }

  async function handleCoachSetLines(): Promise<void> {
    setCoachBuilding(true)
    try {
      const res = await client.coachSetLines()
      if (res.type === 'error') {
        toast(res.message, 'error')
      } else if (res.type === 'coachLines') {
        const next = deepCloneLines(res.lines)
        setDraftLines(next)
        await persistLines(next) // auto-save the coach's lineup
        toast('Coach set the lines.', 'success')
        setCoachPanel('why')
        setCoachAsked((n) => n + 1)
      }
    } catch {
      toast('Failed to get coach lines.', 'error')
    } finally {
      setCoachBuilding(false)
    }
  }

  const pickerSlot = getPickerSlot()
  const roster = buildRoster()
  const scratchDragOver = dragOverAddr?.kind === 'scratch'

  const dnd = {
    dragOverAddr,
    onDragStart: handleDragStart,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDepthSelect: handleDepthSelect,
    onDrop: (dst: SlotAddr) => handleDrop(dst),
  }

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.tactics')}>
        <span className="muted small">
          Your coach owns the system — you set the lineup.{' '}
          <span style={{ color: saving ? 'var(--amber, #f59e0b)' : 'var(--success)' }}>
            {saving ? 'Saving…' : '✓ Auto-saved'}
          </span>
        </span>
      </ScreenHeader>

      {error && <Notice kind="warn">{error}</Notice>}
      {loading && !data && <Notice kind="info">Loading…</Notice>}

      {coachSummary && <SystemInfoBar summary={coachSummary} />}
      {data?.receipts && <LeverReceiptBar receipts={data.receipts} />}

      {data && lines && (
        <>
          {lines.issues.length > 0 && (
            <Notice kind="warn">
              <strong>Line issues:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                {lines.issues.map((iss, i) => <li key={i}>{iss}</li>)}
              </ul>
            </Notice>
          )}

          <div className="tactics-split" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) fit-content(min(51%, 700px))', gap: 'var(--sp-3)', alignItems: 'start' }}>
            {/* ── LEFT: rink line board ── */}
            <div className="stack">
              <div className="stack" style={{ gap: 'var(--sp-2)', marginBottom: -4 }}>
                {/* Title + synergy legend */}
                <div className="row" style={{ gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="panel-title" style={{ fontSize: 13, fontWeight: 700 }}>Line Board</span>
                  <span className="row small" style={{ gap: 10, alignItems: 'center', opacity: 0.85 }}>
                    {([['var(--success)', 'Strong'], ['var(--amber, #f59e0b)', 'OK'], ['var(--danger)', 'Poor']] as const).map(([c, label]) => (
                      <span key={label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                        <span style={{ width: 14, height: 4, borderRadius: 2, background: c, display: 'inline-block' }} />
                        <span className="muted">{label}</span>
                      </span>
                    ))}
                  </span>
                </div>
                {/* Toolbar — wraps instead of smushing */}
                <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {/* How injuries/returns are handled each matchday. */}
                  <Dropdown<'coach' | 'fillGaps'>
                    value={data.lineManagementMode ?? 'coach'}
                    options={[
                      { value: 'coach', label: 'Coach adjusts lines' },
                      { value: 'fillGaps', label: 'Coach fills gaps only' },
                    ]}
                    onChange={(v) => { void handleSetLineMode(v) }}
                    ariaLabel="Who manages the lines"
                    title="How your lineup is managed when you sim: the coach can auto-adjust to dress the best available, or only fill gaps and leave the rest as you set it"
                  />
                  {/* Saved line setups: load from the dropdown, or save the current board. */}
                  <Dropdown
                    value=""
                    options={(data.lineSetups ?? []).map((n) => ({ value: n, label: n }))}
                    onChange={(v) => { void handleApplySetup(v) }}
                    placeholder={data.lineSetups && data.lineSetups.length > 0 ? 'Load setup…' : 'No saved setups'}
                    disabled={!data.lineSetups || data.lineSetups.length === 0}
                    ariaLabel="Saved line setups"
                    title="Load a saved line setup"
                  />
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: 12, whiteSpace: 'nowrap' }}
                    onClick={() => { void handleSaveSetup() }}
                    title="Save the current line board as a named setup"
                  >
                    Save setup
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ fontSize: 12, gap: 4, whiteSpace: 'nowrap', minWidth: 0 }}
                    onClick={() => { void handleCoachSetLines() }}
                    disabled={coachBuilding}
                    title="Let the head coach build the full lineup and scratch list"
                  >
                    {coachBuilding ? 'Asking coach…' : 'Ask the coach to set lines'}
                  </button>
                  <span className="coach-rules-pop">
                    <button className="btn btn-sm" style={{ fontSize: 12, whiteSpace: 'nowrap', minWidth: 0 }} aria-expanded={coachPanel === 'why'} onClick={() => setCoachPanel(coachPanel === 'why' ? null : 'why')}>{t('coachWhy.button')}</button>{' '}
                    <button className="btn btn-sm" style={{ fontSize: 12, whiteSpace: 'nowrap', minWidth: 0 }} aria-expanded={coachPanel === 'rules'} onClick={() => setCoachPanel(coachPanel === 'rules' ? null : 'rules')}>{t('coachRules.title')}</button>
                    {coachPanel && <div className="coach-rules-panel">{coachPanel === 'rules' ? <CoachRules onChange={refetch} /> : <CoachWhy key={coachAsked} onChange={refetch} />}</div>}
                  </span>
                </div>
              </div>

              {/* Even-strength rink */}
              <div style={{ position: 'relative', borderRadius: 'var(--radius)', overflow: 'hidden', border: '1px solid var(--line)', background: 'var(--bg1)', padding: 'clamp(8px, 0.85vw, 16px)' }}>
                <RinkBackdrop />
                <div className="stack" style={{ position: 'relative', zIndex: 1, gap: 'var(--sp-4)' }}>
                  <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                    <div className="panel-title">Forward Lines</div>
                    {lines.forwards.map((line, li) => (
                      <TokenRow
                        key={li}
                        slots={line}
                        section="forwards"
                        lineIdx={li}
                        label={`${li + 1}`}
                        roster={roster}
                        synergy={data.lineSynergies?.[li] ?? null}
                        onOpenPicker={(l2, s2) => openPicker('forwards', l2, s2)}
                        {...dnd}
                      />
                    ))}
                  </div>
                  <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                    <div className="panel-title">Defence Pairs</div>
                    {lines.defensePairs.map((pair, li) => (
                      <TokenRow
                        key={li}
                        slots={pair}
                        section="defense"
                        lineIdx={li}
                        label={`${li + 1}`}
                        roster={roster}
                        synergy={data.pairSynergies?.[li] ?? null}
                        onOpenPicker={(l2, s2) => openPicker('defense', l2, s2)}
                        centered
                        {...dnd}
                      />
                    ))}
                  </div>
                  <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                    <div className="panel-title">Goaltenders</div>
                    <TokenRow
                      slots={lines.goalies}
                      section="goalies"
                      lineIdx={0}
                      label="G"
                      roster={roster}
                      synergy={null}
                      onOpenPicker={(_l2, s2) => openPicker('goalies', s2, 0)}
                      centered
                      packed
                      {...dnd}
                      onDrop={(dst) => handleDrop(dst)}
                    />
                    <div data-testid="goalie-minds" className="small" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '2px 14px' }}>
                      {(squad?.rows ?? []).filter((r) => r.goalieMind && lines.goalies.some((s) => s.player?.playerId === r.playerId)).map((g) => g.goalieMind && (
                        <span key={g.playerId} title={`${goalieMindWhy(g.goalieMind)} ${t('goalieMind.help')}`}>
                          {g.name.split(' ').slice(1).join(' ') || g.name}: <b style={{ color: goalieMindColor(g.goalieMind.level) }}>{t(`goalieMind.${g.goalieMind.level}` as const)}</b>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Special teams (units only — formation is coach-owned) */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-3)', alignItems: 'start' }}>
                <div style={{ flex: '2 1 770px', minWidth: 0 }}>
                  <Panel title="Special Teams">
                    <div className="stack" style={{ gap: 'var(--sp-4)' }}>
                      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                        <div className="panel-title">Power Play</div>
                        {lines.powerPlayUnits.map((unit, li) => (
                          <TokenRow
                            key={li}
                            slots={unit}
                            section="pp"
                            lineIdx={li}
                            label={`${li + 1}`}
                            roster={roster}
                            synergy={null}
                            onOpenPicker={(l2, s2) => openPicker('pp', l2, s2)}
                            packed
                            {...dnd}
                          />
                        ))}
                      </div>
                      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
                        <div className="panel-title">Penalty Kill</div>
                        {lines.penaltyKillUnits.map((unit, li) => (
                          <TokenRow
                            key={li}
                            slots={unit}
                            section="pk"
                            lineIdx={li}
                            label={`${li + 1}`}
                            roster={roster}
                            synergy={null}
                            onOpenPicker={(l2, s2) => openPicker('pk', l2, s2)}
                            packed
                            {...dnd}
                          />
                        ))}
                      </div>
                    </div>
                  </Panel>
                </div>
                <ShootoutCard
                  lines={lines}
                  saving={saving}
                  onChange={shootoutOrder => setLines(l => ({ ...l, shootoutOrder }))}
                />
              </div>

              {/* Depth pool / scratches — drop target */}
              <div
                onDragOver={handleScratchDragOver}
                onDragLeave={() => setDragOverAddr(null)}
                onDrop={handleScratchDrop}
                style={{
                  borderRadius: 'var(--radius)',
                  border: scratchDragOver ? '1px solid var(--accent)' : '1px solid var(--line)',
                  background: scratchDragOver ? 'rgba(var(--accent-rgb),0.08)' : 'var(--bg1)',
                  padding: 'var(--sp-4)',
                  transition: 'border-color 0.12s, background 0.12s',
                }}
              >
                <div className="panel-title" style={{ marginBottom: 'var(--sp-3)' }}>
                  Depth Pool — Scratches &amp; Extras
                  {scratchDragOver && <span style={{ color: 'var(--accent)', marginLeft: 6 }}>Drop to bench</span>}
                </div>
                {lines.scratches.length > 0 ? (() => {
                  const fwds = lines.scratches.filter((p) => p.position !== 'D' && p.position !== 'G')
                  const defs = lines.scratches.filter((p) => p.position === 'D')
                  const gols = lines.scratches.filter((p) => p.position === 'G')
                  const groups: Array<{ label: string; players: PlayerBadge[] }> = []
                  if (fwds.length) groups.push({ label: 'Forwards', players: fwds })
                  if (defs.length) groups.push({ label: 'Defence', players: defs })
                  if (gols.length) groups.push({ label: 'Goalies', players: gols })
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                      {groups.map((grp) => (
                        <div key={grp.label}>
                          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--muted)', marginBottom: 'var(--sp-1)' }}>
                            {grp.label}
                          </div>
                          <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--sp-2)' }}>
                            {grp.players.map((p) => (
                              <div
                                key={p.playerId}
                                className="chip"
                                draggable
                                onDragStart={(e) => {
                                  const payload: DragPayload = { src: { kind: 'scratch', playerId: p.playerId }, playerId: p.playerId }
                                  e.dataTransfer.setData('application/x-lineup-slot', JSON.stringify(payload))
                                  e.dataTransfer.effectAllowed = 'move'
                                  dragPayloadRef.current = payload
                                  setDragSrc({ kind: 'scratch', playerId: p.playerId })
                                }}
                                onDragEnd={() => { setDragSrc(null); setDragOverAddr(null) }}
                                style={{ cursor: 'grab', gap: 6, paddingLeft: 6, userSelect: 'none' }}
                                title={`${p.name} — drag to a slot`}
                              >
                                <PlayerFace faceId={p.faceId} name={p.name} size={20} />
                                <span className="muted" style={{ fontSize: 10 }}>{p.position}</span>
                                <PlayerLink playerId={p.playerId} name={p.name} />
                                <StarRating value={p.overall} />
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })() : (
                  <div className="muted small" style={{ fontStyle: 'italic' }}>
                    {scratchDragOver ? 'Release to bench this player.' : 'All rostered players are dressed — drag a player here to scratch them.'}
                  </div>
                )}
              </div>
            </div>

            {/* ── RIGHT: depth chart ── */}
            <div className="stack">
              <DepthChart squad={squad} onRosterDragStart={handleRosterDragStart} />
            </div>
          </div>

          {/* picker modal */}
          {pickerOpen && pickerContext && (
            <PlayerPicker
              slot={pickerSlot?.slot ?? pickerContext.section}
              current={pickerSlot?.player ?? null}
              roster={roster}
              onSelect={handlePickerSelect}
              onClose={() => setPickerOpen(false)}
            />
          )}
        </>
      )}
    </section>
  )
}
