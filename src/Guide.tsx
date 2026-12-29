import { GlassButton } from './GlassControls.tsx'
import { NavLens } from './NavLens.tsx'
import { useContext, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, Eye, FlipHorizontal2, Globe, Palette, Search, Shuffle, Smartphone, SunMoon, Upload } from 'lucide-react'
import { Dialog } from './ui.tsx'
import { Landscape } from './CardArt.tsx'
import { MemoryChart } from './Curve.tsx'
import { randomOrder, ratingLabels } from './model.ts'
import { ratingForDirection, swipeLabel } from './cardDeck.ts'
import { readDeckOptions } from './deckOptions.ts'
import { swipeCommit } from './gesture.ts'
import { OpenLookup } from './WordActions.tsx'

const steps = [
  ['welcome', '欢迎使用词页', '手机、平板和笔记本都能用。实测在平板和笔记本上阅读和翻卡更舒适。'],
  ['book', '先选一本词书', '在首页或「我的词书」点「加入词书」。有自己的单词表？在「设置与备份」的「本地数据」下点「导入词书」，选择 TXT 文件或粘贴文本。'],
  ['plan', '给每天定个小目标', '点首页「今日进度」的百分比圆环，选择词书，设置每天要学的新词数。开启「乱序背新词」后，每轮会从全书没学过的词中随机抽取。'],
  ['read', '先读例句，再回想词义', '点上面的遮挡，看看猜对了没。书本阅读时可以遮住英文或中文，也可以切换到卡片布局，左右滑动翻页。阅读不计分。'],
  ['card', '点按翻面，左右滑动评分', '在上方试滑，不计分。翻面后答对记为「待强化」。正式学习时，左右推底部滑钮选牌，上滑松手确认。'],
  ['lookup', '随时查词', '在首页搜索框输入英文或中文，在其他页面点右上角的放大镜。也可以直接点例句里的单词。只有选择联网查词时才会发送查询词。'],
  ['review', '查看复习计划和学习进度', '评分后，点「复习」标题旁的「复习计划」，查看未来七天的安排。在「学习统计」标题旁切换词书，查看各自的学习进度。'],
  ['sync', '换设备，先同步进度', '词书和进度保存在当前浏览器。到「设置与备份」同步进度，清理浏览器数据前请导出完整备份。以后也能在那里重看新手教程。'],
] as const

function Devices() {
  return <div className="guide-devices" aria-hidden="true">
    <div className="guide-laptop"><Landscape/></div>
    <div className="guide-tablet"><b lang="en">retain</b><span>记住，保留</span></div>
    <div className="guide-phone"><img src="./mark.svg" alt=""/></div>
  </div>
}

function DisplayTips() {
  return <aside className="guide-notice">
    <h4><SunMoon size={18} aria-hidden="true"/>注意 · 如果页面颜色异常</h4>
    <p>安卓版夸克等浏览器的夜间模式可能与词页的配色冲突。</p>
    <ol>
      <li>关闭浏览器夜间模式，改用<strong>浅色</strong>。</li>
      <li>在词页打开「设置与备份」→「页面主题」，选择<strong>「浅色」</strong>。</li>
    </ol>
    <p>喜欢深色的话，保持浏览器为浅色，单独开启词页的「深色」即可。</p>
  </aside>
}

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
  const [id,title,description] = steps[step]
  const last = step === steps.length-1
  function go(index: number) {
    setStep(index)
    body.current?.scrollTo(0,0)
  }
  return <Dialog title="新手教程" className="guide-dialog" onClose={close}>
    <div className="guide-body" ref={body}>
      <div className="guide-meter"><span>{step+1} / {steps.length}</span>{steps.map(([key,name],i)=>
        <button key={key} className={i<=step?'read':''} aria-label={'第'+(i+1)+'步 '+name} aria-current={i===step?'step':undefined} onClick={()=>go(i)}/>)}</div>
      {id==='welcome' ? <Devices/> : <div className="guide-demo" data-step={id} key={id}>
        {id==='book' && <><button className="guide-book" aria-pressed={cover} onClick={()=>setCover(!cover)}>
          <strong>大学英语</strong><small>精 读 词 汇</small><Landscape/><span><Palette size={14}/>试换配色</span>
        </button><div className="guide-file"><Upload size={19}/><b>我的词书.txt</b><span>retain　保留</span><span>recall　回忆</span><span>review　复习</span></div></>}
        {id==='plan' && <div className="guide-example">
          <div className="guide-order" aria-live="polite">{words.map((word,index)=><span key={word}><small>{index+1}</small><b lang="en">{word}</b></span>)}</div>
          <GlassButton className="button secondary" onClick={()=>setWords(randomOrder(words,true))}><Shuffle size={16}/>试试乱序背</GlassButton>
        </div>}
        {id==='read' && <div className="guide-sample"><strong lang="en">retain</strong><p lang="en">We retain more when we practice.</p>
          <button className="ink-cover" aria-pressed={reveal} onClick={()=>setReveal(!reveal)}><Eye size={15}/>{reveal?'v. 记住，保留':'点我显示释义'}</button></div>}
        {id==='card' && <PracticeCard/>}
        {id==='lookup' && <div className="guide-example">
          <GlassButton className="button secondary" onClick={()=>lookup('retain')}><Search size={16}/>试查 retain</GlassButton>
          <div className="guide-online"><b><Globe size={15}/>联网查词</b>
            <span>查英文释义 · Free Dictionary API</span><span>有道中英互查 · 在新窗口打开</span>
          </div>
        </div>}
        {id==='review' && <div className="guide-curve"><MemoryChart minutes={1440} after={4320}/><small>示例 · 绿色实线代表按时复习并记得</small></div>}
        {id==='sync' && <SyncExample/>}
      </div>}
      <div aria-live="polite" aria-atomic="true">
        <h3>{title}</h3><p>{description}</p>
        {id==='welcome' && <DisplayTips/>}
        {id==='card' && <aside className="guide-notice">
          <h4><Smartphone size={17} aria-hidden="true"/>长单词没显示全？</h4>
          <p>鸿蒙手机浏览器中，若拼写显示不全，可在单词上左右滑动查看。实测安卓版 Edge 能完整显示同一个词。</p>
        </aside>}
      </div>
    </div>
    <div className="dialog-actions guide-actions">
      {!last && <button className="text-link" onClick={close}>跳过教程</button>}
      {step>0 && <GlassButton className="button secondary" onClick={()=>go(step-1)}><ChevronLeft size={15}/>上一步</GlassButton>}
      <GlassButton className="button primary" onClick={()=>last?close():go(step+1)}>{last?'开始使用':'下一步'}{last?<Check size={16}/>:<ArrowRight size={16}/>}</GlassButton>
    </div>
  </Dialog>
}
