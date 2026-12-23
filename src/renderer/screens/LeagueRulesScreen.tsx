/**
 * LEAGUE RULES — the rules a new career plays by, opened from New Career. The real ones stand unless something else is
 * picked, and one button brings them back. Every choice here is honoured by both sims, the AI clubs and each season's
 * rollover (src/data/careerRules.ts); the career keeps them in its save.
 */
import { useRef } from 'react'
import { CAREER_RULE_CHOICES, CAREER_RULE_KEYS, type CareerRuleKey, type CareerRules } from '@data/careerRules'
import { Icons } from '../components/icons'
import { MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { t, useT, type MessageKey } from '../i18n'
import './rosterEditor.css'

/** The chosen rules in words, one line each (the encyclopedia shows the same). */
export function ruleLines(rules: CareerRules): string[] {
  return CAREER_RULE_KEYS.filter((k) => rules[k] !== undefined).map((k) => `${t(`rules.${k}` as MessageKey)}: ${t(`rules.${k}.${rules[k]}` as MessageKey)}`)
}

export function LeagueRulesScreen(props: {
  rules: CareerRules
  setRules: (r: CareerRules) => void
  /** False when the chosen league has another shape than the real one, which the season length needs. */
  canSetGames: boolean
  onBack: () => void
}): JSX.Element {
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.onBack })
  const pick = (k: CareerRuleKey, v: string | number | undefined): void => {
    const { [k]: _was, ...rest } = props.rules
    props.setRules(v === undefined ? rest : { ...rest, [k]: v })
  }
  const custom = Object.keys(props.rules).length > 0
  return (
    <div className="menu-root menu-flow re-root" ref={rootRef}>
      <MenuBackdrop scene="fe-board" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} data-nav><Icon size={16}><Icons.Back /></Icon> {t('common.back')}</button>
        <h1 className="ms-title">{t('rules.title')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel lr-panel mk-enter d1">
        <p className="lr-intro">{t('rules.intro')}</p>
        {CAREER_RULE_KEYS.map((k) => {
          const off = k === 'games' && !props.canSetGames
          return (
            <div className="lr-row" key={k}>
              <div>
                <div className="lr-name">{t(`rules.${k}` as MessageKey)}</div>
                <div className="lr-note">{off ? t('rules.games.off') : t(`rules.${k}.note` as MessageKey)}</div>
              </div>
              <div className="mk-chips" role="radiogroup" aria-label={t(`rules.${k}` as MessageKey)}>
                {[undefined, ...CAREER_RULE_CHOICES[k]].map((v) => {
                  const on = off ? v === undefined : props.rules[k] === v
                  return (
                    <button
                      key={v ?? 'real'} className={`mk-chip${on ? ' on' : ''}`} role="radio" aria-checked={on} disabled={off} onClick={() => pick(k, v)}
                      data-nav data-testid={`rule-${k}-${v ?? 'real'}`}
                    >
                      {t(`rules.${k}.${v ?? 'real'}` as MessageKey)}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        <div className="lr-foot">
          <button className="mk-ghost" onClick={() => props.setRules({})} disabled={!custom} data-nav data-testid="rules-real">{t('rules.backToReal')}</button>
          <span className="lr-note">{t('rules.fixed')}</span>
          <span className="re-gap" />
          <button className="mk-cta" onClick={props.onBack} data-nav data-nav-default>{t('rules.done')}</button>
        </div>
      </main>
    </div>
  )
}
