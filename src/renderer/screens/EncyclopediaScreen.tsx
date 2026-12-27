/**
 * The GM encyclopedia: the league's rules as this game plays them (cap, waivers, RFA/UFA, arbitration, offer sheets,
 * LTIR, entry-level deals, the draft, scouting, development, trades, ratings). Every article is written from the
 * engine code it describes; the source files are named in ENCYCLOPEDIA_SOURCES so an engine change can find the
 * text it makes stale. Text lives in the i18n tables (ency.<topic>.title / .lede / .body).
 *
 * Reached from the sidebar palette (Ctrl+K "encyclopedia"), the F1 key, and the "?" links on the screens a rule
 * belongs to (HelpLink).
 */
import { useEffect, useRef, useState } from 'react'
import { useNav } from '../components/NavContext'
import { ScreenHeader } from '../components/ui'
import type { CareerRules } from '@data/careerRules'
import { t, useT, type MessageKey } from '../i18n'
import { useClient } from '../hooks/useSim'
import { ruleLines } from './LeagueRulesScreen'
import { ENCYCLOPEDIA_TOPICS, isEncyclopediaTopic, rulesFor, type EncyclopediaTopic } from '../lib/encyclopedia'

/** One article body: paragraphs split on blank lines; inside one, a run of "• " lines is a list and any other
 *  line is its own paragraph (a lead-in line followed by its list). */
function Body(props: { text: string }): JSX.Element {
  const out: JSX.Element[] = []
  props.text.split(/\n\s*\n/).forEach((para, i) => {
    let list: string[] = []
    const flush = (j: number): void => {
      if (list.length) out.push(<ul key={`${i}-${j}`} className="ency-list">{list.map((l, k) => <li key={k}>{l}</li>)}</ul>)
      list = []
    }
    para.split('\n').filter((l) => l.trim()).forEach((line, j) => {
      if (line.startsWith('• ')) list.push(line.slice(2))
      else { flush(j); out.push(<p key={`${i}-${j}p`}>{line}</p>) }
    })
    flush(999)
  })
  return <>{out}</>
}

export function EncyclopediaScreen(): JSX.Element {
  useT()
  const sim = useClient()
  const [own, setOwn] = useState<CareerRules | null>(null)
  useEffect(() => {
    let alive = true
    void sim.careerRules().then((r) => { if (alive && r.type === 'careerRules') setOwn(r.rules) }).catch(() => { /* no career: the real rules */ })
    return () => { alive = false }
  }, [sim])
  const nav = useNav()
  const topic: EncyclopediaTopic = isEncyclopediaTopic(nav.params.topic) ? nav.params.topic : 'cap'
  const lines = ruleLines(rulesFor(topic, own))
  // Rules that make a whole article untrue replace it.
  const noWaivers = topic === 'waivers' && own?.waivers === 'off'
  const divisions = topic === 'season' && own?.tiers !== undefined
  const bodyRef = useRef<HTMLElement>(null)
  useEffect(() => { bodyRef.current?.scrollTo?.({ top: 0 }) }, [topic])
  return (
    <section className="stack ency" data-topic={topic}>
      <ScreenHeader title={t('ency.title')} />
      <div className="ency-layout">
        <nav className="ency-toc" aria-label={t('ency.toc')}>
          {ENCYCLOPEDIA_TOPICS.map((id) => (
            <button
              key={id}
              className={`ency-toc-item${id === topic ? ' on' : ''}`}
              aria-current={id === topic ? 'page' : undefined}
              data-nav
              onClick={() => nav.navigate('encyclopedia', { topic: id })}
            >
              {t(`ency.${id}.title` as MessageKey)}
            </button>
          ))}
        </nav>
        <article className="ency-article panel" ref={bodyRef}>
          <h2 className="ency-h">{t(`ency.${topic}.title` as MessageKey)}</h2>
          <p className="ency-lede">{noWaivers ? t('ency.waivers.offLede') : own?.draftRounds !== undefined && topic === 'draft' ? t('ency.draft.ownLede', { n: own.draftRounds }) : t(`ency.${topic}.lede` as MessageKey)}</p>
          {lines.length > 0 && (
            <div className="ency-own"><strong>{t('rules.own')}</strong>{lines.map((l) => <div key={l}>{l}</div>)}{!noWaivers && <div className="muted">{t('ency.ownNote')}</div>}</div>
          )}
          {!noWaivers && <Body text={`${divisions ? `${t('ency.season.divisions')}\n\n` : ''}${t(`ency.${topic}.body` as MessageKey)}`} />}
        </article>
      </div>
    </section>
  )
}
