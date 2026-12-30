/**
 * Club Info — the club's own page, for any NHL club.
 *
 * Built to read like a club, not a form: the crest and colours up top, the
 * honours, the legends and icons wall, the men the fans love today, the
 * numbers in the rafters, the club's own record book, rivals, captains and the
 * last few seasons. Every card hides itself when the club has nothing to put
 * in it (no empty "no data yet" boxes), and every name opens the thing.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type {
  ClubInfoView,
  ClubRecordRowView,
  ClubStatusCardView,
  LeagueTeamsView,
} from '../../engine/career/views'
import { PlayerLink, TeamLink, useNav } from '../components/NavContext'
import { t, useT } from '../i18n'
import { uniformsBridge } from '../lib/uniforms'
import { UniformEditorScreen } from './UniformEditorScreen'
import { PlayerFace } from '../components/PlayerFace'
import { CrestView, useClubIdentity } from '../components/Crest'
import { KitTrio } from '../components/JerseySwatch'
import { crestStyle, teamColorHex } from '../components/ThemeScope'
import { ClubStatusBadge, CLUB_TIER_UI } from '../components/ClubStatusBadge'
import { Panel, ScreenStateNotices } from '../components/ui'
import { fmtMoney } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { seasonLabel, titleYear } from '@engine/shared/seasonLabel'

function ordinal(n: number): string {
  if (n <= 0) return '—'
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!)
}

const MANDATE_LABEL: Record<string, string> = {
  cupOrBust: 'Win the Cup', contend: 'Contend', makePlayoffs: 'Make the playoffs',
  competeRespectably: 'Compete respectably', developYouth: 'Develop the youth',
  rebuild: 'Rebuild', cutCosts: 'Cut costs',
}

export function ClubInfoPage(props: { teamId?: string; footer?: ReactNode }): JSX.Element {
  const client = useClient()
  const { data: club, loading, error } = useScreenData<ClubInfoView>(
    () => client.getClubInfo(props.teamId),
    (r) => (r.type === 'clubInfo' ? r.clubInfo : null),
  )
  return (
    <section className="stack ci-page">
      <ScreenStateNotices
        loading={loading && !club}
        error={error}
        empty={!loading && !error && !club}
        emptyText="No club data."
      />
      {club && <ClubBody club={club} />}
      {props.footer}
    </section>
  )
}

function ClubBody({ club }: { club: ClubInfoView }): JSX.Element {
  const primary = club.colors ? teamColorHex(club.colors.primary) : 'var(--accent)'
  const secondary = club.colors ? teamColorHex(club.colors.secondary) : 'var(--accent2)'
  const legends = (club.wall ?? []).filter((c) => c.tier === 'legend')
  const icons = (club.wall ?? []).filter((c) => c.tier === 'icon')
  return (
    <>
      <Hero club={club} primary={primary} secondary={secondary} />
      {club.honours && <Honours club={club} />}

      <div className="ci-grid">
        <div className="ci-main stack">
          {(legends.length > 0 || icons.length > 0) && (
            <Panel title="Legends & icons">
              {legends.length > 0 && <WallSection label="Club legends" cards={legends} />}
              {icons.length > 0 && <WallSection label="Club icons" cards={icons} />}
            </Panel>
          )}
          {club.current && club.current.length > 0 && (
            <Panel title="In the room today">
              <div className="ci-room">
                {club.current.map((c) => <RoomCard key={c.playerId} c={c} />)}
              </div>
              {club.formerFavourites && club.formerFavourites.length > 0 && (
                <FormerFavourites cards={club.formerFavourites} />
              )}
            </Panel>
          )}
          {(!club.current || club.current.length === 0) && club.formerFavourites && club.formerFavourites.length > 0 && (
            <Panel title="Fan favourites of years past">
              <FormerFavourites cards={club.formerFavourites} bare />
            </Panel>
          )}
          {club.clubRecords && <RecordBook book={club.clubRecords} />}
          {club.recentSeasons && club.recentSeasons.length > 0 && (
            <Panel title="Recent seasons">
              <div className="ci-seasons">
                {club.recentSeasons.map((s) => (
                  <div key={s.year} className={`ci-season ci-season-${s.playoff}`} title={s.captainName ? `Captain: ${s.captainName}` : undefined}>
                    <div className="ci-season-year">{seasonLabel(s.year)}</div>
                    <div className="ci-season-rank">{ordinal(s.rank)}</div>
                    <div className="ci-season-rec">{s.record} · {s.points} pts</div>
                    <div className="ci-season-po">{s.playoffLabel}</div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>

        <div className="ci-side stack">
          <KitsPanel teamId={club.teamId} abbr={club.abbreviation} />
          {club.retiredNumbers && club.retiredNumbers.length > 0 && (
            <Panel title="In the rafters">
              <div className="ci-rafters">
                {club.retiredNumbers.slice().sort((a, b) => a.number - b.number).map((r) => (
                  <div
                    key={r.number}
                    className="ci-banner"
                    style={club.colors ? crestStyle(club.colors.primary, club.colors.secondary) : { background: primary, color: '#fff', borderColor: secondary }}
                    title={r.year ? `${r.player} · raised ${r.year}` : r.player}
                  >
                    <div className="ci-banner-num">{r.number}</div>
                    <div className="ci-banner-name">
                      {r.playerId ? <PlayerLink playerId={r.playerId} name={surname(r.player)} /> : surname(r.player)}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {club.isUser && club.mandate && <VisionCard club={club} />}
          {club.rivalsDetail && club.rivalsDetail.length > 0 && (
            <Panel title="Rivals">
              <div className="ci-rivals">
                {club.rivalsDetail.map((r) => (
                  <div key={r.teamId} className="ci-rival">
                    <div className="row-between">
                      <TeamLink teamId={r.teamId} name={r.name} />
                      <span className="muted small">{r.label}</span>
                    </div>
                    <div className="ci-heat"><div style={{ width: `${Math.max(4, Math.min(100, r.intensity))}%` }} /></div>
                    <div className="muted small">
                      {r.wins + r.losses > 0 ? `All-time ${r.wins}–${r.losses}` : `${r.meetings} meetings`}
                      {r.seriesWon + r.seriesLost > 0 ? ` · playoff series ${r.seriesWon}–${r.seriesLost}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {club.captains && club.captains.length > 0 && (
            <Panel title="Captains">
              <div className="ci-captains">
                {club.captains.map((c, i) => (
                  <div key={`${c.name}-${c.from}`} className="ci-captain">
                    <span className={`ci-c ${i === 0 ? 'ci-c-now' : ''}`}>C</span>
                    <span className="ci-captain-name">{c.playerId ? <PlayerLink playerId={c.playerId} name={c.name} /> : c.name}</span>
                    <span className="muted small">{c.from === c.to ? c.from : `${c.from}–${c.to}`}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {club.finance && (
            <Panel title="The books">
              <div className="ci-kv"><span className="muted">Payroll</span><strong>{fmtMoney(club.finance.payroll)}</strong></div>
              <div className="ci-kv"><span className="muted">Cap ceiling</span><strong>{fmtMoney(club.finance.salaryCap)}</strong></div>
              <div className="ci-kv">
                <span className="muted">Cap space</span>
                <strong style={{ color: club.finance.salaryCap - club.finance.payroll < 0 ? 'var(--danger)' : 'var(--success)' }}>
                  {fmtMoney(club.finance.salaryCap - club.finance.payroll)}
                </strong>
              </div>
              <div className="ci-kv"><span className="muted">Owner budget</span><strong>{fmtMoney(club.finance.budget)}</strong></div>
              {club.finance.fanInterest !== undefined && (
                <div className="ci-kv"><span className="muted">Fanbase</span><strong title={club.finance.fanLabel}>{club.finance.fanInterest} / 100</strong></div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}

function surname(name: string): string {
  const p = name.split(' ')
  return p[p.length - 1] ?? name
}

/* ── sweaters ── */

