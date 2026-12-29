import { GlassButton } from './GlassControls.tsx'
import type { Session } from './model.ts'
import { Dialog } from './ui.tsx'
import { cetLabels } from './cetTransition.ts'

function range(session: Session) {
  const scope = session.scope
  return [scope?.cetMode && cetLabels[scope.cetMode], scope?.unit, scope?.letter, scope?.search,
    scope?.markedOnly && '书签和批注', session.shuffled && '乱序']
    .filter(Boolean).join(' · ') || '全书'
}

export function SessionChoice({ previous, next, selfTest = false, start, close }: {
  previous:Session; next:Session; selfTest?:boolean; start:(s:Session)=>void; close:()=>void
}) {
  const reading = next.mode === 'book'
  const unit = reading ? '词' : '张'
  const choose = (s: Session) => { close(); start(s) }
  return <Dialog title={selfTest ? '选择自测范围' : reading ? '重新开始阅读？' : '开始新一轮练习？'} onClose={close}>
    <div className="dialog-body" style={{overflowWrap:'anywhere'}}>
      <p>上次范围「{range(previous)}」，停在第 {previous.position+1} / {previous.items.length} {unit}。</p>
      <p>按「{range(next)}」开始 {next.items.length} {unit}，会替换本书上次的{reading?'阅读位置':'自由练习队列，已有评分会保留'}。</p>
    </div>
    <div className="dialog-actions">
      <GlassButton className="button secondary" onClick={()=>choose(previous)}>继续上次</GlassButton>
      <GlassButton className="button primary" onClick={()=>choose(next)}>{selfTest?'按当前范围自测':'开始新一轮'}</GlassButton>
    </div>
  </Dialog>
}
