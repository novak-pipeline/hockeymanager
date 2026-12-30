/** Binder home and its chapter pockets. Examples never reveal a sealed card. */
import { useState } from 'react'
import type { CardBinderView } from '../../../worker/protocol'
import { useAlbumText } from '../../i18n/album'

export function Album({data,open,swap,busy}: {
  data: CardBinderView
  open: (id:string) => void
  swap: (slot:number) => void
  busy:boolean
}): JSX.Element {
  const t = useAlbumText()
  const [chapter, select] = useState('')
  const [focus, setFocus] = useState('')
  const pages = data.album ?? []
  const shelf = [...new Set(pages.map(p => p.chapter))]
  const distance = (p:typeof pages[number]):number => p.need-p.have
  const sorted = pages.slice().sort((a,b) => distance(a)-distance(b) || b.have-a.have || a.label.localeCompare(b.label,undefined,{numeric:true}))
  const closest = sorted.filter(p => distance(p)>0).slice(0,3)
  const label = (s:string):string => ({one:'1/1',holo:'Holo',rookie:'RC'}[s] ?? t(s))
  const progress = (n:number,total:number):JSX.Element => <><b>{n}/{total}</b><progress max={total} value={n}/></>
  const list = sorted.filter(p => p.chapter === chapter).sort((a,b) => Number(b.id === focus)-Number(a.id === focus))
  if (list.length) return <section className={'ca ca-detail' + (list.every(p => !distance(p)) ? ' ca-champion' : '')}>
    <header><button onClick={() => select('')}>‹ {t('album')}</button>
      <strong>{t(chapter)}</strong> · {t('men')} · {t('example')}
      {list.every(p => !distance(p)) && <mark>★ {t('complete')}</mark>}
    </header>
    <div className="ca-list" key={chapter}>
      {[...list.filter(distance),...list.filter(p => !distance(p))].map(p =>
        <details key={p.id} open={p === (list.find(distance) ?? list[0])}>
          <summary>{label(p.label)} · {p.have}/{p.need}　{distance(p) ? '+'+p.prize+' '+t('stamps') : '✓'}</summary>
          <div className="ca-pockets">{p.slots.map(x =>
            <button key={x.pid} disabled={!x.card} onClick={() => x.card && open(x.card)}>
              {x.card ? '✓' : '＋'} {x.name}
            </button>)}</div>
        </details>)}
    </div>
  </section>
  return <section className="ca">
    <header><strong>{t('near')}</strong><span>{t('stamps')} {data.stamps}/24 → {t('pack')}</span></header>
    <div className="ca-row">{closest.map(p =>
      <button key={p.id} onClick={() => { setFocus(p.id); select(p.chapter) }}>
        {t(p.chapter)} · {label(p.label)} {progress(p.have,p.need)}
        <small>{t('example')} · {p.slots.find(x=>!x.card)?.name}</small>
      </button>)}</div>
    <header><strong>{t('missions')}</strong><span>{t('weekly')}</span></header>
    <div className="ca-row">{data.board?.goals.map((g,i) =>
      <article key={g.stat}>{t(g.stat)} {progress(g.have,g.need)}
        <button disabled={busy || !data.swapReady} onClick={()=>swap(i)}>{t('swap')}</button>
        <small>+{[3,6,24][i]} {t('stamps')}</small>
      </article>)}</div>
    <header><strong>{t('album')}</strong><span>{pages.filter(p=>!distance(p)).length}/{pages.length}</span></header>
    <div className="ca-shelf">{shelf.map(k => {
      const group = pages.filter(p=>p.chapter===k)
      const done = group.filter(p=>!distance(p)).length
      return <button key={k} onClick={()=>select(k)} className={done===group.length?'ca-won':''}>
        {done===group.length?'★ ':''}{t(k)} {progress(done,group.length)}
      </button>
    })}</div>
  </section>
}
