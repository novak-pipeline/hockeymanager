/**
 * Places and leagues the way a sentence says them. Source databases write "Helsingborg, SWE", "Anchorage, AK" and
 * "Québec Maritimes Junior Hockey League"; prose wants "Helsingborg, Sweden", "Anchorage, Alaska" and "the QMJHL".
 */

const REGIONS: Record<string, string> = {
  CAN: 'Canada', USA: 'United States', SWE: 'Sweden', FIN: 'Finland', RUS: 'Russia', CZE: 'Czechia', SVK: 'Slovakia', SUI: 'Switzerland', CHE: 'Switzerland',
  GER: 'Germany', DEU: 'Germany', LAT: 'Latvia', LVA: 'Latvia', DEN: 'Denmark', DNK: 'Denmark', NOR: 'Norway', AUT: 'Austria', BLR: 'Belarus', KAZ: 'Kazakhstan',
  FRA: 'France', SLO: 'Slovenia', SVN: 'Slovenia', ITA: 'Italy', HUN: 'Hungary', POL: 'Poland', GBR: 'Great Britain', UKR: 'Ukraine', EST: 'Estonia', LTU: 'Lithuania', KOR: 'South Korea', JPN: 'Japan', CRO: 'Croatia', NED: 'Netherlands', NLD: 'Netherlands', AUS: 'Australia', CHN: 'China', BEL: 'Belgium', ESP: 'Spain', IRL: 'Ireland', JAM: 'Jamaica', BRA: 'Brazil', NGA: 'Nigeria', ISR: 'Israel', TUR: 'Turkey', ROU: 'Romania', BUL: 'Bulgaria', SRB: 'Serbia', MEX: 'Mexico', IND: 'India', TPE: 'Taiwan', UZB: 'Uzbekistan',
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland', NF: 'Newfoundland', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', PEI: 'Prince Edward Island', QC: 'Quebec', PQ: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
}

/** "Helsingborg, SWE" to "Helsingborg, Sweden". What it does not know it leaves alone. */
export function placeWords(place: string): string {
  const cut = place.lastIndexOf(',')
  if (cut < 0) return place.trim()
  const tail = place.slice(cut + 1).trim()
  return `${place.slice(0, cut).trim()}, ${REGIONS[tail] ?? tail}`
}

/** "Western Hockey League" to "the WHL", "Finnish Liiga" to "the Finnish Liiga", "ECHL" to "the ECHL". */
export function leagueInWords(name: string): string {
  const words = name.trim().split(/\s+/)
  // A competition with an age group in its name is not known by its initials.
  if (words.length >= 3 && /^(League|Liga|Association)$/.test(words[words.length - 1]!) && !/\d/.test(name) && !/Prep School/.test(name)) {
    if (/^National Collegiate/.test(name)) return 'college hockey'
    const initials = words.filter((w) => /^\p{Lu}/u.test(w)).map((w) => w[0]).join('').normalize('NFD').replace(/[^A-Z]/g, '')
    // the Russian ones carry their country in front: "Russian Molodyozhnaya Hokkeinaya Liga" is the MHL
    return `the ${/^Russian /.test(name) ? initials.slice(1) : initials}`
  }
  if (/^(Russia|United States|Czech|Swiss|Deutsche|Finnish|Swedish) ?(U\d+|\d+U)/.test(name)) return `${name} hockey`
  return /^the /i.test(name) ? name : `the ${name}`
}
