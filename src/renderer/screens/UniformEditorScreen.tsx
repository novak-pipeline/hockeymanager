/**
 * UNIFORM EDITOR — a club's home, away and third sweater, made in the game: colours, stripes, pattern, yoke, collar, cuffs,
 * socks, pants, helmet, gloves, the letters, the shoulder patch, or a whole painted sheet. The man in the middle is the
 * match's own skater. What is saved goes to the player's own kits mod (src/main/uniforms.ts) and is worn everywhere the
 * club appears, in every career. Opened from the Mods screen and from a club's page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FRANCHISES } from '@data/clubs'
import type { ClubIdentity, KitColour, KitSpec, StripeBand } from '@domain/clubIdentity'
import { COLLAR_STYLES, HEM_SHAPES, NUMBER_FONT_KEYS, PATTERNS, plainKits, SHOULDER_STYLES, STRIPE_LIMITS, THIRD_NIGHTS, UNIFORM_KEYS, type UniformKey, type UniformSet } from '@domain/uniform'
import { cssHex, hexOfRole, lum, type ClubPalette } from '@render2d/clubArt/colour'
import { crestArt } from '@render2d/clubArt/crest'
import { DESIGN_IDS, wearDesign } from '@render2d/clubArt/jerseyDesigns'
import { dropTried, madeFor, tryPicture } from '@render2d/clubArt/customUniforms'
import { resolveKit } from '@render2d/clubArt/kit'
import { ownIdentity } from '@render2d/clubArt/liveIdentity'
import { templateCanvas } from '@render2d/clubArt/sheetTemplate'
import { draftOf, History, inOwnColours, KIT_OF, setOf, specOf, warningsOf, type Draft, type DraftKit, type KitWarning } from '@render2d/clubArt/uniformEdit'
import { UniformPreview } from '@render3d/uniformPreview'
import { askChoice } from '../components/ChoiceDialog'
import { clubLogoUrl } from '../components/Crest'
import { Icons } from '../components/icons'
import { JerseySwatch } from '../components/JerseySwatch'
import { MenuBackdrop } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { toast } from '../components/store'
import { t, useT, type MessageKey } from '../i18n'
import { listMods, readModDatabase, type ModListEntry } from '../lib/mods'
import { myUniforms, saveUniform, uniformsBridge, useUniformsVersion } from '../lib/uniforms'
import './uniformEditor.css'

export interface UniformClub { name: string; abbr: string; colors: ClubPalette; identity?: ClubIdentity | undefined }

/** The game's own league: its clubs and their farm clubs. */
const ownClubs = (): UniformClub[] => FRANCHISES.flatMap((f) => [
  { name: `${f.city} ${f.nickname}`, abbr: f.abbreviation, colors: { primary: f.primary, secondary: f.secondary, tertiary: f.tertiary }, identity: f.identity },
  ...(f.affiliate ? [{ name: `${f.affiliate.city} ${f.affiliate.nickname}`, abbr: f.affiliate.abbreviation, colors: { primary: f.primary, secondary: f.secondary, tertiary: f.tertiary }, identity: f.affiliate.identity }] : []),
])

/** The clubs of an installed league. Its file is untrusted: only names and colours are taken. */
function clubsOf(db: unknown): UniformClub[] {
  const list = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])
  const hex = (v: unknown): number | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : undefined)
  const club = (r: Record<string, unknown>): UniformClub => ({ name: `${String(r['city'] ?? '')} ${String(r['nickname'] ?? '')}`.trim().slice(0, 64), abbr: String(r['abbreviation'] ?? '').slice(0, 8), colors: { primary: hex(r['primary']) ?? 0x1a2a4a, secondary: hex(r['secondary']) ?? 0xffffff, tertiary: hex(r['tertiary']) } })
  return list((db as Record<string, unknown> | null)?.['conferences']).flatMap((c) => list(c['divisions'])).flatMap((d) => list(d['teams']))
    .flatMap((r) => [club(r), ...(r['affiliate'] && typeof r['affiliate'] === 'object' ? [club(r['affiliate'] as Record<string, unknown>)] : [])]).filter((c) => c.name)
}

