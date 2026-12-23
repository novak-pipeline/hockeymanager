/**
 * The club beside the roster editor's table: its name, tag, colours and crest to edit, and what its roster and pay add
 * up to. Text is kept when the box is left or on Enter, so one renaming is one step to undo.
 */
import { useEffect, useMemo, useState } from 'react'
import { FRANCHISES } from '@data/clubs'
import { parseColor } from '@data/modSchema'
import type { ClubFields, EditClub, RosterEdit } from '@data/rosterEdit'
import { CREST_KEYS, shippedCrest } from '@data/shippedCrests'
import { fmtMoney } from '../format'
import { ClubCrest } from '../MenuKit'
import { t } from '../../i18n'

function TextBox(props: { label: string; value: string; max: number; wide?: boolean; onSave: (v: string) => void }): JSX.Element {
  const [text, setText] = useState(props.value)
  useEffect(() => setText(props.value), [props.value])
  const save = (): void => { if (text.trim() !== props.value) props.onSave(text.trim()) }
  return (
    <label className={props.wide ? 'wide' : ''}>
      {props.label}
      <input
        className="input" value={text} maxLength={props.max} onChange={(e) => setText(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.preventDefault(); setText(props.value) } }}
      />
    </label>
  )
}

/** The system colour picker reports every step of a drag; only where it stops counts as an edit. */
function ColourBox(props: { label: string; value: string; onSave: (v: string) => void }): JSX.Element {
  const safe = parseColor(props.value) === null ? '#000000' : props.value.toLowerCase()
  const [colour, setColour] = useState(safe)
  useEffect(() => setColour(safe), [safe])
  useEffect(() => {
    if (colour === safe) return
    const id = window.setTimeout(() => props.onSave(colour), 350)
    return () => window.clearTimeout(id)
  }, [colour]) // eslint-disable-line react-hooks/exhaustive-deps
  return <label>{props.label}<input type="color" value={colour} onChange={(e) => setColour(e.target.value)} /></label>
}

export function ClubCard(props: { edit: RosterEdit; club: EditClub; revision: number; onEdited: () => void }): JSX.Element {
  const { edit, club } = props
  const set = (fields: Partial<ClubFields>): void => { edit.setClub(club.key, fields); props.onEdited() }
  const name = `${club.city} ${club.nickname}`.trim()
  const colors = { primary: parseColor(club.primary) ?? 0, secondary: parseColor(club.secondary) ?? 0xffffff, ...(club.tertiary !== undefined && parseColor(club.tertiary) !== null ? { tertiary: parseColor(club.tertiary)! } : {}) }
  const facts = useMemo(() => {
    const men = edit.roster(club.key)
    const n = (p: string): number => men.filter((m) => m.p.position === p).length
    return { men: men.length, c: n('C'), w: n('W'), d: n('D'), g: n('G'), pay: edit.payroll(club.key) }
  }, [edit, club.key, props.revision])
  const over = club.tier === 'big' ? facts.pay - edit.salaryCap : 0
  const crests = useMemo(() => FRANCHISES.filter((f) => CREST_KEYS.includes(f.abbreviation)).map((f) => ({ key: f.abbreviation, name: `${f.city} ${f.nickname}` })), [])
  // The shipped crests have their club's name drawn in them, so a renamed club goes to the plain shield. The list below
  // still offers every crest, and undo brings the old one back.
  const rename = (nickname: string): void => {
    const drawn = FRANCHISES.find((f) => f.abbreviation === club.crest)?.nickname
    set(drawn !== undefined && drawn === club.nickname && nickname !== drawn ? { nickname, crest: undefined } as unknown as Partial<ClubFields> : { nickname })
  }
  const linked = club.linked ? edit.clubs.get(club.linked) : undefined

  return (
    <section className="re-card" aria-label={name}>
      <div className="re-club-head">
        <ClubCrest name={name} abbr={club.abbreviation} colors={colors} identity={club.crest ? shippedCrest(club.crest, name) : undefined} size={46} />
        <div>
          <div className="re-club-name">{name || club.abbreviation}</div>
          <div className="re-club-sub">{t('ed.club.men', { count: facts.men })}: {facts.c} C, {facts.w} W, {facts.d} D, {facts.g} G</div>
          {club.tier === 'big' && (
            <div className={`re-club-sub${over > 0 ? ' over' : ''}`}>
              {over > 0 ? t('ed.club.over', { pay: fmtMoney(facts.pay), over: fmtMoney(over) }) : t('ed.club.space', { pay: fmtMoney(facts.pay), space: fmtMoney(-over) })}
            </div>
          )}
          {club.tier === 'farm' && linked && <div className="re-club-sub">{t('ed.club.farmOf', { club: `${linked.city} ${linked.nickname}` })}</div>}
          {club.tier === 'other' && <div className="re-club-sub">{club.league}</div>}
        </div>
      </div>
      <div className="re-fields">
        <TextBox label={t('ed.club.city')} value={club.city} max={40} onSave={(city) => set({ city })} />
        <TextBox label={t('ed.club.tag')} value={club.abbreviation} max={club.tier === 'other' ? 5 : 3} onSave={(v) => set({ abbreviation: v.toUpperCase() })} />
        <TextBox wide label={t('ed.club.nickname')} value={club.nickname} max={40} onSave={rename} />
        <div className="re-colours wide">
          <ColourBox label={t('ed.club.colour1')} value={club.primary} onSave={(primary) => set({ primary })} />
          <ColourBox label={t('ed.club.colour2')} value={club.secondary} onSave={(secondary) => set({ secondary })} />
          <ColourBox label={t('ed.club.colour3')} value={club.tertiary ?? '#ffffff'} onSave={(tertiary) => set({ tertiary })} />
        </div>
        <label className="wide">
          {t('ed.club.crest')}
          <select className="input" value={club.crest ?? ''} onChange={(e) => {
            const v = e.target.value
            edit.setClub(club.key, v ? { crest: v } : { crest: undefined } as unknown as Partial<ClubFields>)
            props.onEdited()
          }}>
            <option value="">{t('ed.club.shield')}</option>
            {club.crest && !crests.some((c) => c.key === club.crest) && <option value={club.crest}>{t('ed.club.ownCrest')}</option>}
            {crests.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </label>
        {edit.clubChanged(club.key) && (
          <button className="btn btn-ghost wide" onClick={() => { edit.resetClub(club.key); props.onEdited() }}>{t('ed.club.reset')}</button>
        )}
      </div>
    </section>
  )
}
