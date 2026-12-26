import { useMemo, useState } from 'react'
import { AlertCircle, Archive, Clock3, Download, HardDrive, RotateCcw, Settings2, ShieldCheck, Trash2, Upload, WalletCards } from 'lucide-react'
import { getReviewQueue, ratingLabels, resolveItem, startReview, targetKey } from './model.ts'
import type { Book, Data, Session, Settings } from './model.ts'
import { Dialog, embeddedSpeech, Empty, numberLabel, sameDay } from './ui.tsx'
import { readBackup, writeBackup } from './backup.ts'
import { CurveDialog, useReviewClock } from './Curve.tsx'
import { whenLabel } from './memory.ts'
import { PadSettings } from './Touchpad.tsx'
import { ChartSpline } from 'lucide-react'
import type { Target } from './model.ts'
import { SyncPanel } from './SyncPanel.tsx'
import { Word } from './Word.tsx'
import { Forecast } from './Forecast.tsx'
import { remember } from './preferences.ts'
import { mergeData } from './merge.ts'
import type { Restore } from './merge.ts'

const filters = [
  { id: 'due', title: '到期复习', empty: '到了复习时间的卡片会显示在这里。' },
  { id: 'hard', title: '待强化', empty: '核对后正确但还不够熟练的卡片会显示在这里。' },
  { id: 'again', title: '需重学', empty: '本轮记错且尚未重新掌握的卡片会显示在这里。' },
  { id: 'all', title: '全部计划', empty: '给卡片评分后，就能在这里查看下次复习时间。' },
] as const

export function ReviewPage({ data, start }: { data: Data; start: (session: Session) => void }) {
  const [filter, setFilter] = useState<typeof filters[number]['id']>('due')
  const [page, setPage] = useState(0)
  const now = useReviewClock()
  const [expanded,setExpanded] = useState<{word:string;target:Target} | null>(null)
  const all = useMemo(() => getReviewQueue(data, 'all', now),[data,now])
  const latest = useMemo(() => all.map(({event})=>event),[all])
  const due = all.filter(row=>Date.parse(row.event.dueAt)<=now.getTime()).sort((a,b)=>a.recall-b.recall)
  const queues = {due, hard:all.filter(row=>row.event.rating==='hard'), again:all.filter(row=>row.event.rating==='again'), all}
  const queue = queues[filter]
  const next = all.find(row=>Date.parse(row.event.dueAt)>now.getTime())
  const selected = filters.find((option) => option.id === filter)!
  const max = Math.max(0, Math.ceil(queue.length / 20) - 1)
  const activePage = Math.min(page, max)
  return <>
    <div className="page-heading"><div><h1>复习</h1><p className="page-intro">先练最容易忘的卡片，也可以挑一摞单独练。</p></div></div>
    <section className="planner">
      <div><strong><ChartSpline size={20}/> 未来七天 · 复习计划</strong>
      <h2>{due.length ? '现在有 ' + due.length + ' 张到期' : next ? '下一次 · '+whenLabel(next.event.dueAt,now) : '从第一张词卡开始'}</h2>
      <p>{due.length && next ? '下一张将于'+whenLabel(next.event.dueAt,now)+'到期。' : '记得越稳，间隔越长。忘记的卡片会在 10 分钟后进入到期队列，已有的记忆强度不会清零。'}</p></div>
      <div className="week-plan" aria-label="未来七天的复习量">{Array.from({length:7},(_,i)=>{
        const day = new Date(now)
        day.setDate(day.getDate()+i)
        const count = all.filter(row=>sameDay(row.event.dueAt,day)).length
        return <div key={i}><b>{count}</b><i style={{height: count ? 5 + 32 * Math.sqrt(count / Math.max(1,all.length)) : 2}}/>
          <span>{i===0?'今天':(day.getMonth()+1)+'/'+day.getDate()}</span></div>
      })}</div>
    </section>
    <Forecast events={latest} now={now}/>
    <section className="panel review-panel">
      <div className="section-head"><div><h2>复习队列</h2><p>点词卡查看曲线与历史。</p></div>
        <button className="button primary" disabled={!queue.length} onClick={() => start(startReview(queue.map(({ item }) => item), selected.title))}><WalletCards size={18}/> {filter==='all'?'全部练习':'开始复习'}</button>
      </div>
      <div className="segmented review-tabs" aria-label="选择复习队列">
        {filters.map((option) => <button key={option.id} type="button" aria-pressed={option.id === filter}
          onClick={() => { setFilter(option.id); setPage(0) }}>{option.title}<span className="chip chip-muted">{numberLabel(queues[option.id].length)}</span></button>)}
      </div>
      {queue.length ? <div className="entry-list">{queue.slice(activePage * 20, activePage * 20 + 20).map(({ event, item }) => {
        const book = data.books.find((candidate) => candidate.id === item.target.bookId)!
        const {word,sense} = resolveItem(book, item)
        return <button className="entry-row planned-card" key={targetKey(item.target)} onClick={()=>setExpanded({word,target:item.target})}>
          <span className="entry-heading"><Word as="strong" text={word} min={14}/><span>{sense ? '例句卡 · '+sense.zh : '单词卡'}</span></span>
          <span className="entry-meaning">{book.title}</span><span className="entry-meta"><span className={`chip chip-${event.rating === 'known' ? 'blue' : 'amber'}`}>{ratingLabels[event.rating]}</span>
            <span className="due-time"><Clock3 size={15}/>{whenLabel(event.dueAt,now)}</span><ChartSpline size={17}/></span>
        </button>
      })}</div> : <Empty icon={<RotateCcw size={26}/>} title="这一摞暂无卡片" text={selected.empty}
        action={<a className="button secondary" href="#/books">打开词书</a>}/>}
      {max > 0 && <div className="pagination"><button className="button secondary compact" disabled={!activePage} onClick={() => setPage(activePage - 1)}>上一页</button>
        <span>{activePage + 1} / {max + 1}</span><button className="button secondary compact" disabled={activePage >= max} onClick={() => setPage(activePage + 1)}>下一页</button></div>}
    </section>
    {expanded && <CurveDialog {...expanded} events={data.events} close={()=>setExpanded(null)}/>}
  </>
}

