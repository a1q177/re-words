import { Bookmark, Headphones, LayoutGrid, ListRestart, PencilLine } from 'lucide-react'

const links = [
  ['starred', '生词本', Bookmark], ['mistakes', '错词本', ListRestart],
  ['spelling', '拼写', PencilLine], ['dictation', '听写', Headphones],
  ['', '更多', LayoutGrid],
] as const

export function PracticeLinks() {
  return <nav className="practice-links" aria-label="专项练习">
    {links.map(([key,label,Icon])=>
      <a key={key} href={key?'#/practice/'+key:'#/practice'} title={!key?'更多练习题型':undefined}><Icon size={18}/>{label}</a>)}
  </nav>
}
