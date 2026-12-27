import { useState } from 'react'
import { ArrowRight, BookOpenText, Check, ChevronLeft, Eye, FlipHorizontal2, Upload } from 'lucide-react'
import { Dialog } from './ui.tsx'
import { Landscape } from './Cards.tsx'
import { MemoryChart } from './Curve.tsx'

const steps = [
  ['从一本词书开始', '加入精读词汇、B 版教材、四级或六级词书，也可以导入自己的 TXT。在主页调整每日新词目标，在词书里按章节自由练习。'],
  ['先读例句，再回想词义', '试试点开下面的释义。正式阅读时可以切换精读、词书、速览和卡片：卡片布局左右拖动就能连续看完整词条，其他布局可以遮住英文或中文。'],
  ['翻面核对，再给自己评分', '点卡片试翻面。正面右滑表示确定记得，左滑表示不记得；背部左滑记错，右滑是核对后正确、待强化。底部还有弹性滑钮：按住左右推，离中心越远滑得越快，到头不会绕回；选好继续上滑再松手才确认，中途松手会回到原来的卡。'],
  ['复习时间随练习调整', '从主页继续新词、复习或阅读。在「统计」查看学习日历、掌握度和顽固词。进度保存在本机，换设备前可到「设置」扫码同步或导出备份。'],
]

export function Guide({ close }: { close: () => void }) {
  const [step, setStep] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [flip, setFlip] = useState(false)
  const last = step === steps.length-1
  return <Dialog title="新手教程" onClose={close}>
    <div className="guide-body">
      <div className="guide-meter"><span>{step+1} / {steps.length}</span>{steps.map(([title],i)=>
        <button key={title} className={i<=step?'read':''} aria-label={'第'+(i+1)+'步'} aria-current={i===step?'step':undefined} onClick={()=>setStep(i)}/>)}</div>
      <div className={'guide-demo guide-'+step} key={step}>
        {step===0 && <><div className="guide-book"><BookOpenText size={22}/><strong>大学英语</strong><small>精 读 词 汇</small><Landscape/></div>
          <div className="guide-file"><Upload size={19}/><b>我的词书.txt</b><span>retain　保留</span><span>recall　回忆</span><span>review　复习</span></div></>}
        {step===1 && <div className="guide-sample"><strong lang="en">retain</strong><p lang="en">We retain more when we practice.</p>
          <button className="ink-cover" aria-pressed={reveal} onClick={()=>setReveal(!reveal)}><Eye size={15}/>{reveal?'v. 记住，保留':'点我显示释义'}</button></div>}
        {step===2 && <button className="guide-card" aria-pressed={flip} onClick={()=>setFlip(!flip)}>
          <strong lang="en">retain</strong>{flip && <span>v. 记住，保留</span>}<small><FlipHorizontal2 size={15}/> {flip?'回到正面':'点我翻面'}</small>
        </button>}
        {step===3 && <div className="guide-curve"><MemoryChart minutes={1440} after={4320}/><small>示例 · 绿色实线代表按时复习并记得</small></div>}
      </div>
      <div aria-live="polite"><h3>{steps[step][0]}</h3><p>{steps[step][1]}</p></div>
    </div>
    <div className="dialog-actions guide-actions">
      <button className="text-link" onClick={close}>跳过教程</button>
      {step>0 && <button className="button secondary" onClick={()=>setStep(step-1)}><ChevronLeft size={15}/>上一步</button>}
      <button className="button primary" onClick={()=>last?close():setStep(step+1)}>{last?'开始使用':'下一步'}{last?<Check size={16}/>:<ArrowRight size={16}/>}</button>
    </div>
  </Dialog>
}
