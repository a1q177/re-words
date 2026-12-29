import { GlassButton } from './GlassControls.tsx'
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { validChapter } from './importer.ts'
import { newSense } from './model.ts'
import type { Entry, Exam, Sense } from './model.ts'
import { Dialog } from './ui.tsx'

export function EntryEditor({ entry, save, close }: { entry: Entry; save: (entry: Entry) => void; close: () => void }) {
  const [draft, setDraft] = useState(entry)
  const [error, setError] = useState('')
  function updateSense(id: string, changes: Partial<Sense>) {
    setDraft((prior) => ({ ...prior, senses: prior.senses.map((sense) => sense.id === id ? { ...sense, ...changes } : sense) }))
  }
  return <Dialog title={entry.word ? `校对「${entry.word}」` : '添加词条'} onClose={close} wide>
    <form className="dialog-form" onSubmit={(event) => {
      event.preventDefault()
      const chapter = draft.chapter.trim().toUpperCase()
      const senses = draft.senses.map((sense) => ({
        ...sense, pos: sense.pos.trim(), zh: sense.zh.trim(), en: sense.en.trim(), ipa: sense.ipa.trim().replace(/^\/|\/$/g, ''),
        examples: sense.examples.filter((example) => example.en.trim()),
        evidence: sense.evidence.filter((claim) => claim.source.trim()).map((claim) => ({
          ...claim, count: claim.metric?.trim() && claim.period?.trim() ? claim.count : undefined,
        })),
      }))
      if (!draft.word.trim()) { setError('请填写英文词头。'); return }
      if (chapter && !validChapter.test(chapter)) { setError('章节可以写 U1、U1R1、U1L2 或 U1TA。未分组可以留空。'); return }
      if (!senses.some((sense) => sense.origin === 'book' && (sense.zh || sense.en))) { setError('请保留至少一个原始义项，并填写释义。'); return }
      if (senses.some((sense) => sense.origin === 'supplement' && !sense.zh && !sense.en)) { setError('请填写补充释义，或删除空白的补充义项。'); return }
      save({ ...draft, word: draft.word.trim(), chapter, senses })
    }}>
      <div className="dialog-body">
        <div className="editor-fields">
          <label className="control"><span>英文词或短语</span><input required maxLength={180} value={draft.word} onChange={(event) => setDraft({ ...draft, word: event.target.value })}/></label>
          <label className="control"><span>章节代码</span><input placeholder="U1R1" maxLength={10} value={draft.chapter} onChange={(event) => setDraft({ ...draft, chapter: event.target.value })}/></label>
        </div>
        {entry.source && <details className="source-details"><summary>原始行 · {entry.source.name} 第 {entry.source.line} 行</summary><p className="raw-text">{entry.source.raw}</p></details>}
        {entry.flags.length > 0 && <div className="notice"><span>{entry.flags.join(' · ')}</span>
          <label className="check"><input type="checkbox" checked={!draft.flags.length} onChange={(event) => setDraft({ ...draft, flags: event.target.checked ? [] : entry.flags })}/> 标为已核对</label></div>}
        {draft.senses.map((sense, index) => <section className="editor-sense" key={sense.id}>
          <div className="editor-sense-title"><h3>{sense.origin === 'book' ? '词书义项' : '补充义项'} {index + 1}</h3>
            {draft.senses.length > 1 && <button className="icon-button" type="button" aria-label={`删除义项 ${index + 1}`} onClick={() => setDraft({ ...draft, senses: draft.senses.filter(({ id }) => id !== sense.id) })}><Trash2 size={16}/></button>}</div>
          <div className="editor-fields triple">
            <label className="control"><span>词性</span><input placeholder="v." value={sense.pos} onChange={(event) => updateSense(sense.id, { pos: event.target.value })}/></label>
            <label className="control"><span>音标</span><input value={sense.ipa} onChange={(event) => updateSense(sense.id, { ipa: event.target.value })}/></label>
            <label className="control"><span>中文释义</span><input value={sense.zh} onChange={(event) => updateSense(sense.id, { zh: event.target.value })}/></label>
          </div>
          <label className="control"><span>英文释义</span><input value={sense.en} onChange={(event) => updateSense(sense.id, { en: event.target.value })}/></label>
          {sense.examples.map((example, at) => <div className="example-editor" key={at}>
            <div className="editor-fields"><label className="control"><span>英文例句</span><input value={example.en} onChange={(event) =>
              updateSense(sense.id, { examples: sense.examples.map((item, i) => at === i ? { ...item, en: event.target.value } : item) })}/></label>
              <label className="control"><span>中文译文</span><input value={example.zh} onChange={(event) =>
                updateSense(sense.id, { examples: sense.examples.map((item, i) => at === i ? { ...item, zh: event.target.value } : item) })}/></label></div>
            <button className="text-link" type="button" onClick={() => updateSense(sense.id, { examples: sense.examples.filter((_, i) => at !== i) })}>移除此例句</button>
          </div>)}
          <button type="button" className="text-link" onClick={() => updateSense(sense.id, { examples: [...sense.examples, { en: '', zh: '', source: '个人补充' }] })}><Plus size={15}/> 添加例句</button>
          <label className="control"><span>助记</span><input value={sense.mnemonic} placeholder="谐音、搭配或个人联想" onChange={(event) => updateSense(sense.id, { mnemonic: event.target.value })}/></label>
          <label className="control"><span>中文谐音（仅供联想）</span><input value={sense.soundHint ?? ''} placeholder="按自己的习惯记近音" onChange={(event) => updateSense(sense.id, { soundHint: event.target.value })}/></label>
          <details className="source-details"><summary>考试证据{Boolean(sense.evidence.length) && ` · ${sense.evidence.length} 条`}</summary>
            <p className="hint">有可核对的资料时填写。次数须同时注明统计口径和范围。</p>
            {sense.evidence.map((claim, at) => {
              const set = (changes: Partial<typeof claim>) => updateSense(sense.id, {
                evidence: sense.evidence.map((item, i) => at === i ? { ...item, ...changes } : item),
              })
              return <div className="example-editor" key={at}>
                <div className="editor-fields"><label className="control"><span>考试</span><select value={claim.exam}
                  onChange={(event) => set({ exam: event.target.value as Exam })}><option>四级</option><option>六级</option><option>考研</option></select></label>
                  <label className="control"><span>可核对来源</span><input value={claim.source} onChange={(event) => set({ source: event.target.value })}/></label></div>
                <div className="editor-fields triple"><label className="control"><span>次数</span><input type="number" min="0" step="1" max="10000000"
                  value={claim.count ?? ''} onChange={(event) => set({ count: event.target.value ? Number(event.target.value) : undefined })}/></label>
                  <label className="control"><span>统计范围</span><input value={claim.period ?? ''} placeholder="年份与试卷范围" onChange={(event) => set({ period: event.target.value })}/></label>
                  <label className="control"><span>口径</span><input value={claim.metric ?? ''} placeholder="例如：真题出现" onChange={(event) => set({ metric: event.target.value })}/></label></div>
                <button className="text-link" type="button" onClick={() => updateSense(sense.id, { evidence: sense.evidence.filter((_, i) => at !== i) })}>移除此证据</button>
              </div>
            })}
            <button type="button" className="text-link" onClick={() => updateSense(sense.id, { evidence: [...sense.evidence, { exam: '四级', source: '' }] })}><Plus size={15}/> 添加证据</button>
          </details>
        </section>)}
        <div className="actions">
          <GlassButton type="button" className="button secondary compact" onClick={() => setDraft({ ...draft, senses: [...draft.senses, newSense()] })}><Plus size={16}/> 添加词书义项</GlassButton>
          <GlassButton type="button" className="button secondary compact" onClick={() => setDraft({ ...draft, senses: [...draft.senses, newSense('supplement')] })}><Plus size={16}/> 添加补充义项</GlassButton>
        </div>
      </div>
      <div className="dialog-actions">{error && <p className="inline-error" role="alert">{error}</p>}
        <GlassButton type="button" className="button secondary" onClick={close}>取消</GlassButton><GlassButton className="button primary" type="submit">保存词条</GlassButton>
      </div>
    </form>
  </Dialog>
}
