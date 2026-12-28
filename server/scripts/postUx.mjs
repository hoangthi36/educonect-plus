import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright-core'
import {MongoMemoryReplSet} from 'mongodb-memory-server'
import {connectDatabase,disconnectDatabase} from '../src/config/database.js'
import {createApp} from '../src/app.js'
import User from '../src/models/User.js'
import {hashPassword} from '../src/utils/password.js'
import {collection} from '../src/services/domain.js'
const artifacts=await mkdtemp(join(tmpdir(),'post-ux-'));console.log('Screenshots:',artifacts)
const repl=await MongoMemoryReplSet.create({replSet:{count:1}})
const server=createServer()
let browser
try {
 await connectDatabase(repl.getUri('post_ux'))
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 const password=randomUUID(),email=randomUUID()+'@example.test'
 await User.create({ emailVerifiedAt: new Date(),name:'Phụ huynh kiểm thử',role:'parent',emailNormalized:email,passwordHash:await hashPassword(password),profile:{location:'Hà Nội'}})
 server.on('request',createApp({config:{nodeEnv:'test',appOrigin:origin,sessionSecret:randomUUID(),sessionTtlHours:1,sessionCookieName:'post.sid',loginRateLimitMax:50,registerRateLimitMax:50},serveClient:true}))
 browser=await chromium.launch({channel:'chrome',headless:true})
 const page=await browser.newPage()
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto(origin+'/login')
 await page.locator('[name=email]').fill(email);await page.locator('[name=password]').fill(password)
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click()
 await page.waitForURL('**/tutors')
 await page.goto(origin+'/posts')
 await page.getByRole('heading',{name:'Bảng tin',exact:true}).waitFor()
 assert.equal(await page.getByRole('tab').count(),3)
 await page.getByRole('button',{name:'+ Đăng nhu cầu học',exact:true}).click()
 await page.waitForURL('**/posts/new')
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900})
  await page.getByRole('heading',{name:'Thông tin lớp học',exact:true}).waitFor();await page.screenshot({path:join(artifacts,'form-'+width+'.png'),fullPage:true})
  assert.ok(await page.evaluate(()=>globalThis.document.documentElement.scrollWidth<=globalThis.innerWidth+1))
 }
 await page.getByLabel('Tiêu đề *',{exact:true}).fill('Tìm gia sư Toán lớp chín')
 await page.getByLabel('Môn học *',{exact:true}).fill('Toán')
 await page.getByLabel('Trình độ / lớp *',{exact:true}).fill('Lớp 9')
 await page.getByLabel('Khu vực tương đối *',{exact:true}).fill('Hà Nội')
 await page.getByLabel('Lịch mong muốn',{exact:true}).fill('Thứ 2, 4 · 19:00–20:30')
 await page.getByLabel('Ngân sách mỗi buổi (VNĐ)',{exact:true}).fill('150000')
 assert.equal(await page.getByLabel('Ngân sách mỗi buổi (VNĐ)',{exact:true}).inputValue(),'150.000')
 await page.getByLabel(/Nội dung chi tiết/).fill('Cần ôn tập kiến thức và luyện bài tập môn Toán.')
 const saved=page.waitForResponse(r=>r.url().endsWith('/api/posts')&&r.request().method()==='POST')
 await page.getByRole('button',{name:'Lưu nháp',exact:true}).click()
 const response=await saved;assert.equal(response.status(),201,JSON.stringify(await response.json()))
 await page.waitForURL('**/posts/mine')
 await page.getByRole('heading',{name:'Quản lý bài đăng',exact:true}).waitFor()
 await page.getByRole('button',{name:'Xóa bản nháp',exact:true}).waitFor()
 const post=await collection('posts').findOne({status:'draft'})
 assert.ok(post)
 await page.getByRole('button',{name:'Sửa',exact:true}).click()
 await page.waitForURL('**/'+post._id+'/edit')
 await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click()
 await page.waitForURL('**/posts/mine')
 assert.equal((await collection('posts').findOne({_id:post._id})).status,'published')
 await page.getByRole('button',{name:'Xóa bản nháp',exact:true}).waitFor({state:'hidden'})
 await page.goto(origin+'/posts')
 await page.getByText('150.000đ/buổi',{exact:true}).waitFor()
 for(const width of [390,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>globalThis.document.documentElement.scrollWidth<=globalThis.innerWidth+1))}
 assert.deepEqual(errors,[])
 console.log('Post UX PASS: routes, 3 tabs, role form, money, draft, edit/publish, horizontal cards, 390/1440px')
} finally {
 await browser?.close();server.closeAllConnections();server.close();await disconnectDatabase();await repl.stop()
}
