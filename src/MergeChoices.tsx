import { useState } from 'react'
import type { Difference } from './merge.ts'

export function MergeChoices({ differences, selected, change, disabled, peer = '文件' }: {
  differences: Difference[]; selected: ReadonlySet<string>; change:(ids:Set<string>)=>void
  disabled?: boolean; peer?:string
}) {
  const [index, setIndex] = useState(0)
  if (!differences.length) return null
  const item = differences[index]
  const id = item.replacement.id
  const remote = selected.has(id)
  function choose(useRemote: boolean) {
    const next = new Set(selected)
    if (useRemote) next.add(id)
    else next.delete(id)
    change(next)
  }
  return <details className="merge-choices">
    <summary>{differences.length} 个词条有差异 · {selected.size ? selected.size+' 个采用'+peer : '默认保留本机'}，点此核对</summary>
    <p>可逐词选择要保留的内容。{peer==='对端' && '选择只影响本机，对端需另行选择。'}</p>
    <strong>{item.word} · {item.book}</strong>
    <div role="group" aria-label="保留哪一份内容">
      {[item.local,item.incoming].map((lines,i)=>
        <button key={i} aria-pressed={remote===!!i} disabled={disabled} onClick={()=>choose(!!i)}>
          <b>{remote===!!i && '✓ '}{i ? peer : '本机'}</b>
          {lines.map((line,n)=><span key={n}>{line}</span>)}
        </button>
      )}
    </div>
    {differences.length>1 && <div className="pagination">
      <button className="text-link" disabled={index===0} onClick={()=>setIndex(index-1)}>上一个</button>
      <span>{index+1} / {differences.length}</span>
      <button className="text-link" disabled={index===differences.length-1} onClick={()=>setIndex(index+1)}>下一个</button>
    </div>}
  </details>
}
