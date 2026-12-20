/**
 * NEW CAREER, steps 2 and 3 — the club, then the contract (playtest F6;
 * front-end redesign 2026-12).
 *
 * Step 2: every club as a crest tile, ordered by preseason projection, with a
 * standing brief on the one under the cursor: what the job is, the cap
 * picture, the names you inherit. Arrow keys move through the grid and the
 * brief follows; Enter on a club moves to the offer.
 *
 * Step 3: the offer itself, laid out like the contract it is, with one
 * deliberate Sign button. Nothing commits until then (no double-click to start
 * a career you were only inspecting).
 *
 * Data: TeamInfo from the worker (projection rank is derived from the squad
 * rating, which is never shown as a number).
 */
import { useMemo, useRef, useState } from 'react'
import type { TeamInfo } from '../../worker/protocol'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtMoney } from '../components/format'
import { ClubCrest, KeyHints, MenuBackdrop, Steps, clubVars, useMenuNav } from '../components/MenuKit'

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

const POS: Record<string, string> = { C: 'C', LW: 'LW', RW: 'RW', D: 'D', LD: 'D', RD: 'D', G: 'G' }

/** What the job is, read off where the preseason projection has the club. */
function situation(rank: number, total: number): { key: string; label: string; brief: string } {
  const pct = rank / total
  if (pct <= 0.16) {
    return {
      key: 'win',
      label: 'Win now',
      brief: 'A contender. The room is built, the cap is spent, and anything short of a long spring will be called a failure.',
    }
  }
  if (pct <= 0.4) {
    return {
      key: 'push',
      label: 'Playoff push',
      brief: 'A playoff club with a hole or two. One good deadline makes this a real season. One bad month makes it a rebuild.',
    }
  }
  if (pct <= 0.7) {
    return {
      key: 'bubble',
      label: 'On the bubble',
      brief: 'Good enough to chase a spot, not good enough to buy one. Every call here matters.',
    }
  }
  return {
    key: 'rebuild',
    label: 'Rebuild',
    brief: 'Draft capital, patience and a board that will give you both for a while. Judge this one in year three.',
  }
}

export function ClubPickerScreen(props: {
  teams: TeamInfo[]
  busy: boolean
  onPick: (team: TeamInfo, opts?: { boardCanFire: boolean }) => void
  onBack: () => void
  /** First-season mentor (docs/MENTOR.md): the assistant GM's notes through year one. */
  mentor?: boolean
  setMentor?: (on: boolean) => void
}): JSX.Element {
  const [stage, setStage] = useState<'browse' | 'contract'>('browse')
  const [query, setQuery] = useState('')
  const [conf, setConf] = useState<string>('all')
  const [selected, setSelected] = useState<string | null>(null)

  const rankOf = useMemo(() => {
    const m = new Map<string, number>()
    ;[...props.teams].sort((a, b) => b.strength - a.strength).forEach((t, i) => m.set(t.teamId, i + 1))
    return m
  }, [props.teams])

  const conferences = useMemo(
    () => [...new Set(props.teams.map((t) => t.conference).filter(Boolean))].sort(),
    [props.teams]
  )

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return props.teams
      .filter((t) => {
        if (conf !== 'all' && t.conference !== conf) return false
        if (!q) return true
        return [t.name, t.city, t.abbreviation, t.division].some((s) => s.toLowerCase().includes(q))
      })
      .sort((a, b) => (rankOf.get(a.teamId) ?? 0) - (rankOf.get(b.teamId) ?? 0))
  }, [props.teams, query, conf, rankOf])

  const club = props.teams.find((t) => t.teamId === selected) ?? shown[0] ?? null
  const total = props.teams.length

  if (stage === 'contract' && club) {
    return (
      <ContractStep
        club={club}
        rank={rankOf.get(club.teamId) ?? total}
        total={total}
        busy={props.busy}
        mentor={props.mentor ?? true}
        {...(props.setMentor ? { setMentor: props.setMentor } : {})}
        onSign={(boardCanFire) => props.onPick(club, { boardCanFire })}
        onBack={() => setStage('browse')}
      />
    )
  }

  return (
    <BrowseStep
      teams={props.teams}
      shown={shown}
      club={club}
      rankOf={rankOf}
      total={total}
      conferences={conferences}
      conf={conf}
      setConf={setConf}
      query={query}
      setQuery={setQuery}
      busy={props.busy}
      onSelect={setSelected}
      onChoose={(t) => { setSelected(t.teamId); setStage('contract') }}
      onBack={props.onBack}
    />
  )
}

