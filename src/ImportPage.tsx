import { GlassButton, GlassFileButton } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useMemo, useState } from 'react'
import { AlertCircle, FileText, FolderUp, Upload, X } from 'lucide-react'
import type { Book, Entry } from './model.ts'
import { newImportEntries, previewImport, readFileText } from './importer.ts'
import type { ImportPreview, SourceText } from './importer.ts'
import { chapterLabel, numberLabel, Select } from './ui.tsx'
import { catalog, College, type Install } from './College.tsx'

export function ImportPage({ books, commit, install }: { books: Book[]; commit: (title: string, entries: Entry[], bookId: string) => void; install: Install }) {
  const [files, setFiles] = useState<SourceText[]>([])
  const [pasted, setPasted] = useState('')
  const [mode, setMode] = useState<'file' | 'paste' | 'college'>('file')
  const [title, setTitle] = useState('')
  const [bookId, setBookId] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [showFlags, setShowFlags] = useState(false)
  const [previewPage, setPreviewPage] = useState(0)
  const [drag, setDrag] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function choose(list: FileList | File[]) {
    setError('')
    setLoading(true)
    try {
      const selected = Array.from(list)
      if (selected.some((file) => !/\.txt$/i.test(file.name))) throw new Error('请选择 TXT 文件。文本也可以直接粘贴。')
      if (selected.reduce((sum, file) => sum + file.size, 0) > 15_000_000) throw new Error('本次文件超过 15 MB，请分批导入。')
      const contents = await Promise.all(selected.map(async (file) => ({ name: file.name, text: await readFileText(file) })))
      setFiles((prior) => [...prior, ...contents.filter((item) => !prior.some((file) => file.name === item.name && file.text === item.text))])
      if (!title && selected.length) setTitle(selected.length === 1 && !/^IMG\d/i.test(selected[0].name)
        ? selected[0].name.replace(/\.txt$/i, '') : '我的词汇书')
      setPreview(null)
    } catch (cause) { setError(cause instanceof Error ? cause.message : '无法读取文件，请重新选择。') }
    finally { setLoading(false) }
  }

  function analyze() {
    setError('')
    setShowFlags(false)
    setPreviewPage(0)
    const size = pasted.length + files.reduce((sum, file) => sum + file.text.length, 0)
    if (size > 15_000_000) { setError('文本过大，请分批导入。'); return }
    const result = previewImport(files, pasted)
    if (!result.entries.length) { setError('没有找到可以导入的文本。'); return }
    setPreview(result)
  }

  const target = books.find(book => book.id === bookId)
  const additions = useMemo(() => {
    if (!preview) return []
    return target ? newImportEntries(target, preview.entries) : preview.entries
  }, [preview, target])
  const skipped = (preview?.entries.length ?? 0) - additions.length
  const flagged = additions.filter(entry => entry.flags.length)
  const visible = showFlags ? flagged : additions
  const pageRows = visible.slice(previewPage * 12, previewPage * 12 + 12)
  return <>
    <div className="page-heading"><div><h1>导入词书</h1><p className="page-intro">导入自己的词汇表，或直接选择内置词书。</p></div></div>
    <section className="panel import-panel">
      <div className="section-head"><div><h2>添加内容</h2><p>文件在当前浏览器中读取和保存。</p></div></div>
      <div className="segmented" aria-label="导入方式"><NavLens active={mode}/>
        <button type="button" aria-pressed={mode === 'file'} onClick={() => setMode('file')}><FolderUp size={17}/> TXT 文件</button>
        <button type="button" aria-pressed={mode === 'paste'} onClick={() => setMode('paste')}><FileText size={17}/> 粘贴文本</button>
        <button type="button" aria-pressed={mode === 'college'} onClick={() => setMode('college')}>内置词书</button>
      </div>
      {mode === 'college' ? catalog.every(volume => books.some(book => book.id === volume.id)) ? <a href="#/books" className="text-link">已加入全部内置词书 · 打开我的词书</a> : <College books={books} install={install}/>
      : <>
      {mode === 'file' ? <div className={drag ? 'dropzone dragging' : 'dropzone'}
        onDragOver={(event) => { event.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={(event) => { event.preventDefault(); setDrag(false); if (!loading) void choose(event.dataTransfer.files) }}>
        <span className="empty-icon"><Upload size={24}/></span><strong>拖入 TXT 文件</strong>
        <p>支持一次选择多个文件，以及每行末尾的 U1R1 等章节代码。</p>
        <GlassFileButton className="button secondary file-button" input={
          <input type="file" multiple accept=".txt,text/plain" disabled={loading} aria-label="选择 TXT 文件"
            onChange={(event) => { if (event.target.files?.length) void choose(event.target.files); event.target.value = '' }}/>
        }>{loading ? '读取中…' : '选择文件'}</GlassFileButton>
      </div> : <label className="control paste-label"><span>每行一个词条</span>
        <textarea rows={7} value={pasted} placeholder={'adapt\t/əˈdæpt/\tv. 适应 U1R1\nmaintain /meɪnˈteɪn/ v. 保持 U1R1'}
          onChange={(event) => { setPasted(event.target.value); setPreview(null) }}/>
      </label>}
      {(files.length > 0 || pasted.trim()) && <div className="selected-files">
        {files.slice(0, 5).map((file, index) => <span key={`${file.name}-${index}`} className="chip chip-muted"><FileText size={14}/>{file.name}
          <button className="mini-icon" aria-label={`移除 ${file.name}`} onClick={() => { setFiles(files.filter((_, at) => at !== index)); setPreview(null) }}><X size={14}/></button>
        </span>)}{files.length > 5 && <span className="chip chip-muted">共 {files.length} 个文件</span>}
        {pasted.trim() && <span className="chip chip-muted">已添加粘贴文本<button className="mini-icon" aria-label="清除粘贴文本" onClick={() => { setPasted(''); setPreview(null) }}><X size={14}/></button></span>}
        {(files.length > 1 || (files.length && pasted.trim())) ? <button className="text-link" onClick={() => { setFiles([]); setPasted(''); setPreview(null) }}>清空选择</button> : null}
      </div>}
      <div className="import-controls">
        <Select bookPicker label="保存到" value={bookId} change={id => { setBookId(id); setPreviewPage(0) }}><option value="">创建新词书</option>
          {books.map((book) => <option key={book.id} value={book.id}>加入 {book.title}</option>)}
        </Select>
        {!bookId && <label className="control"><span>词书名称</span><input value={title} maxLength={80}
          placeholder="例如：大学英语 Unit 1–8" onChange={(event) => setTitle(event.target.value)}/></label>}
        <GlassButton className="button primary" disabled={loading || (!files.length && !pasted.trim())} onClick={analyze}><FileText size={17}/> 预览解析</GlassButton>
      </div>
      {error && <p className="inline-error" role="alert"><AlertCircle size={17}/>{error}</p>}
      </>}
    </section>
    {preview && mode !== 'college' && <section className="panel import-preview">
      <div className="section-head"><div><h2>导入预览</h2>
        <p>{numberLabel(preview.rows)} 行 · 可保存 {numberLabel(additions.length)} 条 · 完全重复 {numberLabel(preview.duplicates)} 行{skipped > 0 && <> · 自动跳过 {numberLabel(skipped)} 条相同词义</>} · 待核对 {numberLabel(flagged.length)} 条</p></div>
        <GlassButton className="button primary" disabled={!additions.length} onClick={() => {
          if (!bookId && !title.trim()) { setError('请填写词书名称。'); return }
          commit(title, additions, bookId)
        }}>保存词书</GlassButton></div>
      <label className="check"><input type="checkbox" checked={showFlags} onChange={(event) => { setShowFlags(event.target.checked); setPreviewPage(0) }}/> 只看待核对</label>
      <div className="table-scroll"><table><thead><tr><th>词条</th><th>章节</th><th>识别的释义</th><th>状态</th></tr></thead>
        <tbody>{pageRows.map((entry) => <tr key={entry.id}><td>{entry.word}</td><td>{chapterLabel(entry.chapter)}</td>
          <td>{entry.senses.map((sense) => sense.zh || sense.en).filter(Boolean).join(' / ') || '待补充'}<details><summary>查看原始行</summary><p className="raw-text">{entry.source?.raw}</p></details></td>
          <td>{entry.flags.length ? <span className="chip chip-amber" title={entry.flags.join('、')}>待核对</span> : '可导入'}</td>
        </tr>)}</tbody></table></div>
      {!pageRows.length && <p className="muted">{additions.length ? '当前没有待核对项。' : '这本词书已包含所有词条，无需重复保存。'}</p>}
      {visible.length > 12 && <div className="pagination"><GlassButton className="button secondary compact" disabled={!previewPage} onClick={() => setPreviewPage(previewPage - 1)}>上一页</GlassButton>
        <span>{previewPage + 1} / {Math.ceil(visible.length / 12)}</span>
        <GlassButton className="button secondary compact" disabled={(previewPage + 1) * 12 >= visible.length} onClick={() => setPreviewPage(previewPage + 1)}>下一页</GlassButton></div>}
      <p className="hint">待核对的词条也可先保存，之后在词书或学习页面修改。</p>
    </section>}
  </>
}
