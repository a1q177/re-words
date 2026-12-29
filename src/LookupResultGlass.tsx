import { GlassLayer } from './vendor/liquid-glass/glass-layer.tsx'
import { surfaceCard } from './vendor/liquid-glass/glass-popup.tsx'
import { usePanelDark } from './vendor/liquid-glass/glass-surface.tsx'

// Use the dropdown's floating panel without a menu trigger. The combobox
// keeps the caret, including while composing Chinese text.
export function LookupResultGlass() {
  const {optics,...surface}=surfaceCard(usePanelDark())
  return <GlassLayer {...surface} swell={false} flash={.22} except="dialog,.toast,.lookup-glass"
    optics={{...optics,bendMode:'radial',dispersion:0,magnify:0,light:0,cursorLight:false,shadow:0}}/>
}
