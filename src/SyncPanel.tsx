import { GlassButton } from './GlassControls.tsx'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, Check, ChevronRight, CircleAlert, Download, History, Laptop, QrCode, ScanLine, ShieldCheck, Smartphone } from 'lucide-react'
import type { Data } from './model.ts'
import type { Restore } from './merge.ts'
import { Pair, pairingProblem } from './sync.ts'
import type { SyncView } from './sync.ts'
import { Code, Scanner } from './Scanner.tsx'
import { Dialog, numberLabel } from './ui.tsx'
import { backupChanges, openSnapshot, snapshots } from './storage.ts'
import type { Snapshot } from './storage.ts'
import { MergeChoices } from './MergeChoices.tsx'
import { backupDue, ratingsSince } from './syncStatus.ts'

function stamp(iso: string) {
  return new Date(iso).toLocaleString('zh-CN', { month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false })
}

type Mode = 'create' | 'scan'
type Props = { data: Data; restore: Restore; files: () => void }

function Countdown({ expiresAt }: { expiresAt: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000))
  return <span className="pair-countdown" role="timer">配对剩余 {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>
}

function SyncDialog({ data, restore, mode, close, retry, files, completed }: Props & {
  mode: Mode; close: () => void; retry: () => void; completed: () => void
}) {
  const [view, setView] = useState<SyncView>({ step:'start' })
  const [selected, setSelected] = useState(new Set<string>())
  const [scanReply, setScanReply] = useState(false)
  const [pair] = useState(() => new Pair(data, restore, next => {
    setView(next)
    if (next.step === 'done') completed()
  }))
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (mode === 'create') void pair.create()
    return () => pair.close()
  }, [pair, mode])
  const { step, summary } = view
  useEffect(() => { top.current?.closest('dialog')?.scrollTo(0, 0) }, [step, scanReply])
  const phase = ['verify', 'sending'].includes(step) ? 2 : ['preview', 'saving', 'done'].includes(step) ? 3 : 1
  const scanning = (step === 'start' && mode === 'scan') || (step === 'offer' && scanReply)
  return <Dialog title="扫码同步" onClose={() => { if (step !== 'saving') close() }}>
    <div className="dialog-body sync-dialog" ref={top}>
      {step !== 'error' && <ol className="pair-track">{['配对', '核对', '合并'].map((name, i) =>
        <li key={i} className={phase >= i+1 ? 'on' : ''} aria-current={phase === i+1 ? 'step' : undefined}>{i+1} {name}</li>)}</ol>}
      {(step === 'offer' || step === 'answer') && view.expiresAt && <Countdown expiresAt={view.expiresAt}/>}
      {step === 'building' && <p role="status">正在准备局域网连接…</p>}
      {step === 'offer' && !scanReply && <div>
        <h3>用另一台设备扫这个码</h3>
        <p>连接同一 Wi-Fi，打开词页的「设置 → 扫一扫」。</p>
        <Code code={view.code!} label="配对码"/>
        <GlassButton className="button primary sync-cta" onClick={() => setScanReply(true)}><ScanLine size={18}/>扫描回传码</GlassButton>
        <p className="sync-foot">对方出现回传码后，点上方按钮。连接码仅限自己的设备使用。</p>
      </div>}
      {scanning && <>
        <h3>{scanReply ? '扫描另一台设备的回传码' : '扫描发起设备的配对码'}</h3>
        <p>{scanReply ? '扫描后会自动连接。' : '同一 Wi-Fi 下，另一台设备先点「发起同步」。'}</p>
        {view.message && <p className="inline-error" role="alert">{view.message}</p>}
        <Scanner reply={scanReply} submit={code => void pair.scan(code)} camera={!view.message}/>
        {scanReply && <GlassButton className="button secondary compact" onClick={() => setScanReply(false)}>返回配对码</GlassButton>}
      </>}
      {step === 'answer' && <>
        <h3>请让发起设备扫回来</h3>
        <p>在发起设备点「扫描回传码」，对准下方二维码。</p>
        <Code code={view.code!} label="回传码"/>
        <p className="sync-foot">等待对方扫码连接，请保持页面打开。</p>
      </>}
      {step === 'connecting' && <p role="status">正在连接对方，请保持两台设备亮屏…</p>}
      {step === 'verify' && <>
        <h3>两边的数字一样吗？</h3>
        <strong className="pair-digits" aria-label="核对码">{view.digits?.slice(0,3)} {view.digits?.slice(3)}</strong>
        <p>核对无误后，在两台设备上都点同意。双方将直接交换全部词书、自定义封面、书签与批注、学习位置和作答记录。</p>
        {view.peerConsent && <p role="status">对方已同意，请核对数字。</p>}
        <GlassButton className="button primary sync-cta" disabled={view.consent} onClick={() => pair.allow()}>
          {view.consent ? '等待对方同意…' : '数字一致，同意交换'}</GlassButton>
        <p className="sync-foot">数字不同或设备不认识，请直接关闭。</p>
      </>}
      {step === 'sending' && <div><h3>正在交换记录</h3>
        <label className="pair-progress">发送 <progress value={view.sent} max={100}/>{view.sent}%</label>
        <label className="pair-progress">接收 <progress value={view.received} max={100}/>{view.received}%</label>
        <p role="status">传输后会核对数据。请保持两台设备的页面打开。</p></div>}
      {step === 'saving' && <p role="status">{view.saved ? '本机已保存，等待对方保存…' : '正在备份并保存…'}</p>}
      {summary && (step === 'preview' || step === 'done') && <>
        {step === 'done' && <div className="pair-success"><Check size={26}/></div>}
        <h3>{step === 'done' ? '两端均已保存' : '合并后会有这些变化'}</h3>
        <div className="pair-stats"><div><strong>+{numberLabel(summary.added)}</strong>本机新增记录</div>
          <div><strong>{numberLabel(summary.total)}</strong>合并后总记录</div></div>
        <p>新增 {summary.newBooks} 本词书，撤销 {summary.withdrawn} 条评分。同一条记录只计一次。</p>
        {summary.covers > 0 && <p>本机有 {summary.covers} 本词书的封面按最新修改更新。</p>}
        {step === 'preview' && <MergeChoices differences={summary.differences} selected={selected}
          change={setSelected} disabled={view.approved} peer="对端"/>}
        {step === 'preview' ? <>
          <p>将按两边的作答时间重算复习计划，各类任务保留最近进度。合并前自动备份本机数据。</p>
          {view.peerApproved && <p role="status">对方已确认合并。</p>}
          <GlassButton className="button primary sync-cta" disabled={view.approved} onClick={() => pair.approve(selected)}>
            {view.approved ? '等待对方确认…' : '确认合并'}</GlassButton>
        </> : <GlassButton className="button primary sync-cta" onClick={close}>完成</GlassButton>}
      </>}
      {step === 'error' && <div role="alert"><CircleAlert size={28}/><h3>同步未完成</h3><p>{view.message}</p>
        <div className="actions"><GlassButton className="button primary" onClick={retry}>重新配对</GlassButton>
          <GlassButton className="button secondary" onClick={files}>用文件同步</GlassButton></div></div>}
    </div>
  </Dialog>
}

