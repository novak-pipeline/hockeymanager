/**
 * What an answer looks like on the ice: the lines (or the net, or the power play)
 * as they would be if the GM took it, and the series game by game. The men are the
 * real lineup read off the sim (playoffRoom.ts), never a sketch.
 */
import type { StaffSeriesView } from '../../../engine/career/views'
import type { PoPicture } from '../../../engine/career/playoffRoom'
import { PlayerLink } from '../NavContext'
import './meeting.css'

const lastOf = (n: string): string => n.split(' ').slice(-1)[0] ?? n

export function LineupPicture(props: { title: string; picture: PoPicture }): JSX.Element {
  const { rows } = props.picture
  const names = [...new Map(rows.flatMap((r) => r.men).map((m) => [m.playerId, m.name])).values()]
  // two men of one surname get an initial; two with the same initial as well get their whole names
  const short = (n: string): string => {
    const same = names.filter((x) => lastOf(x) === lastOf(n))
    if (same.length <= 1) return lastOf(n)
    return same.filter((x) => x[0] === n[0]).length > 1 ? n : `${n[0]}. ${lastOf(n)}`
  }
  return (
    <div className="mt-lineup" aria-live="polite">
      <b className="mt-lineup-title">{props.title}</b>
      <dl>
        {rows.map((r, i) => (
          <div key={i} className={r.them ? 'is-them' : ''}>
            <dt>{r.label}</dt>
            <dd>
              {r.men.length === 0 && <span className="muted">Nobody</span>}
              {r.men.map((m) => (
                <span key={m.playerId} className={`mt-chip${m.mark ? ` is-${m.mark}` : ''}`} title={m.name}>
                  <PlayerLink playerId={m.playerId} name={short(m.name)} />
                  {m.mark === 'hurt' && <em>hurt</em>}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** The series in one row: each game's score from our side, and where the rest are played. */
export function SeriesStrip(props: { series: StaffSeriesView }): JSX.Element {
  const { series } = props
  return (
    <ol className="mt-series" aria-label={`The series against ${series.them}, game by game`}>
      {series.games.map((g) => {
        const played = g.gf !== undefined && g.ga !== undefined
        const won = played && g.gf! > g.ga!
        const where = g.home ? 'home' : 'away'
        return (
          <li key={g.n} className={`${played ? (won ? 'is-won' : 'is-lost') : ''}${g.n === series.next ? ' is-next' : ''}`} title={`Game ${g.n}, ${where}${played ? `: ${won ? 'won' : 'lost'} ${g.gf}-${g.ga}${g.ot ? ' in overtime' : ''}` : ''}`}>
            <span>G{g.n} {where}</span>
            <b>{played ? `${won ? 'W' : 'L'} ${g.gf}-${g.ga}` : g.n === series.next ? 'Next' : '–'}</b>
          </li>
        )
      })}
    </ol>
  )
}
