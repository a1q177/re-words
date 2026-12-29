import type { Entry } from './model.ts'

type Mark = NonNullable<Entry['mark']>
const fields = ['star', 'color', 'note'] as const
type Field = typeof fields[number]

// Legacy records have only a shared timestamp. An empty legacy field might
// never have been edited, so it cannot prove an intentional deletion.
function changedAt(mark: Mark, field: Field) {
  return mark.times?.[field] ?? (mark[field] ? mark.changed : undefined)
}

export function updateMark(previous: Mark | undefined, next: Mark, changed: string): Mark {
  const times: NonNullable<Mark['times']> = {}
  for (const field of fields) {
    const edited = previous ? previous[field] !== next[field] : !!next[field]
    const time = edited ? changed : previous && changedAt(previous, field)
    if (time) times[field] = time
  }
  return { ...next, changed, times }
}

export function mergeMarks(a: Mark | undefined, b: Mark | undefined, takeNote = false) {
  if (!a || !b) return a ?? b
  const times: NonNullable<Mark['times']> = {}
  let useLocal = true
  const select = <K extends Field>(field: K) => {
    const left = changedAt(a,field)
    const right = changedAt(b,field)
    const conflict = field === 'note' && a.note && b.note && a.note !== b.note
    const newer = !!right && (!left || Date.parse(right) > Date.parse(left) ||
      (Date.parse(right) === Date.parse(left) && b[field] > a[field]))
    const remote = conflict ? takeNote : newer
    const time = remote ? right : left
    if (time) times[field] = time
    if (remote && (a[field] !== b[field] || a.times || b.times)) useLocal = false
    return remote ? b[field] : a[field]
  }
  const star = select('star'), color = select('color'), note = select('note')
  if (useLocal) return a
  const changed = Object.values(times).reduce((max, at) => Date.parse(at) > Date.parse(max) ? at : max, a.changed)
  return { star, color, note, times, changed }
}
