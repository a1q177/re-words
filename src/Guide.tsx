import { GlassButton } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useContext, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, Eye, FlipHorizontal2, Globe, Palette, Search, Shuffle, Upload } from 'lucide-react'
import { Dialog } from './ui.tsx'
import { Landscape } from './CardArt.tsx'
import { MemoryChart } from './Curve.tsx'
import { randomOrder, ratingLabels } from './model.ts'
import { ratingForDirection, swipeLabel } from './cardDeck.ts'
import { readDeckOptions } from './deckOptions.ts'
import { swipeCommit } from './gesture.ts'
import { OpenLookup } from './WordActions.tsx'

const steps = [
  ['从一本词书开始', '到「词书」加入内置词书。要用自己的词汇表，去「设置与备份」，在「本地数据」下点「导入词书」，选取 TXT 文件或粘贴文本。封面可在词书详情里自定义，卡片主题可在设置里更换。'],
  ['按计划学，也可以乱序背', '点首页「今日进度」的百分比圆环，选择词书和每日新词量。打开「乱序背新词」，每轮从全书未学词中随机抽取。自由练习可在词书详情选章节，勾选「乱序背」。'],
  ['先读例句，再回想词义', '点上面的遮挡，看看猜对了没。书本学习有精读、词书、速览和卡片四种布局。前三种可以遮住英文或中文，卡片布局左右滑动翻页，阅读不计分。'],
  ['点按翻面，左右滑评分', '在上方卡片中间试着左右滑，这里不计分。翻面后答对归入待强化。手机可在「设置」里对调评分方向。正式练习时，左右推底部滑钮选牌，上滑松手确认。'],
  ['全站查词，按需联网', '点右上角的放大镜，输入英文或中文，从下方的匹配结果中选词。首页可以直接在搜索框里输入。也可以点例句中的单词。点联网服务才会发送查询词。站内词条和联网英文释义都能加入生词本。'],
  ['复习时间随评分调整', '主页有生词本和错词本，可以集中练拼写、听写，或连播单词。练习记分后会安排复习，连播不计分。去「统计」看周报、月报和学习日历。'],
  ['换设备，先同步进度', '进度保存在当前浏览器。去「设置」同步，遇到冲突可逐条选择保留的内容。同步文件只用于合并。清理浏览器数据前，记得导出完整备份。'],
]

function PracticeCard() {
  const [device] = useState(readDeckOptions)
  const reverse = device.grading==='reverse'
  const [flip, setFlip] = useState(false)
  const [feedback, setFeedback] = useState('')
  const drag = useRef<{ id:number; x:number; y:number; time:number } | null>(null)
  const suppress = useRef(false)
  return <button className="guide-card" aria-pressed={flip} onPointerDown={event=>{
    if (!event.isPrimary || event.button !== 0) return
    suppress.current = false
    drag.current = { id:event.pointerId, x:event.clientX, y:event.clientY, time:performance.now() }
    event.currentTarget.setPointerCapture(event.pointerId)
  }} onPointerCancel={()=>{drag.current=null}} onPointerUp={event=>{
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    drag.current = null
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    suppress.current = Math.abs(dx) > 6 || Math.abs(dy) > 6
    if (swipeCommit(dx,dy,event.currentTarget.clientWidth,performance.now()-start.time,device.sensitivity)) {
      setFeedback('试选 · ' + ratingLabels[ratingForDirection(dx < 0, flip, reverse)])
    }
  }} onClick={event=>{
    if (event.detail && suppress.current) return
    setFeedback('')
    setFlip(!flip)
  }}>
    <strong lang="en">retain</strong>
    {flip && <span>v. 记住，保留</span>}
    <small aria-live="polite">{feedback || <><FlipHorizontal2 size={15}/> {flip?'回到正面':'点我翻面'}</>}</small>
    <span className="guide-directions" data-grading={device.grading}><span>← {swipeLabel(true,flip,reverse)}</span><span>{swipeLabel(false,flip,reverse)} →</span></span>
  </button>
}

