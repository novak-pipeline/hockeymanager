/** Staff quality on screen: stars, and a word for how he reads a player. The numbers behind them are never shown. */
import { staffStars } from '../../engine/career/staffDeals'
import { StarRating } from './Stars'

export function StaffStars({ rating, stars, size = 13, market }: { rating: number; stars?: number | undefined; size?: number; market?: boolean }): JSX.Element {
  const v = stars ?? staffStars(rating)
  return <StarRating value={v} size={size} title={`${market ? 'By reputation: ' : ''}${v} of 5 stars`} />
}

export function judgmentWord(judgment: number): string {
  return judgment >= 80 ? 'Excellent' : judgment >= 68 ? 'Good' : judgment >= 55 ? 'Average' : 'Poor'
}