export function SyncPanel({ data, restore, choose, download, files, lastExport, exportCurrent, status, completed }: Props & {
  choose: (value: Data) => void; download: (value: Data) => void; exportCurrent:()=>void
  lastExport:string; status:{label:string;at:string}; completed:()=>void
}) {
  const [mode, setMode] = useState<Mode | null>(null)
  const [attempt, setAttempt] = useState(0)
  const issue = pairingProblem()
  const due = backupDue(data, Date.now(),lastExport)
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Snapshot[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const refresh = () => snapshots().then(items => {
      if (active) { setRows(items); setError('') }
    }).catch(() => { if (active) setError('无法读取自动备份，请手动导出。') })
    void refresh()
    backupChanges.addEventListener('saved', refresh)
    return () => { active = false; backupChanges.removeEventListener('saved', refresh) }
  }, [open])
  const latest = rows.find(row => row.reason === '每日备份')
  async function load(row: Snapshot, saveFile: boolean) {
    try {
      const value = await openSnapshot(row.id)
      if (saveFile) download(value)
      else { setOpen(false); choose(value) }
    } catch { setError('读取备份失败，请刷新页面后重试。') }
  }
  return <>
    <div className="settings-grid">
      <section id="sync" className="panel pair-panel">
        <div className="pair-devices"><Laptop size={26}/><ArrowLeftRight size={17}/><Smartphone size={23}/></div>
        <h2>扫码同步</h2>
        <p>{issue || '连接同一 Wi-Fi，一台发起，另一台扫码。再用发起设备扫回传码，核对并合并记录。'}</p>
        <div className="actions">{!issue && <>
          <GlassButton className="button primary" onClick={() => setMode('create')}><QrCode size={18}/>发起同步</GlassButton>
          <GlassButton className="button secondary" onClick={() => setMode('scan')}><ScanLine size={18}/>扫一扫</GlassButton>
        </>}<GlassButton className={issue ? 'button primary' : 'text-link'} onClick={files}>用文件同步</GlassButton></div>
        <small>{status.at && <>{status.label} · {stamp(status.at)}<br/>此后新增 {numberLabel(ratingsSince(data,status.at))} 条评分<br/></>}手动同步，不经过云端。{!issue && '没有摄像头可粘贴连接码。'}</small>
      </section>
      <section className="panel snapshot-panel">
        <div className="pair-devices"><ShieldCheck size={25}/></div>
        <h2>自动备份</h2>
        <p>{latest ? '上次备份 · ' + stamp(latest.time) : '添加词书后自动备份。'}<br/>保留最近 7 个使用日和 4 次重要操作前的备份。</p>
        {due && <p className="export-reminder">已有一周未导出完整备份，建议保存到浏览器之外。</p>}
        <div className="actions">
        <GlassButton className="button secondary" onClick={() => setOpen(true)}><History size={18}/>查看备份 {rows.length || ''}<ChevronRight size={16}/></GlassButton>
        {due && <GlassButton className="button primary" onClick={exportCurrent}><Download size={16}/>立即导出</GlassButton>}
        </div>
        <small>{lastExport && <>上次发起导出 · {stamp(lastExport)}<br/></>}清除浏览器数据也会删除这些备份，请定期导出。</small>
        {error && !open && <p className="inline-error" role="alert">{error}</p>}
      </section>
    </div>
    {mode && <SyncDialog key={attempt} mode={mode} data={data} restore={restore} close={() => setMode(null)}
      completed={completed} retry={() => setAttempt(value => value + 1)} files={() => { setMode(null); files() }}/>}
    {open && <Dialog title="自动备份" onClose={() => setOpen(false)}>
      <div className="dialog-body">
        <p>每天保留最新进度。删除、编辑、恢复和合并前，会额外保存一份。选择「查看」后可合并或恢复。</p>
        {!rows.length && <p>暂无备份。添加一本词书后会自动保存。</p>}
        {rows.map(row => <div className="snapshot-row" key={row.id}>
          <div><b>{row.reason}</b> · {stamp(row.time)}<small>{row.books} 本词书 · {numberLabel(row.reviews)} 条学习记录</small></div>
          <button className="icon-button" aria-label={'导出' + row.reason} onClick={() => void load(row, true)}><Download size={17}/></button>
          <GlassButton className="button secondary compact" onClick={() => void load(row, false)}>查看</GlassButton>
        </div>)}
        {error && <p role="alert" className="inline-error">{error}</p>}
      </div>
    </Dialog>}
  </>
}
