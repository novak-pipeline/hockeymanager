/**
 * A player with no photo, drawn in shadow and lit from behind in his club's colours
 * (docs/CARD-PACKS.md). What is drawn is picked once from his id, so a man always looks like himself:
 * pose, helmet, visor, hair, beard, sweater pattern, and for goalies the mask and its paint. His build
 * comes from his height and weight when the database has them, and his stick is on the side he shoots.
 * Legends play bareheaded in a lace-up sweater; their goalies wear fibreglass.
 */
import { useId, type ReactNode } from 'react'
import type { CardView } from '../../../worker/protocol'

export interface PortraitProps {
  card: Pick<CardView, 'playerId' | 'pos' | 'print' | 'faceId' | 'age' | 'name' | 'number' | 'shoots' | 'legend' | 'bio' | 'teamId' | 'colors'>
  primary: string
  secondary: string
}

/** A steady stream of small picks from a player id. */
function picker(id: string): (n: number) => number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (n) => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) % n }
}

const INK = '#070b12', RIM = '#f3f9fe'
const BODY = 'M4 244 C 8 190 34 168 84 150 L 96 138 C 108 152 134 152 146 138 L 158 150 C 208 168 232 190 236 244 Z'

interface Look {
  u: (n: string) => string
  primary: string
  secondary: string
  helmet: number
  visor: number
  hair: number
  beard: number
  stripes: number
  paint: number
  old: boolean
}

/* ────────────── heads: drawn once at bust size, scaled down for the full figures ────────────── */

const HAIR_BACK: ReadonlyArray<string | null> = [
  null,
  // curls out from under the helmet
  'M76 92 C 66 104 68 124 76 132 C 80 122 82 112 84 100 Z M164 92 C 174 104 172 124 164 132 C 160 122 158 112 157 100 Z',
  // the full flow, to the collar
  'M74 84 C 56 108 62 140 72 154 C 84 148 88 124 86 98 Z M166 84 C 184 108 178 140 168 154 C 156 148 152 124 155 98 Z',
  null,
]

function Face({ k }: { k: Look }): JSX.Element {
  return (
    <>
      <path d="M96 116 L96 152 L120 172 L146 152 L146 116 Z" fill="#0b111b" />
      <path d="M84 76 C 82 112 92 142 118 146 C 146 144 158 112 157 76 Z" fill={k.u('f')} />
      {k.beard === 1 && <path d="M86 102 C 88 130 98 146 119 148 C 141 146 153 130 155 102 C 148 116 140 120 120 119 C 102 120 92 116 86 102 Z" fill={INK} opacity={k.old ? 0.5 : 0.75} />}
      {k.beard === 2 && <path d="M85 98 C 84 136 98 162 119 164 C 142 162 157 136 156 98 C 150 116 138 119 120 118 C 102 119 90 116 85 98 Z" fill={INK} opacity={k.old ? 0.5 : 0.9} />}
      {k.beard === 3 && <path d="M100 117 C 108 110 132 110 140 117 C 134 121 106 121 100 117 Z" fill={INK} opacity="0.95" />}
    </>
  )
}