function KitsPanel({ teamId, abbr }: { teamId: string; abbr: string }): JSX.Element | null {
  const id = useClubIdentity(teamId)
  const [open, setOpen] = useState(false)
  if (!id && !uniformsBridge()) return null
  return (
    <Panel title="Sweaters">
      {id && <KitTrio identity={id.identity} palette={id.colors} abbr={abbr} size={76} />}
      {id?.identity.note && (
        <p className="ci-kit-note" style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.45, opacity: 0.8 }}>
          Founded {id.identity.founded}. {id.identity.note}
        </p>
      )}
      {uniformsBridge() && <button type="button" className="btn" style={{ marginTop: 10 }} onClick={() => setOpen(true)} data-testid="ci-uniforms">{t('ci.editSweaters')}</button>}
      {open && <UniformDesk teamId={teamId} onBack={() => setOpen(false)} />}
    </Panel>
  )
}

/** The uniform editor over the game, with the career's own clubs in it. */
function UniformDesk({ teamId, onBack }: { teamId: string; onBack: () => void }): JSX.Element | null {
  const client = useClient()
  const { data } = useScreenData<LeagueTeamsView>(() => client.getLeagueTeams(), (r) => (r.type === 'leagueTeams' ? r.teams : null))
  if (!data) return null
  const rows = [...data.nhl, ...data.ahl]
  const clubs = rows.map((r) => ({ name: r.name, abbr: r.abbreviation, colors: r.colors ?? { primary: 0x1a2a4a, secondary: 0xffffff }, identity: r.identity }))
  return createPortal(<div style={{ position: 'fixed', inset: 0, zIndex: 60 }}><UniformEditorScreen clubs={clubs} start={rows.find((r) => r.teamId === teamId)?.name} backLabel={t('common.back')} onBack={onBack} /></div>, document.body)
}

