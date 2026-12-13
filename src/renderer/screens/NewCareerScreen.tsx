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
import type { ModListEntry } from '../lib/mods'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { KeyHints, MenuBackdrop, Steps, useMenuNav } from '../components/MenuKit'

/** A fresh random world seed (1..1,000,000). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1
}

/** The takeover summer, as the career calendar actually runs it. */
const SUMMER: Array<[string, string, string]> = [
  ['June', 'Development camp', 'First look at the prospects in your system'],
  ['Late June', 'Re-signing window', 'Your expiring deals, your qualifying offers'],
  ['July 1', 'Free agency opens', 'Every club has the same cap. Spend it better'],
  ['Sept 15', 'Training camp', 'Cut to 23 before opening night'],
]

export function NewCareerScreen(props: {
  seed: number
  setSeed: (n: number) => void
  busy: boolean
  availableMods: ModListEntry[]
  selectedModId: string
  setSelectedModId: (id: string) => void
  onCreate: () => void
  onBack: () => void
}): JSX.Element {
  const [showSeed, setShowSeed] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy })

  const databases: Array<{ id: string; name: string; facts: string; note: string; kind: 'fictional' | 'mod' }> = [
    {
      id: '',
      kind: 'fictional',
      name: 'Fictional world',
      facts: '16 clubs · 2 conferences · 4 divisions',
      note: 'Every club, player and banner invented. A new world each time unless you fix the seed.',
    },
    ...props.availableMods.map((m) => ({
      id: m.id,
      kind: 'mod' as const,
      name: m.name,
      facts: `${m.teamCount} clubs${m.season ? ` · ${m.season} rosters` : ''}`,
      note: 'Community roster mod, loaded from your mods folder.',
    })),
  ]
  const chosen = databases.find((d) => d.id === props.selectedModId) ?? databases[0]!

  return (
    <div className="menu-root menu-flow nc-world setup-inner" ref={rootRef}>
      <MenuBackdrop scene="fe-ice" tone="work" />

      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav>
          <Icon size={16}><Icons.Back /></Icon> Main menu
        </button>
        <Steps current={1} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-body">
        <section className="nc-main mk-enter d1">
          <h1 className="nc-title">Choose your world</h1>
          <p className="nc-sub">
            You arrive in June with the draft done. Free agency, camp and the cuts are yours
            before opening night.
          </p>

          <div className={`nc-dbs${databases.length > 2 ? ' many' : ''}`} role="radiogroup" aria-label="World database">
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
              <div className="nc-db nc-db-empty" aria-label="Community rosters">
                <span className="nc-db-icon"><Icon size={24}><Icons.Squad /></Icon></span>
                <span className="nc-db-text">
                  <span className="nc-db-name">Community rosters</span>
                  <span className="nc-db-facts">None installed</span>
                  <span className="nc-db-note">Drop a roster mod into the mods folder and it shows up here as its own world.</span>
                </span>
              </div>
            )}
          </div>
        </section>

        <aside className="nc-side mk-enter d2" aria-label="Your first summer">
          <div className="nc-side-kicker">Your first summer</div>
          <ol className="nc-summer">
            {SUMMER.map(([when, what, why]) => (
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
              <label className="nc-seed-label" htmlFor="nc-seed-input">World seed</label>
              <input
                id="nc-seed-input"
                className="input nc-seed-input"
                type="number"
                value={props.seed}
                onChange={(e) => props.setSeed(Number(e.target.value))}
              />
              <button className="mk-ghost" onClick={() => props.setSeed(randomSeed())} data-nav disabled={props.busy}>
                <Icon size={16}><Icons.Dice /></Icon> Reroll
              </button>
            </>
          ) : (
            <button className="mk-ghost nc-seed-toggle setup-seed-toggle" onClick={() => setShowSeed(true)} data-nav disabled={props.busy}>
              <Icon size={16}><Icons.Dice /></Icon> World seed: random
            </button>
          )}
        </div>
        <KeyHints hints={[['↑↓', 'Select'], ['Esc', 'Back']]} />
        <button className="mk-cta nc-cta" onClick={props.onCreate} disabled={props.busy} data-nav>
          {chosen.kind === 'fictional' ? 'Build the world' : `Load ${chosen.name}`}
          <Icon size={18}><Icons.ChevronRight /></Icon>
        </button>
      </footer>
    </div>
  )
}
