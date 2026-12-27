import { localVoiceOnly } from './audioCache.ts'
import { useState } from 'react'
import { AlertCircle, Archive, Download, HardDrive, Settings2, ShieldCheck, Trash2, Upload } from 'lucide-react'
import type { Book, Data, Settings } from './model.ts'
import { Dialog, embeddedSpeech, numberLabel } from './ui.tsx'
import { readBackup, writeBackup } from './backup.ts'
import { PadSettings } from './Touchpad.tsx'
import { SyncPanel } from './SyncPanel.tsx'
import { remember } from './preferences.ts'
import { mergeData } from './merge.ts'
import type { Restore } from './merge.ts'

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
  const [local, setLocal] = useState(localVoiceOnly)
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
        <label className="setting-row"><span><strong>仅用本机语音</strong><small>开启后使用本机英语语音。关闭时会向百度预取单词和例句，有道作为单词发音备用。</small></span>
          <input type="checkbox" role="switch" checked={local} onChange={e=>{setLocal(e.target.checked);remember('voice',e.target.checked?'local':'online')}}/></label>
        <PadSettings mode={data.settings.touchpad ?? 'natural'} change={touchpad => update({...data.settings,touchpad})}/>
        {embeddedSpeech() && <p className="hint">这份网页内置美式英语合成朗读。多音词和专有名词可能读错，请参考对应音标。词书内没有录音的词和例句按上面的设置朗读。</p>}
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
