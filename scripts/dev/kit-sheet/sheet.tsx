/** Dev only: every default-league club's crest and kits on one page (scripts/dev/kit-sheet.mjs). */
import { createRoot } from 'react-dom/client'
import { FRANCHISES } from '../../../src/data/clubs'
import { CrestSvg, IdentityCrest } from '../../../src/renderer/components/ClubArt'
import { JerseySwatch, clubKit } from '../../../src/renderer/components/JerseySwatch'
import { crestArt } from '../../../src/render2d/clubArt/crest'
import { JerseyPortrait } from '../../../src/renderer/components/JerseyPortrait'

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'sheet'
const clubs = FRANCHISES.filter((c) => c.identity)
const pal = (c: (typeof clubs)[number]) => ({ primary: c.primary, secondary: c.secondary, tertiary: c.tertiary })

function Sheet(): JSX.Element {
  return (
    <div style={{ background: '#e9e7e2', padding: 24, fontFamily: '"Segoe UI", Arial, sans-serif', color: '#15171c', width: 1560 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 30, fontWeight: 800 }}>Dynasty Hockey Manager — club crests and kits</div>
        <div style={{ fontSize: 15, opacity: 0.65 }}>32 clubs · home / away / alternate, front and back · crest shown at 128, 48 and 16 px</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 18px' }}>
        {clubs.map((c) => {
          const id = c.identity!
          const p = pal(c)
          const crest = crestArt({ abbr: c.abbreviation, palette: p, crest: id.crest }, 'small')
          return (
            <div key={c.abbreviation} style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#f7f6f3', borderRadius: 10, padding: '8px 10px', boxShadow: '0 1px 2px rgba(0,0,0,0.12)' }}>
              <div style={{ width: 150, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={104} />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={36} />
                  <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={16} />
                  <div style={{ background: '#151821', padding: 3, borderRadius: 3 }}><IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={16} /></div>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13, textAlign: 'center', lineHeight: 1.1 }}>{c.city} {c.nickname}</div>
                <div style={{ fontSize: 10.5, opacity: 0.6 }}>{c.abbreviation} · {id.crest.shape} · {id.alternateConcept}</div>
              </div>
              {(['home', 'away', 'alternate'] as const).map((k) => {
                const kit = clubKit(id, p, k)
                return (
                  <div key={k} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ display: 'flex' }}>
                      <JerseySwatch kit={kit} crest={crest} size={88} gear />
                      <JerseySwatch kit={kit} view="back" size={88} number={k === 'home' ? 91 : k === 'away' ? 27 : 4} />
                    </div>
                    <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', opacity: 0.6 }}>{k}</div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Sizes(): JSX.Element {
  const bg = q.get('bg') ?? '#151821'
  return (
    <div style={{ background: bg, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 12, width: 1600 }}>
      {clubs.map((c) => {
        const p = pal(c)
        return (
          <div key={c.abbreviation} style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
            <CrestSvg art={crestArt({ abbr: c.abbreviation, palette: p, crest: c.identity!.crest }, 'full')} size={128} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <CrestSvg art={crestArt({ abbr: c.abbreviation, palette: p, crest: c.identity!.crest }, 'small')} size={32} />
              <CrestSvg art={crestArt({ abbr: c.abbreviation, palette: p, crest: c.identity!.crest }, 'small')} size={16} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** All 32 crests large, then at 64 and 24 px on a dark and a light ground (readability check). */
function Crests(): JSX.Element {
  return (
    <div style={{ background: '#e9e7e2', padding: 20, width: 1640, fontFamily: '"Segoe UI", Arial, sans-serif', color: '#15171c' }}>
      <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>Dynasty Hockey Manager — the 32 club crests</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 10 }}>
        {clubs.map((c) => {
          const p = pal(c)
          const id = c.identity!
          return (
            <div key={c.abbreviation} style={{ background: '#f7f6f3', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, boxShadow: '0 1px 2px rgba(0,0,0,0.12)' }}>
              <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={150} />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <div style={{ background: '#151821', padding: 4, borderRadius: 4, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={64} />
                  <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={24} />
                </div>
                <IdentityCrest identity={id} palette={p} abbr={c.abbreviation} size={24} />
              </div>
              <div style={{ fontWeight: 800, fontSize: 13, textAlign: 'center', lineHeight: 1.1 }}>{c.city} {c.nickname}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** The 32 farm clubs: crest large, at 36 and 16 px, home and away sweaters. */
function Farm(): JSX.Element {
  return (
    <div style={{ background: '#e9e7e2', padding: 20, width: 1640, fontFamily: '"Segoe UI", Arial, sans-serif', color: '#15171c' }}>
      <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>Dynasty Hockey Manager — the 32 farm clubs</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
        {clubs.map((c) => {
          const a = c.affiliate!
          const id = a.identity!
          const p = { primary: c.secondary, secondary: c.primary, tertiary: c.tertiary }
          const crest = crestArt({ abbr: a.abbreviation, palette: p, crest: id.crest }, 'small')
          return (
            <div key={a.abbreviation} style={{ background: '#f7f6f3', borderRadius: 8, padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 130, textAlign: 'center' }}>
                <IdentityCrest identity={id} palette={p} abbr={a.abbreviation} size={126} />
                <div style={{ fontWeight: 800, fontSize: 12, lineHeight: 1.1, marginTop: 4 }}>{a.city} {a.nickname}</div>
                <div style={{ fontSize: 10, opacity: 0.6 }}>farm of {c.nickname}</div>
              </div>
              <div style={{ background: '#151821', padding: 4, borderRadius: 4, display: 'grid', gap: 6 }}>
                <IdentityCrest identity={id} palette={p} abbr={a.abbreviation} size={36} />
                <IdentityCrest identity={id} palette={p} abbr={a.abbreviation} size={16} />
              </div>
              <JerseySwatch kit={clubKit(id, p, 'home')} crest={crest} size={88} />
              <JerseySwatch kit={clubKit(id, p, 'away')} crest={crest} size={88} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** The same three faces in four clubs' home sweaters (portraits from build/portrait-jerseys/pilot, git-ignored). */
function Portraits(): JSX.Element {
  const faces = (q.get('faces') ?? 'p01_photo|p03_photo|p02_photo').split('|')
  const picks = (q.get('clubs') ?? 'BOS|DET|PIT|WAS|NJE|LOS').split('|').map((a) => clubs.find((c) => c.abbreviation === a)!)
  const dir = '/build/portrait-jerseys/pilot'
  const S = 220
  return (
    <div style={{ background: '#1b1e26', padding: 20, color: '#eceae4', fontFamily: '"Segoe UI", Arial, sans-serif', width: 20 + (picks.length + 1) * (S + 14) + 20 }}>
      <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>One portrait, any club: the shirt recoloured at runtime</div>
      <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 14 }}>Generated once in a plain base shirt; a shirt mask made at generation time; the body, collar and shoulder yoke painted from the club's home kit. A trade changes it at once.</div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${picks.length + 1}, ${S}px)`, gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 56 }}><div style={{ fontWeight: 700 }}>As generated</div></div>
        {picks.map((c) => (
          <div key={c.abbreviation} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 56 }}>
            <IdentityCrest identity={c.identity!} palette={pal(c)} abbr={c.abbreviation} size={52} />
            <div style={{ fontWeight: 700, lineHeight: 1.1 }}>{c.city}<br />{c.nickname}</div>
          </div>
        ))}
        {faces.flatMap((f) => [
          <img key={f} src={`${dir}/${f}.webp`} width={S} height={S} style={{ display: 'block', borderRadius: 6 }} />,
          ...picks.map((c) => (
            <div key={f + c.abbreviation} style={{ borderRadius: 6, overflow: 'hidden' }}>
              <JerseyPortrait src={`${dir}/${f}.webp`} mask={`${dir}/${f}.mask.png`} palette={pal(c)} kit={c.identity!.kits.home} crest={crestArt({ abbr: '', palette: pal(c), crest: c.identity!.crest }, 'small')} size={S} />
            </div>
          )),
        ])}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(view === 'sizes' ? <Sizes /> : view === 'crests' ? <Crests /> : view === 'farm' ? <Farm /> : view === 'portraits' ? <Portraits /> : <Sheet />)