const kitsOf = (c: UniformClub): ClubIdentity['kits'] => ownIdentity(c.identity, c.name)?.kits ?? plainKits()
const slug = (s: string): string => s.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().replace(/^-+|-+$/g, '').slice(0, 40) || 'club'
const word = (kind: string, v: string): string => t(`ue.${kind}.${v}` as MessageKey)

export function UniformEditorScreen(props: { clubs?: UniformClub[]; start?: string | undefined; backLabel: string; onBack: () => void }): JSX.Element {
  useT()
  const [league, setLeague] = useState('')
  const [mods, setMods] = useState<ModListEntry[]>([])
  const [clubs, setClubs] = useState<UniformClub[]>(() => props.clubs ?? ownClubs())
  const [name, setName] = useState(props.start ?? clubs[0]?.name ?? '')
  const [find, setFind] = useState('')
  const [dirty, setDirty] = useState(false)
  const [mine, setMine] = useState<{ set: Map<string, UniformSet>; pictures: Record<string, string> } | null>(null)
  useUniformsVersion()
  useEffect(() => { if (!props.clubs) void listMods().then(setMods) }, [props.clubs])
  useEffect(() => { void myUniforms().then((m) => setMine({ set: new Map(m.clubs.map((c) => [c.club, c.set])), pictures: m.pictures })).catch(() => setMine({ set: new Map(), pictures: {} })) }, [])

  const leave = useCallback(async (): Promise<boolean> => !dirty || (await askChoice({ title: t('ue.leaveTitle'), body: t('ue.leaveBody'), confirmLabel: t('ue.leaveYes'), cancelLabel: t('common.cancel'), danger: true })), [dirty])
  const pickLeague = async (id: string): Promise<void> => {
    if (!(await leave())) return
    const next = id ? clubsOf(await readModDatabase(id)) : ownClubs()
    if (!next.length) { toast(t('ue.noClubs'), 'error'); return }
    setDirty(false); setLeague(id); setClubs(next); setName(next[0]!.name)
  }
  const pick = async (n: string): Promise<void> => { if (n !== name && (await leave())) { setDirty(false); setName(n) } }
  const back = async (): Promise<void> => { if (await leave()) props.onBack() }
  // Esc goes back like the button. The question about unsaved work takes its own Esc first (ChoiceDialog, capture phase).
  useEffect(() => {
    const on = (e: KeyboardEvent): void => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); void back() } }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })
  const club = clubs.find((c) => c.name === name) ?? clubs[0]
  const shown = clubs.filter((c) => `${c.name} ${c.abbr}`.toLowerCase().includes(find.trim().toLowerCase()))

  return (
    <div className="menu-root menu-flow ue-root">
      <MenuBackdrop scene="fe-rafters" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={() => void back()}><Icon size={16}><Icons.Back /></Icon> {props.backLabel}</button>
        <h1 className="ms-title">{t('ue.title')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel ue-panel mk-enter d1">
        <aside className="ue-clubs">
          {!props.clubs && mods.length > 0 && (
            <select className="input" value={league} aria-label={t('ue.league')} onChange={(e) => void pickLeague(e.target.value)}>
              <option value="">{t('ue.ownLeague')}</option>
              {mods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <input className="input" placeholder={t('ue.find')} aria-label={t('ue.find')} value={find} onChange={(e) => setFind(e.target.value)} />
          <ul>
            {shown.map((c) => (
              <li key={c.name}><button className={`ue-club${c.name === name ? ' on' : ''}`} onClick={() => void pick(c.name)}>
                <i style={{ background: `linear-gradient(135deg, ${cssHex(c.colors.primary)} 50%, ${cssHex(c.colors.secondary)} 50%)` }} />
                <span>{c.name}</span>{(mine?.set.has(c.name) || madeFor(c.name, c.abbr)) && <b title={t('ue.made')} aria-label={t('ue.made')} />}
              </button></li>
            ))}
          </ul>
        </aside>
        {club && mine && <Editor key={club.name} club={club} clubs={clubs} set={mine.set.get(club.name) ?? madeSet(club)} pictures={mine.pictures} onDirty={setDirty}
          onSaved={(set, pictures) => { setMine((m) => { const next = new Map(m?.set); if (set) next.set(club.name, set); else next.delete(club.name); return { set: next, pictures: { ...m?.pictures, ...pictures } } }) }} />}
      </main>
    </div>
  )
}

/** Another mod's uniform for this club, to start from: its painted pictures stay with that mod. */
function madeSet(c: UniformClub): UniformSet | undefined {
  const m = madeFor(c.name, c.abbr)?.set
  if (!m) return undefined
  const out: UniformSet = m.thirdNights ? { thirdNights: m.thirdNights } : {}
  for (const k of UNIFORM_KEYS) if (m[k]) { const { sheet: _s, patchImage: _p, ...rest } = m[k]!; out[k] = rest }
  return out
}

/* ────────────────────────── one club ────────────────────────── */

function Editor({ club, clubs, set, pictures, onSaved, onDirty }: {
  club: UniformClub; clubs: UniformClub[]; set: UniformSet | undefined; pictures: Record<string, string>
  onSaved: (set: UniformSet | null, pictures: Record<string, string>) => void; onDirty: (d: boolean) => void
}): JSX.Element {
  const own = useMemo(() => kitsOf(club), [club])
  const hist = useRef<History<Draft>>()
  hist.current ??= new History(draftOf(own, set))
  const h = hist.current
  const [saved, setSaved] = useState(h.now)
  const [key, setWhich] = useState<UniformKey>('home')
  const [, again] = useState(0)
  const redraw = (): void => again((n) => n + 1)
  /** Picture files by name: the ones saved before, and those picked now. */
  const files = useRef<Record<string, string>>({ ...pictures })
  const ids = useRef(new Map<string, string>())
  const [busy, setBusy] = useState(false)
  const [sample, setSample] = useState({ number: 17, name: 'HOLLOWAY' })
  const [side, setSide] = useState<'front' | 'back'>('front')
  const draft = h.now, kit = draft.kits[key], pal = club.colors
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])

  // the drafts' pictures, opened under names of their own
  useEffect(() => dropTried, [])
  const idOf = useCallback((file: string): string | null => ids.current.get(file) ?? null, [])
  const need = UNIFORM_KEYS.flatMap((k) => [draft.kits[k].sheet, draft.kits[k].patchImage]).filter((f): f is string => !!f).join('|')
  useEffect(() => {
    let live = true
    void (async () => {
      for (const f of need.split('|').filter(Boolean)) if (!ids.current.has(f) && files.current[f]) {
        const id = `draft/${slug(club.name)}/${f}?${files.current[f]!.length}`
        if (await tryPicture(id, files.current[f]!)) ids.current.set(f, id)
      }
      if (live) redraw()
    })()
    return () => { live = false }
  }, [need, club.name])

  const change = (next: Partial<KitSpec>, tag = ''): void => { const now = h.now; h.set({ ...now, kits: { ...now.kits, [key]: { ...now.kits[key], spec: { ...now.kits[key].spec, ...next } } } }, tag && `${key}:${tag}`); redraw() }
  const put = (next: DraftKit): void => { h.set({ ...h.now, kits: { ...h.now.kits, [key]: next } }); redraw() }
  const undo = (): void => { h.undo(); redraw() }, redo = (): void => { h.redo(); redraw() }
  useEffect(() => {
    const on = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest('input:not([type=color]), textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo() } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  const identity = ownIdentity(club.identity, club.name)
  const crest = useMemo(() => crestArt({ abbr: club.abbr, palette: pal, crest: identity?.crest ?? { shape: 'roundel', motif: '', colours: ['primary', 'secondary', 'white'], description: '' } }, 'small'), [club, pal, identity])
  const worn = (k: UniformKey): ReturnType<typeof resolveKit> => resolveKit(specOf(draft.kits[k], idOf), pal)
  const now = worn(key), warnings = warningsOf(draft, pal, idOf)

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const out = setOf(own, draft), used = Object.fromEntries(need.split('|').filter((f) => f && files.current[f]).map((f) => [f, files.current[f]!]))
      await saveUniform(club.name, out, used)
      setSaved(draft)
      onSaved(out, used)
      toast(t(out ? 'ue.savedToast' : 'ue.resetToast', { club: club.name }), 'success')
    } catch (e) {
      toast(t('ue.saveFailed', { error: e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e) }), 'error')
    } finally { setBusy(false) }
  }
  const addPicture = async (kind: 'sheet' | 'patchImage'): Promise<void> => {
    try {
      const got = await uniformsBridge()?.pick(kind)
      if (!got) return
      let n = 1
      const file = (): string => `sheets/${slug(club.name)}-${key}-${kind === 'sheet' ? 'sheet' : 'patch'}${n}.png`
      while (files.current[file()]) n++
      files.current[file()] = got.url
      const { spec, ...rest } = h.now.kits[key]
      const { patch: _p, ...plain } = spec
      put({ ...rest, spec: kind === 'patchImage' ? plain : spec, [kind]: file() })
    } catch (e) {
      const m = /uniform:(\w+):(.*)$/.exec(e instanceof Error ? e.message : '')
      toast(m ? t(`ue.pic.${m[1]}` as MessageKey, { got: m[2]! }) : t('ue.pic.missing', { got: '' }), 'error')
    }
  }
  const drop = (kind: 'sheet' | 'patchImage'): void => { const next = { ...h.now.kits[key] }; delete next[kind]; put(next) }
  const template = async (): Promise<void> => { const to = await uniformsBridge()?.template(templateCanvas().toDataURL('image/png')); if (to) toast(t('ue.templateSaved', { path: to }), 'success') }
  const copy = (from: string): void => {
    const [n, which] = from.split('\u0000') as [string, UniformKey]
    if (n === club.name) { put(structuredClone(h.now.kits[which])); return }
    const c = clubs.find((x) => x.name === n)
    if (!c) return
    const m = madeSet(c), d = draftOf(kitsOf(c), m)
    put({ spec: inOwnColours(d.kits[which].spec, c.colors) })
  }
  const says = (w: KitWarning): string => t(`ue.w.${w.code}` as MessageKey, { kit: w.kit ? word('kit', w.kit) : '' })

  const s = kit.spec
  const accent = wearDesign('sash', s, pal).pattern!.colour
  const wearPattern = (v: '' | (typeof PATTERNS)[number]): void => change({ pattern: v ? { style: v, colour: s.pattern?.colour ?? accent, trim: s.pattern?.trim ?? 'white' } : undefined } as never)
  return (
    <>
      <section className="ue-stage">
        <div className="ue-tabs" role="tablist">
          {UNIFORM_KEYS.map((k) => (
            <button key={k} role="tab" aria-selected={k === key} className={`ue-tab${k === key ? ' on' : ''}`} onClick={() => setWhich(k)} data-testid={`ue-${k}`}>
              <JerseySwatch kit={worn(k)} crest={crest} size={46} title={word('kit', k)} /><span>{word('kit', k)}</span>
            </button>
          ))}
        </div>
        <Man kit={now} crest={crest} club={club} identity={identity} sample={sample} side={side} />
        <div className="ue-under">
          <div role="group" className="ue-turn">
            <button className={`mk-chip${side === 'front' ? ' on' : ''}`} onClick={() => setSide('front')}>{t('ue.front')}</button>
            <button className={`mk-chip${side === 'back' ? ' on' : ''}`} onClick={() => setSide('back')} data-testid="ue-back">{t('ue.back')}</button>
          </div>
          <input className="input" type="number" min={1} max={98} aria-label={t('ue.sampleNumber')} value={sample.number} onChange={(e) => setSample({ ...sample, number: Math.max(1, Math.min(98, Math.floor(Number(e.target.value)) || 1)) })} />
          <input className="input" aria-label={t('ue.sampleName')} maxLength={16} value={sample.name} onChange={(e) => setSample({ ...sample, name: e.target.value.toUpperCase() })} />
        </div>
        <ul className="ue-warn" aria-live="polite">
          {warnings.map((w) => <li key={`${w.code}${w.kit ?? ''}`}><span>{says(w)}</span>{w.swap !== undefined && <i style={{ background: cssHex(w.swap) }} />}</li>)}
        </ul>
      </section>

      <section className="ue-side">
        <div className="ue-bar">
          <button className="btn" disabled={!h.canUndo} onClick={undo} data-testid="ue-undo">{t('ue.undo')}</button>
          <button className="btn" disabled={!h.canRedo} onClick={redo}>{t('ue.redo')}</button>
          <span className="ue-gap" />
          <button className="btn btn-primary" disabled={!dirty || busy} onClick={() => void save()} data-testid="ue-save">{busy ? t('ue.saving') : t('ue.save')}</button>
        </div>
        <div className="ue-parts">
          <Part title={t('ue.p.start')}>
            <select className="input" value="" aria-label={t('ue.copyFrom')} data-testid="ue-copy" onChange={(e) => copy(e.target.value)}>
              <option value="" disabled>{t('ue.copyFrom')}</option>
              {[club, ...clubs.filter((c) => c !== club)].map((c) => <optgroup key={c.name} label={c.name}>
                {UNIFORM_KEYS.filter((k) => c !== club || k !== key).map((k) => <option key={k} value={`${c.name}\u0000${k}`}>{`${c.name}: ${word('kit', k)}`}</option>)}
              </optgroup>)}
            </select>
            <button className="btn" onClick={() => put({ spec: own[KIT_OF[key]] })} data-testid="ue-reset">{t('ue.reset')}</button>
          </Part>
          <Part title={t('ue.p.designs')}>
            <div className="ue-looks" role="group" aria-label={t('ue.p.designs')}>
              {DESIGN_IDS.map((d) => { const spec = wearDesign(d, s, pal); return <Look key={d} name={word('design', d)} on={cut(spec) === cut(s)} id={`ue-design-${d}`} onClick={() => put({ ...kit, spec })} kit={resolveKit(spec, pal)} /> })}
            </div>
          </Part>
          <Part title={t('ue.p.sweater')}>
            <Colour label={t('ue.base')} v={s.base} pal={pal} body={now.body} onChange={(c) => change({ base: c }, 'base')} noBase />
            <p>{t('ue.pattern')}</p>
            <div className="ue-looks" role="group" aria-label={t('ue.pattern')}>
              {(['', ...PATTERNS] as const).map((v) => <Look key={v} name={word('pattern', v || 'none')} on={(s.pattern?.style ?? '') === v} id={`ue-pat-${v || 'none'}`} onClick={() => wearPattern(v)}
                kit={resolveKit({ ...patternOnly(s), ...(v ? { pattern: { style: v, colour: s.pattern?.colour ?? accent, trim: s.pattern?.trim ?? 'white' } } : {}) }, pal)} />)}
            </div>
            {s.pattern && <Colour label={t('ue.patternColour')} v={s.pattern.colour} pal={pal} body={now.body} onChange={(c) => change({ pattern: { ...s.pattern!, colour: c } }, 'pc')} />}
            {s.pattern && <Colour label={t('ue.patternTrim')} v={s.pattern.trim ?? s.pattern.colour} pal={pal} body={now.body} onChange={(c) => change({ pattern: { ...s.pattern!, trim: c } }, 'pt')} />}
            <Pick label={t('ue.shoulders')} v={s.shoulders.style} list={SHOULDER_STYLES} say={(v) => word('shoulder', v)} onChange={(v) => change({ shoulders: { colour: s.shoulders.colour ?? 'secondary', style: v } })} />
            {s.shoulders.style !== 'none' && <Colour label={t('ue.shoulderColour')} v={s.shoulders.colour ?? 'secondary'} pal={pal} body={now.body} onChange={(c) => change({ shoulders: { ...s.shoulders, colour: c } }, 'sc')} />}
            <Pick label={t('ue.collar')} v={s.collar.style} list={COLLAR_STYLES} say={(v) => word('collarStyle', v)} onChange={(v) => change({ collar: { ...s.collar, style: v } })} />
            <Colour label={t('ue.collarColour')} v={s.collar.colour} pal={pal} body={now.body} onChange={(c) => change({ collar: { ...s.collar, colour: c } }, 'cc')} />
            <Colour label={t('ue.cuffs')} v={s.cuffs} pal={pal} body={now.body} onChange={(c) => change({ cuffs: c }, 'cu')} onNone={() => change({ cuffs: undefined } as never)} />
          </Part>
          <Part title={t('ue.p.stripes')}>
            <Pick label={t('ue.hemShape')} v={s.hemShape ?? 'straight'} list={HEM_SHAPES} say={(v) => word('hem', v)} onChange={(v) => change({ hemShape: v })} />
            <Stripes label={t('ue.hem')} v={s.hem} pal={pal} body={now.body} onChange={(b, tag) => change({ hem: b }, tag)} />
            <Stripes label={t('ue.sleeve')} v={s.sleeve} pal={pal} body={now.body} onChange={(b, tag) => change({ sleeve: b }, tag)} />
          </Part>
          <Part title={t('ue.p.letters')}>
            <Pick label={t('ue.numberFont')} v={s.numbers.font} list={NUMBER_FONT_KEYS} say={(v) => word('font', v)} onChange={(v) => change({ numbers: { ...s.numbers, font: v } })} />
            <Colour label={t('ue.numberColour')} v={s.numbers.fill} pal={pal} body={now.body} onChange={(c) => change({ numbers: { ...s.numbers, fill: c } }, 'nf')} />
            <Colour label={t('ue.numberOutline')} v={s.numbers.outline} pal={pal} body={now.body} onChange={(c) => change({ numbers: { ...s.numbers, outline: c } }, 'no')} onNone={() => { const { outline: _o, ...n } = s.numbers; change({ numbers: n }) }} />
            <Pick label={t('ue.nameFont')} v={s.name?.font ?? ''} list={['', ...NUMBER_FONT_KEYS]} say={(v) => word('font', v || 'usual')} onChange={(v) => { const { font: _f, ...n } = s.name ?? {}; change({ name: v ? { ...n, font: v as (typeof NUMBER_FONT_KEYS)[number] } : n }) }} />
            <Colour label={t('ue.nameColour')} v={s.name?.fill} pal={pal} body={now.body} onChange={(c) => change({ name: { ...s.name, fill: c } }, 'na')} onNone={() => { const { fill: _f, ...n } = s.name ?? {}; change({ name: n }) }} />
          </Part>
          <Part title={t('ue.p.lower')}>
            <Colour label={t('ue.helmet')} v={!s.helmetOwn && lum(now.body) > 0.85 ? 'white' : s.helmet} pal={pal} body={now.body} onChange={(c) => change({ helmet: c, helmetOwn: true }, 'he')} />
            <Colour label={t('ue.gloves')} v={s.gloves} pal={pal} body={now.body} onChange={(c) => change({ gloves: c }, 'gl')} onNone={() => change({ gloves: undefined } as never)} />
            <Colour label={t('ue.pants')} v={s.pants} pal={pal} body={now.body} onChange={(c) => change({ pants: c }, 'pa')} />
            <Colour label={t('ue.socks')} v={s.socks.base} pal={pal} body={now.body} onChange={(c) => change({ socks: { ...s.socks, base: c } }, 'so')} />
            <Stripes label={t('ue.sockStripes')} v={s.socks.stripes} pal={pal} body={now.body} onChange={(b, tag) => change({ socks: { ...s.socks, stripes: b } }, tag)} />
          </Part>
          <Part title={t('ue.p.patch')}>
            <Pick label={t('ue.patch')} v={kit.patchImage ? 'image' : s.patch === 'none' ? 'none' : 'crest'} list={kit.patchImage ? ['crest', 'none', 'image'] : ['crest', 'none']} say={(v) => word('patchKind', v)}
              onChange={(v) => { const { patchImage: _i, ...k } = kit, { patch: _p, ...plain } = s; if (v !== 'image') put({ ...k, spec: v === 'none' ? { ...plain, patch: 'none' } : plain }) }} />
            <button className="btn" onClick={() => void addPicture('patchImage')}>{t('ue.choosePicture')}</button>
          </Part>
          <Part title={t('ue.p.sheet')}>
            <p>{t('ue.sheetNote')}</p>
            <button className="btn" onClick={() => void template()} data-testid="ue-template">{t('ue.template')}</button>
            <button className="btn" onClick={() => void addPicture('sheet')} data-testid="ue-sheet">{t('ue.chooseSheet')}</button>
            {kit.sheet && <button className="btn" onClick={() => drop('sheet')}>{t('ue.dropSheet')}</button>}
          </Part>
          <Part title={t('ue.p.nights')}>
            <Pick label={t('ue.nights')} v={draft.thirdNights} list={THIRD_NIGHTS} say={(v) => word('night', v)} onChange={(v) => { h.set({ ...h.now, thirdNights: v }); redraw() }} />
          </Part>
        </div>
      </section>
    </>
  )
}

/** What a design decides about a sweater, to mark the one that is worn. */
const cut = (k: KitSpec): string => JSON.stringify([k.hem, k.sleeve, k.hemShape ?? 'straight', k.pattern ?? null, k.shoulders.style, k.collar])
/** The sweater without its pattern and stripes: a small picture shows the pattern alone. */
const patternOnly = (k: KitSpec): KitSpec => { const { pattern: _p, hemShape: _h, sheet: _s, ...rest } = k; return { ...rest, hem: [], sleeve: [], shoulders: { style: 'none' } } }

/** One small sweater to pick. */
function Look({ kit, name, on, id, onClick }: { kit: ReturnType<typeof resolveKit>; name: string; on: boolean; id: string; onClick: () => void }): JSX.Element {
  return <button type="button" className={`ue-look${on ? ' on' : ''}`} aria-pressed={on} title={name} aria-label={name} data-testid={id} onClick={onClick}><JerseySwatch kit={kit} size={50} title={name} /></button>
}

/* ────────────────────────── the man ────────────────────────── */

function Man({ kit, crest, club, identity, sample, side }: { kit: ReturnType<typeof resolveKit>; crest: ReturnType<typeof crestArt>; club: UniformClub; identity: ClubIdentity | undefined; sample: { number: number; name: string }; side: 'front' | 'back' }): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const [p, setP] = useState<UniformPreview | null | 'none'>(null)
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => { let live = true; void clubLogoUrl(club.name).then((u) => { if (live) setLogo(u) }); return () => { live = false } }, [club.name, identity])
  useEffect(() => {
    let live = true, made: UniformPreview | null = null
    void UniformPreview.create(host.current!).then((q) => { made = q; if (live) { setP(q); (window as unknown as { __uniform?: UniformPreview }).__uniform = q } else q.dispose() }, () => { if (live) setP('none') })
    return () => { live = false; made?.dispose() }
  }, [])
  const look = JSON.stringify([kit, sample, logo])
  // (the cloth takes a moment to paint: a colour being dragged is painted when the hand rests)
  useEffect(() => {
    if (!p || p === 'none') return
    const at = setTimeout(() => void p.show({ art: { kit, crest }, ...sample, logo }), 90)
    return () => clearTimeout(at)
  }, [p, look]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p && p !== 'none') p.face(side === 'front' ? 0.45 : Math.PI + 0.35) }, [p, side])
  return (
    <div className="ue-man" ref={host} title={t('ue.turnHint')}>
      {(p === null || p === 'none') && <div className="ue-flat"><JerseySwatch kit={kit} crest={crest} view={side} number={sample.number} gear size={260} title={club.name} /></div>}
    </div>
  )
}

