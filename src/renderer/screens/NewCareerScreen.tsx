/**
 * NEW CAREER, step 1 of 3 — the league (playtest F6; front-end redesign 2026-12).
 *
 * Which world you take a job in: the fictional league that ships with the game,
 * or a community roster mod. Big tiles rather than a form, the summer you are
 * walking into on the right, and the seed tucked away as a knob for players
 * who want an exact world back. Steps 2 and 3 (club, contract) live in
 * ClubPickerScreen. Arrow keys / Enter / Esc via MenuKit.useMenuNav.
 */
import { useRef, useState } from 'react'
import type { CareerRules } from '@data/careerRules'
import type { ModListEntry } from '../lib/mods'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { KeyHints, MenuBackdrop, Steps, useMenuNav } from '../components/MenuKit'

import { t, useT } from '../i18n'

/** A fresh random world seed (1..1,000,000). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1
}

/** The takeover summer, as the career calendar actually runs it. */
const SUMMER = (): Array<[string, string, string]> => ([1, 2, 3, 4] as const).map((n) => [
  t(`setup.s${n}When`), t(`setup.s${n}What`), t(`setup.s${n}Why`),
])

export function NewCareerScreen(props: {
  seed: number
  setSeed: (n: number) => void
  busy: boolean
  availableMods: ModListEntry[]
  selectedModId: string
  setSelectedModId: (id: string) => void
  onCreate: () => void
  onBack: () => void
  /** Open the Mods screen (switch roster mods on/off, load order). */
  onManageMods?: () => void
  onEditRosters?: () => void
  /** The league rules chosen so far ({} = the real ones), and the way to change them. */
  rules?: CareerRules
  onRules?: () => void
  /** The career will open with a fantasy draft. */
  fantasy?: boolean
  /** The career starts as a brand new club. */
  expansion?: boolean
}): JSX.Element {
  const [showSeed, setShowSeed] = useState(false)
  const ruleCount = Object.keys(props.rules ?? {}).length
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy })

  const databases: Array<{ id: string; name: string; facts: string; note: string; kind: 'fictional' | 'mod' }> = [
    {
      id: '',
      kind: 'fictional',
      name: t('setup.fictionalName'),
      facts: t('setup.fictionalFacts'),
      note: t('setup.fictionalNote'),
    },
    ...props.availableMods.map((m) => ({
      id: m.id,
      kind: 'mod' as const,
      name: m.name,
      facts: `${t('setup.modClubs', { count: m.teamCount })}${m.season ? t('setup.modSeason', { season: m.season }) : ''}${m.version ? ` · v${m.version}` : ''}`,
      note: m.edited ? t('setup.editedNote') : m.kind === 'era' ? t('setup.eraNote') : t('setup.modNote'),
    })),
  ]
  const chosen = databases.find((d) => d.id === props.selectedModId) ?? databases[0]!

  return (
    <div className="menu-root menu-flow nc-world setup-inner" ref={rootRef}>
      <MenuBackdrop scene="fe-ice" tone="work" />

      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav>
          <Icon size={16}><Icons.Back /></Icon> {t('common.mainMenu')}
        </button>
        <Steps current={1} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-body">
        <section className="nc-main mk-enter d1">
          <h1 className="nc-title">{t('setup.title')}</h1>
          <p className="nc-sub">{t('setup.sub')}</p>

          <div className={`nc-dbs${databases.length > 2 ? ' many' : ''}`} role="radiogroup" aria-label={t('setup.dbAria')}>
            {databases.map((db) => {
              const on = props.selectedModId === db.id
              return (
                <button
                  key={db.id || 'fictional'}
                  className={`nc-db${on ? ' on' : ''}`}
                  onClick={() => props.setSelectedModId(db.id)}
                  onFocus={() => props.setSelectedModId(db.id)}
                  disabled={props.busy}
                  role="radio"
                  aria-checked={on}
                  data-nav
                  {...(on ? { 'data-nav-default': true } : {})}
                >
                  <span className="nc-db-icon"><Icon size={24}>{db.kind === 'fictional' ? <Icons.Globe /> : <Icons.Squad />}</Icon></span>
                  <span className="nc-db-text">
                    <span className="nc-db-name">{db.name}</span>
                    <span className="nc-db-facts">{db.facts}</span>
                    <span className="nc-db-note">{db.note}</span>
                  </span>
                  <span className="nc-db-tick"><Icon size={18}><Icons.Check /></Icon></span>
                  <span className="nc-db-glyph" aria-hidden>{db.kind === 'fictional' ? <Icons.Globe weight="thin" /> : <Icons.Squad weight="thin" />}</span>
                </button>
              )
            })}
            {props.availableMods.length === 0 && (
              <div className="nc-db nc-db-empty" aria-label={t('setup.communityName')}>
                <span className="nc-db-icon"><Icon size={24}><Icons.Squad /></Icon></span>
                <span className="nc-db-text">
                  <span className="nc-db-name">{t('setup.communityName')}</span>
                  <span className="nc-db-facts">{t('setup.noneInstalled')}</span>
                  <span className="nc-db-note">{t('setup.communityNote')}</span>
                </span>
              </div>
            )}
          </div>
        </section>

        <aside className="nc-side mk-enter d2" aria-label={t('setup.summer')}>
          <div className="nc-side-kicker">{t('setup.summer')}</div>
          <ol className="nc-summer">
            {SUMMER().map(([when, what, why]) => (
              <li key={what}>
                <span className="nc-summer-when">{when}</span>
                <span className="nc-summer-what">{what}</span>
                <span className="nc-summer-why">{why}</span>
              </li>
            ))}
          </ol>
        </aside>
      </main>

      <footer className="nc-bar mk-enter d2">
        <div className="nc-seed setup-seed-row">
          {showSeed ? (
            <>
              <label className="nc-seed-label" htmlFor="nc-seed-input">{t('setup.seed')}</label>
              <input
                id="nc-seed-input"
                className="input nc-seed-input"
                type="number"
                value={props.seed}
                onChange={(e) => props.setSeed(Number(e.target.value))}
              />
              <button className="mk-ghost" onClick={() => props.setSeed(randomSeed())} data-nav disabled={props.busy}>
                <Icon size={16}><Icons.Dice /></Icon> {t('setup.reroll')}
              </button>
            </>
          ) : (
            <button className="mk-ghost nc-seed-toggle setup-seed-toggle" onClick={() => setShowSeed(true)} data-nav disabled={props.busy}>
              <Icon size={16}><Icons.Dice /></Icon> {t('setup.seedRandom')}
            </button>
          )}
          {props.onManageMods && (
            <button className="mk-ghost nc-mods-link" onClick={props.onManageMods} data-nav disabled={props.busy}>
              <Icon size={16}><Icons.Settings /></Icon> {t('setup.manageMods')}
            </button>
          )}
          {props.onEditRosters && (
            <button className="mk-ghost" onClick={props.onEditRosters} data-nav disabled={props.busy}>
              <Icon size={16}><Icons.Squad /></Icon> {t('setup.editRosters')}
            </button>
          )}
          {props.onRules && (
            <button className="mk-ghost" onClick={props.onRules} data-nav disabled={props.busy} data-testid="league-rules">
              <Icon size={16}><Icons.League /></Icon> {t('modes.title')}{ruleCount > 0 || props.fantasy || props.expansion ? `: ${[props.expansion ? t('xc.title') : null, props.fantasy ? t('fd.title') : null, ruleCount > 0 ? t('setup.rulesChanged', { count: ruleCount }) : null].filter(Boolean).join(', ')}` : ''}
            </button>
          )}
        </div>
        <KeyHints hints={[['↑↓', t('keys.select')], ['Esc', t('keys.back')]]} />
        <button className="mk-cta nc-cta" onClick={props.onCreate} disabled={props.busy} data-nav>
          {chosen.kind === 'fictional' ? t('setup.build') : t('setup.loadMod', { name: chosen.name })}
          <Icon size={18}><Icons.ChevronRight /></Icon>
        </button>
      </footer>
    </div>
  )
}