function download(data: Data) {
  const blob = new Blob([writeBackup(data)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `词页备份-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SettingsPage({ data, update, restore, deleteBook }: {
  data: Data; update: (value: Settings) => void; restore: Restore; deleteBook: (book: Book) => Promise<void>;
}) {
  const [incoming, setIncoming] = useState<Data | null>(null)
  const [remove, setRemove] = useState<Book | null>(null)
  const [error, setError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [replace, setReplace] = useState(false)
  function inspect(value: Data) {
    setReplace(false)
    setError('')
    setIncoming(value)
  }
  async function choose(file: File) {
    setError('')
    try {
      if (file.size > 64_000_000) throw new Error('备份超过 64 MB，无法在当前版本恢复。')
      inspect(readBackup(await file.text()))
    } catch (cause) { setError(cause instanceof Error ? cause.message : '读取备份失败。') }
  }
  return <>
    <div className="page-heading"><div><h1>设置与备份</h1><p className="page-intro">同步手机和电脑的进度，管理本机数据与学习偏好。</p></div></div>
    <SyncPanel data={data} restore={restore} choose={inspect} download={download}/>
    <div className="settings-grid">
      <section className="panel settings-panel">
        <div className="section-head"><div><h2><Settings2 size={20}/> 学习偏好</h2><p>用于下一张卡片或下一页词条。</p></div></div>
        <label className="setting-row"><span><strong>默认遮住中文释义</strong><small>书本模式先尝试回忆，再点按揭示。</small></span>
          <input type="checkbox" role="switch" checked={data.settings.mask} onChange={(event) => {remember('mask-en','no');update({ ...data.settings, mask: event.target.checked })}}/></label>
        <label className="setting-row"><span><strong>显示助记内容</strong><small>谐音仅供联想，发音请参考音标和朗读。</small></span>
          <input type="checkbox" role="switch" checked={data.settings.mnemonics} onChange={(event) => update({ ...data.settings, mnemonics: event.target.checked })}/></label>
        <PadSettings mode={data.settings.touchpad ?? 'natural'} change={touchpad => update({...data.settings,touchpad})}/>
        {embeddedSpeech() && <p className="hint">这份网页内置美式英语合成朗读。多音词和专有名词可能读错，请参考对应音标。新写的例句使用设备上的英语语音。</p>}
      </section>
      <section className="panel settings-panel">
        <div className="section-head"><div><h2><HardDrive size={20}/> 本地数据</h2><p>{data.books.length} 本词书 · {numberLabel(data.events.length)} 条学习记录</p></div></div>
        <p>备份包含词条、例句、校对结果和复习记录。换设备、换浏览器或清理数据前，请先导出。</p>
        {embeddedSpeech() && <p className="hint">转到另一台设备时，请同时保留这份网页和最新备份。音频保存在网页中。</p>}
        <div className="actions"><button className="button primary" onClick={() => download(data)}><Download size={18}/> 导出备份</button>
          <label className="button secondary file-button"><Upload size={18}/> 导入备份<input type="file" accept=".json,application/json" aria-label="导入 JSON 备份"
            onChange={(event) => { if (event.target.files?.[0]) void choose(event.target.files[0]); event.target.value = '' }}/></label></div>
        {error && !incoming && !remove && <p className="inline-error" role="alert"><AlertCircle size={17}/>{error}</p>}
        <p className="hint local-note"><ShieldCheck size={16}/> 词书和进度保存在此浏览器。</p>
      </section>
    </div>
    <section className="panel entry-panel"><div className="section-head"><div><h2><Archive size={20}/> 管理词书</h2><p>删除单本词书及其学习记录。</p></div></div>
      {data.books.length ? <div className="entry-list">{data.books.map((book) => <article key={book.id} className="managed-book">
        <strong>{book.title}</strong><button className="icon-button danger-text" aria-label={`删除 ${book.title}`} onClick={() => { setError(''); setRemove(book) }}><Trash2 size={18}/></button>
      </article>)}</div> : <p className="muted">暂无词书。</p>}
    </section>
    {incoming && <Dialog title="使用备份" onClose={() => { if (!restoring) { setIncoming(null); setError('') } }}>
      <div className="dialog-body"><p>备份有 {incoming.books.length} 本词书和 {incoming.events.length} 条学习记录。本机现有 {data.events.length} 条记录。</p>
        <div className="segmented backup-switch">
          <button type="button" aria-pressed={!replace} onClick={() => setReplace(false)}>合并进度</button>
          <button type="button" aria-pressed={replace} onClick={() => setReplace(true)}>覆盖恢复</button>
        </div>
        <p>{replace ? '将用备份替换本机全部词书、进度和偏好。' : '合并双方作答并去重，沿用最新学习位置。词条内容不同时保留本机编辑。'}操作前自动备份。</p>
        <button className="button secondary compact" onClick={() => download(data)}><Download size={16}/> 先导出当前备份</button>
        {error && <p className="inline-error" role="alert">{error}</p>}</div>
      <div className="dialog-actions"><button className="button secondary" disabled={restoring} onClick={() => { setIncoming(null); setError('') }}>取消</button>
        <button className="button primary" disabled={restoring} onClick={async () => {
          setRestoring(true)
          try {
            if (replace) await restore(incoming, '恢复前', data)
            else await restore(mergeData(data, incoming).data, '合并前', data)
            setIncoming(null)
            setError('')
          }
          catch (e) { setError(e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '保存失败，原有数据没有被替换。') }
          finally { setRestoring(false) }
        }}>{restoring ? '保存中…' : replace ? '确认恢复' : '确认合并'}</button></div>
    </Dialog>}
    {remove && <Dialog title="删除词书" onClose={() => { if (!restoring) { setError(''); setRemove(null) } }}>
      <div className="dialog-body"><p>从本机删除「{remove.title}」及其学习记录。删除前会自动备份。另一台设备仍保留这本书时，再次合并会加回来。</p>
        {error && <p className="inline-error" role="alert">{error}</p>}</div>
      <div className="dialog-actions"><button className="button secondary" disabled={restoring} onClick={() => { setError(''); setRemove(null) }}>取消</button>
        <button className="button danger" disabled={restoring} onClick={async () => {
          setRestoring(true)
          try { await deleteBook(remove); setRemove(null); setError('') }
          catch (e) { setError(e instanceof Error ? e.message : '备份失败，未删除词书。') }
          finally { setRestoring(false) }
        }}>{restoring ? '正在备份…' : '确认删除'}</button></div>
    </Dialog>}
  </>
}
