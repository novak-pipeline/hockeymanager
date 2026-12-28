/**
 * YOUR NEW CLUB — place, name, division, colours, crest, sweater and farm club of a career that starts as an expansion
 * club. Ideas fill the whole form; every part can be changed, and the uniform editor opens on the same sweaters.
 */
import { useMemo, useRef } from 'react'
import { EXPANSION_IDEAS, type ExpansionIdea } from '@data/expansionClubs'
import type { ClubIdentity, CrestShape, KitSpec } from '@domain/clubIdentity'
import { plainKits } from '@domain/uniform'
import { clubSpecProblems, type ExpansionClubSpec } from '@engine/league/expansion'
import { EMBLEM_KEYS } from '@render2d/clubArt/emblems'
import { DESIGN_IDS, wearDesign, type DesignId } from '@render2d/clubArt/jerseyDesigns'
import { resolveKit } from '@render2d/clubArt/kit'
import type { ClubPalette } from '@render2d/clubArt/colour'
import type { TeamInfo } from '../../worker/protocol'
import { Icons } from '../components/icons'
import { JerseySwatch, KitTrio } from '../components/JerseySwatch'
import { ClubCrest, KeyHints, MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { t, useT, type MessageKey } from '../i18n'
import { useUniformsVersion } from '../lib/uniforms'
import './fantasyDraft.css'
import './expansion.css'

export interface ClubForm {
  city: string
  nickname: string
  abbreviation: string
  division: string
  colours: [number, number, number]
  shape: CrestShape
  emblem: string
  design: DesignId
  farm: { city: string; nickname: string; abbreviation: string }
}

const SHAPES: readonly CrestShape[] = ['shield', 'roundel', 'diamond', 'hexagon', 'oval', 'triangle', 'banner', 'pennant']
const DRAWN = EMBLEM_KEYS.filter((k) => !k.startsWith('fb'))
const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const key = (s: string): string => s.normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()

function fromIdea(i: ExpansionIdea, division: string): ClubForm {
  return {
    city: i.city, nickname: i.nickname, abbreviation: i.abbreviation, division, colours: [...i.colours], shape: i.shape, emblem: i.emblem,
    design: i.design as DesignId, farm: { ...i.farm },
  }
}
/** The ideas this league has room for: no club from the same city and no tag twice. */
const roomFor = (teams: readonly TeamInfo[]): ExpansionIdea[] => EXPANSION_IDEAS.filter((i) => !teams.some((c) => c.abbreviation === i.abbreviation || (c.city && key(c.city) === key(i.city))))
const divisionsOf = (teams: readonly TeamInfo[]): string[] => [...new Set(teams.map((c) => c.division).filter((d): d is string => !!d))]

/** The form a new club opens with. */
export const ideaForm = (teams: readonly TeamInfo[]): ClubForm => fromIdea(roomFor(teams)[0] ?? EXPANSION_IDEAS[0]!, divisionsOf(teams)[0] ?? '')

/** The form as the engine takes it: the sweaters are drawn up here from the design and the colours. */
export function specOfForm(f: ClubForm): ExpansionClubSpec {
  const palette: ClubPalette = { primary: f.colours[0], secondary: f.colours[1], tertiary: f.colours[2] }
  const plain = plainKits()
  const wear = (k: KitSpec): KitSpec => wearDesign(f.design, k, palette)
  const identity: ClubIdentity = {
    character: 'expansion', note: '', founded: 0, alternateConcept: 'colourSwap',
    crest: { shape: f.shape, motif: `emblem ${f.emblem}`, colours: ['primary', 'secondary', 'tertiary'], description: '' },
    kits: { home: wear(plain.home), away: wear(plain.away), alternate: wear(plain.alternate) },
  }
  return {
    city: f.city.trim(), nickname: f.nickname.trim(), abbreviation: f.abbreviation.trim().toUpperCase(), division: f.division, identity,
    colors: { primary: f.colours[0], secondary: f.colours[1], tertiary: f.colours[2] },
    farm: { city: f.farm.city.trim(), nickname: f.farm.nickname.trim(), abbreviation: f.farm.city.normalize('NFD').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'FRM', ...(EXPANSION_IDEAS.some((i) => i.farm.city === f.farm.city.trim()) ? { abbreviation: EXPANSION_IDEAS.find((i) => i.farm.city === f.farm.city.trim())!.farm.abbreviation } : {}) },
  }
}

export function ExpansionClubScreen(props: {
  form: ClubForm
  setForm: (f: ClubForm) => void
  teams: TeamInfo[]
  busy: boolean
  onKit: () => void
  onNext: () => void
  onBack: () => void
}): JSX.Element {
  useT()
  useUniformsVersion()
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy })
  const { form: f, setForm } = props
  const set = (p: Partial<ClubForm>): void => setForm({ ...f, ...p })
  const spec = useMemo(() => specOfForm(f), [f])
  const palette = spec.colors
  const wrong = clubSpecProblems(spec, props.teams)
  const ideas = roomFor(props.teams), divisions = divisionsOf(props.teams)
  const name = `${spec.city} ${spec.nickname}`.trim()
  const text = (label: MessageKey, value: string, max: number, on: (v: string) => void, id: string): JSX.Element => (
    <label className="xc-field"><span>{t(label)}</span><input className="input" value={value} maxLength={max} data-testid={id} onChange={(e) => on(e.target.value)} disabled={props.busy} /></label>
  )
  return (
    <div className="menu-root xc-root" ref={rootRef} data-testid="expansion-club">
      <MenuBackdrop scene="fe-board" tone="work" />
      <header className="fd-top">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav><Icon size={16}><Icons.Back /></Icon> {t('xc.back')}</button>
        <h1 className="ms-title">{t('xc.make')}</h1>
      </header>
      <main className="xc-body">
        <section className="xc-panel">
          <h2>{t('xc.ideas')}</h2>
          <div className="mk-chips">
            {ideas.map((i) => (
              <button key={i.abbreviation} className={`mk-chip${f.city === i.city && f.nickname === i.nickname ? ' on' : ''}`} onClick={() => setForm(fromIdea(i, f.division))} disabled={props.busy} data-nav>{i.city} {i.nickname}</button>
            ))}
          </div>
          <div className="xc-fields">
            {text('xc.city', f.city, 24, (city) => set({ city }), 'xc-city')}
            {text('xc.name', f.nickname, 20, (nickname) => set({ nickname }), 'xc-name')}
            {text('xc.abbr', f.abbreviation, 3, (v) => set({ abbreviation: v.toUpperCase() }), 'xc-abbr')}
          </div>
          <div className="xc-fields two">
            {text('xc.farmCity', f.farm.city, 24, (city) => set({ farm: { ...f.farm, city } }), 'xc-farm-city')}
            {text('xc.farmName', f.farm.nickname, 20, (nickname) => set({ farm: { ...f.farm, nickname } }), 'xc-farm-name')}
          </div>
          {divisions.length > 1 && (
            <>
              <h2>{t('xc.division')}</h2>
              <div className="mk-chips" role="radiogroup" aria-label={t('xc.division')}>
                {divisions.map((d) => <button key={d} className={`mk-chip${f.division === d ? ' on' : ''}`} role="radio" aria-checked={f.division === d} onClick={() => set({ division: d })} data-nav>{d}</button>)}
              </div>
            </>
          )}
          <h2>{t('xc.colours')}</h2>
          <div className="xc-colours">
            {f.colours.map((c, i) => (
              <label key={i}><input type="color" value={css(c)} onChange={(e) => {
                // A plain 0 reads as "no colour" elsewhere in the game, so black is stored a shade off it.
                const colours = [...f.colours] as ClubForm['colours']
                colours[i] = parseInt(e.target.value.slice(1), 16) || 0x0b0b0b
                set({ colours })
              }} /><span>{t(`xc.colour${i + 1}` as MessageKey)}</span></label>
            ))}
          </div>
          <h2>{t('xc.crest')}</h2>
          <div className="xc-shapes" role="radiogroup" aria-label={t('xc.crest')}>
            {SHAPES.map((shape, i) => (
              <button key={shape} className={`xc-pic${f.shape === shape ? ' on' : ''}`} role="radio" aria-checked={f.shape === shape} aria-label={t('xc.shape', { n: i + 1 })} onClick={() => set({ shape })} data-nav>
                <ClubCrest abbr="" colors={palette} identity={{ ...spec.identity, crest: { ...spec.identity.crest, shape } }} size={44} />
              </button>
            ))}
          </div>
          <div className="xc-emblems" role="radiogroup" aria-label={t('xc.crest')}>
            {DRAWN.map((emblem, i) => (
              <button key={emblem} className={`xc-pic${f.emblem === emblem ? ' on' : ''}`} role="radio" aria-checked={f.emblem === emblem} aria-label={t('xc.emblem', { n: i + 1 })} onClick={() => set({ emblem })}>
                <ClubCrest abbr="" colors={palette} identity={{ ...spec.identity, crest: { ...spec.identity.crest, motif: `emblem ${emblem}` } }} size={36} />
              </button>
            ))}
          </div>
        </section>
        <section className="xc-panel">
          <div className="xc-head">
            <ClubCrest name={name} abbr={spec.abbreviation} colors={palette} identity={spec.identity} size={150} />
            <div><strong>{name}</strong><span>{spec.abbreviation} · {spec.division}</span><span>{t('xc.farm')}: {spec.farm.city} {spec.farm.nickname}</span></div>
          </div>
          <KitTrio identity={spec.identity} palette={palette} abbr={spec.abbreviation} size={150} />
          <h2>{t('xc.sweater')}</h2>
          <div className="xc-designs" role="radiogroup" aria-label={t('xc.sweater')}>
            {DESIGN_IDS.map((d) => (
              <button key={d} className={`xc-pic${f.design === d ? ' on' : ''}`} role="radio" aria-checked={f.design === d} title={t(`ue.design.${d}` as MessageKey)} aria-label={t(`ue.design.${d}` as MessageKey)} onClick={() => set({ design: d })} data-nav>
                <JerseySwatch kit={resolveKit(wearDesign(d, plainKits().home, palette), palette)} size={58} />
              </button>
            ))}
          </div>
          <button className="mk-ghost" onClick={props.onKit} disabled={props.busy || wrong.length > 0} data-nav><Icon size={16}><Icons.Settings /></Icon> {t('xc.editor')}</button>
        </section>
      </main>
      <footer className="nc-bar slim">
        <p className="xc-wrong" role="status">{wrong[0] ? t(`xc.bad.${wrong[0]}` as MessageKey) : ''}</p>
        <KeyHints hints={[['Esc', t('keys.back')]]} />
        <button className="mk-cta" onClick={props.onNext} disabled={props.busy || wrong.length > 0} data-nav data-nav-default data-testid="xc-next">{t('xc.next')}</button>
      </footer>
    </div>
  )
}
