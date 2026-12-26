export type KnownPeekInfo = {
  id: number; sessionId: string; word: string; meaning: string
  fresh: boolean
}

// The small answer card parked in the upper-right corner after "确定记得".
// It is the undo affordance for that rating: tap to bring the card back.
export function KnownPeek({ peek, onUndo }: { peek: KnownPeekInfo; onUndo: () => void }) {
  return <button type="button" className="known-peek" onClick={onUndo}
    style={peek.fresh ? { visibility: 'hidden' } : undefined}
    title="点按拿回这张卡重新看"
    aria-label={`刚才标记为确定记得：${peek.word}，${peek.meaning}。点按拿回这张卡重新看`}>
    <small lang="en">{peek.word}</small>
    <strong>{peek.meaning}</strong>
  </button>
}
