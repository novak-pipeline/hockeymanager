/**
 * The sealed pack (docs/CARD-PACKS.md): a crimped foil pouch. The crinkle in the foil is a texture drawn once
 * (finishArt.ts), lit from wherever the pointer is; every kind of pack has its own stock and its own emblem.
 *
 * It is built in pieces that share one face, so they line up until they are torn apart: the body, and the strip
 * along the top in two parts. `--tear` (0–1) runs along the tear: left of it the strip has peeled away, right of
 * it it still holds. packs.css draws the rest.
 */
import type { CSSProperties } from 'react'
import type { CardPackView } from '../../../worker/protocol'
import { CrestView } from '../Crest'
import { inkVars, useTilt } from './GameCard'
import { ensureFoil } from './finishArt'
import './wrapper.css'

/** What the foil is made of. Anything not named here is in the club's own colours. */
const STOCK: Record<string, string> = { cup: 'gold', legends: 'old', set: 'black', awards: 'velvet', playoff: 'steel', draft: 'ice' }

/** One line drawing per kind of pack, printed large behind the crest. viewBox 0 0 200 200, centre 100,100. */
const EMBLEM: Record<string, JSX.Element> = {
  // faceoff circle with its hash marks
  opening: <><circle cx="100" cy="100" r="84" /><path d="M0 100 H200 M84 6 V-8 M116 6 V-8 M84 194 V208 M116 194 V208" /><path d="M62 74 h22 v-22 M138 74 h-22 v-22 M62 126 h22 v22 M138 126 h-22 v22" /></>,
  // a podium of names: the board on draft day
  draft: <>{[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M${8 + i * 5} ${22 + i * 26} H${192 - i * 5}`} strokeWidth={i === 0 ? 10 : 4} />)}</>,
  // a bracket closing in on the middle
  playoff: <><path d="M-6 20 H34 V66 H-6 M34 43 H62 V157 H34 M-6 134 H34 V180 H-6 M206 20 H166 V66 H206 M166 43 H138 V157 H166 M206 134 H166 V180 H206" /></>,
  // laurel
  cup: <>{Array.from({ length: 9 }, (_, i) => { const a = (112 + i * 17) * Math.PI / 180; const p = (s: number): string => `translate(${(100 + s * 82 * Math.cos(a)).toFixed(1)} ${(100 + 82 * Math.sin(a) * -1 + 6).toFixed(1)}) rotate(${(s * (-(112 + i * 17) + 62)).toFixed(0)})`; return <g key={i}><path className="leaf" transform={p(1)} d="M0 -15 C 9 -6 9 6 0 15 C -9 6 -9 -6 0 -15 Z" /><path className="leaf" transform={p(-1)} d="M0 -15 C 9 -6 9 6 0 15 C -9 6 -9 -6 0 -15 Z" /></g> })}</>,
  // a puck in flight
  milestone: <><ellipse cx="100" cy="100" rx="88" ry="60" transform="rotate(-18 100 100)" /><path d="M16 126 C 20 170 90 190 150 156 C 184 138 192 112 184 74 M-20 60 H20 M-34 84 H8 M-24 108 H4" /></>,
  // target
  challenge: <><circle cx="100" cy="100" r="86" /><circle cx="100" cy="100" r="66" /><path d="M100 -6 V34 M100 166 V206 M-6 100 H34 M166 100 H206" /></>,
  // spotlights
  awards: <><path className="beam" d="M100 214 L10 -30 H66 Z M100 214 L134 -30 H190 Z M100 214 L74 -30 H126 Z" /><circle cx="100" cy="100" r="76" /></>,
  // the year as a dial
  wrapped: <><circle cx="100" cy="100" r="84" />{Array.from({ length: 24 }, (_, i) => <path key={i} transform={`rotate(${i * 15} 100 100)`} d={`M100 ${i % 2 ? 26 : 22} V38`} strokeWidth={i % 2 ? 3 : 7} />)}</>,
  // rafters
  legends: <><path d="M-6 12 H206 M-6 30 H206 M10 12 L28 30 L46 12 L64 30 L82 12 L100 30 L118 12 L136 30 L154 12 L172 30 L190 12" /><circle cx="100" cy="100" r="66" /><circle cx="100" cy="100" r="74" strokeWidth="2" /></>,
  // the pages of a binder
  mission: <><rect x="22" y="14" width="70" height="98" rx="5" transform="rotate(-9 57 63)" /><rect x="108" y="14" width="70" height="98" rx="5" transform="rotate(9 143 63)" /><rect x="65" y="4" width="70" height="98" rx="5" /></>,
  // a cut stone
  set: <><path d="M44 18 H156 L196 76 L100 194 L4 76 Z M4 76 H196 M44 18 L70 76 L100 194 L130 76 L156 18 M70 76 L100 18 L130 76" /></>,
}

function Face({ pack }: { pack: CardPackView }): JSX.Element {
  return (
    <>
      <div className="pk-art">
        <svg viewBox="0 0 200 200" aria-hidden>{EMBLEM[pack.theme] ?? EMBLEM['opening']}</svg>
        <i className="pk-stripe" />
      </div>
      <CrestView teamId={pack.teamId} abbr={pack.teamAbbr} colors={pack.colors} className="pk-crest" />
      <div className="pk-name">
        <b className={pack.name.length > 13 ? 'xlong' : pack.name.length > 9 ? 'long' : ''}>{pack.name}</b>
        <span>{pack.seasonLabel}</span>
      </div>
      <i className="pk-crinkle" /><i className="pk-swell" /><i className="pk-foil" />
      <i className="pk-crimp top" /><i className="pk-crimp foot" />
    </>
  )
}

export function PackWrapper({ pack, width }: { pack: CardPackView; width: number }): JSX.Element {
  ensureFoil()
  const t = useTilt(true)
  return (
    <div ref={t.ref} className={`pk pk-${STOCK[pack.theme] ?? 'club'}`} style={{ ...inkVars(pack.colors), ['--pw' as string]: `${width}px` } as CSSProperties} onPointerMove={t.onPointerMove} onPointerLeave={t.onPointerLeave}>
      <div className="pk-half pk-body"><Face pack={pack} /></div>
      <div className="pk-half pk-strip hold"><Face pack={pack} /></div>
      <div className="pk-half pk-strip peel"><Face pack={pack} /></div>
    </div>
  )
}
