/** The layers of a printed finish (finish.css). `win` = the stack behind the player, in his club's colour. */
import type { CSSProperties } from 'react'
import type { CardView } from '../../../worker/protocol'
import { SHARD_GROUPS } from './finishArt'

type Finish = NonNullable<CardView['finish']>

/** Where each group of shards catches the light, and in what colours. */
const SHARDS: ReadonlyArray<readonly [at: number, turn: number, c1: string, c2: string]> = [
  [0.1, 20, '#17d3ff', '#7b5cff'], [0.32, 140, '#ff5fc0', '#39b8ff'], [0.52, 250, '#2dffb8', '#2b8dff'],
  [0.7, 70, '#a88bff', '#35f0ff'], [0.88, 190, '#ffe45a', '#33cfff'], [1.06, 310, '#3f86ff', '#ff7bd6'],
]

export function FinishLayers({ finish, win }: { finish: Finish; win?: boolean }): JSX.Element {
  return (
    <div className={`fx${win ? ' win' : ''}`} aria-hidden>
      {finish === 'holo' && <><i className="bands" /><i className="fan" /><i className="cuts" /><i className="spot" /></>}
      {finish === 'prism' && (
        <>
          {SHARDS.slice(0, SHARD_GROUPS).map(([at, turn, c1, c2], i) => (
            <i key={i} className="shard" style={{ ['--m']: `var(--fx-shard${i})`, ['--at']: at, ['--turn']: `${turn}deg`, ['--c1']: c1, ['--c2']: c2 } as CSSProperties} />
          ))}
          <i className="crack" />
        </>
      )}
      {finish === 'gold' && <><i className="grain" /><i className="glow" /><i className="glint" /></>}
      {finish === 'one' && <><i className="disc" /><i className="groove" />{win && <i className="ember" />}</>}
      <i className="star" />
    </div>
  )
}
