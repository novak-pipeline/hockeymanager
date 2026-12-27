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
import { KitTrio } from '../components/JerseySwatch'
import { ClubCrest, KeyHints, MenuBackdrop, Steps, clubVars, useMenuNav } from '../components/MenuKit'
import { getLanguage, localeOf, t, useT } from '../i18n'

function ordinal(n: number): string {
  if (getLanguage() !== 'en') return `${n}.`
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
      label: t('picker.sit.winNow'),
      brief: t('picker.sit.winNowBrief'),
    }
  }
  if (pct <= 0.4) {
    return {
      key: 'push',
      label: t('picker.sit.push'),
      brief: t('picker.sit.pushBrief'),
    }
  }
  if (pct <= 0.7) {
    return {
      key: 'bubble',
      label: t('picker.sit.bubble'),
      brief: t('picker.sit.bubbleBrief'),
    }
  }
  return {
    key: 'rebuild',
    label: t('picker.sit.rebuild'),
    brief: t('picker.sit.rebuildBrief'),
  }
}

export function ClubPickerScreen(props: {
  teams: TeamInfo[]
  busy: boolean
  onPick: (team: TeamInfo, opts?: { boardCanFire: boolean; ironman: boolean }) => void
  onBack: () => void
  /** First-season mentor (docs/MENTOR.md): the assistant GM's notes through year one. */
  mentor?: boolean
  setMentor?: (on: boolean) => void
  /** The clubs will be drafted from one pool: nothing about today's rosters says what the job is. */
  fantasy?: boolean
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
        fantasy={props.fantasy === true}
        mentor={props.mentor ?? true}
        {...(props.setMentor ? { setMentor: props.setMentor } : {})}
        onSign={(boardCanFire, ironman) => props.onPick(club, { boardCanFire, ironman })}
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
      fantasy={props.fantasy === true}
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
  fantasy: boolean
  busy: boolean
  onSelect: (id: string) => void
  onChoose: (t: TeamInfo) => void
  onBack: () => void
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  useT()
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
          <Icon size={16}><Icons.Back /></Icon> {t('steps.world')}
        </button>
        <Steps current={2} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-body nc-pick-body">
        <section className="nc-main mk-enter d1">
          <div className="nc-pick-head">
            <div>
              <h1 className="nc-title">{t('picker.title')}</h1>
              <p className="nc-sub">{t('picker.sub')}</p>
            </div>
            <div className="nc-filters">
              <div className="mk-chips" role="tablist" aria-label={t('picker.confAria')}>
                {['all', ...props.conferences].map((c) => (
                  <button
                    key={c}
                    className={`mk-chip${props.conf === c ? ' on' : ''}`}
                    onClick={() => props.setConf(c)}
                    role="tab"
                    aria-selected={props.conf === c}
                  >
                    {c === 'all' ? t('picker.all') : c}
                  </button>
                ))}
              </div>
              <label className="nc-search">
                <Icon size={16}><Icons.Search /></Icon>
                <input
                  value={props.query}
                  onChange={(e) => props.setQuery(e.target.value)}
                  placeholder={t('picker.search')}
                  aria-label={t('picker.searchAria')}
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
                  <ClubCrest name={t.name} abbr={t.abbreviation} colors={t.colors} identity={t.identity} size={dense ? 34 : 48} />
                  <span className="nc-club-name">{t.name}</span>
                  <span className="nc-club-meta">{t.division || t.city}</span>
                  {!props.fantasy && <span className={`nc-club-proj s-${s.key}`}>{ordinal(r)}</span>}
                </button>
              )
            })}
            {props.shown.length === 0 && (
              <div className="nc-empty">
                <strong>{t('picker.noMatch', { query: props.query })}</strong>
                <button className="mk-ghost" onClick={() => { props.setQuery(''); props.setConf('all') }}>
                  {t('picker.showAll', { count: props.teams.length })}
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="nc-brief mk-enter d2" style={clubVars(club?.colors)} aria-live="polite">
          {club && sit ? (
            <>
              <div className="nc-brief-head">
                <ClubCrest name={club.name} abbr={club.abbreviation} colors={club.colors} identity={club.identity} size={88} />
                <div className="nc-brief-id">
                  <h2 className="nc-brief-name">{club.name}</h2>
                  <div className="nc-brief-place">
                    {club.city}{club.division ? ` · ${t('picker.division', { division: club.division })}` : ''}
                  </div>
                  {!props.fantasy && <span className={`nc-sit s-${sit.key}`}>{sit.label}</span>}
                </div>
              </div>
              <p className="nc-brief-text">{props.fantasy ? t('fd.pickerNote') : sit.brief}</p>
              {club.identity && (
                <div className="nc-kits" aria-label="Sweaters">
                  <KitTrio identity={club.identity} palette={club.colors} abbr={club.abbreviation} size={58} />
                </div>
              )}
              {!props.fantasy && <div className="nc-meter">
                <div className="nc-meter-label"><span>{t('picker.projection')}</span><strong>{t('picker.rankOf', { rank: ordinal(rank), total })}</strong></div>
                <div className="nc-proj-strip" aria-hidden>
                  {Array.from({ length: total }, (_, i) => (
                    <i key={i} className={`s-${situation(i + 1, total).key}${i + 1 === rank ? ' on' : ''}`} />
                  ))}
                </div>
              </div>}
              {!props.fantasy && club.payroll !== undefined && club.salaryCap ? (
                <div className="nc-meter">
                  <div className="nc-meter-label">
                    <span>{t('picker.capSpace')}</span>
                    <strong className={club.salaryCap - club.payroll < 0 ? 'bad' : undefined}>{fmtMoney(club.salaryCap - club.payroll)}</strong>
                  </div>
                  <div className="nc-cap-bar" aria-hidden>
                    <i style={{ width: `${Math.min(100, (club.payroll / club.salaryCap) * 100)}%` }} />
                  </div>
                  <div className="nc-cap-legend"><span>{t('picker.payroll', { amount: fmtMoney(club.payroll) })}</span><span>{t('picker.cap', { amount: fmtMoney(club.salaryCap) })}</span></div>
                </div>
              ) : null}
              <dl className="nc-facts">
                {!props.fantasy && club.topSkater && <Fact label={t('picker.bestSkater')} value={`${club.topSkater.name}, ${POS[club.topSkater.position] ?? club.topSkater.position}`} />}
                {!props.fantasy && club.starterGoalie && <Fact label={t('picker.startingGoalie')} value={club.starterGoalie.name} />}
                {!props.fantasy && club.avgAge !== undefined && <Fact label={t('picker.avgAge')} value={club.avgAge.toLocaleString(localeOf(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} />}
                {club.arena && (
                  <Fact label={t('picker.homeRink')} value={club.arenaCapacity ? `${club.arena} (${club.arenaCapacity.toLocaleString(localeOf())})` : club.arena} />
                )}
              </dl>
              <button className="mk-cta nc-cta" onClick={() => props.onChoose(club)} disabled={props.busy}>
                {t('picker.readOffer')} <Icon size={18}><Icons.ChevronRight /></Icon>
              </button>
            </>
          ) : (
            <div className="nc-empty">{t('picker.noneSelected')}</div>
          )}
        </aside>
      </main>

      <footer className="nc-bar slim mk-enter d2">
        <KeyHints hints={[['←↑↓→', t('keys.browse')], ['Enter', t('keys.readOffer')], ['Esc', t('keys.back')]]} />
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
  fantasy: boolean
  mentor: boolean
  setMentor?: (on: boolean) => void
  onSign: (boardCanFire: boolean, ironman: boolean) => void
  onBack: () => void
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  // Career setting: may the board fire you? On by default; off is honest about
  // it on the GM Career screen ("Job security: off").
  const [canFire, setCanFire] = useState(true)
  const [ironman, setIronman] = useState(false)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy })
  useT()
  const { club } = props
  const sit = situation(props.rank, props.total)
  const space = club.payroll !== undefined && club.salaryCap ? club.salaryCap - club.payroll : null

  return (
    <div className="menu-root menu-flow nc-contract" ref={rootRef}>
      <MenuBackdrop scene="fe-board" tone="work" />

      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav>
          <Icon size={16}><Icons.Back /></Icon> {t('contract.back')}
        </button>
        <Steps current={3} />
        <span className="nc-top-spacer" />
      </header>

      <main className="nc-offer-wrap">
        <article className="nc-offer mk-enter d1" style={clubVars(club.colors)}>
          <div className="nc-offer-band" aria-hidden />
          <div className="nc-offer-mark" aria-hidden>
            <ClubCrest abbr="" colors={club.colors} identity={club.identity} size={420} />
          </div>
          <header className="nc-offer-head">
            <ClubCrest name={club.name} abbr={club.abbreviation} colors={club.colors} identity={club.identity} size={76} />
            <div>
              <div className="nc-offer-kicker">{t('contract.kicker')}</div>
              <h1 className="nc-offer-club">{club.name}</h1>
              <div className="nc-offer-place">
                {club.city}{club.conference ? ` · ${t('contract.conference', { conference: club.conference })}` : ''}
              </div>
            </div>
          </header>

          <dl className="nc-terms">
            <div><dt>{t('contract.position')}</dt><dd>{t('contract.gm')}</dd></div>
            <div><dt>{t('contract.reportsTo')}</dt><dd>{t('contract.board')}</dd></div>
            <div><dt>{t('contract.starts')}</dt><dd>{t('contract.startsWhen')}</dd></div>
            {!props.fantasy && <div><dt>{t('picker.projection')}</dt><dd>{t('picker.rankOf', { rank: ordinal(props.rank), total: props.total })}</dd></div>}
            <div>
              <dt>{t('contract.canFire')}</dt>
              <dd>
                <button className={`mk-chip${canFire ? ' on' : ''}`} onClick={() => setCanFire(true)} disabled={props.busy} data-nav>{t('contract.on')}</button>{' '}
                <button className={`mk-chip${!canFire ? ' on' : ''}`} onClick={() => setCanFire(false)} disabled={props.busy} data-nav>{t('contract.off')}</button>
              </dd>
            </div>
            {!props.fantasy && <div><dt>{t('picker.capSpace')}</dt><dd>{space === null ? '—' : fmtMoney(space)}</dd></div>}
            <div>
              <dt>{t('contract.inherit')}</dt>
              <dd>
                {props.fantasy ? t('fd.inherit') : [club.topSkater?.name, club.starterGoalie?.name ? t('contract.inGoal', { name: club.starterGoalie.name }) : null]
                  .filter(Boolean).join(', ') || t('contract.asItStands')}
              </dd>
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <dt>{t('saves.ironman')}</dt>
              <dd style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ whiteSpace: 'nowrap' }}>
                  <button className={`mk-chip${ironman ? ' on' : ''}`} data-testid="ironman" aria-pressed={ironman} onClick={() => setIronman(true)} disabled={props.busy} data-nav>{t('contract.on')}</button>{' '}
                  <button className={`mk-chip${!ironman ? ' on' : ''}`} aria-pressed={!ironman} onClick={() => setIronman(false)} disabled={props.busy} data-nav>{t('contract.off')}</button>
                </span>
                <span className="nc-mentor-note">{t('contract.ironmanNote')}</span>
              </dd>
            </div>
          </dl>

          <section className="nc-mandate">
            {!props.fantasy && <span className={`nc-sit s-${sit.key}`}>{sit.label}</span>}
            <p>{props.fantasy ? t('fd.pickerNote') : sit.brief}</p>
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
                <span className="nc-mentor-name">{t('contract.mentor', { state: props.mentor ? t('contract.on') : t('contract.off') })}</span>
                <span className="nc-mentor-note">
                  {t('contract.mentorNote')}
                </span>
              </span>
            </label>
          )}

          <footer className="nc-sign-row">
            <p className="nc-sign-note">
              {t('contract.signNote')}
            </p>
            <button className="mk-cta nc-sign brief-cta" onClick={() => props.onSign(canFire, ironman)} disabled={props.busy} data-nav data-nav-default>
              <Icon size={18}><Icons.Signing /></Icon>
              {props.busy ? t('contract.signing') : t('contract.sign')}
            </button>
          </footer>
        </article>
      </main>

      <footer className="nc-bar slim mk-enter d2">
        <KeyHints hints={[['Enter', t('keys.sign')], ['Esc', t('keys.backClubs')]]} />
      </footer>
    </div>
  )
}
