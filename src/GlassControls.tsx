import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react'
import { useGlassPalette } from './GlassEffects.tsx'

// The native element and its children stay mounted through every appearance
// change. Only the decoration suspends, including during an offline update.
export function lazyGlass<P extends object>(load:()=>Promise<ComponentType<P>>) {
  return lazy<ComponentType<P>>(async()=>({default:await load().catch(()=>()=>null)}))
}

export const GlassLayer=lazyGlass(()=>import('./vendor/liquid-glass/glass-layer.tsx').then(m=>m.GlassLayer))
const SwitchCanvas=lazyGlass(async()=>{
  const {getGlassEngine}=await import('./vendor/liquid-glass/engine.ts')
  // No reason to start the separate switch renderer if WebGL2 is blocked.
  if(!getGlassEngine())return ()=>null
  return (await import('./SwitchCanvas.tsx')).SwitchCanvas
})

type Material='clear'|'tinted'
const backdrop='.day-plan,.welcome-banner,.volume-option,.dialog,.panel'
function buttonMaterial(className?:string):Material {
  return className?.split(/\s+/).includes('primary')?'tinted':'clear'
}
function buttonLayer(palette:string,material:Material) {
  return palette && <Suspense fallback={null}>
    <GlassLayer key={palette} surface="hybrid" material={material} backdrop={backdrop}/>
  </Suspense>
}

export function GlassButton({children,material,...props}:ComponentProps<'button'>&{material?:Material}) {
  const palette=useGlassPalette()
  const kind=material??buttonMaterial(props.className)
  return <button {...props} data-glass-host={palette?kind:undefined}>
    {buttonLayer(palette,kind)}{children}
  </button>
}

export function GlassLink({children,...props}:ComponentProps<'a'>) {
  const palette=useGlassPalette()
  const kind=buttonMaterial(props.className)
  return <a {...props} data-glass-host={palette?kind:undefined}>
    {buttonLayer(palette,kind)}{children}
  </a>
}

export function GlassSwitch(props:ComponentProps<'input'>) {
  const palette=useGlassPalette()
  return <span className="setting-switch">
    <input {...props} type="checkbox" role="switch"/>
    {palette && <Suspense fallback={null}>
      <SwitchCanvas checked={!!props.checked} palette={palette}/>
    </Suspense>}
  </span>
}
