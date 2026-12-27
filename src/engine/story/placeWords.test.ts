import { describe, expect, it } from 'vitest'
import { leagueInWords, placeWords } from './placeWords'

describe('places and leagues in words', () => {
  it('spells out the code after a town and leaves the rest alone', () => {
    expect(placeWords('Helsingborg, SWE')).toBe('Helsingborg, Sweden')
    expect(placeWords('Anchorage, AK')).toBe('Anchorage, Alaska')
    expect(placeWords('Kelowna, British Columbia')).toBe('Kelowna, British Columbia')
    expect(placeWords('Magnitogorsk')).toBe('Magnitogorsk')
  })
  it('calls a league what people call it', () => {
    expect(leagueInWords('Western Hockey League')).toBe('the WHL')
    expect(leagueInWords('Québec Maritimes Junior Hockey League')).toBe('the QMJHL')
    expect(leagueInWords('Russian Molodyozhnaya Hokkeinaya Liga')).toBe('the MHL')
    expect(leagueInWords('National Collegiate Athletic Association')).toBe('college hockey')
    expect(leagueInWords('Finnish Liiga')).toBe('the Finnish Liiga')
    expect(leagueInWords('ECHL')).toBe('the ECHL')
    expect(leagueInWords('Russia U17')).toBe('Russia U17 hockey')
  })
})