function BrowseStep(props: {
  teams: TeamInfo[]
  shown: TeamInfo[]
  club: TeamInfo | null
  rankOf: Map<string, number>
  total: number
  conferences: string[]
  conf: string
  setConf: (c: string) => void
  query: string
  setQuery: (q: string) => void
  busy: boolean
  onSelect: (id: string) => void
  onChoose: (t: TeamInfo) => void
  onBack: () => void
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.onBack, enabled: !props.busy })
  const { club, total } = props
  const rank = club ? props.rankOf.get(club.teamId) ?? total : 0
  const sit = club ? situation(rank, total) : null
  const dense = props.teams.length > 20

  return (
    <div className="menu-root menu-flow nc-pick" ref={rootRef}>
      <MenuBackdrop scene="fe-gantry" tone="work" />

      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav>
          <Icon size={16}><Icons.Back /></Icon> World
        </button>
        <Steps current={2} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-body nc-pick-body">
        <section className="nc-main mk-enter d1">
          <div className="nc-pick-head">
            <div>
              <h1 className="nc-title">Choose your club</h1>
              <p className="nc-sub">Ordered by the preseason projection. The brief on the right follows your cursor.</p>
            </div>
            <div className="nc-filters">
              <div className="mk-chips" role="tablist" aria-label="Conference">
                {['all', ...props.conferences].map((c) => (
                  <button
                    key={c}
                    className={`mk-chip${props.conf === c ? ' on' : ''}`}
                    onClick={() => props.setConf(c)}
                    role="tab"
                    aria-selected={props.conf === c}
                  >
                    {c === 'all' ? 'All' : c}
                  </button>
                ))}
              </div>
              <label className="nc-search">
                <Icon size={16}><Icons.Search /></Icon>
                <input
                  value={props.query}
                  onChange={(e) => props.setQuery(e.target.value)}
                  placeholder="Club, city or division"
                  aria-label="Search clubs"
                />
              </label>
            </div>
          </div>

          <div className={`nc-grid${dense ? ' dense' : ''}`}>
            {props.shown.map((t, i) => {
              const r = props.rankOf.get(t.teamId) ?? 0
              const s = situation(r, total)
              const on = club?.teamId === t.teamId
              return (
                <button
                  key={t.teamId}
                  className={`nc-club club-card${on ? ' on' : ''}`}
                  style={clubVars(t.colors)}
                  onFocus={() => props.onSelect(t.teamId)}
                  // Moving the mouse (not a cursor left resting where the grid
                  // appears) picks the club, and takes focus so the keyboard
                  // ring and the brief always agree.
                  onMouseMove={(e) => { if (!on) { props.onSelect(t.teamId); e.currentTarget.focus({ preventScroll: true }) } }}
                  onClick={() => props.onChoose(t)}
                  disabled={props.busy}
                  data-nav
                  {...(i === 0 ? { 'data-nav-default': true } : {})}
                >
                  <ClubCrest name={t.name} abbr={t.abbreviation} colors={t.colors} size={dense ? 34 : 48} />
                  <span className="nc-club-name">{t.name}</span>
                  <span className="nc-club-meta">{t.division || t.city}</span>
                  <span className={`nc-club-proj s-${s.key}`}>{ordinal(r)}</span>
                </button>
              )
            })}
            {props.shown.length === 0 && (
              <div className="nc-empty">
                <strong>No club matches “{props.query}”.</strong>
                <button className="mk-ghost" onClick={() => { props.setQuery(''); props.setConf('all') }}>
                  Show all {props.teams.length}
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="nc-brief mk-enter d2" style={clubVars(club?.colors)} aria-live="polite">
          {club && sit ? (
            <>
              <div className="nc-brief-head">
                <ClubCrest name={club.name} abbr={club.abbreviation} colors={club.colors} size={88} />
                <div className="nc-brief-id">
                  <h2 className="nc-brief-name">{club.name}</h2>
                  <div className="nc-brief-place">
                    {club.city}{club.division ? ` · ${club.division} Division` : ''}
                  </div>
                  <span className={`nc-sit s-${sit.key}`}>{sit.label}</span>
                </div>
              </div>
              <p className="nc-brief-text">{sit.brief}</p>
              <div className="nc-meter">
                <div className="nc-meter-label"><span>Preseason projection</span><strong>{ordinal(rank)} of {total}</strong></div>
                <div className="nc-proj-strip" aria-hidden>
                  {Array.from({ length: total }, (_, i) => (
                    <i key={i} className={`s-${situation(i + 1, total).key}${i + 1 === rank ? ' on' : ''}`} />
                  ))}
                </div>
              </div>
              {club.payroll !== undefined && club.salaryCap ? (
                <div className="nc-meter">
                  <div className="nc-meter-label">
                    <span>Cap space</span>
                    <strong className={club.salaryCap - club.payroll < 0 ? 'bad' : undefined}>{fmtMoney(club.salaryCap - club.payroll)}</strong>
                  </div>
                  <div className="nc-cap-bar" aria-hidden>
                    <i style={{ width: `${Math.min(100, (club.payroll / club.salaryCap) * 100)}%` }} />
                  </div>
                  <div className="nc-cap-legend"><span>Payroll {fmtMoney(club.payroll)}</span><span>Cap {fmtMoney(club.salaryCap)}</span></div>
                </div>
              ) : null}
              <dl className="nc-facts">
                {club.topSkater && <Fact label="Best skater" value={`${club.topSkater.name}, ${POS[club.topSkater.position] ?? club.topSkater.position}`} />}
                {club.starterGoalie && <Fact label="Starting goalie" value={club.starterGoalie.name} />}
                {club.avgAge !== undefined && <Fact label="Average age" value={club.avgAge.toFixed(1)} />}
                {club.arena && (
                  <Fact label="Home rink" value={club.arenaCapacity ? `${club.arena} (${club.arenaCapacity.toLocaleString('en-US')})` : club.arena} />
                )}
              </dl>
              <button className="mk-cta nc-cta" onClick={() => props.onChoose(club)} disabled={props.busy}>
                Read the offer <Icon size={18}><Icons.ChevronRight /></Icon>
              </button>
            </>
          ) : (
            <div className="nc-empty">No club selected.</div>
          )}
        </aside>
      </main>

      <footer className="nc-bar slim mk-enter d2">
        <KeyHints hints={[['←↑↓→', 'Browse'], ['Enter', 'Read the offer'], ['Esc', 'Back']]} />
      </footer>
    </div>
  )
}

function Fact(props: { label: string; value: string; tone?: 'bad' | undefined }): JSX.Element {
  return (
    <div className="nc-fact">
      <dt>{props.label}</dt>
      <dd className={props.tone === 'bad' ? 'bad' : undefined}>{props.value}</dd>
    </div>
  )
}

function ContractStep(props: {
  club: TeamInfo
  rank: number
  total: number
  busy: boolean
  mentor: boolean
  setMentor?: (on: boolean) => void
  onSign: (boardCanFire: boolean) => void
  onBack: () => void
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  // Career setting: may the board fire you? On by default; off is honest about
  // it on the GM Career screen ("Job security: off").
  const [canFire, setCanFire] = useState(true)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy })
  const { club } = props
  const sit = situation(props.rank, props.total)
  const space = club.payroll !== undefined && club.salaryCap ? club.salaryCap - club.payroll : null

  return (
    <div className="menu-root menu-flow nc-contract" ref={rootRef}>
      <MenuBackdrop scene="fe-board" tone="work" />

      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav>
          <Icon size={16}><Icons.Back /></Icon> Clubs
        </button>
        <Steps current={3} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-offer-wrap">
        <article className="nc-offer mk-enter d1" style={clubVars(club.colors)}>
          <div className="nc-offer-band" aria-hidden />
          <div className="nc-offer-mark" aria-hidden>
            <ClubCrest abbr="" colors={club.colors} size={420} />
          </div>
          <header className="nc-offer-head">
            <ClubCrest name={club.name} abbr={club.abbreviation} colors={club.colors} size={76} />
            <div>
              <div className="nc-offer-kicker">Offer of employment</div>
              <h1 className="nc-offer-club">{club.name}</h1>
              <div className="nc-offer-place">
                {club.city}{club.conference ? ` · ${club.conference} Conference` : ''}
              </div>
            </div>
          </header>

          <dl className="nc-terms">
            <div><dt>Position</dt><dd>General Manager</dd></div>
            <div><dt>Reports to</dt><dd>The board</dd></div>
            <div><dt>Starts</dt><dd>Development camp, June</dd></div>
            <div><dt>Preseason projection</dt><dd>{ordinal(props.rank)} of {props.total}</dd></div>
            <div>
              <dt>Board can fire you</dt>
              <dd>
                <button className={`mk-chip${canFire ? ' on' : ''}`} onClick={() => setCanFire(true)} disabled={props.busy} data-nav>On</button>{' '}
                <button className={`mk-chip${!canFire ? ' on' : ''}`} onClick={() => setCanFire(false)} disabled={props.busy} data-nav>Off</button>
              </dd>
            </div>
            <div><dt>Cap space</dt><dd>{space === null ? '—' : fmtMoney(space)}</dd></div>
            <div>
              <dt>You inherit</dt>
              <dd>
                {[club.topSkater?.name, club.starterGoalie?.name ? `${club.starterGoalie.name} in goal` : null]
                  .filter(Boolean).join(', ') || 'The roster as it stands'}
              </dd>
            </div>
          </dl>

          <section className="nc-mandate">
            <span className={`nc-sit s-${sit.key}`}>{sit.label}</span>
            <p>{sit.brief}</p>
          </section>

          {props.setMentor && (
            <label className="nc-mentor">
              <input
                type="checkbox"
                data-nav
                checked={props.mentor}
                onChange={(e) => props.setMentor?.(e.target.checked)}
                disabled={props.busy}
              />
              <span className="nc-mentor-text">
                <span className="nc-mentor-name">First-season mentor: {props.mentor ? 'On' : 'Off'}</span>
                <span className="nc-mentor-note">
                  Your assistant GM leaves a short note the first time each part of the job comes up: the inbox, the lines,
                  the board, free agency, the deadline, the playoffs. Switch it off any time in Settings.
                </span>
              </span>
            </label>
          )}

          <footer className="nc-sign-row">
            <p className="nc-sign-note">
              Signing starts the career. The owner's mandate for the season is waiting in your
              inbox.
            </p>
            <button className="mk-cta nc-sign brief-cta" onClick={() => props.onSign(canFire)} disabled={props.busy} data-nav data-nav-default>
              <Icon size={18}><Icons.Signing /></Icon>
              {props.busy ? 'Signing…' : 'Sign the contract'}
            </button>
          </footer>
        </article>
      </main>

      <footer className="nc-bar slim mk-enter d2">
        <KeyHints hints={[['Enter', 'Sign'], ['Esc', 'Back to the clubs']]} />
      </footer>
    </div>
  )
}
