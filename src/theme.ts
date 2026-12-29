import { readSurface } from './cardThemes.ts'
import { option } from './preferences.ts'

export const themes = ['sky','forest','sunset','lilac'] as const
export const modes = ['system','light','dark'] as const
const system = window.matchMedia('(prefers-color-scheme: dark)')
const root = document.documentElement

export function applyTheme() {
  const dark = root.dataset.mode === 'system' ? system.matches : root.dataset.mode === 'dark'
  root.dataset.scheme = dark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content',getComputedStyle(root).getPropertyValue('--canvas').trim() || '#f7f8fc')
}

export function initTheme() {
  root.dataset.surface = readSurface()
  root.dataset.theme = option('theme', themes, 'sky')
  root.dataset.mode = option('mode', modes, 'system')
  applyTheme()
  system.addEventListener('change', applyTheme)
}
