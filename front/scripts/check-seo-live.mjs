import { chromium } from 'playwright'
const browser=await chromium.launch({headless:true})
const results=[]
try {
 for(const url of ['https://blog.chuyi.uk/projects','https://blog.chuyi.uk/tools/2fa','https://blog.chuyi.uk/tools/gitbook2epub','https://blog.chuyi.uk/tools/quant','https://bill.chuyi.uk/','https://sub.chuyi.uk/','https://nodes.chuyi.uk/','https://shop.chuyi.uk/','https://sub2api.chuyi.uk/']) {
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try {const r=await page.goto(url,{waitUntil:'networkidle',timeout:25000}).catch(async e=>{if(e.message.includes('Timeout'))return null;throw e});
   results.push({url,status:r?.status(),title:await page.title(),body:(await page.locator('body').innerText()).slice(0,250),errors})
  }catch(e){results.push({url,error:e.message})}finally{await page.close()}
 }
 console.log(JSON.stringify(results,null,2))
}finally {await browser.close()}