/* ── hero ── */

function Hero({ club, primary, secondary }: { club: ClubInfoView; primary: string; secondary: string }): JSX.Element {
  const nav = useNav()
  const cs = club.colors ? crestStyle(club.colors.primary, club.colors.secondary) : null
  const gp = club.record.gamesPlayed
  const staff = club.staffHeadline
  return (
    <div className="ci-hero" style={{ ['--ci-primary' as string]: primary, ['--ci-secondary' as string]: secondary }}>
      <div className="ci-hero-stripe" />
      <div className="ci-hero-main">
        <CrestView
          teamId={club.teamId}
          abbr={club.abbreviation}
          {...(club.colors ? { colors: club.colors } : {})}
          className="ci-crest"
          {...(cs ? { style: { ...cs } } : {})}
        />
        <div className="ci-hero-id">
          <div className="ci-eyebrow">{[club.city, club.divisionName, ...(club.conferenceName !== club.divisionName ? [club.conferenceName] : [])].join(' · ')}</div>
          <h1 className="ci-name">{club.name}</h1>
          <div className="ci-hero-chips">
            {club.arena && (
              <span className="ci-chip">{club.arena}{club.arenaCapacity ? ` · ${club.arenaCapacity.toLocaleString('en-US')} seats` : ''}</span>
            )}
            {club.affiliate && (
              <button type="button" className="ci-chip ci-chip-link" onClick={() => nav.navigate('squad', { teamId: club.affiliate!.teamId })}>
                Farm: {club.affiliate.name} ›
              </button>
            )}
            {club.lowerAffiliate && (
              <button type="button" className="ci-chip ci-chip-link" title={club.lowerAffiliate.league} onClick={() => nav.navigate('squad', { teamId: club.lowerAffiliate!.teamId })}>
                {t('lower.chip', { club: club.lowerAffiliate.name })} ›
              </button>
            )}
            {club.honours && club.honours.cups.length > 0 && (
              <span className="ci-chip ci-chip-gold">{club.honours.cups.length} {club.honours.cups.length === 1 ? 'Cup' : 'Cups'}</span>
            )}
          </div>
        </div>
        <div className="ci-hero-stats">
          <div className="ci-stat">
            <div className="ci-stat-v">{gp > 0 ? ordinal(club.leagueRank) : '—'}</div>
            <div className="ci-stat-l">League</div>
          </div>
          <div className="ci-stat">
            <div className="ci-stat-v">{gp > 0 ? ordinal(club.divisionRank) : '—'}</div>
            <div className="ci-stat-l">Division</div>
          </div>
          <div className="ci-stat">
            <div className="ci-stat-v">{club.record.wins}–{club.record.losses}–{club.record.overtimeLosses}</div>
            <div className="ci-stat-l">{club.record.points} pts · {gp} GP</div>
          </div>
        </div>
      </div>
      {staff && (staff.gm || staff.coach || staff.owner) && (
        <div className="ci-hero-staff">
          {staff.owner && <StaffChip role="Owner" name={staff.owner.name} faceId={staff.owner.faceId} />}
          {staff.gm && <StaffChip role="General manager" name={staff.gm.name} faceId={staff.gm.faceId} />}
          {staff.coach && <StaffChip role="Head coach" name={staff.coach.name} faceId={staff.coach.faceId} />}
        </div>
      )}
    </div>
  )
}

