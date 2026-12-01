import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const base='https://blog.chuyi.uk'
const posts=(await (await fetch(base+'/api/posts?status=Published&page_size=100')).json()).data.items
const browser=await chromium.launch()
try {
 for(const path of ['/','/articles','/article/50']) {
  const r=await fetch(base+path),html=await r.text()
  assert.equal(r.status,200);assert(html.includes('<h1>'));assert(html.includes('href="/article/'))
  assert(!html.includes('content="noindex'));assert.equal((html.match(/rel="canonical"/g)||[]).length,1)
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+path,{waitUntil:'networkidle'})
  assert.equal(await page.locator('h1').count(),1)
  assert(!(await page.locator('meta[name="robots"]').getAttribute('content')).includes('noindex'))
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),base+path)
  assert.deepEqual(errors,[]);console.log('PASS source + browser',path,await page.title());await page.close()
 }
 for(const post of posts){
  const r=await fetch(base+'/article/'+post.id),html=await r.text()
  assert.equal(r.status,200);assert(html.includes('<article><h1>'));assert(html.includes('application/ld+json'))
  if(post.locked) assert(html.includes('这篇文章已加密，输入访问密码后可阅读。'))
 }
 assert.equal((await fetch(base+'/article/99999999')).status,404)
 console.log('PASS all published articles:',posts.length,'locked:',posts.filter(p=>p.locked).length,'and missing article 404')
} finally {await browser.close()}
