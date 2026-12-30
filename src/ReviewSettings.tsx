import './sync.css'
import { OfflinePanel } from './OfflinePanel.tsx'
import { GlassButton, GlassFileButton, GlassLink, GlassSwitch } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { Appearance } from './Appearance.tsx'
import { localVoiceOnly } from './audioCache.ts'
import { useMemo, useState } from 'react'
import { AlertCircle, Archive, BookPlus, CircleHelp, Download, HardDrive, Settings2, ShieldCheck, Trash2, Upload } from 'lucide-react'
import type { Book, Data, Settings } from './model.ts'
import { Dialog, embeddedSpeech, numberLabel } from './ui.tsx'
import { readImport, writeBackup } from './backup.ts'
import { PadSettings } from './Touchpad.tsx'
import { SyncPanel } from './SyncPanel.tsx'
import { MergeChoices } from './MergeChoices.tsx'
import { lastSync, markSync } from './syncStatus.ts'
import { remember, recall } from './preferences.ts'
import { mergeData, resolveDifferences, transferPayload } from './merge.ts'
import type { Restore } from './merge.ts'
import './settings.css'

const MAX_BACKUP_BYTES = 64 * 1024 * 1024

function download(data: Data, sync = false) {
  const blob = new Blob([sync ? transferPayload(data) : writeBackup(data)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  const date = new Date().toISOString()
  anchor.download = sync ? `词页同步-${date.slice(0, 19).replace(/:/g, '-')}Z.json` : `词页备份-${date.slice(0, 10)}.json`
  anchor.hidden = true
  document.body.append(anchor)
  try { anchor.click() }
  finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 10000) }
}

