// Liquid Glass UI's dropdown menu, with the review summary and gesture hints
// alongside the menu actions. The entire SDK menu loads only on small screens.
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu'
import { Ellipsis } from 'lucide-react'
import type { CSSProperties } from 'react'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './vendor/liquid-glass/glass-popup.tsx'
import { DeckHelp, DeckSummary, type DeckMenuProps } from './DeckMenu.tsx'

const glassIndex=(index:number)=>({'--glass-i':index} as CSSProperties)

export default function DeckMenuGlass(props:DeckMenuProps) {
  const popup=useGlassPopup({opening:'stretch',tempo:'quick',surface:'hybrid'})
  const {trigger,disabled,palette,actions}=props
  return <Menu modal>
    <MenuTrigger ref={trigger} className="deck-more" type="button" aria-label="更多学习选项" disabled={disabled}
      data-glass-host={palette?'deck-menu':undefined}>
      {palette&&<GlassPopupAnchor popup={popup}/>}
      <span><Ellipsis size={22}/></span>
    </MenuTrigger>
    <MenuContent className="deck-tools-menu" aria-label="学习选项" align="end" sideOffset={12} collisionPadding={8}
      data-glass-popup={palette?'':undefined} data-glass-skip="" onKeyDown={event=>event.stopPropagation()}>
      {palette&&<GlassPopupSurface popup={popup}/>}
      <div className="deck-tools-list" data-glass-list="">
        <DeckSummary {...props}/>
        {actions.map(({label,icon:Icon,run,disabled,title},i)=>
          <MenuItem key={label} style={glassIndex(i+1)} title={title} disabled={disabled} onSelect={run}>
            <Icon size={18}/>{label}
          </MenuItem>)}
        <DeckHelp {...props}/>
      </div>
    </MenuContent>
  </Menu>
}
