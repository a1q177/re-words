import { option, remember } from './preferences.ts'

const surfaces = ['glass','original'] as const
export const readSurface = () => option('surface',surfaces,'glass')

export const cardThemes = [
  { id:'glass', name:'琉璃蝶影' },
  { id:'classic', name:'山野经典' },
  { id:'coast', name:'灯塔海岸' },
  { id:'orbit', name:'星环漫游' },
  { id:'sakura', name:'樱花信笺' },
  { id:'grid', name:'方格手账' },
  { id:'vinyl', name:'黑胶唱片' },
  { id:'ink', name:'水墨江南' },
  { id:'minimal', name:'极简留白' },
] as const

export type CardTheme = typeof cardThemes[number]['id']
// Each surface remembers its own deck, so switching back also restores the paper.
function cardPreference() {
  return (typeof document==='undefined' ? readSurface() : document.documentElement.dataset.surface)==='glass'
    ? {key:'card-theme-glass',fallback:'glass' as const}
    : {key:'card-theme',fallback:'classic' as const}
}
export function readCardTheme() {
  const {key,fallback}=cardPreference()
  return option(key,cardThemes.map(t=>t.id),fallback)
}
export const saveCardTheme = (theme:CardTheme) => remember(cardPreference().key,theme)