function StaffChip({ role, name, faceId }: { role: string; name: string; faceId?: string | undefined }): JSX.Element {
  return (
    <div className="ci-staff">
      <PlayerFace faceId={faceId} name={name} size={30} />
      <div>
        <div className="ci-staff-role">{role}</div>
        <div className="ci-staff-name">{name}</div>
      </div>
    </div>
  )
}

/* ── honours ── */

function Honours({ club }: { club: ClubInfoView }): JSX.Element | null {
  const h = club.honours!
  const blocks: Array<{ key: string; label: string; years: number[]; cls: string }> = [
    { key: 'cups', label: 'Championships', years: h.cups, cls: 'gold' },
    { key: 'finals', label: 'Final appearances', years: h.finals, cls: 'silver' },
    { key: 'pres', label: "Presidents' Trophies", years: h.presidents, cls: 'silver' },
    { key: 'div', label: 'Division titles', years: h.divisions, cls: 'bronze' },
  ].filter((b) => b.years.length > 0)
  if (blocks.length === 0) return null
  return (
    <div className="ci-honours">
      {blocks.map((b) => (
        <div key={b.key} className={`ci-honour ci-honour-${b.cls}`}>
          <div className="ci-honour-count">{b.years.length}</div>
          <div>
            <div className="ci-honour-label">{b.label}</div>
            <div className="ci-honour-years" title={b.years.join(', ')}>
              {b.years.slice(0, 6).join(' · ')}{b.years.length > 6 ? ` · +${b.years.length - 6}` : ''}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/* ── wall ── */

function WallSection({ label, cards }: { label: string; cards: ClubStatusCardView[] }): JSX.Element {
  return (
    <div className="ci-wall-section">
      <div className="ci-wall-label">{label}</div>
      <div className="ci-wall">
        {cards.map((c) => <WallCard key={c.playerId} c={c} />)}
      </div>
    </div>
  )
}

function WallCard({ c }: { c: ClubStatusCardView }): JSX.Element {
  const ui = CLUB_TIER_UI[c.tier]
  return (
    <div className={`ci-card ci-card-${c.tier}`} style={{ ['--tier' as string]: ui.color }}>
      <div className="ci-card-top">
        <PlayerFace faceId={c.faceId} name={c.name} size={52} />
        <div className="ci-card-id">
          <div className="ci-card-name">
            {c.historical ? <span>{c.name}</span> : <PlayerLink playerId={c.playerId} name={c.name} />}
          </div>
          <div className="ci-card-meta">
            {c.historical ? 'Before our time' : `${c.position} · ${c.years}`}
            {c.current ? <span className="ci-now">On the roster</span> : c.departed ? <span className="muted"> · {c.departed}</span> : null}
          </div>
          <div className="ci-card-badges">
            <ClubStatusBadge tier={c.tier} variant="pill" />
            {c.numberRetired !== undefined && <span className="ci-mini">No. {c.numberRetired} retired</span>}
            {c.captainYears > 0 && <span className="ci-mini">C × {c.captainYears}</span>}
            {c.cupYears.length > 0 && <span className="ci-mini ci-mini-gold">{c.cupYears.length === 1 ? `Cup ${titleYear(c.cupYears[0]!)}` : `${c.cupYears.length} Cups`}</span>}
            {c.homegrown && <span className="ci-mini">Drafted here</span>}
          </div>
        </div>
      </div>
      <div className="ci-card-headline">{c.headline}</div>
      <div className="ci-card-story">{c.story}</div>
    </div>
  )
}

function RoomCard({ c }: { c: ClubStatusCardView }): JSX.Element {
  return (
    <div className="ci-roomcard">
      <PlayerFace faceId={c.faceId} name={c.name} size={36} />
      <div style={{ minWidth: 0 }}>
        <div className="ci-roomcard-name"><PlayerLink playerId={c.playerId} name={c.name} /></div>
        <div className="ci-roomcard-meta"><ClubStatusBadge tier={c.tier} variant="pill" note={c.story} /> <span className="muted">{c.headline}</span></div>
      </div>
    </div>
  )
}

function FormerFavourites({ cards, bare }: { cards: ClubStatusCardView[]; bare?: boolean }): JSX.Element {
  return (
    <div className={bare ? '' : 'ci-former'}>
      {!bare && <div className="ci-wall-label">Fan favourites of years past</div>}
      <div className="ci-former-list">
        {cards.map((c) => (
          <span key={c.playerId} className="ci-former-chip" title={c.story}>
            <ClubStatusBadge tier="fanFavourite" />
            <PlayerLink playerId={c.playerId} name={c.name} />
            <span className="muted">{c.years}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/* ── record book ── */

function RecordBook({ book }: { book: NonNullable<ClubInfoView['clubRecords']> }): JSX.Element {
  const cols: Array<{ title: string; rows: ClubRecordRowView[]; sub: (r: ClubRecordRowView) => string }> = [
    { title: 'All-time leaders', rows: book.career, sub: () => '' },
    { title: 'Single season', rows: book.singleSeason, sub: (r: ClubRecordRowView) => (r.year ? seasonLabel(r.year) : '') },
    { title: 'Longest serving', rows: book.longestServing, sub: (r: ClubRecordRowView) => r.label },
  ].filter((c) => c.rows.length > 0)
  return (
    <Panel title="The club record book">
      <div className="ci-book">
        {cols.map((col) => (
          <div key={col.title} className="ci-book-col">
            <div className="ci-wall-label">{col.title}</div>
            {col.rows.map((r, i) => (
              <div key={`${col.title}-${r.label}-${i}`} className="ci-book-row">
                {col.title !== 'Longest serving' && <span className="ci-book-stat">{r.label}</span>}
                <span className="ci-book-name">
                  {r.playerId ? <PlayerLink playerId={r.playerId} name={r.name} /> : r.name}
                  {col.sub(r) && <span className="muted small"> {col.sub(r)}</span>}
                </span>
                <span className="ci-book-val">{r.value}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Panel>
  )
}

/* ── the board's vision, own club only ── */

function VisionCard({ club }: { club: ClubInfoView }): JSX.Element {
  const nav = useNav()
  const t = useT()
  return (
    <Panel title="The board's vision">
      <div className="ci-vision-mandate">{MANDATE_LABEL[club.mandate] ?? club.mandate}</div>
      <p className="ci-vision-quote">"{club.mandateText}"</p>
      <div className="ci-kv"><span className="muted">Target finish</span><strong>{ordinal(club.targetRank)}</strong></div>
      <div className="ci-kv"><span className="muted">Board confidence</span><strong>{club.confidenceLabel}</strong></div>
      <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => nav.navigate('board')}>
        Open Club Vision ›
      </button>
      <button type="button" className="btn btn-sm" style={{ marginTop: 8, marginLeft: 6 }} data-testid="ci-open-chronicle" onClick={() => nav.navigate('teamHistory', { tab: 'chronicle' })}>
        {t('history.chronicle.open')}
      </button>
    </Panel>
  )
}
