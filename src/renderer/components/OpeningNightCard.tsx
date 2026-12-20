/**
 * OPENING NIGHT CARD (EXCELLENCE B1.2, engine/career/openingNight.ts): the hook
 * the first session ends on. Camp has broken and the next Continue jumps to the
 * opener, so this is where a new GM would put the game down; the card gives him
 * the reason to come back, all of it from his save: the promise he made, the
 * man who is hurt or wants out, the kid's debut, the old club in the other room.
 * Shown on the dashboard (compact, in the banner row) and on the camp-break
 * screen (full). Never a gate: Continue does not know it exists.
 */
import type { OpeningNightView, OpeningThreadKind } from '../../engine/career/openingNight'
import { useNav } from './NavContext'
import { Icon } from './primitives'
import { Icons } from './icons'
import { t } from '../i18n'
import type { DashboardView } from '../../worker/protocol'
import { useClient, useScreenData } from '../hooks/useSim'

const KIND_ICON: Record<OpeningThreadKind, () => JSX.Element> = {
  promise: () => <Icons.Deal />,
  crisis: () => <Icons.Warning />,
  story: () => <Icons.Star />,
  stakes: () => <Icons.Board />,
}

export function OpeningNightCard(props: { view: OpeningNightView; variant?: 'banner' | 'full' }): JSX.Element {
  const nav = useNav()
  const v = props.view
  const full = props.variant === 'full'
  const openPlayer = (id?: string): void => { if (id) nav.navigate('player', { playerId: id }) }
  return (
    <section className={`opening-night${full ? ' is-full' : ''}`} aria-label={t('opening.aria')} data-hook={v.headlineKind}>
      <div className="opening-night-kicker">
        <span className="opening-night-tag">{t('opening.kicker')}</span>
        <span>{v.dateLabel}</span>
        <span aria-hidden>·</span>
        <span>{v.matchup}</span>
      </div>
      <div className="opening-night-body">
        <span className={`opening-night-icon k-${v.headlineKind}`} aria-hidden><Icon size={18}>{KIND_ICON[v.headlineKind]()}</Icon></span>
        {v.playerId ? (
          <button className="opening-night-headline is-link" onClick={() => openPlayer(v.playerId)}>{v.headline}</button>
        ) : (
          <p className="opening-night-headline">{v.headline}</p>
        )}
      </div>
      {v.threads.length > 0 && (
        <ul className="opening-night-threads">
          {v.threads.map((th, i) => (
            <li key={i} className={`k-${th.kind}`}>
              <Icon size={14}>{KIND_ICON[th.kind]()}</Icon>
              {th.playerId
                ? <button className="opening-night-thread-link" onClick={() => openPlayer(th.playerId)}>{th.text}</button>
                : <span>{th.text}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="opening-night-actions">
        <button className="btn btn-sm" onClick={() => nav.navigate('tactics')}>{t('opening.lines')}</button>
      </div>
    </section>
  )
}

/** The card off the live dashboard, for screens that don't carry it (camp break). */
export function OpeningNightLive(): JSX.Element | null {
  const client = useClient()
  const { data } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null),
  )
  return data?.openingNight ? <OpeningNightCard view={data.openingNight} variant="full" /> : null
}
