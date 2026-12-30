import type { LinesView } from '../../engine/career/views'
import { t } from '../i18n'

/** A filled slot can swap with any other pick. Empty slots append in order. */
export function ShootoutCard({ lines, saving, onChange }: {
  lines: Pick<LinesView, 'shootoutSkaters' | 'shootoutOrder'>
  saving: boolean
  onChange: (ids: string[]) => void
}) {
  const skaters = lines.shootoutSkaters ?? []
  const order = (lines.shootoutOrder ?? []).filter(id => skaters.some(p => p.id === id))
  function pick(index: number, id: string) {
    const next = [...order]
    const prev = next.indexOf(id)
    if (prev >= 0) next[prev] = next[index]!
    if (id) next[index] = id
    else next.splice(index, 1)
    onChange(next)
  }

  return (
    <section className="panel" style={{ flex: '1 1 310px', minWidth: 0 }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="panel-title" style={{ marginBottom: 0 }}>{t('so.title')}</div>
        {order.length
          ? <button className="btn" disabled={saving} onClick={() => onChange([])}>{t('so.coach')}</button>
          : <span className="small muted">{t('so.coach')}</span>}
      </div>
      {Array.from({ length: Math.min(5, order.length + 1, skaters.length) }, (_, i) => (
          <label key={i} style={{ display: 'grid', gridTemplateColumns: '24px minmax(0, 1fr)', alignItems: 'center', marginTop: 6 }}>
            <b style={{ color: 'var(--accent)' }}>{i + 1}</b>
            <select className="btn" style={{ width: '100%', colorScheme: 'dark', textAlign: 'left', background: 'var(--bg1)' }}
              disabled={saving} value={order[i] ?? ''} aria-label={t('so.round', { n: i + 1 })}
              onChange={e => pick(i, e.target.value)}>
              <option value="">{t(order[i] ? 'so.remove' : 'so.add')}</option>
              {skaters.filter(p => order[i] || !order.includes(p.id)).map(p => (
                <option key={p.id} value={p.id}>
                  {p.number == null ? '' : `#${p.number}  `}{p.name} · {p.position} · {t(p.goals === 1 ? 'so.goal' : 'so.goals', { n: p.goals })}
                </option>
              ))}
            </select>
          </label>
        ))}
    </section>
  )
}
