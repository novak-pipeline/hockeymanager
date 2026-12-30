/**
 * Rough map positions (latitude, longitude) of the places North American pro clubs play in, by the city a club carries.
 * Only for "how far is it": which club one level under the farm sits near which big club (engine/league/lowerFarm.ts).
 * The invented towns of the fictional world sit where their names say they do. No club or league names here.
 */
export const PLACE_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  // big-league places
  boston: [42.4, -71.1], buffalo: [42.9, -78.9], detroit: [42.3, -83], florida: [26.2, -80.3], montreal: [45.5, -73.6],
  ottawa: [45.4, -75.7], 'tampa bay': [27.9, -82.5], toronto: [43.7, -79.4], carolina: [35.8, -78.6], columbus: [40, -83],
  'new jersey': [40.7, -74.2], 'new york': [40.7, -74], philadelphia: [39.9, -75.2], pittsburgh: [40.4, -80],
  washington: [38.9, -77], chicago: [41.9, -87.6], colorado: [39.7, -105], dallas: [32.8, -96.8], minnesota: [45, -93.1],
  nashville: [36.2, -86.8], 'st. louis': [38.6, -90.2], 'st louis': [38.6, -90.2], utah: [40.8, -111.9], winnipeg: [49.9, -97.1],
  anaheim: [33.8, -117.9], calgary: [51, -114.1], edmonton: [53.5, -113.5], 'los angeles': [34, -118.3], 'san jose': [37.3, -121.9],
  seattle: [47.6, -122.4], vancouver: [49.3, -123.1], vegas: [36.1, -115.2], 'las vegas': [36.1, -115.2], arizona: [33.4, -112],
  atlanta: [33.7, -84.4], houston: [29.8, -95.4], 'kansas city': [39.1, -94.6], quebec: [46.8, -71.2], hartford: [41.8, -72.7],
  // smaller places with a pro rink
  'glens falls': [43.3, -73.6], allen: [33.1, -96.7], bloomington: [40.5, -89], estero: [26.4, -81.8], greenville: [34.9, -82.4],
  boise: [43.6, -116.2], indianapolis: [39.8, -86.2], jacksonville: [30.3, -81.7], kalamazoo: [42.3, -85.6], independence: [39.1, -94.4],
  portland: [43.7, -70.3], norfolk: [36.8, -76.3], orlando: [28.5, -81.4], 'rapid city': [44.1, -103.2], reading: [40.3, -75.9],
  stateline: [39, -119.9], toledo: [41.7, -83.6], 'trois rivieres': [46.3, -72.5], 'trois-rivieres': [46.3, -72.5], wichita: [37.7, -97.3],
  worcester: [42.3, -71.8], cincinnati: [39.1, -84.5], 'fort wayne': [41.1, -85.1], savannah: [32.1, -81.1], wheeling: [40.1, -80.7],
  tulsa: [36.2, -96], 'north charleston': [32.9, -80], charleston: [32.8, -79.9], greensboro: [36.1, -79.8], trenton: [40.2, -74.8],
  duluth: [34, -84.1], 'west valley city': [40.7, -112], 'rio rancho': [35.2, -106.7], albuquerque: [35.1, -106.7],
  // the fictional league one level under the farm
  'magnolia city': [32.3, -90.2], 'piedmont falls': [35.2, -81.5], 'palmetto bay': [32.8, -79.9], 'copper basin': [40.5, -112.2],
  'boxcar junction': [41.3, -96], 'gulf haven': [27.3, -82.5], tidewater: [36.9, -76.3], 'bluegrass station': [38, -84.5],
  'derby hill': [38.2, -85.7], sagebrush: [43.6, -116.2], 'canal fulton heights': [41, -81.6], 'steelton ridge': [40.3, -76.8],
  'cypress landing': [30.2, -92], 'orchard park falls': [43.1, -77.6], 'marble hill': [43.6, -73], 'desert junction': [35.6, -117.7],
  'saltbox harbor': [43.8, -69.9], rivergate: [38.7, -90.4], 'high mesa': [35.1, -106.7], 'cotton crossing': [33.5, -86.8],
}

/** Kilometres between two places, or null when either is not on the map. */
export function placeDistance(a: string, b: string): number | null {
  const at = (s: string): readonly [number, number] | undefined => PLACE_COORDS[s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()]
  const p = at(a), q = at(b)
  if (!p || !q) return null
  const rad = Math.PI / 180
  const h = Math.sin(((q[0] - p[0]) * rad) / 2) ** 2 + Math.cos(p[0] * rad) * Math.cos(q[0] * rad) * Math.sin(((q[1] - p[1]) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** The state or province a club's city stands in, for "he grew up near there". A border city counts for its neighbour too. */
const CITY_REGION: Readonly<Record<string, readonly string[]>> = {
  boston: ['MA', 'NH', 'RI'], hartford: ['CT'], buffalo: ['NY'], 'new york': ['NY', 'CT'], 'new jersey': ['NJ'], detroit: ['MI'], florida: ['FL'], 'tampa bay': ['FL'],
  montreal: ['QC'], quebec: ['QC'], toronto: ['ON'], ottawa: ['ON'], carolina: ['NC'], columbus: ['OH'], philadelphia: ['PA', 'DE'], pittsburgh: ['PA'],
  washington: ['DC', 'MD', 'VA'], chicago: ['IL'], colorado: ['CO'], dallas: ['TX'], houston: ['TX'], minnesota: ['MN'], nashville: ['TN'], 'st. louis': ['MO'],
  'st louis': ['MO'], utah: ['UT'], winnipeg: ['MB'], anaheim: ['CA'], calgary: ['AB'], edmonton: ['AB'], 'los angeles': ['CA'], 'san jose': ['CA'], seattle: ['WA'],
  vancouver: ['BC'], vegas: ['NV'], 'las vegas': ['NV'], arizona: ['AZ'], atlanta: ['GA'], 'kansas city': ['MO', 'KS'],
}

/** Does a man born at "City, ST" come from around this club's city: 2 the city itself, 1 the same state or province, 0 no. */
export function fromAround(birthplace: string | undefined, city: string): 0 | 1 | 2 {
  if (!birthplace) return 0
  const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
  const [town, region] = birthplace.split(',')
  if (town && plain(town) === plain(city) && plain(city).length >= 4) return 2
  return region && (CITY_REGION[plain(city)] ?? []).includes(region.trim().toUpperCase()) ? 1 : 0
}
