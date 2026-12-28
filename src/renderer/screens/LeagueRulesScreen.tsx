/**
 * LEAGUE RULES — the rules a new career plays by, opened from New Career. The real ones stand unless something else is
 * picked, and one button brings them back. Every choice here is honoured by both sims, the AI clubs and each season's
 * rollover (src/data/careerRules.ts); the career keeps them in its save.
 */
import { useRef } from 'react'
import { DEFAULT_FANTASY, FANTASY_CHOICES, type FantasySettings } from '@engine/league/fantasyDraft'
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
  /** The fantasy draft's settings, or null when the clubs keep their players. */
  fantasy: FantasySettings | null
  setFantasy: (f: FantasySettings | null) => void
  /** The career starts as a brand new club. */
  expansion: boolean
  setExpansion: (on: boolean) => void
}): JSX.Element {
  useT()
  const rootRef = useRef<HTMLDivElement>(null)
  useMenuNav(rootRef, { onBack: props.onBack })
  const pick = (k: CareerRuleKey, v: string | number | undefined): void => {
    const { [k]: _was, ...rest } = props.rules
    props.setRules(v === undefined ? rest : { ...rest, [k]: v })
  }
  const custom = Object.keys(props.rules).length > 0
  const fan = props.fantasy
  return (
    <div className="menu-root menu-flow re-root" ref={rootRef}>
      <MenuBackdrop scene="fe-board" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} data-nav><Icon size={16}><Icons.Back /></Icon> {t('common.back')}</button>
        <h1 className="ms-title">{t('modes.title')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel lr-panel mk-enter d1">
        <h2 className="lr-head">{t('xc.title')}</h2>
        <div className="lr-row">
          <div><div className="lr-name">{t('xc.set.on')}</div><div className="lr-note">{t('xc.set.onNote')}</div></div>
          <div className="mk-chips" role="radiogroup" aria-label={t('xc.set.on')}>
            {[false, true].map((on) => (
              <button key={String(on)} className={`mk-chip${on === props.expansion ? ' on' : ''}`} role="radio" aria-checked={on === props.expansion} data-nav data-testid={`expansion-${on ? 'on' : 'off'}`}
                onClick={() => props.setExpansion(on)}>{t(on ? 'fd.set.yes' : 'fd.set.no')}</button>
            ))}
          </div>
        </div>
        <h2 className="lr-head">{t('fd.title')}</h2>
        <div className="lr-row">
          <div><div className="lr-name">{t('fd.set.on')}</div><div className="lr-note">{t('fd.set.onNote')}</div></div>
          <div className="mk-chips" role="radiogroup" aria-label={t('fd.set.on')}>
            {[false, true].map((on) => (
              <button key={String(on)} className={`mk-chip${on === (fan !== null) ? ' on' : ''}`} role="radio" aria-checked={on === (fan !== null)} data-nav data-testid={`fantasy-${on ? 'on' : 'off'}`}
                onClick={() => props.setFantasy(on ? fan ?? DEFAULT_FANTASY : null)}>{t(on ? 'fd.set.yes' : 'fd.set.no')}</button>
            ))}
          </div>
        </div>
        {fan && (Object.keys(FANTASY_CHOICES) as Array<keyof FantasySettings>).map((k) => (
          <div className="lr-row lr-sub" key={k}>
            <div><div className="lr-name">{t(`fd.set.${k}` as MessageKey)}</div><div className="lr-note">{t(`fd.set.${k}Note` as MessageKey)}</div></div>
            <div className="mk-chips" role="radiogroup" aria-label={t(`fd.set.${k}` as MessageKey)}>
              {FANTASY_CHOICES[k].map((v) => (
                <button key={v} className={`mk-chip${fan[k] === v ? ' on' : ''}`} role="radio" aria-checked={fan[k] === v} data-nav data-testid={`fantasy-${k}-${v}`}
                  onClick={() => props.setFantasy({ ...fan, [k]: v })}>{k === 'rounds' ? String(v) : t(`fd.set.${k}.${v}` as MessageKey)}</button>
              ))}
            </div>
          </div>
        ))}
        <h2 className="lr-head">{t('rules.title')}</h2>
        <p className="lr-intro">{t('rules.intro')}</p>
        {CAREER_RULE_KEYS.map((k) => {
          const off = (k === 'games' || k === 'tiers') && !props.canSetGames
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
