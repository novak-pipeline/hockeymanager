/**
 * Display formatting helpers. Engine values are plain numbers / ISO strings;
 * everything presentational lives here so screens agree on formats.
 */

import { fmtDayMonth, getLanguage, localeOf } from '../i18n'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Nation name (as imported from the EHM DB) → ISO-3166 alpha-2 for flag emoji. */
const NATION_ISO: Record<string, string> = {
  canada: 'CA', 'united states': 'US', usa: 'US', america: 'US', russia: 'RU',
  sweden: 'SE', finland: 'FI', 'czech republic': 'CZ', czechia: 'CZ', czech: 'CZ',
  slovakia: 'SK', switzerland: 'CH', germany: 'DE', denmark: 'DK', norway: 'NO',
  latvia: 'LV', austria: 'AT', france: 'FR', belarus: 'BY', slovenia: 'SI',
  kazakhstan: 'KZ', ukraine: 'UA', 'great britain': 'GB', 'united kingdom': 'GB',
  england: 'GB', italy: 'IT', netherlands: 'NL', poland: 'PL', japan: 'JP',
  'south korea': 'KR', korea: 'KR', china: 'CN', australia: 'AU', estonia: 'EE',
  lithuania: 'LT', hungary: 'HU', croatia: 'HR', ireland: 'IE', spain: 'ES',
}

/**
 * Country flag emoji for a nation name. Returns '' when unknown so callers can
 * fall back to the plain text label.
 */
export function flagEmoji(nationality?: string): string {
  if (!nationality) return ''
  const iso = nationIso(nationality)
  if (!iso) return ''
  const A = 0x1f1e6
  return String.fromCodePoint(A + (iso.charCodeAt(0) - 65), A + (iso.charCodeAt(1) - 65))
}

/** Nation name → ISO-3166 alpha-2 code (lowercase-insensitive). */
export function nationIso(nationality?: string): string | undefined {
  if (!nationality) return undefined
  return NATION_ISO[nationality.trim().toLowerCase()]
}

/** '2026-10-12' → '12 Oct 2026'. Returns the input unchanged if malformed. */
export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const month = MONTHS[Number(m[2]) - 1]
  if (!month) return iso
  // Other languages take the locale's own short date ("12. Okt. 2026").
  if (getLanguage() !== 'en') return `${fmtDayMonth(Number(m[2]), Number(m[3]))} ${m[1]}`
  return `${Number(m[3])} ${month} ${m[1]}`
}

/** Plain dollars → compact label: 3500000 → '$3.5M', 850000 → '$850K'. */
export function fmtMoney(amount: number): string {
  // Other languages take the locale's own compact currency: "3,5 M $", "3,5 млн $", "3,5 Mio. $".
  if (getLanguage() !== 'en') {
    const abs = Math.abs(amount)
    const digits = abs >= 100_000_000 ? 0 : abs >= 10_000_000 ? 1 : abs >= 1_000_000 ? 2 : 0
    try {
      return new Intl.NumberFormat(localeOf(), {
        style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol',
        notation: abs >= 1_000 ? 'compact' : 'standard', maximumFractionDigits: digits,
      }).format(amount)
    } catch { /* fall through to the English shape */ }
  }
  const sign = amount < 0 ? '-' : ''
  const abs = Math.abs(amount)
  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000
    const text = millions.toFixed(millions >= 100 ? 0 : millions >= 10 ? 1 : 2)
    return `${sign}$${trimZeros(text)}M`
  }
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`
  return `${sign}$${Math.round(abs)}`
}

/** A plain number in the active language's digits and separators (1 234,5 / 1,234.5). */
export function fmtNum(n: number, maxFractionDigits = 0): string {
  try {
    return new Intl.NumberFormat(localeOf(), { maximumFractionDigits: maxFractionDigits }).format(n)
  } catch {
    return String(n)
  }
}

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/** Seconds → 'M:SS' (time on ice). */
export function fmtToi(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Player morale (0–100) → a broad mood word (no raw numbers shown to the GM). */
export function moraleWord(morale: number): string {
  if (morale >= 85) return 'Delighted'
  if (morale >= 70) return 'Happy'
  if (morale >= 55) return 'Content'
  if (morale >= 40) return 'Unsettled'
  if (morale >= 25) return 'Unhappy'
  return 'Miserable'
}

/**
 * Coach/system roster fit (0–100) → the word the engine itself uses.
 *
 * Mirrors the `fitLabel` thresholds in career.ts so the screens that receive a
 * bare number (the Tactics header, the current-coach line on the Job Market)
 * read the same as the ones handed a pre-computed label. Surfacing "63/100" to a
 * GM is the spreadsheet tell the house rule exists to prevent — the number stays,
 * in the tooltip, for anyone who wants it.
 */
export function rosterFitWord(fit: number): string {
  if (fit >= 78) return 'Strong'
  if (fit >= 66) return 'Good'
  if (fit >= 55) return 'Adequate'
  return 'Poor'
}

/** Color for a morale mood word, for colored text. */
export function moraleColor(morale: number): string {
  if (morale >= 70) return 'var(--success)'
  if (morale >= 55) return 'var(--green, #4ade80)'
  if (morale >= 40) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}

/** Deterministic placeholder crest color until real team colors reach the UI. */
export function crestColor(teamId: string): string {
  let hash = 0
  for (let i = 0; i < teamId.length; i++) {
    hash = (hash * 31 + teamId.charCodeAt(i)) >>> 0
  }
  return `hsl(${hash % 360} 45% 36%)`
}

/**
 * Tactical player role (a `PlayerRole` key such as `stayAtHomeD`) -> the words a
 * coach would say. The roster used to print the raw camelCase key
 * ("powerForward", "stayAtHomeD") straight into the table. Unknown strings pass
 * through untouched, so an already-human label is never mangled.
 */
const PLAYER_ROLE_WORDS: Record<string, string> = {
  sniper: 'Sniper',
  playmaker: 'Playmaker',
  twoWay: 'Two-way',
  powerForward: 'Power forward',
  enforcer: 'Enforcer',
  offensiveD: 'Offensive D',
  shutdownD: 'Shutdown D',
  stayAtHomeD: 'Stay-at-home D',
  starter: 'Starter',
  backup: 'Backup',
}
export function playerRoleLabel(role: string): string {
  return PLAYER_ROLE_WORDS[role] ?? role
}
