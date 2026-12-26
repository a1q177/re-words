// Per-browser presentation preferences, independent of study backups and sync.
function key(name: string) {
  return 'ciye:' + (location.protocol === 'file:' ? document.documentElement.dataset.edition ?? 'personal' : location.pathname.replace(/index\.html$/, '')) + ':' + name
}
export function option<T extends string>(name: string, values: readonly T[], fallback: T): T {
  try {
    const choice = localStorage.getItem(key(name)) as T
    if (values.includes(choice)) return choice
  } catch { /* Storage may be disabled. */ }
  return fallback
}
export function remember(name: string, choice: string) {
  try { localStorage.setItem(key(name), choice) } catch { /* Still usable in memory. */ }
}
export function recall(name: string, fallback = '') {
  try { return localStorage.getItem(key(name)) ?? fallback } catch { return fallback }
}
