import { compareReviews, latestReviews, resolveItem } from './model.ts'
import type { Book, Rating, ReviewEvent, StudyItem, Target } from './model.ts'

// A due queue may span many different books. Cache only cards we actually see,
// and discard the cache when any book changes (editing, import, restore, sync).
export function createCardLookup(books: Book[]) {
  const byId = new Map(books.map(book => [book.id, book]))
  const cache = new WeakMap<StudyItem, ReturnType<typeof resolveItem>>()
  return (item: StudyItem) => {
    const cached = cache.get(item)
    if (cached) return cached
    const book = byId.get(item.target.bookId)
    const result = book ? resolveItem(book, item) : { entries: [], word: '', sense: undefined }
    cache.set(item, result)
    return result
  }
}

// Only the current target and this round affect the displayed intervals and piles.
// No need to allocate a key or compare dates for every event in every other book.
export function summarizeCard(events: ReviewEvent[], sessionId: string, target: Target) {
  const round: ReviewEvent[] = []
  let previous: ReviewEvent | undefined
  for (const event of events) {
    if (event.sessionId === sessionId) round.push(event)
    const current = event.target
    if (current.id !== target.id || current.kind !== target.kind || current.bookId !== target.bookId) continue
    if (!previous || compareReviews(previous, event) <= 0) previous = event
  }
  const roundReviews = latestReviews(round)
  const totals = { known: 0, hard: 0, again: 0 }
  for (const review of roundReviews.values()) totals[review.rating]++
  return { previous, roundReviews, totals }
}

export function ratingForDirection(left: boolean, turned: boolean, reverse = false): Rating {
  return left !== reverse ? 'again' : turned ? 'hard' : 'known'
}

export function swipeLabel(left:boolean, turned:boolean, reverse:boolean) {
  const rating = ratingForDirection(left, turned, reverse)
  if (rating === 'again') return turned ? '记错了' : '不记得'
  return rating === 'known' ? '确定记得' : '待强化'
}
