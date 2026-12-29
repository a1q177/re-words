// Older Android engines size vh against a hidden toolbar. Some keyboards also
// shrink only the visual viewport, leaving a centred dialog behind the keyboard.
const viewport = window.visualViewport
const legacyHeight = !CSS.supports('height', '100dvh')
function updateViewport() {
  const style = document.documentElement.style
  if (legacyHeight) style.setProperty('--screen-height', window.innerHeight + 'px')
  if (!viewport || viewport.scale !== 1) return
  style.setProperty('--visible-height', Math.round(viewport.height) + 'px')
  style.setProperty('--visible-top', Math.round(viewport.offsetTop) + 'px')
}

updateViewport()
window.addEventListener('resize', updateViewport)
viewport?.addEventListener('resize', updateViewport)
viewport?.addEventListener('scroll', updateViewport)
