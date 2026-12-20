/** Dev only: every default-league club's crest and kits on one page (scripts/dev/kit-sheet.mjs). */
import { createRoot } from 'react-dom/client'
import { FRANCHISES } from '../../../src/data/clubs'
import { CrestSvg, IdentityCrest } from '../../../src/renderer/components/ClubArt'
import { JerseySwatch, clubKit } from '../../../src/renderer/components/JerseySwatch'
import { crestArt } from '../../../src/render2d/clubArt/crest'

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

createRoot(document.getElementById('root')!).render(view === 'sizes' ? <Sizes /> : <Sheet />)