export function SettingsPage({ data, update, restore, deleteBook, showGuide }: {
  data: Data; update: (value: Settings) => void; restore: Restore; deleteBook: (book: Book) => Promise<void>;
  showGuide: () => void
}) {
  const [lastExport, setLastExport] = useState(()=>recall('last-export'))
  const [status, setStatus] = useState(lastSync)
  const [selected, setSelected] = useState(new Set<string>())
  function synced(method:'pair'|'file') {
    markSync(method)
    setStatus(lastSync())
  }
  function exportCurrent() {
    try { download(data) }
    catch { setError('无法生成完整备份，请尝试关闭其他标签页后重新导出。'); return }
    setError('')
    const time = new Date().toISOString()
    setLastExport(time)
    remember('last-export',time)
  }
  const [local, setLocal] = useState(localVoiceOnly)
  const [incoming, setIncoming] = useState<Data | null>(null)
  const [remove, setRemove] = useState<Book | null>(null)
  const [error, setError] = useState('')
  const [restoring, setRestoring] = useState(false)
  const [replace, setReplace] = useState(false)
  const [files, setFiles] = useState<'start' | 'merged' | null>(null)
  const preview = useMemo(() => {
    if (!incoming) return null
    try { return mergeData(data, incoming) }
    catch (e) { return e instanceof Error ? e : new Error('无法安全合并，请检查文件。') }
  }, [data, incoming])
  function inspect(value: Data) {
    setSelected(new Set())
    setReplace(false)
    setError('')
    setIncoming(value)
  }
  async function choose(file: File) {
    setError('')
    setRestoring(true)
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件过大，请先导出或清理封面图片后再重试。')
      // The WebRTC message limit does not apply to files. Older formatted
      // exports can exceed it even for a relatively small imported dictionary.
      const imported = readImport(await file.text())
      if (imported.sync) setFiles('start')
      inspect(imported.data)
    } catch (cause) {
      setError(cause instanceof Error && /[\u4e00-\u9fff]/.test(cause.message) ? cause.message :
        '无法读取备份，请检查文件或在可用内存更大的设备上重试。当前数据保持原样。')
    }
    finally { setRestoring(false) }
  }
  function closeImport() {
    if (restoring) return
    setIncoming(null)
    setFiles(null)
    setError('')
  }
  function fileInput(label: string) {
    return <input type="file" accept=".json,application/json" aria-label={label} disabled={restoring}
      onChange={event => { if (event.target.files?.[0]) void choose(event.target.files[0]); event.target.value = '' }}/>
  }
  return <>
    <div className="page-heading settings-heading"><div>
      <div className="title-actions">
        <h1>设置与备份</h1>
        <GlassButton type="button" className="button secondary compact" aria-haspopup="dialog" onClick={showGuide}>
          <CircleHelp size={17}/>新手教程
        </GlassButton>
      </div>
      <p className="page-intro">同步学习进度，管理本机数据与偏好。</p>
    </div></div>
    <nav className="settings-jump" aria-label="跳转到设置分类">
      {[['local-data','导入与备份'],['sync','同步'],['offline','离线资源'],['appearance','外观'],['preferences','偏好'],['manage-books','管理词书']].map(([id,label])=>
        <button key={id} type="button" onClick={()=>{
          const section=document.getElementById(id)
          if(!section) return
          section.tabIndex=-1
          section.focus({preventScroll:true})
          section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
        }}>{label}</button>)}
    </nav>
    <SyncPanel data={data} restore={restore} choose={inspect} download={download} exportCurrent={exportCurrent} lastExport={lastExport}
      status={status} completed={() => synced('pair')} files={() => { setFiles('start'); setError('') }}/>
    <OfflinePanel/>
    <Appearance/>
    <div className="settings-grid">
      <section id="preferences" className="panel settings-panel">
        <div className="section-head"><div><h2><Settings2 size={20}/> 学习偏好</h2><p>用于下一张卡片或下一页词条。</p></div></div>
        <label className="setting-row"><span><strong>默认遮住中文释义</strong><small>书本模式先尝试回忆，再点按揭示。</small></span>
          <GlassSwitch checked={data.settings.mask} onChange={(event) => {remember('mask-en','no');update({ ...data.settings, mask: event.target.checked })}}/></label>
        <label className="setting-row"><span><strong>显示助记内容</strong><small>谐音仅供联想，发音请参考音标和朗读。</small></span>
          <GlassSwitch checked={data.settings.mnemonics} onChange={(event) => update({ ...data.settings, mnemonics: event.target.checked })}/></label>
        <label className="setting-row"><span><strong>仅用本机语音</strong><small>开启后使用本机英语语音。关闭时会向百度预取单词和例句，有道作为单词发音备用。</small></span>
          <GlassSwitch checked={local} onChange={e=>{setLocal(e.target.checked);remember('voice',e.target.checked?'local':'online')}}/></label>
        <PadSettings mode={data.settings.touchpad ?? 'natural'} change={touchpad => update({...data.settings,touchpad})}/>
        {embeddedSpeech() && <p className="hint">这份网页内置美式英语合成朗读。多音词和专有名词可能读错，请参考对应音标。词书内没有录音的词和例句按上面的设置朗读。</p>}
      </section>
      <section id="local-data" className="panel settings-panel">
        <div className="section-head"><div><h2><HardDrive size={20}/> 本地数据</h2><p>{data.books.length} 本词书 · {numberLabel(data.events.length)} 条学习记录</p></div></div>
        <p>备份包含词条、例句、校对结果和复习记录。换设备、换浏览器或清理数据前，请先导出。</p>
        {embeddedSpeech() && <p className="hint">转到另一台设备时，请同时保留这份网页和最新备份。音频保存在网页中。</p>}
        <div className="actions"><GlassButton className="button primary" onClick={exportCurrent}><Download size={18}/> 导出备份</GlassButton>
          <GlassFileButton className="button secondary file-button" input={fileInput('导入 JSON 备份')}><Upload size={18}/> 导入备份</GlassFileButton></div>
        {error && !incoming && !files && !remove && <p className="inline-error" role="alert"><AlertCircle size={17}/>{error}</p>}
        <p className="hint local-note"><ShieldCheck size={16}/> 词书和进度保存在此浏览器。</p>
        <div className="settings-import">
          <GlassLink className="button secondary" href="#/import"><BookPlus size={18}/>导入词书</GlassLink>
          <span>支持 TXT 文件、粘贴文本和内置词书。</span>
        </div>
      </section>
    </div>
    <section id="manage-books" className="panel entry-panel"><div className="section-head"><div><h2><Archive size={20}/> 管理词书</h2><p>删除单本词书及其学习记录。</p></div></div>
      {data.books.length ? <div className="entry-list">{data.books.map((book) => <article key={book.id} className="managed-book">
        <strong>{book.title}</strong><button className="icon-button danger-text" aria-label={`删除 ${book.title}`} onClick={() => { setError(''); setRemove(book) }}><Trash2 size={18}/></button>
      </article>)}</div> : <p className="muted">暂无词书。</p>}
    </section>
    {files && !incoming && <Dialog title="用文件同步" onClose={closeImport}>
      <div className="dialog-body">
        {files === 'merged' ? <p role="status">本机已合并。若另一台设备尚未收到这些记录，请导出最新文件并传回合并。</p> : <ol className="sync-file-steps">
          <li>在第一台设备导出同步文件，传给另一台设备。</li>
          <li>另一台设备选择文件，查看预览并确认合并。</li>
          <li>将合并后的新文件传回第一台设备，再合并一次。</li>
        </ol>}
        <p>同步文件包含词书、自定义封面、书签与批注、进度和作答，省略导入原文和设备偏好。JSON 是明文文件，请妥善保管。</p>
        <div className="sync-file-actions">
          <GlassButton className="button secondary" onClick={() => {
            try { setError(''); download(data, true) }
            catch (cause) { setError(cause instanceof Error ? cause.message : '无法导出同步文件。') }
          }}><Download size={18}/>导出同步文件</GlassButton>
          {files === 'merged' ? <GlassButton className="button primary" onClick={closeImport}>完成</GlassButton> :
            <GlassFileButton className="button primary file-button" input={fileInput('选择文件合并')}><Upload size={18}/>{restoring ? '读取中…' : '选择文件合并'}</GlassFileButton>}
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </div>
    </Dialog>}
    {incoming && <Dialog title={files ? '合并同步文件' : '使用备份'} onClose={closeImport}>
      <div className="dialog-body"><p>文件有 {incoming.books.length} 本词书和 {incoming.events.length} 条学习记录。本机现有 {data.events.length} 条记录。</p>
        {files && <p>同步文件只用于合并，不会覆盖本机的学习计划和偏好。</p>}
        {!files && <div className="segmented backup-switch"><NavLens active={replace}/>
          <button type="button" aria-pressed={!replace} onClick={() => setReplace(false)}>合并进度</button>
          <button type="button" aria-pressed={replace} onClick={() => setReplace(true)}>覆盖恢复</button>
        </div>}
        {replace ? <p>将用备份替换本机全部词书、进度和偏好。操作前自动备份。</p> :
          preview instanceof Error ? <p className="inline-error" role="alert">{preview.message}</p> : preview && <>
            <p>本机将新增 {preview.newBooks} 本词书、{numberLabel(preview.added)} 条记录，撤销 {numberLabel(preview.withdrawn)} 条评分。合并去重后共 {numberLabel(preview.data.events.length)} 条记录。</p>
            {preview.covers > 0 && <p>将更新 {preview.covers} 本词书的封面。</p>}
            <MergeChoices differences={preview.differences} selected={selected} change={setSelected} disabled={restoring}/>
            <p>各类任务保留最近进度，合并前自动备份。{files && '此次只更新本机。'}</p>
          </>}
        <GlassButton className="button secondary compact" onClick={exportCurrent}><Download size={16}/> 先导出当前备份</GlassButton>
        {error && <p className="inline-error" role="alert">{error}</p>}</div>
      <div className="dialog-actions"><GlassButton className="button secondary" disabled={restoring} onClick={closeImport}>取消</GlassButton>
        <GlassButton className="button primary" disabled={restoring || (!replace && (!preview || preview instanceof Error))} onClick={async () => {
          setRestoring(true)
          try {
            if (replace && !files) await restore(incoming, '恢复前', data)
            else if (preview && !(preview instanceof Error)) await restore(resolveDifferences(preview.data,preview.differences,selected), '合并前', data)
            setIncoming(null)
            if (files) { synced('file'); setFiles('merged') }
            setError('')
          }
          catch (e) { setError(e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '保存失败，原有数据没有被替换。') }
          finally { setRestoring(false) }
        }}>{restoring ? '保存中…' : replace ? '确认恢复' : '确认合并'}</GlassButton></div>
    </Dialog>}
    {remove && <Dialog title="删除词书" onClose={() => { if (!restoring) { setError(''); setRemove(null) } }}>
      <div className="dialog-body"><p>从本机删除「{remove.title}」及其学习记录。删除前会自动备份。另一台设备仍保留这本书时，再次合并会加回来。</p>
        {error && <p className="inline-error" role="alert">{error}</p>}</div>
      <div className="dialog-actions"><GlassButton className="button secondary" disabled={restoring} onClick={() => { setError(''); setRemove(null) }}>取消</GlassButton>
        <GlassButton className="button danger" disabled={restoring} onClick={async () => {
          setRestoring(true)
          try { await deleteBook(remove); setRemove(null); setError('') }
          catch (e) { setError(e instanceof Error ? e.message : '备份失败，未删除词书。') }
          finally { setRestoring(false) }
        }}>{restoring ? '正在备份…' : '确认删除'}</GlassButton></div>
    </Dialog>}
  </>
}