function SyncExample() {
  const [file, setFile] = useState(false)
  const instructions = file
    ? ['第一台设备导出同步文件。','另一台选文件，确认合并。','导出新文件，传回去再合并。']
    : ['两台设备连同一 Wi-Fi。','一台发起同步，另一台扫码，再由发起设备扫回传码。','核对数字，两边确认合并。']
  return <div className="guide-example">
    <div className="reader-tabs" role="group" aria-label="查看同步步骤"><NavLens active={file}/>
      <button aria-pressed={!file} onClick={()=>setFile(false)}>扫码同步</button>
      <button aria-pressed={file} onClick={()=>setFile(true)}>用文件同步</button>
    </div>
    <ol key={String(file)} aria-live="polite">{instructions.map(line=><li key={line}>{line}</li>)}</ol>
  </div>
}

export function Guide({ close }: { close: () => void }) {
  const lookup = useContext(OpenLookup)
  const [step, setStep] = useState(0)
  const [cover, setCover] = useState(false)
  const [words, setWords] = useState(['retain','recall','review'])
  const [reveal, setReveal] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const last = step === steps.length-1
  function go(index: number) {
    setStep(index)
    body.current?.closest('dialog')?.scrollTo(0,0)
  }
  return <Dialog title="新手教程" onClose={close}>
    <div className="guide-body" ref={body}>
      <div className="guide-meter"><span>{step+1} / {steps.length}</span>{steps.map(([title],i)=>
        <button key={title} className={i<=step?'read':''} aria-label={'第'+(i+1)+'步 '+title} aria-current={i===step?'step':undefined} onClick={()=>go(i)}/>)}</div>
      <div className="guide-demo" key={step}>
        {step===0 && <><button className="guide-book" aria-pressed={cover} onClick={()=>setCover(!cover)}>
          <strong>大学英语</strong><small>精 读 词 汇</small><Landscape/><span><Palette size={14}/>试换配色</span>
        </button><div className="guide-file"><Upload size={19}/><b>我的词书.txt</b><span>retain　保留</span><span>recall　回忆</span><span>review　复习</span></div></>}
        {step===1 && <div className="guide-example">
          <div className="guide-order" aria-live="polite">{words.map((word,index)=><span key={word}><small>{index+1}</small><b lang="en">{word}</b></span>)}</div>
          <GlassButton className="button secondary" onClick={()=>setWords(randomOrder(words,true))}><Shuffle size={16}/>试试乱序背</GlassButton>
        </div>}
        {step===2 && <div className="guide-sample"><strong lang="en">retain</strong><p lang="en">We retain more when we practice.</p>
          <button className="ink-cover" aria-pressed={reveal} onClick={()=>setReveal(!reveal)}><Eye size={15}/>{reveal?'v. 记住，保留':'点我显示释义'}</button></div>}
        {step===3 && <PracticeCard/>}
        {step===4 && <div className="guide-example">
          <GlassButton className="button secondary" onClick={()=>lookup('retain')}><Search size={16}/>试查 retain</GlassButton>
          <div className="guide-online"><b><Globe size={15}/>联网查词</b>
            <span>查英文释义 · Free Dictionary API</span><span>有道中英互查 · 在新窗口打开</span>
          </div>
        </div>}
        {step===5 && <div className="guide-curve"><MemoryChart minutes={1440} after={4320}/><small>示例 · 绿色实线代表按时复习并记得</small></div>}
        {step===6 && <SyncExample/>}
      </div>
      <div aria-live="polite"><h3>{steps[step][0]}</h3><p>{steps[step][1]}</p></div>
    </div>
    <div className="dialog-actions guide-actions">
      <button className="text-link" onClick={close}>跳过教程</button>
      {step>0 && <GlassButton className="button secondary" onClick={()=>go(step-1)}><ChevronLeft size={15}/>上一步</GlassButton>}
      <GlassButton className="button primary" onClick={()=>last?close():go(step+1)}>{last?'开始使用':'下一步'}{last?<Check size={16}/>:<ArrowRight size={16}/>}</GlassButton>
    </div>
  </Dialog>
}