/* ────────────────────────── controls ────────────────────────── */

function Part(props: { title: string; children: React.ReactNode }): JSX.Element {
  return <fieldset className="ue-part"><legend>{props.title}</legend>{props.children}</fieldset>
}

function Pick<T extends string>(p: { label: string; v: T; list: readonly T[]; say: (v: T) => string; onChange: (v: T) => void }): JSX.Element {
  return <label className="ue-row"><span>{p.label}</span><select className="input" value={p.v} onChange={(e) => p.onChange(e.target.value as T)}>{p.list.map((v) => <option key={v} value={v}>{p.say(v)}</option>)}</select></label>
}

const SLOTS = ['primary', 'secondary', 'tertiary', 'white', 'black', 'base'] as const
function Colour(p: { label: string; v: KitColour | undefined; pal: ClubPalette; body: number; onChange: (c: KitColour) => void; onNone?: () => void; noBase?: boolean }): JSX.Element {
  const hex = (c: KitColour): string => cssHex(hexOfRole(c, p.pal, p.body)), own = p.v?.startsWith('#') === true
  // (two names for one colour show once, unless the second is the one in use)
  const slots = SLOTS.filter((c) => (c !== 'base' || !p.noBase) && (c !== 'tertiary' || p.pal.tertiary !== undefined)).filter((c, i, all) => c === p.v || c === 'base' || !all.some((o, k) => (k < i || o === p.v) && o !== c && o !== 'base' && hex(o) === hex(c)))
  return (
    <div className="ue-row" role="group" aria-label={p.label}>
      <span>{p.label}</span>
      <div className="ue-dots">
        {p.onNone && <button className={`ue-dot none${p.v === undefined ? ' on' : ''}`} title={t('ue.usual')} aria-label={t('ue.usual')} aria-pressed={p.v === undefined} onClick={p.onNone} />}
        {slots.map((c) => <button key={c} className={`ue-dot${p.v === c ? ' on' : ''}${c === 'base' ? ' base' : ''}`} style={{ background: hex(c) }} title={word('slot', c)} aria-label={word('slot', c)} aria-pressed={p.v === c} onClick={() => p.onChange(c)} />)}
        <label className={`ue-dot own${own ? ' on' : ''}`} title={t('ue.ownColour')} style={own ? { background: p.v } : undefined}>
          <input type="color" aria-label={`${p.label}: ${t('ue.ownColour')}`} value={p.v ? hex(p.v) : '#808080'} onChange={(e) => p.onChange(e.target.value as KitColour)} />
        </label>
      </div>
    </div>
  )
}

