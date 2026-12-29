import { option, remember } from './preferences.ts'

const choices = {
  hand: ['right','left'],
  grading: ['normal','reverse'],
  sensitivity: ['normal','careful','quick'],
  cardSize: ['normal','small','large'],
  cardFont: ['normal','small','large'],
  controls: ['normal','low','high'],
  reach: ['normal','single'],
} as const

export type DeckOptions = { [K in keyof typeof choices]: typeof choices[K][number] }
export const defaults: DeckOptions = {
  hand:'right', grading:'normal', sensitivity:'normal', cardSize:'normal',
  cardFont:'normal', controls:'normal', reach:'normal',
}

// Device-specific, like the existing hand switch. Never copy these through a study backup.
export function readDeckOptions(): DeckOptions {
  return {
    hand:option('hand',choices.hand,defaults.hand),
    grading:option('grading',choices.grading,defaults.grading),
    sensitivity:option('sensitivity',choices.sensitivity,defaults.sensitivity),
    cardSize:option('cardSize',choices.cardSize,defaults.cardSize),
    cardFont:option('cardFont',choices.cardFont,defaults.cardFont),
    controls:option('controls',choices.controls,defaults.controls),
    reach:option('reach',choices.reach,defaults.reach),
  }
}

export function saveDeckOptions(values:DeckOptions) {
  for (const key of Object.keys(choices) as (keyof DeckOptions)[]) remember(key, values[key])
}
