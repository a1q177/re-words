// Run after a production build. Only serve dist, in a clean temporary browser under a subpath.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { startReview, startCards, emptyScope } from '../src/model.ts'
import { makeBook, previewImport } from '../src/importer.ts'
import { readBackup, writeBackup } from '../src/backup.ts'

const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain','.ico':'image/x-icon'}
let rejectSix = true
let rejectHome = false
let update = false
const root = new URL('../dist/',import.meta.url)
const server=createServer(async(req,res)=>{
  try {
    const {pathname}=new URL(req.url,'http://localhost')
    if(!pathname.startsWith('/re-words/')) return res.writeHead(404).end()
    const file=pathname.slice('/re-words/'.length)||'index.html'
    if(!/^(assets\/)?[a-zA-Z0-9_\-.]+$/.test(file))return res.writeHead(404).end()
    if((rejectSix && file.startsWith('assets/cet6-')) || (rejectHome && file==='index.html'))return res.writeHead(503).end()
    const bytes=await readFile(new URL(file,root))
    res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream','cache-control':'no-cache'})
    res.end(update && file==='sw.js' ? bytes.toString().replace(/const version = "[^"]+"/,'const version = "next"') : bytes)
  } catch {res.writeHead(404).end()}
})
const errors=[]
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'})
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port+'/re-words/'
  const context=await browser.newContext({locale:'zh-CN',isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
  await context.addInitScript(()=>{
    if (location.hostname==='127.0.0.1') localStorage.setItem('ciye:/re-words/:voice','local')
  })
  const page=await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.message))
  const button=name=>page.getByRole('button',{name,exact:true})
  const go=async path=>{await page.evaluate(path=>{location.hash='/'+path},path)}
  async function checkLayout(label) {
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' has horizontal overflow')
    if(process.env.SCREENSHOTS){
      await page.waitForTimeout(600)
      await page.screenshot({path:join(process.env.SCREENSHOTS,label+'.png')})
    }
  }
  await page.goto(origin)
  await button('加入大学英语四级').waitFor()
  assert.equal(await page.locator('dialog[open]').count(),0)
  await checkLayout('start')
  await button('新手教程').click()
  await button('跳过教程').click()
  await button('加入大学英语四级').click()
  await button('学习新词').waitFor()
  await checkLayout('home')
  await page.locator('.day-copy').getByText('调整计划').first().click()
  await button('取消').click()
  await button('学习新词').click()
  await page.locator('.flip-mark').waitFor()
  await page.setViewportSize({width:320,height:568})
  await checkLayout('card')
  await page.locator('.flip-mark').click()
  await page.locator('.card-answer').first().waitFor()
  await checkLayout('answer')
  assert.ok(await page.locator('.rate-button.again').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
  const touch=await context.newCDPSession(page)
  const area=await page.locator('.stack .hand').boundingBox()
  const swipe=(type,fraction)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
    [{x:area.x+area.width*fraction,y:area.y+area.height*.55}]})
  await swipe('touchStart',.8)
  for (const x of [.7,.55,.4,.2]) await swipe('touchMove',x)
  await swipe('touchEnd')
  await touch.detach()
  await page.locator('.deck-progress').getByText('2 / 21').waitFor()
  await page.getByRole('link',{name:'退出学习'}).click()
  await page.getByText('错词加练 1 张').waitFor()
  await checkLayout('return-small')
  await page.setViewportSize({width:390,height:844})
  await checkLayout('return')
  await go('settings')
  await page.locator('#offline').getByText(/待下载/).first().waitFor()
  rejectSix=false
  await button('重试下载').click()
  await page.locator('#offline').getByText(/均可离线使用/).waitFor()
  await checkLayout('settings')
  await button('离线资源').click()
  await checkLayout('offline')
  const download=page.waitForEvent('download')
  await button('导出备份').click()
  const backup=readBackup(await readFile(await (await download).path(),'utf8'))
  assert.equal(backup.events.length,1)
  assert.equal(backup.session.position,1)
  rejectHome=true
  await page.reload()
  await page.locator('#offline').getByText(/均可离线使用/).waitFor()
  rejectHome=false
  await context.setOffline(true)
  await go('')
  await page.reload()
  await page.locator('.day-plan .primary').getByText(/继续/).first().click()
  await page.locator('.deck-progress').getByText('2 / 21').waitFor()
  await go('practice/spelling')
  const ranges=page.getByRole('radiogroup',{name:'练习范围'})
  const modes=page.getByRole('group',{name:'练习方式'})
  await ranges.locator('.nav-lens[data-ready]').waitFor()
  await modes.waitFor()
  assert.equal(await ranges.getByRole('radio').count(),4)
  assert.equal(await ranges.locator('[role=radio][tabindex="0"]').count(),1)
  await ranges.getByRole('radio',{name:/全部词/}).press('ArrowLeft')
  await ranges.getByRole('radio',{name:/近七天/,checked:true}).waitFor()
  await ranges.getByRole('radio',{name:/近七天/}).press('ArrowRight')
  await ranges.getByRole('radio',{name:/全部词/,checked:true}).waitFor()
  const buttonStyle=await button('听写').getAttribute('class')
  for (const label of ['英译中','中译英','例句填空','易混词辨析','限时回忆']) {
    assert.equal(await button(label).getAttribute('class'),buttonStyle)
  }
  await checkLayout('modes')
  await page.getByLabel('筛选词条').fill('aeroplane')
  await button('拼写').click()
  await page.getByText(/英美拼写均可/).waitFor()
  await page.getByLabel('英文单词或短语').fill('airplane')
  await button('核对拼写').click()
  await page.getByText(/拼写正确，以下是词书中的另一种写法/).waitFor()
  await checkLayout('spelling')
  await button('完成练习').click()
  await page.locator('.round-metrics').getByText('100%').waitFor()
  await go('books')
  await button('加入大学英语六级').click()
  await page.locator('.book-heading').waitFor()
  await checkLayout('six')
  await page.locator('.cet-selection .choice-trigger').click()
  await page.locator('.choice-row').filter({hasText:'六级新增词'}).click()
  await page.getByText(/已选择 1,954 个词/).waitFor()
  await checkLayout('six-extra')
  await go('stats')
  await button('试算 30 天').click()
  await button('启用考前动态计划').click()
  await page.getByText('已更新每日计划').waitFor()
  await page.reload()
  await page.locator('#exam-plan').scrollIntoViewIfNeeded()
  await checkLayout('exam')
  await button('改用固定词量').click()
  await page.getByText('已更新每日计划').waitFor()
  await page.reload()
  await button('启用考前动态计划').waitFor()
  const catalog=async()=>{
    await go('import')
    await button('内置词书').click()
  }
  const textbook='大学英语 · B 版教材'
  for (const title of ['大学英语 · 精读词汇', textbook]) {
    await catalog()
    await button('加入'+title).click()
    await page.locator('.book-heading').waitFor()
  }
  await catalog()
  await page.getByText(/已加入全部内置词书/).waitFor()
  await go('settings')
  await button('删除 '+textbook).click()
  await button('确认删除').click()
  await page.getByText('已删除词书').waitFor()
  await catalog()
  await button('加入'+textbook).waitFor()
  assert.equal(await page.getByRole('button',{name:/^加入大学英语/}).count(),1)
  console.log('✓ 英美拼写互认、六级新增词、考前计划启停后刷新、离线增删词书及导入页清单')
  await go('practice/enZh')
  const books=page.locator('.practice-heading .choice-trigger[data-book-picker]')
  await books.click()
  await page.getByRole('option',{name:'大学英语四级'}).click()
  await books.click()
  await page.locator('.choice-panel[data-book-picker] .choice-row[data-selected]').filter({hasText:'大学英语四级'}).waitFor()
  await page.keyboard.press('Escape')
  await button('英译中').click()
  await page.locator('.quiz-options button').first().click()
  await page.locator('.quiz-next').click()
  await button('撤销上一题').click()
  await page.locator('.quiz-options button').first().waitFor()
  await checkLayout('quiz')
  await context.setOffline(false)
  console.log('✓ 首次选书、小屏触控翻卡、导出、断网重开、503 时打开主页、词书补齐、选择题撤销')

  // Simulate a paused, filtered queue, via the same JSON restore path as a user.
  const book=makeBook('测试词书',previewImport([],'one 一 U1\ntwo 二 U1\nthree 三 U1').entries)
  const items=startCards(book,emptyScope(book.id),'word',false).items
  const session={...startReview(items,'到期复习 · 测试词书'),position:1}
  const events=items.map(({target},i)=>({target,id:'e'+i,sessionId:i?'previous':session.id,ruleVersion:1,
    occurredAt:'2025-01-01T00:00:00Z',dueAt:i?'2025-01-02T00:00:00Z':'2099-01-02T00:00:00Z',rating:'known',streak:1}))
  const fixture=writeBackup({books:[book],events,session,settings:{mask:false,mnemonics:true}})
  await page.setViewportSize({width:1366,height:850})
  await go('settings')
  await page.getByLabel('导入 JSON 备份').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(fixture)})
  await button('覆盖恢复').click()
  await button('确认恢复').click()
  await page.getByText('已恢复词书与学习进度').waitFor()
  await go('')
  await page.locator('.review-caption').waitFor()
  await checkLayout('review')
  await page.locator('.day-plan .primary').click()
  await page.locator('.deck-progress').getByText('2 / 3').waitFor()
  await page.locator('.rate-button.again').click()
  await button('下一张').click()
  for (const n of [3,4]) {
    await page.locator('.deck-progress').getByText(n+' / 4').waitFor()
    await page.locator('.rate-button.known').click()
  }
  await page.locator('.round-metrics').getByText('67%').waitFor()
  assert.equal(await page.locator('.desktop-nav [aria-current=page]').textContent(),'复习')
  await checkLayout('finish')
  await page.setViewportSize({width:320,height:568})
  await checkLayout('finish-small')
  await button('再练本轮错词').click()
  await page.locator('.deck-progress').getByText('1 / 1').waitFor()
  console.log('✓ 覆盖恢复、筛选复习续学、首次答对率、重练本轮错词')

  await go('settings')
  await page.locator('#offline').getByText(/均可离线使用/).waitFor()
  update=true
  await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
  await page.locator('#offline').getByText(/新版本等待启用/).waitFor()
  // Only the document must close. Keep this isolated profile and its caches alive.
  await context.setOffline(true)
  await page.goto('about:blank')
  await page.goto(origin+'#/settings')
  await page.waitForFunction(async()=>(await caches.keys()).some(name=>name.endsWith(':next')))
  await page.waitForFunction(async()=>(await caches.keys()).filter(name=>name.startsWith('ci-ye-shell:')).length===1)
  await page.locator('#offline .resource-list [data-ready=true]').nth(3).waitFor()
  assert.deepEqual(errors,[])
  console.log('✓ 等待版本切换提示、断网激活新版、复用未变的四本词书')
} finally {
  await browser.close()
  server.close()
}