function SkaterHead({ k }: { k: Look }): JSX.Element {
  const back = HAIR_BACK[k.hair]
  return (
    <>
      {back && <path d={back} fill={INK} />}
      <Face k={k} />
      <path d="M72 82 C 66 36 94 16 124 16 C 156 16 176 40 169 84 L 160 88 C 158 72 152 66 140 66 L 92 66 C 84 70 82 80 81 92 Z" fill={k.u('h')} />
      {k.helmet === 0 && <path d="M124 16 C 156 16 176 40 169 84 L 162 86 C 162 52 146 34 106 20 C 112 17 118 16 124 16 Z" fill={k.primary} opacity="0.75" />}
      {k.helmet === 1 && <><path d="M72 82 C 66 36 94 16 124 16 C 156 16 176 40 169 84 L 160 72 C 148 60 92 60 80 74 Z" fill={k.primary} opacity="0.85" /><path d="M106 18 C 102 34 102 48 104 62 M136 18 C 141 34 141 48 139 62" fill="none" stroke={INK} strokeWidth="4" opacity="0.55" /></>}
      {k.helmet === 2 && <><path d="M72 82 C 66 36 94 16 124 16 C 156 16 176 40 169 84 L 160 72 C 148 60 92 60 80 74 Z" fill="#dbe5ee" opacity="0.9" /><path d="M110 17 L134 17 L131 60 L113 60 Z" fill={k.primary} opacity="0.9" /></>}
      {k.helmet === 3 && <path d="M78 50 C 92 24 150 22 166 50 L 168 62 C 148 44 96 44 76 64 Z" fill={k.secondary} opacity="0.85" />}
      <path d="M92 34 C 104 24 134 22 150 34" fill="none" stroke={INK} strokeWidth="3" opacity="0.6" />
      {k.visor === 0 && <path d="M84 70 C 104 62 142 62 160 72 L 158 96 C 140 106 104 106 86 96 Z" fill={k.u('v')} stroke={RIM} strokeOpacity="0.5" strokeWidth="1.2" />}
      {k.visor === 1 && <path d="M83 68 C 104 60 142 60 161 70 L 157 112 C 140 124 104 124 87 112 Z" fill={INK} fillOpacity="0.72" stroke={RIM} strokeOpacity="0.55" strokeWidth="1.2" />}
      {k.visor === 1 && <path d="M92 74 C 104 69 116 68 126 68 L 108 106 C 100 106 94 104 91 102 Z" fill={RIM} opacity="0.2" />}
      {k.visor === 2 && <path d="M84 71 C 104 65 142 65 160 73" fill="none" stroke={INK} strokeWidth="4" />}
      <path d="M83 94 C 84 120 94 142 116 150" fill="none" stroke={INK} strokeWidth="4.5" />
      <path d="M74 72 C 76 40 96 24 118 21" fill="none" stroke={RIM} strokeOpacity="0.8" strokeWidth="3" strokeLinecap="round" />
    </>
  )
}