function Stripes(p: { label: string; v: StripeBand[]; pal: ClubPalette; body: number; onChange: (b: StripeBand[], tag?: string) => void }): JSX.Element {
  const set = (i: number, b: Partial<StripeBand>, tag: string): void => p.onChange(p.v.map((x, k) => (k === i ? { ...x, ...b } : x)), `${p.label}${i}${tag}`)
  return (
    <div className="ue-stripes">
      <div className="ue-row"><span>{p.label}</span><button className="btn" disabled={p.v.length >= STRIPE_LIMITS.count} onClick={() => p.onChange([...p.v, { colour: 'white', width: 4 }])}>{t('ue.addStripe')}</button></div>
      {p.v.map((b, i) => (
        <div className="ue-stripe" key={i}>
          <Colour label={String(i + 1)} v={b.colour} pal={p.pal} body={p.body} onChange={(c) => set(i, { colour: c }, 'c')} />
          <input type="range" min={0.5} max={16} step={0.5} value={Math.min(16, b.width)} aria-label={t('ue.stripeWidth', { n: i + 1 })} title={t('ue.cm', { n: b.width })} onChange={(e) => set(i, { width: Number(e.target.value) }, 'w')} />
          <button className="ue-x" aria-label={t('ue.removeStripe', { n: i + 1 })} title={t('ue.removeStripe', { n: i + 1 })} onClick={() => p.onChange(p.v.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
    </div>
  )
}
