import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const guides=JSON.parse(await readFile(new URL('../src/lib/tool-guides.json',import.meta.url)))
const browser=await chromium.launch()
try {
 for(const [path,g] of Object.entries(guides)) {
  const url='https://blog.chuyi.uk'+path
  const raw=await fetch(url);assert.equal(raw.status,200);const html=await raw.text()
  assert(html.includes(g.title));assert(html.includes(g.questions[0].q));assert.equal((html.match(/rel="canonical"/g)||[]).length,1)
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url,{waitUntil:'networkidle'})
  await page.locator('summary').filter({hasText:g.heading}).waitFor()
  assert.equal(await page.title(),g.title+" · chuyi's blog")
  assert(!(await page.locator('meta[name=robots]').getAttribute('content')).includes('noindex'))
  assert.equal(await page.locator('link[rel="canonical"]').count(),1)
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),url)
  await page.locator('summary').filter({hasText:g.heading}).click();assert(await page.getByRole('heading',{name:g.questions[0].q,exact:true}).isVisible())
  assert.deepEqual(errors,[]);await page.close();console.log('PASS metadata, guide and browser:',path)
 }
 const page=await browser.newPage();await page.goto('https://blog.chuyi.uk/projects',{waitUntil:'networkidle'})
 await page.locator('a[href="/tools/2fa"]').first().click();await page.locator('summary').waitFor()
 assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),'https://blog.chuyi.uk/tools/2fa')
 assert.equal(await page.locator('link[rel="canonical"]').count(),1);console.log('PASS SPA navigation canonical')
 await page.goto('https://bill.chuyi.uk/',{waitUntil:'networkidle'});await page.locator('#bill-usage-guide summary').click();assert(await page.getByRole('heading',{name:'账单文件会传到服务器吗？'}).isVisible());assert(await page.locator('#file').count()===1);console.log('PASS bill guide and file input')
 await page.close()
 const r=await fetch('https://nodes.chuyi.uk/');assert(r.headers.get('x-robots-tag')?.includes('noindex'));console.log('PASS nodes remains noindex')
}finally{await browser.close()}