/** Before helmets. Four cuts of hair, one of them mostly gone. */
const OLD_HAIR: readonly string[] = [
  'M80 84 C 74 40 98 22 122 22 C 150 22 166 44 160 86 C 156 66 148 56 132 56 C 112 58 92 56 86 66 Z',
  'M78 108 C 62 60 88 18 124 18 C 160 18 178 58 164 110 C 162 84 156 66 138 58 C 118 64 96 58 88 70 C 84 82 82 94 78 108 Z',
  'M80 78 C 78 46 92 26 108 24 C 130 16 158 26 162 56 C 163 66 162 74 160 82 C 156 64 150 52 134 46 C 118 50 100 46 90 58 C 85 64 83 70 80 78 Z',
  'M81 90 C 76 74 80 62 86 58 C 85 70 86 80 84 92 Z M160 90 C 165 74 161 62 155 58 C 156 70 155 80 157 92 Z',
]
function OldHead({ k, goalie }: { k: Look; goalie: boolean }): JSX.Element {
  if (goalie && k.paint !== 3) {
    return (
      <>
        <path d="M76 92 C 66 44 92 20 122 20 C 152 20 178 44 166 92 Z" fill={INK} />
        <path d="M96 116 L96 152 L120 172 L146 152 L146 116 Z" fill="#0b111b" />
        <path d="M82 62 C 84 38 104 30 121 30 C 139 30 157 38 160 62 C 164 108 148 150 121 154 C 94 150 78 108 82 62 Z" fill="#d9d4c4" />
        <path d="M121 30 C 139 30 157 38 160 62 C 164 108 148 150 121 154 Z" fill="#000" opacity="0.28" />
        <path d="M93 80 C 100 73 110 74 114 82 C 108 90 98 90 93 80 Z M128 82 C 132 74 142 73 149 80 C 144 90 134 90 128 82 Z" fill={INK} />
        <path d="M108 122 L134 122 L132 129 L110 129 Z" fill={INK} />
        {[[104, 102], [138, 102], [112, 108], [130, 108], [121, 60], [108, 62], [134, 62]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" fill={INK} />)}
        {k.paint === 1 && <path d="M86 58 L156 58 L154 50 C 140 38 102 38 88 50 Z" fill={k.primary} />}
        {k.paint === 2 && <path d="M146 92 l10 14 m-2 -14 l-8 14 M92 108 l8 12 m0 -12 l-8 12" stroke={INK} strokeWidth="2.4" />}
        <path d="M84 66 C 86 48 98 36 114 33" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </>
    )
  }
  return (
    <>
      <Face k={k} />
      {k.hair !== 3 && <path d="M84 80 C 82 50 100 34 122 34 C 146 34 158 52 157 80 Z" fill={k.u('f')} />}
      {k.hair === 3 && <path d="M84 80 C 80 46 98 26 121 26 C 145 26 162 46 157 80 Z" fill={k.u('f')} />}
      <path d={OLD_HAIR[k.hair]!} fill="#0b111b" />
      <path d="M84 60 C 90 38 106 28 124 28" fill="none" stroke={RIM} strokeOpacity="0.6" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M84 78 C 83 104 90 128 108 140" fill="none" stroke="#e9f2f8" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />
      <path d="M98 84 h14 M128 84 h14" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity="0.7" />
    </>
  )
}

function GoalieHead({ k }: { k: Look }): JSX.Element {
  return (
    <>
      <path d="M70 84 C 66 34 96 14 121 14 C 148 14 176 34 172 84 C 170 122 150 156 121 160 C 92 156 73 122 70 84 Z" fill={k.paint === 2 ? '#dfe7ee' : k.u('h')} />
      {k.paint === 0 && <><path d="M121 14 C 148 14 176 34 172 84 L 148 70 C 140 50 102 50 94 70 L 70 84 C 66 34 96 14 121 14 Z" fill={k.primary} opacity="0.92" /><path d="M112 15 L130 15 L127 54 L115 54 Z" fill={k.secondary} opacity="0.95" /></>}
      {k.paint === 1 && <><path d="M70 84 C 66 34 96 14 121 14 L121 160 C 92 156 73 122 70 84 Z" fill={k.primary} opacity="0.95" /><path d="M121 14 C 148 14 176 34 172 84 C 170 122 150 156 121 160 Z" fill={k.secondary} opacity="0.8" /></>}
      {k.paint === 2 && <path d="M72 70 C 82 64 88 44 84 34 C 98 44 100 34 104 18 C 112 32 118 34 121 22 C 125 34 131 32 138 18 C 142 34 146 44 158 34 C 154 44 160 64 171 70 C 170 44 150 14 121 14 C 92 14 72 44 72 70 Z" fill={k.primary} />}
      {k.paint === 3 && <><path d="M76 60 C 90 40 152 40 167 60 L 170 74 C 150 56 92 56 72 74 Z" fill={k.secondary} /><path d="M84 124 L121 146 L158 124 L150 140 L121 160 L92 140 Z" fill={k.primary} /><path d="M121 17 l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1 Z" fill={k.secondary} /></>}
      <path d="M90 78 C 102 62 140 62 152 78 L 150 116 C 142 132 100 132 92 116 Z" fill="#05080e" />
      <g stroke="#cfdbe6" strokeWidth="2.6" fill="none" strokeLinecap="round">
        <path d="M91 88 C 106 80 136 80 151 88" /><path d="M91 101 C 106 95 136 95 151 101" /><path d="M94 115 C 108 111 134 111 148 115" />
        <path d="M105 69 L104 126" /><path d="M121 66 L121 130" /><path d="M137 69 L138 126" />
      </g>
      <path d="M74 70 C 78 38 98 22 116 20" fill="none" stroke={RIM} strokeOpacity="0.75" strokeWidth="3" strokeLinecap="round" />
    </>
  )
}

/* ────────────── sweaters ────────────── */

function Bust({ k, children }: { k: Look; children: ReactNode }): JSX.Element {
  return (
    <>
      <path d={BODY} fill={k.u('j')} />
      <g clipPath={k.u('c')}>
        {k.stripes === 0 && <><path d="M-10 196 C 60 176 180 176 250 196 L 250 214 C 180 194 60 194 -10 214 Z" fill={k.secondary} opacity="0.9" /><path d="M-10 221 C 60 201 180 201 250 221 L 250 228 C 180 208 60 208 -10 228 Z" fill={k.secondary} opacity="0.6" /></>}
        {k.stripes === 1 && <path d="M-10 190 L84 138 L120 176 L156 138 L250 190 L250 150 L0 120 Z" fill={k.secondary} opacity="0.85" />}
        {k.stripes === 2 && <><path d="M30 244 C 34 208 40 186 52 160 L 66 154 C 54 184 48 210 46 244 Z" fill={k.secondary} opacity="0.9" /><path d="M210 244 C 206 208 200 186 188 160 L 174 154 C 186 184 192 210 194 244 Z" fill={k.secondary} opacity="0.9" /></>}
        <path d="M72 148 L120 190 L168 148 L168 136 L72 136 Z" fill={INK} opacity="0.5" />
        {k.old
          ? <><path d="M88 146 L106 196 L134 196 L152 146" fill="none" stroke={k.secondary} strokeWidth="8" /><path d="M106 164 L134 172 M134 164 L106 172 M107 178 L133 186 M133 178 L107 186" stroke="#e8dcc0" strokeWidth="2.2" /></>
          : <path d="M86 146 L120 176 L154 146" fill="none" stroke={k.secondary} strokeWidth="7" />}
      </g>
      <path d={BODY} fill="none" stroke="#e9f2f8" strokeOpacity="0.45" strokeWidth="1.6" />
      {children}
      <path d="M18 204 C 24 176 48 162 82 152" fill="none" stroke={RIM} strokeOpacity="0.7" strokeWidth="2.6" strokeLinecap="round" />
    </>
  )
}

/** A sleeve: one thick bent line, its cuff stripes, and the glove at the end of it. */
function Arm({ k, d, at, turn = 0, stripe }: { k: Look; d: string; at: readonly [number, number]; turn?: number; stripe: string }): JSX.Element {
  return (
    <>
      <path d={d} fill="none" stroke={INK} strokeOpacity="0.55" strokeWidth="41" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={k.primary} strokeWidth="38" strokeLinecap="round" strokeLinejoin="round" />
      <path d={stripe} fill="none" stroke={k.secondary} strokeWidth="38" strokeOpacity="0.9" />
      <g transform={`translate(${at[0]} ${at[1]}) rotate(${turn})`}>
        <rect x="-20" y="-20" width="40" height="42" rx="13" fill="#10161f" />
        <path d="M-20 -8 H20 M-9 2 V21 M2 2 V21 M11 2 V21" stroke={k.secondary} strokeOpacity="0.6" strokeWidth="2.4" />
        <rect x="-22" y="-25" width="44" height="13" rx="5" fill={k.secondary} opacity="0.9" />
      </g>
    </>
  )
}
const Stick = ({ d, blade }: { d: string; blade: string }): JSX.Element => (
  <>
    <path d={d} stroke="#05080d" strokeWidth="9" strokeLinecap="round" />
    <path d={d} stroke="#c8a36a" strokeWidth="6" strokeLinecap="round" />
    <path d={blade} fill="none" stroke="#11161e" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
  </>
)
function Torso({ k, d }: { k: Look; d: string }): JSX.Element {
  return (
    <>
      <path d="M78 190 L166 190 L186 250 L58 250 Z" fill="#0d131d" />
      <path d={d} fill={k.u('j')} />
      <path d="M86 176 C 106 183 138 183 158 176 L 160 190 C 138 197 106 197 84 190 Z" fill={k.secondary} opacity="0.92" />
      <path d="M96 92 L122 116 L148 92" fill="none" stroke={k.secondary} strokeWidth="6" />
    </>
  )
}
const CHEST = 'M74 104 C 82 90 98 86 122 86 C 146 86 164 90 170 104 C 172 136 166 168 162 200 C 138 208 104 208 82 200 C 78 168 72 136 74 104 Z'

/* ────────────── poses ────────────── */

type Pose = 'bust' | 'carry' | 'cheer' | 'ready' | 'back' | 'mask' | 'crouch' | 'glove'

function Figure({ k, pose, name, number, head }: { k: Look; pose: Pose; name: string; number: number | undefined; head: JSX.Element }): JSX.Element {
  switch (pose) {
    case 'carry':
      return (
        <>
          <Arm k={k} d="M162 112 L196 142 L164 168" at={[154, 172]} turn={62} stripe="M188 148 L176 158" />
          <Torso k={k} d={CHEST} />
          <Stick d="M170 160 L34 222" blade="M38 220 L10 230 L-6 224" />
          <Arm k={k} d="M82 114 L54 156 L84 190" at={[92, 196]} turn={-38} stripe="M62 168 L73 180" />
          <ellipse cx="14" cy="236" rx="12" ry="4.6" fill="#020306" />
          <g transform="translate(58 -8) scale(0.66)">{head}</g>
        </>
      )
    case 'cheer':
      return (
        <>
          {/* the stick in both hands, over his head */}
          <g transform="translate(0 22)">
            <Torso k={k} d={CHEST} />
            <Arm k={k} d="M84 112 L38 92 L44 46" at={[46, 20]} turn={184} stripe="M40 74 L42 60" />
            <Arm k={k} d="M160 112 L206 92 L200 46" at={[198, 14]} turn={176} stripe="M204 74 L202 60" />
            <Stick d="M14 20 L226 10" blade="M20 20 L2 16 L-12 0" />
            {[[46, 18], [198, 12]].map(([x, y]) => <path key={x} d={`M${x! - 15} ${y! - 7} q4 -7 8 0 q4 -7 8 0 q4 -7 8 0 q3 -5 6 2 l0 11 l-30 1 Z`} fill="#1a222e" stroke={k.secondary} strokeOpacity="0.5" strokeWidth="1.6" />)}
            <g transform="translate(54 4) scale(0.68)">{head}</g>
          </g>
        </>
      )
    case 'ready':
      return (
        <>
          <path d="M44 250 C 52 206 78 186 122 186 C 166 186 192 206 200 250 Z" fill="#0d131d" />
          <path d="M44 138 C 58 108 88 100 122 100 C 156 100 186 108 200 138 C 204 172 180 206 122 208 C 64 206 40 172 44 138 Z" fill={k.u('j')} />
          <path d="M56 178 C 80 198 164 198 188 178 L 182 192 C 158 210 86 210 62 192 Z" fill={k.secondary} opacity="0.92" />
          <Stick d="M204 186 L46 226" blade="M50 225 L24 236 L4 230" />
          <Arm k={k} d="M58 134 L42 178 L76 208" at={[86, 214]} turn={-46} stripe="M48 186 L60 196" />
          <Arm k={k} d="M186 134 L208 168 L178 188" at={[170, 194]} turn={56} stripe="M202 174 L190 182" />
          <g transform="translate(36 12) scale(0.72)">{head}</g>
        </>
      )
    case 'back': {
      const last = name.slice(name.lastIndexOf(' ') + 1).toUpperCase()
      return (
        <g transform="translate(19 -10) scale(0.84)">
          <path d="M0 300 L0 244 C 2 176 30 144 78 126 C 98 120 142 120 162 126 C 210 144 238 176 240 244 L240 300 Z" fill={k.u('j')} />
          <path d="M0 300 L0 244 C 1 214 8 190 22 170 L 44 184 C 32 202 27 222 27 244 L27 300 Z M240 300 L240 244 C 239 214 232 190 218 170 L 196 184 C 208 202 213 222 213 244 L213 300 Z" fill={k.secondary} opacity="0.85" />
          <path d="M84 126 C 104 136 136 136 156 126 L 160 138 C 136 148 104 148 80 138 Z" fill={k.secondary} opacity="0.9" />
          {HAIR_BACK[k.hair] && <path d="M88 84 C 84 112 88 132 96 142 C 110 148 130 148 144 142 C 152 132 156 112 152 84 Z" fill={INK} />}
          <path d="M100 100 L140 100 L144 132 C 130 138 110 138 96 132 Z" fill="#0b111b" />
          <path d="M80 70 C 76 26 98 6 120 6 C 142 6 164 26 160 70 C 158 92 148 104 120 104 C 92 104 82 92 80 70 Z" fill={k.helmet === 2 ? '#d6e0ea' : k.helmet === 1 ? k.primary : k.u('h')} />
          <path d="M98 12 C 94 40 96 74 102 100 M142 12 C 146 40 144 74 138 100 M84 60 C 104 68 136 68 156 60" fill="none" stroke={INK} strokeWidth="3" opacity="0.5" />
          <path d="M82 62 C 82 34 94 16 112 10" fill="none" stroke={RIM} strokeOpacity="0.75" strokeWidth="3" strokeLinecap="round" />
          <text x="120" y="166" textAnchor="middle" fontSize={last.length > 11 ? 15 : last.length > 8 ? 18 : 21} fontWeight="800" letterSpacing="1.5" fill={k.secondary} style={{ fontFamily: 'var(--rs-font-display)' }}>{last}</text>
          <text x="120" y="240" textAnchor="middle" fontSize="88" fontWeight="800" fill={k.secondary} stroke={INK} strokeOpacity="0.5" strokeWidth="3" paintOrder="stroke" style={{ fontFamily: 'var(--rs-font-display)' }}>{number}</text>
        </g>
      )
    }
    case 'crouch':
    case 'glove': {
      const up = pose === 'glove'
      return (
        <>
          <path d="M58 118 C 74 98 96 92 122 92 C 148 92 170 98 186 118 C 194 150 184 186 170 204 L 74 204 C 60 186 50 150 58 118 Z" fill={k.u('j')} />
          <path d="M64 170 C 90 180 154 180 180 170 L 176 186 C 152 194 92 194 68 186 Z" fill={k.secondary} opacity="0.92" />
          {/* pads */}
          {[[-1, 64], [1, 178]].map(([s, x]) => (
            <g key={x} transform={`translate(${x} 212) rotate(${s! * (up ? -24 : -14)})`}>
              <rect x="-30" y="-34" width="60" height="96" rx="14" fill="#e6edf3" />
              <rect x="-30" y="-34" width="60" height="96" rx="14" fill="none" stroke={INK} strokeOpacity="0.6" strokeWidth="2.4" />
              <path d="M-30 -10 H30 M-30 2 H30" stroke={k.primary} strokeWidth="8" /><path d="M-14 -34 V62 M14 -34 V62" stroke={INK} strokeOpacity="0.28" strokeWidth="2.4" />
            </g>
          ))}
          {/* stick and blocker */}
          <path d="M196 118 L150 214 L136 240" stroke="#c8a36a" strokeWidth="8" fill="none" strokeLinecap="round" />
          <path d="M166 180 L138 238" stroke="#e8dfcb" strokeWidth="17" strokeLinecap="round" />
          <Arm k={k} d="M172 120 L204 146 L190 168" at={[188, 168]} turn={24} stripe="M203 150 L197 160" />
          <g transform="translate(192 164) rotate(26)"><rect x="-19" y="-31" width="38" height="62" rx="7" fill="#e6edf3" stroke={INK} strokeOpacity="0.6" strokeWidth="2.4" /><path d="M-19 -9 H19 M-19 3 H19" stroke={k.primary} strokeWidth="7" /></g>
          {/* catching glove */}
          <path d={up ? 'M72 122 L34 112 L26 78' : 'M72 122 L40 148 L38 166'} fill="none" stroke={k.primary} strokeWidth="38" strokeLinecap="round" strokeLinejoin="round" />
          <g transform={up ? 'translate(26 58) rotate(-12)' : 'translate(34 168) rotate(-24)'}>
            <path d="M-26 8 C -32 -24 -6 -38 14 -30 C 32 -22 32 12 18 26 C 4 36 -20 30 -26 8 Z" fill="#e6edf3" stroke={INK} strokeOpacity="0.6" strokeWidth="2.4" />
            <path d="M-16 4 C -18 -16 0 -24 12 -19 C 22 -12 20 8 10 15 C 0 20 -14 18 -16 4 Z" fill="#171d27" /><path d="M-26 8 C -20 30 4 36 18 26 L 14 18 C 2 24 -14 20 -18 4 Z" fill={k.primary} />
            {up && <ellipse cx="-2" cy="-3" rx="9" ry="6" fill="#020306" />}
          </g>
          <g transform="translate(40 8) scale(0.68)">{head}</g>
        </>
      )
    }
    default:
      return <Bust k={k}>{head}</Bust>
  }
}

export function DrawnPlayer({ card, primary, secondary }: PortraitProps): JSX.Element {
  const uid = useId().replace(/:/g, '')
  const goalie = card.pos === 'G'
  const old = card.print === 'legend' || card.legend !== undefined
  const pick = picker(card.playerId)
  const u = (n: string): string => `url(#${uid}${n})`
  const roll = pick(10)
  const k: Look = { u, primary, secondary, helmet: pick(4), visor: pick(5) < 2 ? 0 : pick(3), hair: pick(4), beard: pick(5) < 2 ? 0 : 1 + pick(3), stripes: pick(3), paint: pick(4), old }
  // the sweater seen from behind needs a number to read
  const skater: readonly Pose[] = card.number !== undefined && !old ? ['bust', 'bust', 'bust', 'carry', 'carry', 'ready', 'ready', 'cheer', 'back', 'back'] : ['bust', 'bust', 'bust', 'bust', 'carry', 'carry', 'ready', 'ready', 'cheer', 'bust']
  const keeper: readonly Pose[] = ['mask', 'mask', 'mask', 'mask', 'crouch', 'crouch', 'crouch', 'glove', 'glove', 'glove']
  const pose = (goalie ? keeper : skater)[roll]!
  // sticks are drawn for a left shot; a goalie's glove is on his left hand unless he catches right
  const flip = card.shoots ? card.shoots === 'R' : pick(2) === 1
  const mirrored = pose === 'back' ? false : pose === 'bust' || pose === 'mask' ? pick(2) === 1 : flip
  // build: 5'9" and slight to 6'7" and wide, from the printed bio
  const lb = Number(/(\d+) lb/.exec(card.bio.join(' '))?.[1] ?? 0)
  const wide = 1 + (lb > 0 ? Math.max(-0.08, Math.min(0.1, (lb - 200) / 400)) : (pick(5) - 2) * 0.03)
  const head = old ? <OldHead k={k} goalie={goalie} /> : goalie ? <GoalieHead k={k} /> : <SkaterHead k={k} />
  return (
    <svg className="gc-drawn" viewBox="0 0 240 240" preserveAspectRatio="xMidYMax slice" aria-hidden data-pose={pose}>
      <defs>
        <linearGradient id={`${uid}j`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={primary} /><stop offset="1" stopColor="#05080e" stopOpacity="0.92" /></linearGradient>
        <linearGradient id={`${uid}h`} x1="0" y1="0" x2="1" y2="0.7"><stop offset="0" stopColor="#46536a" /><stop offset="0.5" stopColor="#1b2433" /><stop offset="1" stopColor="#080c14" /></linearGradient>
        <linearGradient id={`${uid}f`} gradientUnits="userSpaceOnUse" x1="84" y1="60" x2="160" y2="96"><stop offset="0" stopColor="#4a566d" /><stop offset="1" stopColor="#0a0f18" /></linearGradient>
        <linearGradient id={`${uid}v`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#eaf5ff" stopOpacity="0.85" /><stop offset="0.45" stopColor="#9fc4dd" stopOpacity="0.3" /><stop offset="1" stopColor="#9fc4dd" stopOpacity="0.1" /></linearGradient>
        <linearGradient id={`${uid}s`} x1="0" y1="0" x2="1" y2="0.25"><stop offset="0.3" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.5" /></linearGradient>
        <clipPath id={`${uid}c`}><path d={BODY} /></clipPath>
        {/* light from behind on the left, shadow down the right side, over the whole figure */}
        <filter id={`${uid}r`} x="-10%" y="-10%" width="120%" height="120%">
          <feOffset in="SourceAlpha" dx="2.2" dy="1.6" result="o" />
          <feComposite in="SourceAlpha" in2="o" operator="out" result="edge" />
          <feFlood floodColor={RIM} floodOpacity="0.72" /><feComposite in2="edge" operator="in" result="rim" />
          <feOffset in="SourceAlpha" dx="-30" dy="-6" result="p" /><feGaussianBlur in="p" stdDeviation="12" result="pb" />
          <feComposite in="SourceAlpha" in2="pb" operator="out" result="far" />
          <feFlood floodColor="#02050a" floodOpacity="0.55" /><feComposite in2="far" operator="in" result="shade" />
          <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="shade" /><feMergeNode in="rim" /></feMerge>
        </filter>
      </defs>
      <g transform={`translate(120 0) scale(${((mirrored ? -1 : 1) * wide).toFixed(3)} 1) translate(-120 0)`} filter={pose === 'bust' || pose === 'mask' ? undefined : u('r')}>
        <Figure k={k} pose={pose} name={card.name} number={card.number} head={head} />
      </g>
    </svg>
  )
}
